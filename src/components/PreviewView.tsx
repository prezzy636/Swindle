import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileText,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import { exportBookAsPdf } from '../core/export';
import type { BookDocument, BookPage } from '../core/model';
import { buildLayerVisualStyle } from '../core/renderStyle';
import { computeFitPageWidth, computePinchZoom, MIN_ZOOM } from '../core/viewport';
import { LayerContent } from './LayerContent';

const PREVIEW_MAX_ZOOM = 350;

interface PreviewViewProps {
  book: BookDocument;
  initialPageIndex: number;
  onNotify: (msg: string) => void;
  onBackToStudio: () => void;
}

function RenderedPage({
  page,
  book,
  width,
}: {
  page: BookPage;
  book: BookDocument;
  width: number;
}) {
  const scale = width / 620;
  return (
    <div
      style={{
        width: `${width}px`,
        aspectRatio: `${book.pageSize?.width || 8.5} / ${book.pageSize?.height || 11}`,
        background: page.background || '#fffdf8',
      }}
      className="relative shrink-0 overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.4)]"
    >
      {page.layers.map((layer) =>
        layer.visible === false ? null : (
          <div
            key={layer.id}
            style={{
              left: `${layer.x}%`,
              top: `${layer.y}%`,
              width: `${layer.w}%`,
              height: `${layer.h}%`,
              ...buildLayerVisualStyle(layer, scale),
            }}
            className={`absolute ${
              layer.type === 'image' || layer.type === 'panel' ? 'overflow-hidden' : 'overflow-visible'
            }`}
          >
            <LayerContent layer={layer} scale={scale} />
          </div>
        ),
      )}
    </div>
  );
}

export function PreviewView({ book, initialPageIndex, onNotify, onBackToStudio }: PreviewViewProps) {
  const [index, setIndex] = useState(initialPageIndex);
  const [spread, setSpread] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true));
  const [zoom, setZoom] = useState(100);
  const [fitWidth, setFitWidth] = useState(420);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfLabel, setPdfLabel] = useState('Export PDF');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(zoom);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const pinchRafRef = useRef<number | null>(null);
  const pendingZoomRef = useRef<number | null>(null);
  zoomRef.current = zoom;

  const leftPage = book.pages[index];
  const rightPage = spread && index > 0 ? book.pages[index + 1] : undefined;
  const aspect = (book.pageSize?.width || 8.5) / (book.pageSize?.height || 11);
  const step = spread && index > 0 ? 2 : 1;
  const maxIndex = Math.max(0, book.pages.length - 1);

  // Measure actual preview viewport so pages scale generously on phones, tablets, and desktops
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const padX = rect.width < 640 ? 20 : 64;
      const padY = rect.width < 640 ? 20 : 48;
      const availW = rightPage ? (rect.width - padX * 2 - 4) / 2 : rect.width - padX * 2;
      const fitted = computeFitPageWidth(availW + padX * 2, rect.height, aspect, padX, padY);
      setFitWidth(Math.max(180, fitted));
    };
    measure();
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, [aspect, rightPage]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const flushZoom = () => {
      pinchRafRef.current = null;
      if (pendingZoomRef.current !== null) {
        const target = pendingZoomRef.current;
        pendingZoomRef.current = null;
        if (target !== zoomRef.current) {
          zoomRef.current = target;
          setZoom(target);
        }
      }
    };

    const scheduleZoom = (nextZoom: number) => {
      pendingZoomRef.current = nextZoom;
      if (pinchRafRef.current === null) {
        pinchRafRef.current = window.requestAnimationFrame(flushZoom);
      }
    };

    const getTouchDist = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const startDist = getTouchDist(e.touches);
        if (startDist > 0) {
          pinchRef.current = { startDist, startZoom: zoomRef.current };
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchRef.current) {
        e.preventDefault();
        scheduleZoom(
          computePinchZoom(
            pinchRef.current.startZoom,
            pinchRef.current.startDist,
            getTouchDist(e.touches),
            MIN_ZOOM,
            PREVIEW_MAX_ZOOM,
          ),
        );
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        if (pinchRafRef.current !== null) {
          window.cancelAnimationFrame(pinchRafRef.current);
          flushZoom();
        }
        pinchRef.current = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0025);
      let nextZoom = Math.max(MIN_ZOOM, Math.min(PREVIEW_MAX_ZOOM, Math.round(zoomRef.current * factor)));
      if (nextZoom === zoomRef.current && Math.abs(e.deltaY) >= 2) {
        nextZoom = Math.max(MIN_ZOOM, Math.min(PREVIEW_MAX_ZOOM, zoomRef.current + (e.deltaY < 0 ? 1 : -1)));
      }
      scheduleZoom(nextZoom);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      if (pinchRafRef.current !== null) {
        window.cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  const handleExportPdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    setPdfLabel(`Page 1/${book.pages.length}...`);
    try {
      const res = await exportBookAsPdf(
        book,
        (cur, total) => setPdfLabel(`Page ${cur}/${total}...`),
        'vector',
      );
      if (res.save.mode === 'share') {
        onNotify(
          res.save.location
            ? `Saved ${res.filename} (${res.save.location}) and opened Save / Share.`
            : `Choose where to save ${res.filename} in Save / Share.`,
        );
      } else if (res.save.mode === 'documents' && res.save.location) {
        onNotify(`Saved ${res.filename} to ${res.save.location}.`);
      } else {
        onNotify(`Downloaded ${res.filename}.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setPdfBusy(false);
      setPdfLabel('Export PDF');
    }
  };

  const goPrev = () => {
    setIndex((prev) => {
      if (prev <= 0) return 0;
      if (spread) return Math.max(0, prev === 1 ? 0 : prev - 2);
      return prev - 1;
    });
  };

  const goNext = () => {
    setIndex((prev) => {
      if (spread) {
        if (prev === 0 && book.pages.length > 1) return 1;
        return Math.min(maxIndex, prev + 2);
      }
      return Math.min(maxIndex, prev + 1);
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'Escape') onBackToStudio();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const pageWidth = Math.round(fitWidth * (zoom / 100));

  return (
    <div className="sf-backdrop flex flex-1 flex-col overflow-hidden bg-[#1a1d26] text-[#f2f0ec]">
      {/* Reader toolbar */}
      <div className="sf-panel flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#14171f] px-2.5 sm:px-6 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-0 shrink">
          <span className="max-w-[96px] sm:max-w-[200px] truncate text-xs sm:text-sm font-medium">{book.title}</span>
          <span className="hidden sm:inline text-xs font-mono tabular-nums text-neutral-400">
            {rightPage ? `Pages ${index + 1}–${index + 2}` : `Page ${index + 1}`} of{' '}
            {book.pages.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center gap-0.5 rounded-md bg-white/[0.06] px-1 py-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 25))}
              aria-label="Zoom out preview"
              className="flex h-6 w-6 items-center justify-center rounded text-neutral-300 hover:bg-white/10"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              title="Reset preview zoom to fit"
              className="min-w-[38px] px-1 font-mono text-[10px] tabular-nums text-[#e5b874] hover:text-white"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(PREVIEW_MAX_ZOOM, z + 25))}
              aria-label="Zoom in preview"
              className="flex h-6 w-6 items-center justify-center rounded text-neutral-300 hover:bg-white/10"
            >
              <Plus className="h-3 w-3" />
            </button>
            {zoom !== 100 && (
              <button
                type="button"
                onClick={() => setZoom(100)}
                aria-label="Fit preview"
                className="flex h-6 w-6 items-center justify-center rounded text-neutral-300 hover:bg-white/10"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="hidden sm:flex items-center gap-0.5 rounded-md bg-white/[0.06] p-0.5">
            <button
              type="button"
              onClick={() => setSpread(false)}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                !spread ? 'bg-[#2a2f3d] text-white' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Single</span>
            </button>
            <button
              type="button"
              onClick={() => setSpread(true)}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                spread ? 'bg-[#2a2f3d] text-white' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Spread</span>
            </button>
          </div>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={handleExportPdf}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 px-2.5 sm:px-3 text-xs font-medium hover:border-[#d9a45b] hover:text-[#d9a45b] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{pdfLabel}</span>
            <span className="sm:hidden">PDF</span>
          </button>
        </div>
      </div>

      {/* Book pages */}
      <div
        ref={stageRef}
        style={{ touchAction: 'pan-x pan-y' }}
        className="relative flex flex-1 overflow-auto p-3 sm:p-10"
      >
        <button
          type="button"
          onClick={goPrev}
          disabled={index === 0}
          aria-label="Previous page"
          className="sf-panel fixed left-2 sm:left-4 top-1/2 z-20 flex h-9 w-9 sm:h-11 sm:w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[#14171f]/90 text-white hover:border-[#d9a45b] disabled:opacity-25 transition-colors"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className={`m-auto flex shrink-0 items-center justify-center ${rightPage ? 'gap-0.5' : ''}`}>
          {leftPage && <RenderedPage page={leftPage} book={book} width={pageWidth} />}
          {rightPage && <RenderedPage page={rightPage} book={book} width={pageWidth} />}
        </div>

        <button
          type="button"
          onClick={goNext}
          disabled={index + step >= book.pages.length && !(spread && index === 0 && book.pages.length > 1)}
          aria-label="Next page"
          className="sf-panel fixed right-2 sm:right-4 top-1/2 z-20 flex h-9 w-9 sm:h-11 sm:w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[#14171f]/90 text-white hover:border-[#d9a45b] disabled:opacity-25 transition-colors"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
