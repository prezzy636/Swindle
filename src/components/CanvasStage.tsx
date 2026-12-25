import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Grid3X3,
  LayoutGrid,
  LocateFixed,
  Lock,
  Magnet,
  Maximize2,
  Minus,
  Monitor,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  RotateCw,
  Search,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import {
  buildDrawingLayerBounds,
  computeSmartGuides,
  isCornerHandle,
  isLayerOutOfView,
  moveLayer,
  resizeLayerWithContent,
  scaleLayerFromCenter,
  snapToGrid,
  type ResizeHandle,
} from '../core/geometry';
import type { BookDocument, BookPage, Layer, UploadedFont } from '../core/model';
import {
  computeFitPageWidth,
  computePinchZoom,
  computeReadingPageWidth,
  MAX_ZOOM,
  MIN_ZOOM,
  shouldPanInsteadOfDrag,
  type LayoutPreference,
  type LayoutProfile,
} from '../core/viewport';
import {
  buildLayerTransform,
  buildLayerVisualStyle,
  computeThumbnailDimensions,
} from '../core/renderStyle';
import { LayerContent, type TextSelectionRange } from './LayerContent';
import { TextEditorBar } from './TextEditorBar';

interface BrushSettings {
  color: string;
  width: number;
}

interface CanvasStageProps {
  book: BookDocument;
  pageIndex: number;
  selectedId: string | null;
  zoom: number;
  showGuides: boolean;
  gridSnap: boolean;
  drawMode: boolean;
  brush: BrushSettings;
  showStrip: boolean;
  layoutPreference: LayoutPreference;
  layoutProfile: LayoutProfile;
  editingTextId: string | null;
  focusTextEditing?: boolean;
  uploadedFonts: UploadedFont[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onTriggerFontUpload: () => void;
  onLayoutPreferenceChange: (pref: LayoutPreference) => void;
  onEditingTextIdChange: (id: string | null) => void;
  onZoomChange: (zoom: number) => void;
  onToggleGuides: () => void;
  onToggleGridSnap: () => void;
  onToggleStrip: () => void;
  onExitDrawMode: () => void;
  onBrushChange: (brush: BrushSettings) => void;
  onSelectLayer: (id: string | null) => void;
  onSelectPage: (index: number) => void;
  onAddPage: () => void;
  onDeletePage: (index: number) => void;
  onSavePage: (index: number) => void;
  onInspectPage: (index: number) => void;
  onDuplicateLayer?: (id: string) => void;
  onDeleteLayer?: (id: string) => void;
  onInspectLayer?: (id: string) => void;
  onTextOverflow: (layerId: string, text: string, visibleFraction: number) => void;
  onBeginInteraction: () => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>, recordUndo?: boolean) => void;
  onCommitDrawing: (layerData: { x: number; y: number; w: number; h: number; path: string }) => void;
  onSnapSelectedToPage: () => void;
}

const HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

// Outer hit-area positioning (28x28px touch target wrapping crisp 12x12px visual handle)
const HANDLE_STYLES: Record<ResizeHandle, string> = {
  nw: '-left-3.5 -top-3.5 cursor-nwse-resize',
  n: 'left-1/2 -top-3.5 -translate-x-1/2 cursor-ns-resize',
  ne: '-right-3.5 -top-3.5 cursor-nesw-resize',
  e: '-right-3.5 top-1/2 -translate-y-1/2 cursor-ew-resize',
  se: '-right-3.5 -bottom-3.5 cursor-nwse-resize',
  s: 'left-1/2 -bottom-3.5 -translate-x-1/2 cursor-ns-resize',
  sw: '-left-3.5 -bottom-3.5 cursor-nesw-resize',
  w: '-left-3.5 top-1/2 -translate-y-1/2 cursor-ew-resize',
};

type InteractionState =
  | {
      kind: 'move';
      id: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      w: number;
      h: number;
      rect: DOMRect;
    }
  | {
      kind: 'resize';
      id: string;
      layerType: Layer['type'];
      handle: ResizeHandle;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      origFontSize?: number;
      rect: DOMRect;
    }
  | {
      kind: 'rotate';
      id: string;
      layer: Layer;
      cx: number;
      cy: number;
      startAngle: number;
      origRotate: number;
    };

function buildOverlayRotateTransform(layer: Layer, rotateOverride?: number): string {
  const rotate = rotateOverride !== undefined ? rotateOverride : layer.rotate ?? 0;
  return rotate ? `rotate(${rotate}deg)` : '';
}

export function CanvasStage({
  book,
  pageIndex,
  selectedId,
  zoom,
  showGuides,
  gridSnap,
  drawMode,
  brush,
  showStrip,
  layoutPreference,
  layoutProfile,
  editingTextId,
  focusTextEditing = false,
  uploadedFonts,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onTriggerFontUpload,
  onLayoutPreferenceChange,
  onEditingTextIdChange,
  onZoomChange,
  onToggleGuides,
  onToggleGridSnap,
  onToggleStrip,
  onExitDrawMode,
  onBrushChange,
  onSelectLayer,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onSavePage,
  onInspectPage,
  onDuplicateLayer,
  onDeleteLayer,
  onInspectLayer,
  onTextOverflow,
  onBeginInteraction,
  onUpdateLayer,
  onCommitDrawing,
  onSnapSelectedToPage,
}: CanvasStageProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<HTMLDivElement | null>(null);
  const pendingPatchRef = useRef<{ id: string; patch: Partial<Layer> } | null>(null);
  const rafRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const guidesRef = useRef({ v: false, h: false });
  const zoomRef = useRef(zoom);
  const onZoomChangeRef = useRef(onZoomChange);
  const onBeginInteractionRef = useRef(onBeginInteraction);
  const onUpdateLayerRef = useRef(onUpdateLayer);
  const drawModeRef = useRef(drawMode);
  const editingTextIdRef = useRef(editingTextId);
  const canvasWidthRef = useRef(560);
  const activeSelectedLayerRef = useRef<Layer | null>(null);
  const pinchHudRef = useRef<HTMLDivElement | null>(null);

  type PinchGesture =
    | { mode: 'canvas'; startDist: number; startZoom: number }
    | {
        mode: 'layer';
        startDist: number;
        layer: Layer;
        startTextScale: number;
        pendingPatch: Partial<Layer> | null;
        changed: boolean;
      };

  const pinchRef = useRef<PinchGesture | null>(null);
  const pinchRafRef = useRef<number | null>(null);
  const pendingZoomRef = useRef<number | null>(null);
  const pendingPinchDistRef = useRef<number | null>(null);
  const pinchCooldownUntilRef = useRef<number>(0);
  const multiTouchActiveRef = useRef<boolean>(false);
  const preTouchSelectedIdRef = useRef<string | null>(null);
  const lastSelectionAtRef = useRef<number>(0);
  const zoomModeRef = useRef<boolean>(false);
  const onSelectLayerRef = useRef(onSelectLayer);
  const onEditingTextIdChangeRef = useRef(onEditingTextIdChange);
  const pendingEditTapTimerRef = useRef<number | null>(null);
  const tapTrackerRef = useRef<{ id: string; count: number; lastTime: number } | null>(null);
  const layerPointerDownRef = useRef<{
    id: string;
    x: number;
    y: number;
    pointerType: string;
    moved: boolean;
    wasPanPassThrough: boolean;
  } | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const [canvasWidth, setCanvasWidth] = useState(560);
  const [interaction, setInteraction] = useState<InteractionState | null>(null);
  const [pinchActiveLabel, setPinchActiveLabel] = useState<string | null>(null);
  const [zoomMode, setZoomMode] = useState(false);
  const [layerMenuId, setLayerMenuId] = useState<string | null>(null);
  const [guides, setGuides] = useState({ v: false, h: false });
  const [drawPoints, setDrawPoints] = useState<Array<[number, number]>>([]);
  const [textSelection, setTextSelection] = useState<TextSelectionRange>({ start: 0, end: 0 });
  const [thumbMenuIndex, setThumbMenuIndex] = useState<number | null>(null);
  const lastThumbTapRef = useRef<{ idx: number; time: number } | null>(null);
  const overflowNotifiedLenRef = useRef<Record<string, number>>({});
  const lastRestingWidthRef = useRef<number>(340);

  const page: BookPage = book.pages[pageIndex] || book.pages[0];
  const aspect = (book.pageSize.width || 8.5) / (book.pageSize.height || 11);
  const editingLayer =
    editingTextId
      ? page.layers.find((l) => l.id === editingTextId && l.type === 'text') || null
      : null;
  const activeSelectedLayer =
    selectedId
      ? page.layers.find((l) => l.id === selectedId && l.visible !== false && !l.locked) || null
      : null;
  const menuLayer = layerMenuId
    ? page.layers.find((l) => l.id === layerMenuId) || null
    : null;

  zoomRef.current = zoom;
  zoomModeRef.current = zoomMode;
  onZoomChangeRef.current = onZoomChange;
  onSelectLayerRef.current = onSelectLayer;
  onEditingTextIdChangeRef.current = onEditingTextIdChange;
  onBeginInteractionRef.current = onBeginInteraction;
  onUpdateLayerRef.current = onUpdateLayer;
  drawModeRef.current = drawMode;
  editingTextIdRef.current = editingTextId;
  canvasWidthRef.current = canvasWidth;
  activeSelectedLayerRef.current = activeSelectedLayer;

  useEffect(() => {
    setLayerMenuId(null);
  }, [pageIndex]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (pendingEditTapTimerRef.current !== null) {
        window.clearTimeout(pendingEditTapTimerRef.current);
        pendingEditTapTimerRef.current = null;
      }
      if (pinchRafRef.current !== null) {
        window.cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
    };
  }, []);

  // Two-finger pinch gesture:
  // - When an unlocked layer is selected → proportionally scale that layer from its center (text, image, SVG, shapes, 3D solids, panels, drawings).
  // - When no layer is selected (or locked) → zoom the canvas view (35%-250%).
  // - Ctrl/Meta + wheel always zooms the canvas on desktop trackpads.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const getLayerEl = (id: string) =>
      canvasRef.current?.querySelector(`[data-layer-id="${id}"]`) as HTMLElement | null;
    const getOverlayEl = () =>
      canvasRef.current?.querySelector('[data-selection-overlay]') as HTMLElement | null;

    const applyLayerFrame = (gesture: Extract<PinchGesture, { mode: 'layer' }>, currentDist: number) => {
      const next = scaleLayerFromCenter({
        orig: {
          x: gesture.layer.x,
          y: gesture.layer.y,
          w: gesture.layer.w,
          h: gesture.layer.h,
        },
        initialDistance: gesture.startDist,
        currentDistance: currentDist,
        layerType: gesture.layer.type,
        origFontSize: gesture.layer.type === 'text' ? gesture.layer.fontSize ?? 24 : undefined,
        minSize: 3,
        maxScale: 5,
      });

      const layerEl = getLayerEl(gesture.layer.id);
      if (layerEl) {
        layerEl.style.left = `${next.x}%`;
        layerEl.style.top = `${next.y}%`;
        layerEl.style.width = `${next.w}%`;
        layerEl.style.height = `${next.h}%`;
        if (next.fontSize !== undefined) {
          const textInner = layerEl.querySelector('[data-layer-text]') as HTMLElement | null;
          if (textInner) {
            textInner.style.fontSize = `${Math.max(2, next.fontSize * gesture.startTextScale)}px`;
          }
        }
      }
      const overlayEl = getOverlayEl();
      if (overlayEl) {
        overlayEl.style.left = `${next.x}%`;
        overlayEl.style.top = `${next.y}%`;
        overlayEl.style.width = `${next.w}%`;
        overlayEl.style.height = `${next.h}%`;
      }

      const patch: Partial<Layer> = { x: next.x, y: next.y, w: next.w, h: next.h };
      if (next.fontSize !== undefined) patch.fontSize = next.fontSize;
      gesture.pendingPatch = patch;
      gesture.changed =
        Math.abs(next.x - gesture.layer.x) > 0.05 ||
        Math.abs(next.y - gesture.layer.y) > 0.05 ||
        Math.abs(next.w - gesture.layer.w) > 0.05 ||
        Math.abs(next.h - gesture.layer.h) > 0.05 ||
        (next.fontSize !== undefined &&
          Math.abs(next.fontSize - (gesture.layer.fontSize ?? 24)) >= 0.2);

      const label =
        next.fontSize !== undefined
          ? `Scale ${next.scale.toFixed(2)}× · ${Math.round(next.w)}% × ${Math.round(next.h)}% · ${Math.round(next.fontSize)}px`
          : `Scale ${next.scale.toFixed(2)}× · ${Math.round(next.w)}% × ${Math.round(next.h)}%`;
      if (pinchHudRef.current) {
        pinchHudRef.current.textContent = label;
      }
    };

    const flushPinch = () => {
      pinchRafRef.current = null;
      const active = pinchRef.current;
      if (active?.mode === 'layer' && pendingPinchDistRef.current !== null) {
        const dist = pendingPinchDistRef.current;
        pendingPinchDistRef.current = null;
        applyLayerFrame(active, dist);
        return;
      }
      if (pendingZoomRef.current !== null) {
        const target = pendingZoomRef.current;
        pendingZoomRef.current = null;
        if (target !== zoomRef.current) {
          zoomRef.current = target;
          onZoomChangeRef.current(target);
        }
      }
    };

    const scheduleZoom = (nextZoom: number) => {
      pendingZoomRef.current = nextZoom;
      if (pinchRafRef.current === null) {
        pinchRafRef.current = window.requestAnimationFrame(flushPinch);
      }
    };

    const getTouchDist = (touches: TouchList) => {
      const t0 = touches[0];
      const t1 = touches[1];
      return Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        // Block native browser/WebView pinch-zoom immediately before compositor commits
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();

        multiTouchActiveRef.current = true;
        pinchCooldownUntilRef.current = Date.now() + 500;
        tapTrackerRef.current = null;
        layerPointerDownRef.current = null;

        // Cancel any single-finger drag, resize, pending edit tap, or long-press trigger immediately
        if (longPressTimerRef.current !== null) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        if (pendingEditTapTimerRef.current !== null) {
          window.clearTimeout(pendingEditTapTimerRef.current);
          pendingEditTapTimerRef.current = null;
        }
        pendingPatchRef.current = null;
        setInteraction(null);
        setDrawPoints([]);

        if (e.touches.length !== 2) return;
        const startDist = getTouchDist(e.touches);
        if (startDist <= 0) return;

        // If finger 1 landed on a layer < 280ms before finger 2, treat the whole gesture
        // as an intentional CANVAS ZOOM rather than grabbing that layer under finger 1.
        const wasJustSelectedByFinger1 = Date.now() - lastSelectionAtRef.current < 280;
        if (wasJustSelectedByFinger1 && preTouchSelectedIdRef.current === null) {
          activeSelectedLayerRef.current = null;
          onSelectLayerRef.current(null);
          onEditingTextIdChangeRef.current(null);
        }

        const targetLayer =
          zoomModeRef.current || wasJustSelectedByFinger1
            ? null
            : activeSelectedLayerRef.current;

        if (
          targetLayer &&
          !drawModeRef.current &&
          !editingTextIdRef.current &&
          !targetLayer.locked &&
          targetLayer.visible !== false
        ) {
          const startTextScale = (canvasWidthRef.current * (zoomRef.current / 100)) / 620;
          pinchRef.current = {
            mode: 'layer',
            startDist,
            layer: targetLayer,
            startTextScale,
            pendingPatch: null,
            changed: false,
          };
          setPinchActiveLabel(
            targetLayer.type === 'text'
              ? `Scale 1.00× · ${Math.round(targetLayer.w)}% × ${Math.round(targetLayer.h)}% · ${Math.round(targetLayer.fontSize ?? 24)}px`
              : `Scale 1.00× · ${Math.round(targetLayer.w)}% × ${Math.round(targetLayer.h)}%`,
          );
        } else {
          pinchRef.current = { mode: 'canvas', startDist, startZoom: zoomRef.current };
          setPinchActiveLabel(null);
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const active = pinchRef.current;
      if (e.touches.length >= 2) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      }
      if (e.touches.length === 2 && active) {
        const currentDist = getTouchDist(e.touches);
        if (active.mode === 'layer') {
          pendingPinchDistRef.current = currentDist;
          if (pinchRafRef.current === null) {
            pinchRafRef.current = window.requestAnimationFrame(flushPinch);
          }
        } else {
          const nextZoom = computePinchZoom(active.startZoom, active.startDist, currentDist);
          scheduleZoom(nextZoom);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        if (pinchRafRef.current !== null) {
          window.cancelAnimationFrame(pinchRafRef.current);
          flushPinch();
        }
        const active = pinchRef.current;
        if (active) {
          pinchCooldownUntilRef.current = Date.now() + 500;
        }
        pinchRef.current = null;
        pendingPinchDistRef.current = null;
        setPinchActiveLabel(null);
        if (active?.mode === 'layer' && active.changed && active.pendingPatch) {
          onBeginInteractionRef.current();
          onUpdateLayerRef.current(active.layer.id, active.pendingPatch, false);
        }
      }
      if (e.touches.length === 0) {
        multiTouchActiveRef.current = false;
      }
    };

    const onGestureBlock = (e: Event) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0025);
      let nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoomRef.current * factor)));
      if (nextZoom === zoomRef.current && Math.abs(e.deltaY) >= 2) {
        nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRef.current + (e.deltaY < 0 ? 1 : -1)));
      }
      scheduleZoom(nextZoom);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('gesturestart', onGestureBlock, { passive: false });
    el.addEventListener('gesturechange', onGestureBlock, { passive: false });
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('gesturestart', onGestureBlock);
      el.removeEventListener('gesturechange', onGestureBlock);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  // Measure available stage area and compute crisp fit width.
  // While editing text or when the soft keyboard is open, lock page scale to a generous
  // width-based reading size so the page NEVER shrinks microscopic in portrait or landscape.
  useEffect(() => {
    const updateSize = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const lockReadingScale =
        Boolean(editingTextId) || layoutProfile.isKeyboardOpen || focusTextEditing;
      if (lockReadingScale) {
        setCanvasWidth(computeReadingPageWidth(rect.width, lastRestingWidthRef.current, 6));
        return;
      }
      const fitW = computeFitPageWidth(
        rect.width,
        rect.height,
        aspect,
        layoutProfile.canvasPaddingX,
        layoutProfile.canvasPaddingY,
      );
      lastRestingWidthRef.current = fitW;
      setCanvasWidth(fitW);
    };
    updateSize();
    const obs = new ResizeObserver(updateSize);
    if (wrapRef.current) obs.observe(wrapRef.current);
    return () => obs.disconnect();
  }, [
    aspect,
    layoutProfile.canvasPaddingX,
    layoutProfile.canvasPaddingY,
    layoutProfile.isKeyboardOpen,
    layoutProfile.isCompactLandscape,
    editingTextId,
    focusTextEditing,
  ]);

  // Clear docked text editing when switching selection or page
  useEffect(() => {
    if (editingTextId && editingTextId !== selectedId) {
      onEditingTextIdChange(null);
    }
  }, [selectedId, editingTextId, pageIndex, onEditingTextIdChange]);

  // Scroll the active text layer cleanly inside the drafting desk without yanking window/chrome
  useEffect(() => {
    if (!editingTextId) return;
    const scrollToActive = () => {
      const wrap = wrapRef.current;
      const el = canvasRef.current?.querySelector(`[data-layer-id="${editingTextId}"]`);
      if (!wrap || !(el instanceof HTMLElement)) return;
      const wr = wrap.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      const targetTop = wrap.scrollTop + (er.top - wr.top) - Math.max(8, (wr.height - Math.min(er.height, wr.height)) * 0.25);
      wrap.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    };
    const raf = window.requestAnimationFrame(scrollToActive);
    const timer = window.setTimeout(scrollToActive, 180);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [editingTextId, layoutProfile.isKeyboardOpen, layoutProfile.isCompactLandscape, canvasWidth]);

  // Track active pointer drag / resize / rotate with direct rAF DOM writes (zero lag even with large uploaded images)
  useEffect(() => {
    if (!interaction) return;
    // Fast-tap guard: if pointerup already fired before React mounted this effect, abort immediately!
    if (activePointerIdRef.current === null || zoomModeRef.current) {
      pendingPatchRef.current = null;
      setInteraction(null);
      return;
    }

    const currentTextScale = (canvasWidth * (zoom / 100)) / 620;
    const setHudText = (label: string) => {
      if (hudRef.current) {
        hudRef.current.textContent = label;
      }
    };
    const updateGuides = (v: boolean, h: boolean) => {
      if (guidesRef.current.v !== v || guidesRef.current.h !== h) {
        guidesRef.current = { v, h };
        setGuides({ v, h });
      }
    };

    const getLayerEl = (id: string) =>
      canvasRef.current?.querySelector(`[data-layer-id="${id}"]`) as HTMLElement | null;
    const getOverlayEl = () =>
      canvasRef.current?.querySelector('[data-selection-overlay]') as HTMLElement | null;

    let latestEvent: PointerEvent | null = null;
    let historyRecorded = false;
    const ensureHistoryRecorded = () => {
      if (!historyRecorded) {
        historyRecorded = true;
        onBeginInteraction();
      }
    };

    const applyFrame = () => {
      rafRef.current = null;
      if (zoomModeRef.current || activePointerIdRef.current === null) return;
      const e = latestEvent;
      if (!e) return;
      const el = getLayerEl(interaction.id);
      const overlayEl = getOverlayEl();

      if (interaction.kind === 'move') {
        const dx = ((e.clientX - interaction.startX) / interaction.rect.width) * 100;
        const dy = ((e.clientY - interaction.startY) / interaction.rect.height) * 100;
        let next = moveLayer(
          { x: interaction.origX, y: interaction.origY, w: interaction.w, h: interaction.h },
          { dx, dy },
          100,
        );
        if (gridSnap) {
          next = { ...next, x: snapToGrid(next.x), y: snapToGrid(next.y) };
          updateGuides(false, false);
        } else {
          const smart = computeSmartGuides(next, 1.5);
          next = { ...next, x: smart.snappedX, y: smart.snappedY };
          updateGuides(smart.verticalCenter, smart.horizontalCenter);
        }
        if (el) {
          el.style.left = `${next.x}%`;
          el.style.top = `${next.y}%`;
        }
        if (overlayEl) {
          overlayEl.style.left = `${next.x}%`;
          overlayEl.style.top = `${next.y}%`;
        }
        if (Math.abs(next.x - interaction.origX) > 0.05 || Math.abs(next.y - interaction.origY) > 0.05) {
          ensureHistoryRecorded();
          pendingPatchRef.current = { id: interaction.id, patch: { x: next.x, y: next.y } };
        }
        setHudText(`X ${next.x.toFixed(0)}% · Y ${next.y.toFixed(0)}%`);
      } else if (interaction.kind === 'resize') {
        const dx = ((e.clientX - interaction.startX) / interaction.rect.width) * 100;
        const dy = ((e.clientY - interaction.startY) / interaction.rect.height) * 100;
        const next = resizeLayerWithContent({
          orig: {
            x: interaction.origX,
            y: interaction.origY,
            w: interaction.origW,
            h: interaction.origH,
          },
          handle: interaction.handle,
          delta: { dx, dy },
          layerType: interaction.layerType,
          origFontSize: interaction.origFontSize,
          lockAspect:
            isCornerHandle(interaction.handle) && !e.shiftKey
              ? interaction.layerType === 'image' || interaction.layerType === 'text'
              : false,
          minSize: 3,
        });
        if (el) {
          el.style.left = `${next.x}%`;
          el.style.top = `${next.y}%`;
          el.style.width = `${next.w}%`;
          el.style.height = `${next.h}%`;
          if (next.fontSize !== undefined) {
            const textInner = el.querySelector('[data-layer-text]') as HTMLElement | null;
            if (textInner) {
              textInner.style.fontSize = `${Math.max(2, next.fontSize * currentTextScale)}px`;
            }
          }
        }
        if (overlayEl) {
          overlayEl.style.left = `${next.x}%`;
          overlayEl.style.top = `${next.y}%`;
          overlayEl.style.width = `${next.w}%`;
          overlayEl.style.height = `${next.h}%`;
        }
        const changed =
          Math.abs(next.x - interaction.origX) > 0.05 ||
          Math.abs(next.y - interaction.origY) > 0.05 ||
          Math.abs(next.w - interaction.origW) > 0.05 ||
          Math.abs(next.h - interaction.origH) > 0.05;
        if (changed) {
          ensureHistoryRecorded();
          const patch: Partial<Layer> = { x: next.x, y: next.y, w: next.w, h: next.h };
          if (next.fontSize !== undefined) patch.fontSize = next.fontSize;
          pendingPatchRef.current = { id: interaction.id, patch };
        }
        setHudText(
          next.fontSize !== undefined
            ? `${Math.round(next.w)}% × ${Math.round(next.h)}% · ${Math.round(next.fontSize)}px`
            : `${Math.round(next.w)}% × ${Math.round(next.h)}%`,
        );
      } else if (interaction.kind === 'rotate') {
        const currentAngle = Math.atan2(e.clientY - interaction.cy, e.clientX - interaction.cx);
        const deg = Math.round(
          interaction.origRotate + ((currentAngle - interaction.startAngle) * 180) / Math.PI,
        );
        if (el) {
          const nextTransform = buildLayerTransform(interaction.layer, deg);
          el.style.transform = nextTransform || '';
        }
        if (overlayEl) {
          overlayEl.style.transform = buildOverlayRotateTransform(interaction.layer, deg) || '';
        }
        if (Math.abs(deg - interaction.origRotate) >= 1) {
          ensureHistoryRecorded();
          pendingPatchRef.current = { id: interaction.id, patch: { rotate: deg } };
        }
        setHudText(`${deg}°`);
      }
    };

    const handleMove = (e: PointerEvent) => {
      if (
        longPressTimerRef.current !== null &&
        interaction.kind === 'move' &&
        Math.hypot(e.clientX - interaction.startX, e.clientY - interaction.startY) > 8
      ) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      latestEvent = e;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(applyFrame);
      }
    };

    const handleUp = () => {
      activePointerIdRef.current = null;
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        applyFrame();
      }
      const pending = pendingPatchRef.current;
      pendingPatchRef.current = null;
      if (pending) {
        onUpdateLayer(pending.id, pending.patch, false);
      }
      updateGuides(false, false);
      setInteraction(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [interaction, gridSnap, onUpdateLayer, canvasWidth, zoom]);

  const toCanvasPercent = (clientX: number, clientY: number): [number, number] | null => {
    if (!canvasRef.current) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    return [
      Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    ];
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawMode) {
      e.preventDefault();
      e.stopPropagation();
      const pt = toCanvasPercent(e.clientX, e.clientY);
      if (pt) {
        setDrawPoints([pt]);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (e.target === e.currentTarget) {
      onSelectLayer(null);
      onEditingTextIdChange(null);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || drawPoints.length === 0) return;
    const pt = toCanvasPercent(e.clientX, e.clientY);
    if (pt) {
      setDrawPoints((prev) => [...prev, pt]);
    }
  };

  const handleStagePointerUp = () => {
    if (!drawMode || drawPoints.length === 0) return;
    if (drawPoints.length > 1) {
      onCommitDrawing(buildDrawingLayerBounds(drawPoints));
    }
    setDrawPoints([]);
  };

  const openLayerMenu = (id: string) => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (pendingEditTapTimerRef.current !== null) {
      window.clearTimeout(pendingEditTapTimerRef.current);
      pendingEditTapTimerRef.current = null;
    }
    tapTrackerRef.current = null;
    pendingPatchRef.current = null;
    setInteraction(null);
    onEditingTextIdChange(null);
    onSelectLayer(id);
    setLayerMenuId(id);
    try {
      navigator.vibrate?.(16);
    } catch {
      // ignore if unsupported
    }
  };

  const handleLayerPointerDown = (e: React.PointerEvent<HTMLDivElement>, layer: Layer) => {
    if (zoomMode || drawMode || editingTextId === layer.id || pinchRef.current) return;
    if (multiTouchActiveRef.current || Date.now() < pinchCooldownUntilRef.current) return;

    const panInstead = shouldPanInsteadOfDrag({
      zoomMode,
      zoom,
      isAlreadySelected: selectedId === layer.id,
      pointerType: e.pointerType,
    });

    layerPointerDownRef.current = {
      id: layer.id,
      x: e.clientX,
      y: e.clientY,
      pointerType: e.pointerType,
      moved: false,
      wasPanPassThrough: panInstead,
    };

    // Smart gesture intent: while zoomed in on touch, touching an UNSELECTED layer lets
    // native scrolling pan the canvas smoothly instead of accidentally dragging it off-page!
    if (panInstead) {
      return;
    }

    e.stopPropagation();
    setLayerMenuId(null);

    const wasAlreadySelected = selectedId === layer.id;
    preTouchSelectedIdRef.current = selectedId;
    if (!wasAlreadySelected) {
      lastSelectionAtRef.current = Date.now();
    }
    onSelectLayer(layer.id);
    // Keep ref synced only when not in Zoom/Pan mode
    activeSelectedLayerRef.current = layer.visible !== false && !layer.locked ? layer : null;
    if (layer.locked || !canvasRef.current) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore on synthetic events
    }
    pendingPatchRef.current = null;

    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    // Only allow long-press-to-edit on an ALREADY selected text layer (never during pinch/pan!)
    if (layer.type === 'text' && wasAlreadySelected && e.pointerType === 'touch') {
      longPressTimerRef.current = window.setTimeout(() => {
        if (multiTouchActiveRef.current || pinchRef.current || zoomModeRef.current) return;
        longPressTimerRef.current = null;
        pendingPatchRef.current = null;
        setInteraction(null);
        try {
          navigator.vibrate?.(18);
        } catch {
          // ignore if unsupported
        }
        onEditingTextIdChange(layer.id);
      }, 520);
    }

    activePointerIdRef.current = e.pointerId;
    setInteraction({
      kind: 'move',
      id: layer.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: layer.x,
      origY: layer.y,
      w: layer.w,
      h: layer.h,
      rect: canvasRef.current.getBoundingClientRect(),
    });
  };

  const handleLayerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const down = layerPointerDownRef.current;
    if (!down) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) {
      down.moved = true;
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
  };

  const handleLayerPointerUp = (e: React.PointerEvent<HTMLDivElement>, layer: Layer) => {
    const down = layerPointerDownRef.current;
    layerPointerDownRef.current = null;
    activePointerIdRef.current = null;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!down || !down.moved) {
      pendingPatchRef.current = null;
      setInteraction(null);
    }
    if (!down || down.id !== layer.id) return;
    if (zoomMode || drawMode || editingTextId === layer.id) return;
    if (multiTouchActiveRef.current || pinchRef.current || Date.now() < pinchCooldownUntilRef.current) {
      return;
    }
    // If finger moved > 10px, it was a deliberate pan or drag — NEVER trigger select/edit/menu!
    if (down.moved || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) {
      return;
    }

    e.stopPropagation();
    const now = Date.now();
    const prev = tapTrackerRef.current;
    const nextCount = prev && prev.id === layer.id && now - prev.lastTime < 520 ? prev.count + 1 : 1;
    tapTrackerRef.current = { id: layer.id, count: nextCount, lastTime: now };

    if (nextCount >= 3) {
      openLayerMenu(layer.id);
      return;
    }

    // Select cleanly on single tap
    if (selectedId !== layer.id) {
      onSelectLayer(layer.id);
      lastSelectionAtRef.current = now;
    }

    // Double-tap text layer (wait 220ms briefly so a 3rd tap opens the Layer Actions popup instead)
    if (nextCount === 2 && layer.type === 'text' && !layer.locked) {
      if (pendingEditTapTimerRef.current !== null) {
        window.clearTimeout(pendingEditTapTimerRef.current);
      }
      pendingEditTapTimerRef.current = window.setTimeout(() => {
        pendingEditTapTimerRef.current = null;
        if (multiTouchActiveRef.current || pinchRef.current || zoomModeRef.current) return;
        onEditingTextIdChangeRef.current(layer.id);
      }, 220);
    }
  };

  const startLayerResize = (
    e: React.PointerEvent<HTMLDivElement>,
    layer: Layer,
    handle: ResizeHandle,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (layer.locked || !canvasRef.current) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore on synthetic events
    }
    pendingPatchRef.current = null;
    activePointerIdRef.current = e.pointerId;
    setInteraction({
      kind: 'resize',
      id: layer.id,
      layerType: layer.type,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origX: layer.x,
      origY: layer.y,
      origW: layer.w,
      origH: layer.h,
      origFontSize: layer.fontSize ?? 24,
      rect: canvasRef.current.getBoundingClientRect(),
    });
  };

  const startLayerRotate = (e: React.PointerEvent<HTMLButtonElement>, layer: Layer) => {
    e.stopPropagation();
    e.preventDefault();
    if (layer.locked || !canvasRef.current) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore on synthetic events
    }
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = rect.left + ((layer.x + layer.w / 2) / 100) * rect.width;
    const cy = rect.top + ((layer.y + layer.h / 2) / 100) * rect.height;
    pendingPatchRef.current = null;
    activePointerIdRef.current = e.pointerId;
    setInteraction({
      kind: 'rotate',
      id: layer.id,
      layer,
      cx,
      cy,
      startAngle: Math.atan2(e.clientY - cy, e.clientX - cx),
      origRotate: layer.rotate ?? 0,
    });
  };

  const renderedWidth = Math.round(canvasWidth * (zoom / 100));
  const textScale = renderedWidth / 620;
  const offPageCount = page.layers.filter(
    (l) => l.visible !== false && !l.locked && isLayerOutOfView(l),
  ).length;
  const stageTouchAction =
    zoomMode
      ? 'pan-x pan-y'
      : drawMode || (activeSelectedLayer && zoom <= 100)
        ? 'none'
        : 'pan-x pan-y';
  const effectiveShowStrip = showStrip && !layoutProfile.isKeyboardOpen && !focusTextEditing;
  const hideCanvasToolbar = focusTextEditing && Boolean(editingLayer);
  const deskPadClass =
    layoutProfile.isKeyboardOpen || focusTextEditing
      ? 'p-1.5'
      : layoutProfile.isCompactLandscape
        ? 'p-2'
        : layoutProfile.isCompactPortrait
          ? 'p-2'
          : 'p-6 sm:p-10';

  const cycleLayoutMode = () => {
    const order: LayoutPreference[] = ['auto', 'portrait', 'landscape'];
    const next = order[(order.indexOf(layoutPreference) + 1) % order.length];
    onLayoutPreferenceChange(next);
  };
  const LayoutIcon = layoutPreference === 'auto' ? Monitor : Smartphone;
  const layoutTitle =
    layoutPreference === 'auto'
      ? 'Layout: Auto (tap to switch)'
      : layoutPreference === 'portrait'
        ? 'Layout: Portrait (tap to switch)'
        : 'Layout: Landscape (tap to switch)';

  return (
    <section className="relative flex min-w-0 flex-1 flex-col bg-[#eae7e1] dark:bg-[#0d0f14] overflow-hidden">
      {/* Compact Canvas Toolbar (hidden during mobile/landscape keyboard text editing to maximize visible book page) */}
      {!hideCanvasToolbar && (
      <div
        className={`flex shrink-0 items-center justify-between gap-0.5 sm:gap-2 border-b border-neutral-200/80 dark:border-white/[0.06] bg-white/70 dark:bg-[#12151d]/80 px-1 sm:px-3 backdrop-blur-sm overflow-x-auto ${
          layoutProfile.chromeCompact ? 'h-9' : 'h-10 sm:h-11'
        }`}
      >
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="flex h-7 w-6 sm:w-7 items-center justify-center rounded text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            className="flex h-7 w-6 sm:w-7 items-center justify-center rounded text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <span className="hidden sm:inline mx-0.5 h-4 w-px bg-neutral-200 dark:bg-white/10" />
          <button
            type="button"
            onClick={() => onZoomChange(100)}
            title="Fit page"
            aria-label="Fit page"
            className="inline-flex h-7 items-center gap-1 rounded px-1 sm:px-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Fit</span>
          </button>
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(MIN_ZOOM, zoom - 15))}
            aria-label="Zoom out"
            className="flex h-7 w-5 sm:w-7 items-center justify-center rounded text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]"
          >
            <Minus className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </button>
          <span className="w-7.5 sm:w-11 text-center font-mono text-[9.5px] sm:text-[11px] tabular-nums text-neutral-600 dark:text-neutral-400">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(MAX_ZOOM, zoom + 15))}
            aria-label="Zoom in"
            className="flex h-7 w-5 sm:w-7 items-center justify-center rounded text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]"
          >
            <Plus className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !zoomMode;
              zoomModeRef.current = next;
              activePointerIdRef.current = null;
              pendingPatchRef.current = null;
              if (next) {
                onEditingTextIdChange(null);
                setLayerMenuId(null);
                setInteraction(null);
              }
              setZoomMode(next);
            }}
            aria-label="Zoom and pan mode"
            aria-pressed={zoomMode}
            title={
              zoomMode
                ? 'Exit Zoom & Pan mode'
                : 'Zoom & Pan mode — drag freely without moving or editing layers'
            }
            className={`flex h-7 w-6 sm:w-auto items-center justify-center gap-1 rounded sm:px-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              zoomMode
                ? 'bg-[#d9a45b] text-[#111318] shadow-sm'
                : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Pan</span>
          </button>
          <span className="hidden sm:inline mx-0.5 h-4 w-px bg-neutral-200 dark:bg-white/10" />
          <button
            type="button"
            onClick={onSnapSelectedToPage}
            aria-label="Snap back to canvas"
            title={
              offPageCount > 0
                ? `Pull ${offPageCount} off-canvas layer${offPageCount === 1 ? '' : 's'} back into view`
                : 'Pull any out-of-view layer back inside the page'
            }
            className={`inline-flex h-7 items-center gap-0.5 sm:gap-1 rounded px-1 sm:px-2 text-xs font-medium transition-colors whitespace-nowrap ${
              offPageCount > 0
                ? 'bg-[#d9a45b] text-[#111318] shadow-sm hover:bg-[#e5b46e]'
                : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
            }`}
          >
            <LocateFixed className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden lg:inline">Snap back</span>
            {offPageCount > 0 && (
              <span className="rounded-full bg-[#111318]/20 px-1 font-mono text-[9px] sm:text-[10px] font-bold tabular-nums leading-4">
                {offPageCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleGuides}
            aria-label="Toggle margin safe guides"
            title="Toggle margin safe guides"
            className={`inline-flex h-7 w-6 sm:w-7 lg:w-auto items-center justify-center gap-1.5 rounded lg:px-2 text-xs font-medium transition-colors whitespace-nowrap ${
              showGuides
                ? 'bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Guides</span>
          </button>
          <button
            type="button"
            onClick={onToggleGridSnap}
            aria-label="Snap layers to grid while dragging"
            title="Snap layers to grid while dragging"
            className={`inline-flex h-7 w-6 sm:w-7 lg:w-auto items-center justify-center gap-1.5 rounded lg:px-2 text-xs font-medium transition-colors whitespace-nowrap ${
              gridSnap
                ? 'bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Snap</span>
          </button>
          <span className="hidden sm:inline mx-0.5 sm:mx-1 h-4 w-px bg-neutral-200 dark:bg-white/10" />
          {/* Mobile compact layout cycle button (keeps all toolbar actions visible inside 360px!) */}
          <button
            type="button"
            onClick={cycleLayoutMode}
            title={layoutTitle}
            aria-label={layoutTitle}
            className="sm:hidden inline-flex h-7 w-6 items-center justify-center rounded border border-neutral-200/80 dark:border-white/10 bg-neutral-100/80 dark:bg-white/[0.04] text-[#9a6b2b] dark:text-[#e5b874]"
          >
            <LayoutIcon className={`h-3.5 w-3.5 ${layoutPreference === 'landscape' ? 'rotate-90' : ''}`} />
          </button>
          {/* Desktop/Tablet Layout Orientation Mode Switcher */}
          <div
            role="group"
            aria-label="Layout orientation"
            className="hidden sm:flex items-center rounded border border-neutral-200/90 dark:border-white/10 bg-neutral-100/80 dark:bg-white/[0.04] p-0.5"
          >
            {(
              [
                { id: 'auto', label: 'Auto', title: 'Automatic responsive layout', icon: Monitor },
                { id: 'portrait', label: 'Port', title: 'Portrait layout', icon: Smartphone },
                { id: 'landscape', label: 'Land', title: 'Landscape layout', icon: Smartphone },
              ] as const
            ).map(({ id, label, title, icon: Icon }) => {
              const active = layoutPreference === id;
              return (
                <button
                  key={id}
                  type="button"
                  title={title}
                  aria-label={title}
                  aria-pressed={active}
                  onClick={() => onLayoutPreferenceChange(id)}
                  className={`inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#232836] text-[#9a6b2b] dark:text-[#e5b874] shadow-sm'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-3 w-3 shrink-0 ${id === 'landscape' ? 'rotate-90' : ''}`}
                  />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          <span className="hidden sm:inline mx-0.5 sm:mx-1 h-4 w-px bg-neutral-200 dark:bg-white/10" />
          <button
            type="button"
            onClick={onAddPage}
            aria-label="Add page"
            className="inline-flex h-7 w-6 sm:w-7 lg:w-auto items-center justify-center gap-1 rounded lg:px-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Page</span>
          </button>
          <button
            type="button"
            onClick={onToggleStrip}
            title="Toggle page strip"
            aria-label={`Toggle page strip (${book.pages.length} pages)`}
            className={`inline-flex h-7 items-center gap-0.5 sm:gap-1 rounded px-1 sm:px-2 text-xs font-medium whitespace-nowrap ${
              effectiveShowStrip
                ? 'bg-neutral-200/80 dark:bg-white/[0.08] text-neutral-900 dark:text-white'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="font-mono text-[10px] sm:text-[11px] tabular-nums">{book.pages.length}</span>
          </button>
        </div>
      </div>
      )}

      {/* Compact formatting-only toolbar while writing directly on the book canvas */}
      {editingLayer && (
        <TextEditorBar
          layer={editingLayer}
          compact={layoutProfile.chromeCompact || layoutProfile.isKeyboardOpen || focusTextEditing}
          selection={textSelection}
          uploadedFonts={uploadedFonts}
          onTriggerFontUpload={onTriggerFontUpload}
          onUpdate={(patch, rec) => onUpdateLayer(editingLayer.id, patch, rec)}
          onDone={() => onEditingTextIdChange(null)}
        />
      )}

      {/* Live Brush Floating Bar (only visible while drawing) */}
      {drawMode && (
        <div className="absolute left-1/2 top-14 z-20 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-neutral-200 dark:border-white/12 bg-white dark:bg-[#1a1d27] px-3 py-2 shadow-lg">
          <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 whitespace-nowrap">
            <PenTool className="h-3.5 w-3.5 text-[#d9a45b]" />
            <span>Draw mode</span>
          </div>
          <input
            type="color"
            value={brush.color}
            onChange={(e) => onBrushChange({ ...brush, color: e.target.value })}
            aria-label="Brush color"
            className="h-6 w-7 cursor-pointer rounded border border-neutral-300 dark:border-white/15 bg-transparent"
          />
          <label className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            <span>Size</span>
            <input
              type="range"
              min={1}
              max={18}
              value={brush.width}
              onChange={(e) => onBrushChange({ ...brush, width: Number(e.target.value) })}
              className="studio-slider w-20"
            />
            <span className="w-5 font-mono tabular-nums text-neutral-800 dark:text-neutral-200">
              {brush.width}
            </span>
          </label>
          <button
            type="button"
            onClick={onExitDrawMode}
            className="inline-flex h-6 items-center gap-1 rounded bg-neutral-100 dark:bg-white/10 px-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-white/20"
          >
            <X className="h-3 w-3" />
            <span>Done</span>
          </button>
        </div>
      )}

      {/* Zoom & Pan Mode Floating Bar (free navigation — zero accidental drags or edits) */}
      {zoomMode && (
        <div
          role="region"
          aria-label="Zoom and pan controls"
          className={`absolute left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#d9a45b]/60 bg-[#14171f]/95 px-2.5 py-1.5 text-xs text-[#f2f0ec] shadow-2xl whitespace-nowrap ${
            layoutProfile.isCompactLandscape ? 'bottom-3' : 'top-12'
          }`}
        >
          <Search className="h-3.5 w-3.5 text-[#d9a45b]" />
          <button
            type="button"
            aria-label="Zoom out canvas"
            onClick={() => onZoomChange(Math.max(MIN_ZOOM, zoom - 25))}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="min-w-[38px] text-center font-mono text-[11px] font-semibold tabular-nums text-[#f2d09a]">
            {zoom}%
          </span>
          <button
            type="button"
            aria-label="Zoom in canvas"
            onClick={() => onZoomChange(Math.min(MAX_ZOOM, zoom + 25))}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onZoomChange(100)}
            className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium hover:bg-white/20"
          >
            Fit
          </button>
          <button
            type="button"
            onClick={() => setZoomMode(false)}
            className="rounded-full bg-[#d9a45b] px-2.5 py-0.5 text-[11px] font-semibold text-[#111318] hover:bg-[#e5b46e]"
          >
            Done
          </button>
        </div>
      )}

      {/* Triple-tap / Triple-click Layer Actions Popup */}
      {menuLayer && (
        <div
          role="menu"
          aria-label={`Actions for ${menuLayer.name}`}
          className="absolute left-1/2 top-14 z-50 w-max max-w-[94vw] -translate-x-1/2 rounded-xl border border-[#d9a45b]/60 bg-white/98 dark:bg-[#181c26]/98 shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between gap-4 border-b border-neutral-200/80 dark:border-white/10 px-3 py-1.5">
            <span className="max-w-[200px] truncate text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">
              {menuLayer.name}
            </span>
            <button
              type="button"
              aria-label="Close layer menu"
              onClick={() => setLayerMenuId(null)}
              className="flex h-5 w-5 items-center justify-center rounded text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-white/10"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-0.5 p-1.5">
            {menuLayer.type === 'text' && !menuLayer.locked && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const targetId = menuLayer.id;
                  setLayerMenuId(null);
                  onSelectLayer(targetId);
                  onEditingTextIdChange(targetId);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
              >
                <Pencil className="h-3.5 w-3.5 text-[#9a6b2b] dark:text-[#e5b874]" />
                <span>Edit</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetId = menuLayer.id;
                setLayerMenuId(null);
                if (onInspectLayer) {
                  onInspectLayer(targetId);
                } else {
                  onSelectLayer(targetId);
                }
              }}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#9a6b2b] dark:text-[#e5b874]" />
              <span>Inspect</span>
            </button>
            {onDuplicateLayer && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const targetId = menuLayer.id;
                  setLayerMenuId(null);
                  onDuplicateLayer(targetId);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
              >
                <Copy className="h-3.5 w-3.5 text-[#9a6b2b] dark:text-[#e5b874]" />
                <span>Duplicate</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetId = menuLayer.id;
                const nextLocked = !menuLayer.locked;
                setLayerMenuId(null);
                onUpdateLayer(targetId, { locked: nextLocked }, true);
              }}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
            >
              {menuLayer.locked ? (
                <Unlock className="h-3.5 w-3.5 text-[#9a6b2b] dark:text-[#e5b874]" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-[#9a6b2b] dark:text-[#e5b874]" />
              )}
              <span>{menuLayer.locked ? 'Unlock' : 'Lock'}</span>
            </button>
            {onDeleteLayer && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const targetId = menuLayer.id;
                  setLayerMenuId(null);
                  onDeleteLayer(targetId);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Drafting Desk */}
      <div
        ref={wrapRef}
        data-testid="canvas-stage-wrapper"
        style={{ touchAction: stageTouchAction, overscrollBehavior: 'contain' }}
        className={`studio-dot-grid relative flex flex-1 overflow-auto ${deskPadClass} ${
          zoomMode ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        onPointerDown={(e) => {
          if (zoomMode && e.pointerType === 'mouse' && wrapRef.current) {
            panDragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: wrapRef.current.scrollLeft,
              scrollTop: wrapRef.current.scrollTop,
            };
            return;
          }
          if (e.target === e.currentTarget && !drawMode) {
            onSelectLayer(null);
            onEditingTextIdChange(null);
            setLayerMenuId(null);
          }
        }}
        onPointerMove={(e) => {
          const pan = panDragRef.current;
          if (pan && wrapRef.current) {
            wrapRef.current.scrollLeft = pan.scrollLeft - (e.clientX - pan.startX);
            wrapRef.current.scrollTop = pan.scrollTop - (e.clientY - pan.startY);
          }
        }}
        onPointerUp={() => {
          panDragRef.current = null;
        }}
        onPointerCancel={() => {
          panDragRef.current = null;
        }}
      >
        <div
          ref={canvasRef}
          data-testid="book-page-canvas"
          aria-label={`Page ${pageIndex + 1}: ${page.name}`}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          style={{
            width: `${renderedWidth}px`,
            aspectRatio: `${book.pageSize.width} / ${book.pageSize.height}`,
            background: page.background || '#fffdf8',
            touchAction: stageTouchAction,
          }}
          className={`m-auto relative shrink-0 shadow-[0_24px_70px_rgba(0,0,0,0.28)] dark:shadow-[0_28px_80px_rgba(0,0,0,0.62)] transition-shadow ${
            drawMode ? 'cursor-crosshair ring-2 ring-[#d9a45b]' : ''
          }`}
        >
          {/* Safe-area margin & center guides */}
          {showGuides && (
            <div className="pointer-events-none absolute inset-[7%] z-10 border border-dashed border-[#8a704c]/40" />
          )}
          {guides.v && (
            <div className="pointer-events-none absolute inset-y-0 left-1/2 z-30 w-px -translate-x-1/2 bg-[#d9a45b]" />
          )}
          {guides.h && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 z-30 h-px -translate-y-1/2 bg-[#d9a45b]" />
          )}

          {/* Layer Stack (clipped at exact page border in true document z-order so canvas matches thumbnails, preview, PDF, and PNG) */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {page.layers.map((layer) => {
            if (layer.visible === false) return null;
            const isInteracting = interaction?.id === layer.id;
            const isEditing = editingTextId === layer.id;
            const isSelected = layer.id === selectedId;
            const allowDirectTouchDrag = !layer.locked && !drawMode && !isEditing && !zoomMode && (zoom <= 100 || isSelected);

            return (
              <div
                key={layer.id}
                role="group"
                aria-label={layer.name}
                data-layer-id={layer.id}
                onPointerDown={(e) => handleLayerPointerDown(e, layer)}
                onPointerMove={handleLayerPointerMove}
                onPointerUp={(e) => handleLayerPointerUp(e, layer)}
                onPointerCancel={() => {
                  activePointerIdRef.current = null;
                  layerPointerDownRef.current = null;
                  pendingPatchRef.current = null;
                  setInteraction(null);
                }}
                onClick={(e) => {
                  if (zoomMode || drawMode || editingTextId === layer.id) return;
                  if (e.detail === 3) {
                    e.stopPropagation();
                    openLayerMenu(layer.id);
                  }
                }}
                onDoubleClick={(e) => {
                  if (
                    zoomMode ||
                    multiTouchActiveRef.current ||
                    Date.now() < pinchCooldownUntilRef.current
                  ) {
                    return;
                  }
                  if (layer.type === 'text' && !layer.locked) {
                    e.stopPropagation();
                    // Defer briefly so a 3rd click/tap opens the Layer Actions popup without shifting the page first
                    if (pendingEditTapTimerRef.current === null) {
                      onSelectLayer(layer.id);
                      pendingEditTapTimerRef.current = window.setTimeout(() => {
                        pendingEditTapTimerRef.current = null;
                        if (multiTouchActiveRef.current || pinchRef.current || zoomModeRef.current) {
                          return;
                        }
                        onBeginInteraction();
                        onEditingTextIdChangeRef.current(layer.id);
                      }, 220);
                    }
                  }
                }}
                style={{
                  left: `${layer.x}%`,
                  top: `${layer.y}%`,
                  width: `${layer.w}%`,
                  height: `${layer.h}%`,
                  ...buildLayerVisualStyle(layer, textScale),
                  touchAction: allowDirectTouchDrag ? 'none' : 'pan-x pan-y',
                  pointerEvents: zoomMode ? 'none' : 'auto',
                  willChange: isInteracting ? 'left, top, width, height, transform' : undefined,
                  zIndex: isEditing ? 35 : undefined,
                }}
                className={`absolute ${
                  zoomMode
                    ? 'cursor-grab'
                    : layer.locked
                      ? 'cursor-default'
                      : isEditing
                        ? 'cursor-text'
                        : isInteracting
                          ? 'cursor-grabbing'
                          : 'cursor-grab'
                } ${
                  zoomMode || isSelected || isEditing
                    ? ''
                    : 'hover:outline hover:outline-1 hover:outline-[#d9a45b]/60'
                }`}
              >
                <LayerContent
                  layer={layer}
                  scale={textScale}
                  interactive={isEditing}
                  isEditingText={isEditing}
                  selectionRange={isEditing ? textSelection : null}
                  onTextChange={(nextText, nextSpans) => {
                    onUpdateLayer(layer.id, { text: nextText, textSpans: nextSpans }, true);
                  }}
                  onSelectionChange={(range) => {
                    setTextSelection((prev) =>
                      prev.start === range.start && prev.end === range.end ? prev : range,
                    );
                  }}
                  onOverflowCheck={({ scrollHeight, clientHeight, text }) => {
                    if (scrollHeight > clientHeight + 10 && text.trim().length > 20) {
                      const prevLen = overflowNotifiedLenRef.current[layer.id] ?? 0;
                      // Trigger prompt on meaningful overflow growth (paste or continued typing)
                      if (text.length - prevLen >= 12 || prevLen === 0) {
                        overflowNotifiedLenRef.current[layer.id] = text.length;
                        const visibleFraction = Math.max(
                          0.2,
                          Math.min(0.92, clientHeight / Math.max(1, scrollHeight)),
                        );
                        onTextOverflow(layer.id, text, visibleFraction);
                      }
                    } else if (scrollHeight <= clientHeight + 4) {
                      overflowNotifiedLenRef.current[layer.id] = 0;
                    }
                  }}
                  onFinishEdit={() => onEditingTextIdChange(null)}
                />
              </div>
            );
          })}
          </div>

          {/* Separate sharp z-30 selection outline & handles overlay (never alters layer z-order or inherits blur/opacity) */}
          {(() => {
            const sel =
              !drawMode && selectedId
                ? page.layers.find((l) => l.id === selectedId && l.visible !== false)
                : null;
            if (!sel || editingTextId === sel.id || zoomMode) return null;
            const isInteracting = interaction?.id === sel.id;
            return (
              <div
                data-selection-overlay=""
                style={{
                  left: `${sel.x}%`,
                  top: `${sel.y}%`,
                  width: `${sel.w}%`,
                  height: `${sel.h}%`,
                  transform: buildOverlayRotateTransform(sel) || undefined,
                }}
                className="pointer-events-none absolute z-30 outline outline-2 outline-[#d9a45b]"
              >
                {/* Top bar: layer label tag (left) + Edit text pill (right, completely clear of bottom resize handle!) */}
                <span className="pointer-events-none absolute -top-6 left-0 max-w-[120px] truncate rounded bg-[#d9a45b] px-1.5 py-0.5 text-[10px] font-semibold text-[#111318] shadow-sm">
                  {sel.name}
                </span>

                {!sel.locked && (
                  <>
                    {sel.type === 'text' && !isInteracting && (
                      <button
                        type="button"
                        aria-label={`Edit text for ${sel.name}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onBeginInteraction();
                          onEditingTextIdChange(sel.id);
                        }}
                        className="pointer-events-auto absolute -top-6 right-0 inline-flex items-center gap-1 rounded bg-[#14171f] px-2 py-0.5 text-[10px] font-semibold text-[#f2d09a] ring-1 ring-[#d9a45b]/80 shadow-md hover:bg-[#1f2432] transition-colors whitespace-nowrap z-30"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                        <span>Edit text</span>
                      </button>
                    )}

                    {/* Rotation handle with generous touch hit area */}
                    <button
                      type="button"
                      aria-label={`Rotate ${sel.name}`}
                      style={{ touchAction: 'none' }}
                      onPointerDown={(e) => startLayerRotate(e, sel)}
                      className="pointer-events-auto absolute -top-11 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full"
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[#d9a45b] bg-[#14171f] text-[#d9a45b] shadow-sm hover:scale-110 transition-transform">
                        <RotateCw className="h-2.5 w-2.5" />
                      </span>
                    </button>

                    {/* 8 resize handles with generous unobstructed touch hit targets and refined visual dots */}
                    {HANDLES.map((handle) => (
                      <div
                        key={handle}
                        aria-label={`Resize ${handle}`}
                        style={{ touchAction: 'none' }}
                        onPointerDown={(e) => startLayerResize(e, sel, handle)}
                        className={`pointer-events-auto absolute z-20 flex h-8 w-8 items-center justify-center ${HANDLE_STYLES[handle]}`}
                      >
                        <span
                          className={`h-2.5 w-2.5 sm:h-3 sm:w-3 border-[1.5px] sm:border-2 border-[#d9a45b] bg-white shadow-sm ${
                            isCornerHandle(handle) ? 'rounded-full' : 'rounded-[2px]'
                          }`}
                        />
                      </div>
                    ))}
                  </>
                )}
              </div>
            );
          })()}

          {/* Live drag / resize / rotate / pinch HUD readout */}
          {(interaction || pinchActiveLabel) && (
            <div
              ref={pinchActiveLabel ? pinchHudRef : hudRef}
              aria-live="polite"
              className="pointer-events-none absolute left-1/2 top-2 z-50 -translate-x-1/2 rounded bg-[#14171f]/95 px-2.5 py-1 font-mono text-[10px] font-semibold tabular-nums text-[#f2d09a] ring-1 ring-[#d9a45b]/60 shadow-lg whitespace-nowrap"
            >
              {pinchActiveLabel
                ? pinchActiveLabel
                : interaction?.kind === 'rotate'
                  ? `${interaction.origRotate}°`
                  : interaction?.kind === 'resize'
                    ? `${Math.round(interaction.origW)}% × ${Math.round(interaction.origH)}%`
                    : `X ${Math.round(interaction?.origX ?? 0)}% · Y ${Math.round(interaction?.origY ?? 0)}%`}
            </div>
          )}

          {/* Live Freehand Drawing Preview */}
          {drawPoints.length > 1 && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 z-40 h-full w-full"
            >
              <polyline
                fill="none"
                stroke={brush.color}
                strokeWidth={brush.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={drawPoints.map(([x, y]) => `${x},${y}`).join(' ')}
              />
            </svg>
          )}
        </div>
      </div>

      {/* Collapsible Page Thumbnail Strip (double-tap / double-click opens quick actions popup) */}
      {effectiveShowStrip && (
        <div className="relative shrink-0">
          {thumbMenuIndex !== null && book.pages[thumbMenuIndex] && (
            <div
              role="menu"
              aria-label={`Actions for Page ${thumbMenuIndex + 1}`}
              className="absolute bottom-full left-3 z-50 mb-2 flex items-center gap-1 rounded-lg border border-[#d9a45b]/60 bg-white dark:bg-[#181c26] p-1.5 shadow-2xl"
            >
              <span className="px-1.5 text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                Page {thumbMenuIndex + 1}
              </span>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = thumbMenuIndex;
                  setThumbMenuIndex(null);
                  onInspectPage(target);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#9a6b2b] dark:text-[#e5b874]" />
                <span>Inspect</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = thumbMenuIndex;
                  setThumbMenuIndex(null);
                  onSavePage(target);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
              >
                <Download className="h-3.5 w-3.5 text-[#9a6b2b] dark:text-[#e5b874]" />
                <span>Save page</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={book.pages.length <= 1}
                onClick={() => {
                  const target = thumbMenuIndex;
                  setThumbMenuIndex(null);
                  onDeletePage(target);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/15 disabled:opacity-35"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                aria-label="Close page menu"
                onClick={() => setThumbMenuIndex(null)}
                className="ml-0.5 flex h-6 w-6 items-center justify-center rounded text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-white/10"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          <div
            className={`flex shrink-0 items-center gap-2.5 sm:gap-3 overflow-x-auto border-t border-neutral-200/80 dark:border-white/[0.06] bg-white/85 dark:bg-[#12151d]/90 px-3 sm:px-4 ${
              layoutProfile.isCompactLandscape
                ? 'h-[78px] py-1'
                : layoutProfile.isCompactPortrait
                  ? 'h-[82px] py-1.5'
                  : 'h-[104px] py-2'
            }`}
          >
            {book.pages.map((p, idx) => {
              const active = idx === pageIndex;
              const thumbDims = layoutProfile.isCompactPortrait || layoutProfile.isCompactLandscape
                ? computeThumbnailDimensions(aspect, 44, 52)
                : computeThumbnailDimensions(aspect, 54, 68);
              return (
                <button
                  key={p.id}
                  type="button"
                  title="Double-tap for page actions (Inspect / Save / Delete)"
                  onClick={() => {
                    const now = Date.now();
                    const prev = lastThumbTapRef.current;
                    if (prev && prev.idx === idx && now - prev.time < 360) {
                      lastThumbTapRef.current = null;
                      onSelectPage(idx);
                      setThumbMenuIndex(idx);
                      return;
                    }
                    lastThumbTapRef.current = { idx, time: now };
                    setThumbMenuIndex(null);
                    onSelectPage(idx);
                  }}
                  onDoubleClick={(e) => {
                    e.preventDefault();
                    onSelectPage(idx);
                    setThumbMenuIndex(idx);
                  }}
                  className="group flex shrink-0 flex-col items-center gap-1 focus-visible:outline-none"
                >
                  <div
                    style={{
                      width: `${thumbDims.width}px`,
                      height: `${thumbDims.height}px`,
                      background: p.background || '#fffdf8',
                    }}
                    className={`relative overflow-hidden rounded-[2px] shadow-sm transition-all ${
                      active
                        ? 'ring-2 ring-[#d9a45b] ring-offset-2 ring-offset-white dark:ring-offset-[#12151d]'
                        : 'ring-1 ring-neutral-300 dark:ring-white/15 group-hover:ring-[#d9a45b]/60'
                    }`}
                  >
                    {p.layers.map((l) =>
                      l.visible === false ? null : (
                        <div
                          key={l.id}
                          style={{
                            left: `${l.x}%`,
                            top: `${l.y}%`,
                            width: `${l.w}%`,
                            height: `${l.h}%`,
                            ...buildLayerVisualStyle(l, thumbDims.scale),
                          }}
                          className="absolute overflow-hidden"
                        >
                          <LayerContent layer={l} scale={thumbDims.scale} />
                        </div>
                      ),
                    )}
                  </div>
                  <span
                    className={`max-w-[74px] truncate text-[10px] font-medium tabular-nums ${
                      active ? 'text-[#9a6b2b] dark:text-[#e5b874]' : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {idx + 1} · {p.name}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={onAddPage}
              aria-label="Add new page"
              className={`flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-[2px] border border-dashed border-neutral-300 dark:border-white/20 text-neutral-500 dark:text-neutral-400 hover:border-[#d9a45b] hover:text-[#d9a45b] transition-colors mb-3 ${
                layoutProfile.isCompactPortrait || layoutProfile.isCompactLandscape
                  ? 'h-[52px] w-[42px]'
                  : 'h-[68px] w-[54px]'
              }`}
            >
              <Plus className="h-4 w-4" />
              <span className="text-[10px] font-medium">New</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
