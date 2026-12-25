import { useEffect, useRef, useState } from 'react';
import {
  Grid3X3,
  LayoutGrid,
  Magnet,
  Maximize2,
  Minus,
  Monitor,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  RotateCw,
  Smartphone,
  Undo2,
  X,
} from 'lucide-react';
import {
  buildDrawingLayerBounds,
  computeSmartGuides,
  isCornerHandle,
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
  MAX_ZOOM,
  MIN_ZOOM,
  type LayoutPreference,
  type LayoutProfile,
} from '../core/viewport';
import {
  buildLayerTransform,
  buildLayerVisualStyle,
  computeThumbnailDimensions,
} from '../core/renderStyle';
import { LayerContent } from './LayerContent';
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

  const [canvasWidth, setCanvasWidth] = useState(560);
  const [interaction, setInteraction] = useState<InteractionState | null>(null);
  const [pinchActiveLabel, setPinchActiveLabel] = useState<string | null>(null);
  const [guides, setGuides] = useState({ v: false, h: false });
  const [drawPoints, setDrawPoints] = useState<Array<[number, number]>>([]);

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

  zoomRef.current = zoom;
  onZoomChangeRef.current = onZoomChange;
  onBeginInteractionRef.current = onBeginInteraction;
  onUpdateLayerRef.current = onUpdateLayer;
  drawModeRef.current = drawMode;
  editingTextIdRef.current = editingTextId;
  canvasWidthRef.current = canvasWidth;
  activeSelectedLayerRef.current = activeSelectedLayer;

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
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
      if (e.touches.length === 2) {
        // Cancel any single-finger drag, resize, or long-press edit trigger immediately
        if (longPressTimerRef.current !== null) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        pendingPatchRef.current = null;
        setInteraction(null);
        setDrawPoints([]);

        const startDist = getTouchDist(e.touches);
        if (startDist <= 0) return;

        const targetLayer = activeSelectedLayerRef.current;
        if (targetLayer && !drawModeRef.current && !editingTextIdRef.current && !targetLayer.locked && targetLayer.visible !== false) {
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
      if (e.touches.length === 2 && active) {
        e.preventDefault();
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
        pinchRef.current = null;
        pendingPinchDistRef.current = null;
        setPinchActiveLabel(null);
        if (active?.mode === 'layer' && active.changed && active.pendingPatch) {
          onBeginInteractionRef.current();
          onUpdateLayerRef.current(active.layer.id, active.pendingPatch, false);
        }
      }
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

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  // Measure available stage area and compute crisp fit width
  useEffect(() => {
    const updateSize = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const fitW = computeFitPageWidth(
        rect.width,
        rect.height,
        aspect,
        layoutProfile.canvasPaddingX,
        layoutProfile.canvasPaddingY,
      );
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
  ]);

  // Clear docked text editing when switching selection or page
  useEffect(() => {
    if (editingTextId && editingTextId !== selectedId) {
      onEditingTextIdChange(null);
    }
  }, [selectedId, editingTextId, pageIndex, onEditingTextIdChange]);

  // Keep the active text layer scrolled cleanly into view while editing
  useEffect(() => {
    if (!editingTextId) return;
    const raf = window.requestAnimationFrame(() => {
      const el = canvasRef.current?.querySelector(`[data-layer-id="${editingTextId}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [editingTextId, layoutProfile.isKeyboardOpen, layoutProfile.isCompactLandscape]);

  // Track active pointer drag / resize / rotate with direct rAF DOM writes (zero lag even with large uploaded images)
  useEffect(() => {
    if (!interaction) return;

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

  const startLayerDrag = (e: React.PointerEvent<HTMLDivElement>, layer: Layer) => {
    if (drawMode || editingTextId === layer.id || pinchRef.current) return;
    e.stopPropagation();
    onSelectLayer(layer.id);
    // Keep ref synced immediately so a 2nd finger touching right after selects this layer for pinch-scaling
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
    if (layer.type === 'text') {
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        pendingPatchRef.current = null;
        setInteraction(null);
        try {
          navigator.vibrate?.(18);
        } catch {
          // ignore if unsupported
        }
        onEditingTextIdChange(layer.id);
      }, 420);
    }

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
  const effectiveShowStrip = showStrip && !layoutProfile.isKeyboardOpen;
  const deskPadClass = layoutProfile.isKeyboardOpen
    ? 'p-2'
    : layoutProfile.isCompactLandscape
      ? 'p-3'
      : layoutProfile.isCompactPortrait
        ? 'p-4'
        : 'p-6 sm:p-10';

  return (
    <section className="relative flex min-w-0 flex-1 flex-col bg-[#eae7e1] dark:bg-[#0d0f14] overflow-hidden">
      {/* Compact Canvas Toolbar */}
      <div
        className={`flex shrink-0 items-center justify-between gap-1.5 sm:gap-2 border-b border-neutral-200/80 dark:border-white/[0.06] bg-white/70 dark:bg-[#12151d]/80 px-2 sm:px-3 backdrop-blur-sm overflow-x-auto ${
          layoutProfile.chromeCompact ? 'h-9' : 'h-11'
        }`}
      >
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="flex h-7 w-7 items-center justify-center rounded text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            className="flex h-7 w-7 items-center justify-center rounded text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-neutral-200 dark:bg-white/10" />
          <button
            type="button"
            onClick={() => onZoomChange(100)}
            title="Fit page"
            className="inline-flex h-7 items-center gap-1 rounded px-1.5 sm:px-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Fit</span>
          </button>
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(MIN_ZOOM, zoom - 15))}
            aria-label="Zoom out"
            className="flex h-7 w-6 sm:w-7 items-center justify-center rounded text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="w-9 sm:w-11 text-center font-mono text-[10px] sm:text-[11px] tabular-nums text-neutral-600 dark:text-neutral-400">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(MAX_ZOOM, zoom + 15))}
            aria-label="Zoom in"
            className="flex h-7 w-6 sm:w-7 items-center justify-center rounded text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleGuides}
            title="Toggle margin safe guides"
            className={`inline-flex h-7 items-center gap-1.5 rounded px-1.5 sm:px-2 text-xs font-medium transition-colors whitespace-nowrap ${
              showGuides
                ? 'bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Guides</span>
          </button>
          <button
            type="button"
            onClick={onToggleGridSnap}
            title="Snap layers to grid while dragging"
            className={`inline-flex h-7 items-center gap-1.5 rounded px-1.5 sm:px-2 text-xs font-medium transition-colors whitespace-nowrap ${
              gridSnap
                ? 'bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Snap</span>
          </button>
          {selectedId && (
            <button
              type="button"
              onClick={onSnapSelectedToPage}
              className="hidden sm:inline-flex h-7 items-center rounded px-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] whitespace-nowrap"
            >
              Fit in page
            </button>
          )}
          <span className="mx-0.5 sm:mx-1 h-4 w-px bg-neutral-200 dark:bg-white/10" />
          {/* Layout Orientation Mode Switcher */}
          <div
            role="group"
            aria-label="Layout orientation"
            className="flex items-center rounded border border-neutral-200/90 dark:border-white/10 bg-neutral-100/80 dark:bg-white/[0.04] p-0.5"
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
                  className={`inline-flex h-6 items-center gap-1 rounded px-1 sm:px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#232836] text-[#9a6b2b] dark:text-[#e5b874] shadow-sm'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-3 w-3 shrink-0 ${id === 'landscape' ? 'rotate-90' : ''}`}
                  />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>
          <span className="mx-0.5 sm:mx-1 h-4 w-px bg-neutral-200 dark:bg-white/10" />
          <button
            type="button"
            onClick={onAddPage}
            aria-label="Add page"
            className="inline-flex h-7 items-center gap-1 rounded px-1.5 sm:px-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Page</span>
          </button>
          <button
            type="button"
            onClick={onToggleStrip}
            title="Toggle page strip"
            className={`inline-flex h-7 items-center gap-1 rounded px-1.5 sm:px-2 text-xs font-medium whitespace-nowrap ${
              effectiveShowStrip
                ? 'bg-neutral-200/80 dark:bg-white/[0.08] text-neutral-900 dark:text-white'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="font-mono text-[11px] tabular-nums">{book.pages.length}</span>
          </button>
        </div>
      </div>

      {/* Keyboard-safe docked text editor bar */}
      {editingLayer && (
        <TextEditorBar
          layer={editingLayer}
          compact={layoutProfile.chromeCompact || layoutProfile.isKeyboardOpen}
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

      {/* Main Drafting Desk */}
      <div
        ref={wrapRef}
        data-testid="canvas-stage-wrapper"
        style={{ touchAction: drawMode ? 'none' : 'pan-x pan-y' }}
        className={`studio-dot-grid relative flex flex-1 items-center justify-center overflow-auto ${deskPadClass}`}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget && !drawMode) {
            onSelectLayer(null);
            onEditingTextIdChange(null);
          }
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
            touchAction: drawMode ? 'none' : 'pan-x pan-y',
          }}
          className={`relative shrink-0 shadow-[0_24px_70px_rgba(0,0,0,0.28)] dark:shadow-[0_28px_80px_rgba(0,0,0,0.62)] transition-shadow ${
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

            return (
              <div
                key={layer.id}
                role="group"
                aria-label={layer.name}
                data-layer-id={layer.id}
                onPointerDown={(e) => startLayerDrag(e, layer)}
                onDoubleClick={(e) => {
                  if (layer.type === 'text' && !layer.locked) {
                    e.stopPropagation();
                    onSelectLayer(layer.id);
                    onBeginInteraction();
                    onEditingTextIdChange(layer.id);
                  }
                }}
                style={{
                  left: `${layer.x}%`,
                  top: `${layer.y}%`,
                  width: `${layer.w}%`,
                  height: `${layer.h}%`,
                  ...buildLayerVisualStyle(layer, textScale),
                  touchAction: !layer.locked && !drawMode && !isEditing ? 'none' : 'auto',
                  willChange: isInteracting ? 'left, top, width, height, transform' : undefined,
                }}
                className={`pointer-events-auto absolute ${
                  layer.locked
                    ? 'cursor-default'
                    : isEditing
                      ? 'cursor-text'
                      : isInteracting
                        ? 'cursor-grabbing'
                        : 'cursor-grab'
                } ${
                  layer.id === selectedId
                    ? ''
                    : 'hover:outline hover:outline-1 hover:outline-[#d9a45b]/60'
                }`}
              >
                <LayerContent
                  layer={layer}
                  scale={textScale}
                  interactive={false}
                  isEditingText={false}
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
            if (!sel || editingTextId === sel.id) return null;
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
                {/* Layer label tag */}
                <span className="pointer-events-none absolute -top-6 left-0 max-w-[140px] truncate rounded bg-[#d9a45b] px-1.5 py-0.5 text-[10px] font-semibold text-[#111318] shadow-sm">
                  {sel.name}
                </span>

                {!sel.locked && (
                  <>
                    {/* Single-tap mobile text editor trigger anchored below box so it never collides with rotation handle */}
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
                        className="pointer-events-auto absolute -bottom-8 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded bg-[#14171f] px-2 py-1 text-[10px] font-semibold text-[#f2d09a] ring-1 ring-[#d9a45b]/80 shadow-md hover:bg-[#1f2432] transition-colors whitespace-nowrap z-30"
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
                      className="pointer-events-auto absolute -top-10 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full"
                    >
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[#d9a45b] bg-[#14171f] text-[#d9a45b] shadow-sm hover:scale-110 transition-transform">
                        <RotateCw className="h-2.5 w-2.5" />
                      </span>
                    </button>

                    {/* 8 resize handles with generous 28x28px touch hit targets */}
                    {HANDLES.map((handle) => (
                      <div
                        key={handle}
                        aria-label={`Resize ${handle}`}
                        style={{ touchAction: 'none' }}
                        onPointerDown={(e) => startLayerResize(e, sel, handle)}
                        className={`pointer-events-auto absolute flex h-7 w-7 items-center justify-center ${HANDLE_STYLES[handle]}`}
                      >
                        <span
                          className={`h-3 w-3 border border-[#d9a45b] bg-white shadow-sm ${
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

      {/* Collapsible Page Thumbnail Strip */}
      {effectiveShowStrip && (
        <div
          className={`flex shrink-0 items-center gap-3 overflow-x-auto border-t border-neutral-200/80 dark:border-white/[0.06] bg-white/85 dark:bg-[#12151d]/90 px-4 ${
            layoutProfile.isCompactLandscape ? 'h-[84px] py-1.5' : 'h-[106px] py-2'
          }`}
        >
          {book.pages.map((p, idx) => {
            const active = idx === pageIndex;
            const thumbDims = computeThumbnailDimensions(aspect, 54, 68);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPage(idx)}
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
            className="flex h-[68px] w-[54px] shrink-0 flex-col items-center justify-center gap-1 rounded-[2px] border border-dashed border-neutral-300 dark:border-white/20 text-neutral-500 dark:text-neutral-400 hover:border-[#d9a45b] hover:text-[#d9a45b] transition-colors mb-3"
          >
            <Plus className="h-4 w-4" />
            <span className="text-[10px] font-medium">New</span>
          </button>
        </div>
      )}
    </section>
  );
}
