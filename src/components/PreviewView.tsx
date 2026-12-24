import { useEffect, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, FileText, Printer } from 'lucide-react';
import type { BookDocument, BookPage } from '../core/model';
import { LayerContent } from './LayerContent';

interface PreviewViewProps {
  book: BookDocument;
  initialPageIndex: number;
  onPrint: () => void;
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
        aspectRatio: `${book.pageSize.width} / ${book.pageSize.height}`,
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
              opacity: layer.opacity ?? 1,
              filter: layer.blur ? `blur(${layer.blur}px)` : undefined,
              mixBlendMode: layer.blend || 'normal',
              transform: layer.rotate ? `rotate(${layer.rotate}deg)` : undefined,
            }}
            className="absolute overflow-hidden"
          >
            <LayerContent layer={layer} scale={scale} />
          </div>
        ),
      )}
    </div>
  );
}

export function PreviewView({ book, initialPageIndex, onPrint, onBackToStudio }: PreviewViewProps) {
  const [index, setIndex] = useState(initialPageIndex);
  const [spread, setSpread] = useState(true);

  const step = spread && index > 0 ? 2 : 1;
  const maxIndex = Math.max(0, book.pages.length - 1);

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

  const leftPage = book.pages[index];
  const rightPage = spread && index > 0 ? book.pages[index + 1] : undefined;
  const pageWidth = spread && rightPage ? 420 : 520;

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[#1a1d26] text-[#f2f0ec]">
      {/* Reader toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#14171f] px-4 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <span className="truncate text-sm font-medium">{book.title}</span>
          <span className="hidden sm:inline text-xs font-mono tabular-nums text-neutral-400">
            {rightPage ? `Pages ${index + 1}–${index + 2}` : `Page ${index + 1}`} of{' '}
            {book.pages.length}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
            onClick={onPrint}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 px-3 text-xs font-medium hover:border-[#d9a45b] hover:text-[#d9a45b] transition-colors whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Book pages */}
      <div className="relative flex flex-1 items-center justify-center overflow-auto p-6 sm:p-10">
        <button
          type="button"
          onClick={goPrev}
          disabled={index === 0}
          aria-label="Previous page"
          className="fixed left-4 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[#14171f]/90 text-white hover:border-[#d9a45b] disabled:opacity-25 transition-colors"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className={`flex items-center justify-center ${rightPage ? 'gap-0.5' : ''}`}>
          {leftPage && <RenderedPage page={leftPage} book={book} width={pageWidth} />}
          {rightPage && <RenderedPage page={rightPage} book={book} width={pageWidth} />}
        </div>

        <button
          type="button"
          onClick={goNext}
          disabled={index + step >= book.pages.length && !(spread && index === 0 && book.pages.length > 1)}
          aria-label="Next page"
          className="fixed right-4 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[#14171f]/90 text-white hover:border-[#d9a45b] disabled:opacity-25 transition-colors"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
