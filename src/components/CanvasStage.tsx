import { memo, useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  BookMarked,
  Box,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Grid3X3,
  GripVertical,
  Heading1,
  LayoutGrid,
  LocateFixed,
  Lock,
  Magnet,
  Maximize2,
  Minus,
  Monitor,
  Move,
  Pencil,
  PenTool,
  Pipette,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Type,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import {
  appendEraseCircleToLayer,
  cutLayerWithKnife,
  isPointNearDrawingStroke,
} from '../core/eraser';
import { computePushPullOffsets, get3DFaceIds, type MeshEditMode } from '../core/shapes3d';
import { computeMinTextBoxCapacity } from '../core/richText';
import { useDraggablePopup } from '../hooks/useDraggablePopup';
import { Gizmo3D } from './Gizmo3D';
import { sampleRenderedPageColorAt } from '../core/export';
import {
  buildDrawingLayerBounds,
  computeSmartGuides,
  computeStripDropIndex,
  getLayerAbsNodes,
  insertNodeNearestSegment,
  isCornerHandle,
  isLayerOutOfView,
  moveLayer,
  repackDrawingNodes,
  resizeLayerWithContent,
  scaleLayerFromCenter,
  snapToGrid,
  type ResizeHandle,
} from '../core/geometry';
import type {
  BookDocument,
  BookPage,
  BrushStyle,
  DrawingNode,
  Layer,
  StoryBible,
  StoryBibleEntry,
  UploadedFont,
} from '../core/model';
import { BRUSH_STYLE_OPTIONS } from '../core/shapes';
import {
  detectStoryMentionQuery,
  filterStoryBibleEntries,
  STORY_BIBLE_CATEGORIES,
  type StoryMentionMatch,
} from '../core/storyBible';
import {
  computeFitPageWidth,
  computePinchZoom,
  computeReadingPageWidth,
  computeTightTextHeightPct,
  MAX_ZOOM,
  MIN_ZOOM,
  shouldPanInsteadOfDrag,
  type LayoutPreference,
  type LayoutProfile,
  type VisiblePageRect,
} from '../core/viewport';
import { ProColorWheelModal } from './ProColorWheelModal';
import {
  buildLayerTransform,
  buildLayerVisualStyle,
  computeThumbnailDimensions,
} from '../core/renderStyle';
import { LayerContent, type TextSelectionRange } from './LayerContent';
import { PrecisionHoldSlider } from './PrecisionHoldSlider';
import type { EyedropperTarget } from './RightInspector';
import { TextEditorBar } from './TextEditorBar';

interface StripThumbProps {
  page: BookPage;
  idx: number;
  active: boolean;
  width: number;
  height: number;
  scale: number;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onSelect: (idx: number) => void;
  onOpenMenu: (idx: number) => void;
  onHoldDragStart?: (clientX: number, clientY: number, el: HTMLButtonElement, startIdx: number, isTouch: boolean) => void;
  lastTapRef: React.MutableRefObject<{ idx: number; time: number } | null>;
}

const StripPageThumbnail = memo(function StripPageThumbnail({
  page,
  idx,
  active,
  width,
  height,
  scale,
  isDragging,
  isDropTarget,
  onSelect,
  onOpenMenu,
  onHoldDragStart,
  lastTapRef,
}: StripThumbProps) {
  return (
    <button
      type="button"
      draggable={false}
      data-strip-page-idx={idx}
      title="Hold & drag to reorder · Double-tap for page actions"
      onPointerDown={(e) => {
        if (e.pointerType === 'touch') return;
        if (e.button !== 0) return;
        onHoldDragStart?.(e.clientX, e.clientY, e.currentTarget, idx, false);
      }}
      onTouchStart={(e) => {
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        onHoldDragStart?.(t.clientX, t.clientY, e.currentTarget, idx, true);
      }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        const now = Date.now();
        const prev = lastTapRef.current;
        if (prev && prev.idx === idx && now - prev.time < 360) {
          lastTapRef.current = null;
          onSelect(idx);
          onOpenMenu(idx);
          return;
        }
        lastTapRef.current = { idx, time: now };
        onSelect(idx);
      }}
      onDoubleClick={(e) => {
        e.preventDefault();
        onSelect(idx);
        onOpenMenu(idx);
      }}
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        ...(isDragging ? { touchAction: 'none' } : undefined),
      }}
      className={`group flex shrink-0 flex-col items-center gap-1 focus-visible:outline-none select-none ${
        isDragging
          ? 'z-30 cursor-grabbing ring-2 ring-[#d9a45b] rounded-md px-0.5 shadow-xl opacity-95'
          : 'transition-transform duration-150'
      } ${isDropTarget ? 'border-l-4 border-l-[#d9a45b] pl-1.5 rounded-sm' : ''}`}
    >
      <div
        style={{
          width: `${width}px`,
          height: `${height}px`,
          background: page.background || '#fffdf8',
        }}
        className={`relative overflow-hidden rounded-[2px] shadow-sm transition-all ${
          active
            ? 'ring-2 ring-[#d9a45b] ring-offset-2 ring-offset-white dark:ring-offset-[#12151d]'
            : 'ring-1 ring-neutral-300 dark:ring-white/15 group-hover:ring-[#d9a45b]/60'
        }`}
      >
        {page.layers.map((l) => {
          if (l.visible === false) return null;
          const clip = l.type === 'image' || l.type === 'panel';
          return (
            <div
              key={l.id}
              style={{
                left: `${l.x}%`,
                top: `${l.y}%`,
                width: `${l.w}%`,
                height: `${l.h}%`,
                ...buildLayerVisualStyle(l, scale),
              }}
              className={`absolute ${clip ? 'overflow-hidden' : 'overflow-visible'}`}
            >
              <LayerContent layer={l} scale={scale} />
            </div>
          );
        })}
      </div>
      <span
        className={`max-w-[74px] truncate text-[10px] font-medium tabular-nums ${
          active ? 'text-[#9a6b2b] dark:text-[#e5b874]' : 'text-neutral-500 dark:text-neutral-400'
        }`}
      >
        {idx + 1} · {page.name}
      </span>
    </button>
  );
});

export interface BrushSettings {
  color: string;
  width: number;
  style: BrushStyle;
  eraser: boolean;
  knife?: boolean;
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
  storyBible?: StoryBible;
  pendingCaretPos?: number | null;
  eyedropperTarget?: EyedropperTarget;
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
  onReorderLayerOrder?: (id: string, mode: 'front' | 'back' | 'up' | 'down') => void;
  onApproveOutOfBounds?: (id: string) => void;
  onRestoreSafeBounds?: (id: string) => void;
  visibleRectGetterRef?: MutableRefObject<(() => VisiblePageRect | null) | null>;
  onInsertTextAt?: (
    variant: 'heading' | 'body',
    xPct: number,
    yPct: number,
    visibleRect?: VisiblePageRect | null,
  ) => void;
  onInsertStoryMention?: (
    layerId: string,
    match: StoryMentionMatch,
    entry: StoryBibleEntry,
  ) => void;
  onQuickAddBibleEntry?: (
    layerId: string,
    match: StoryMentionMatch,
    name: string,
    synopsis?: string,
  ) => void;
  onPickEyedropperColor?: (hex: string) => void;
  onCancelEyedropper?: () => void;
  onTextOverflow: (
    layerId: string,
    text: string,
    visibleFraction: number,
    minCapacity: number,
  ) => void;
  onBeginInteraction: () => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>, recordUndo?: boolean) => void;
  onCommitDrawing: (layerData: {
    x: number;
    y: number;
    w: number;
    h: number;
    path: string;
    nodes: DrawingNode[];
  }) => void;
  onReplaceDrawingFragments?: (
    layerId: string,
    fragments: Array<{
      x: number;
      y: number;
      w: number;
      h: number;
      path: string;
      nodes: DrawingNode[];
    }>,
  ) => void;
  onEraseDrawingMask?: (
    layerId: string,
    erasePaths: Array<{ d: string; width: number }>,
  ) => void;
  onMovePageToIndex?: (fromIdx: number, toIdx: number) => void;
  show3DBoundingBox?: boolean;
  onTripleTapLinkedText?: (layerId: string) => void;
  showGizmo?: boolean;
  onToggleGizmo?: () => void;
  onSnapSelectedToPage: () => void;
}

const HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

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
    }
  | {
      kind: 'node';
      id: string;
      nodeIndex: number;
      absNodes: DrawingNode[];
      origCenterX: number;
      origCenterY: number;
      rotate: number;
      flipX: boolean;
      flipY: boolean;
      rect: DOMRect;
    }
  | {
      kind: 'orbit3d';
      id: string;
      startX: number;
      startY: number;
      origRotX: number;
      origRotY: number;
    };

function buildOverlayRotateTransform(layer: Layer, rotateOverride?: number): string {
  const rotate = rotateOverride !== undefined ? rotateOverride : layer.rotate ?? 0;
  return rotate ? `rotate(${rotate}deg)` : '';
}

function findDrawingHitAt(page: BookPage, xPct: number, yPct: number, tolerancePct = 3.2): Layer | null {
  for (let i = page.layers.length - 1; i >= 0; i--) {
    const l = page.layers[i];
    if (l.visible === false || l.locked || l.type !== 'drawing') continue;
    if (isPointNearDrawingStroke(l, xPct, yPct, tolerancePct)) {
      return l;
    }
  }
  return null;
}

function is3DLayer(layer: Layer | null | undefined): boolean {
  if (!layer) return false;
  return (
    layer.type === '3d' ||
    layer.shape === 'cube' ||
    layer.shape === 'sphere' ||
    layer.shape === 'cylinder'
  );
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
  storyBible,
  pendingCaretPos = null,
  eyedropperTarget = null,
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
  onReorderLayerOrder,
  onApproveOutOfBounds,
  onRestoreSafeBounds,
  onInsertTextAt,
  onInsertStoryMention,
  onQuickAddBibleEntry,
  onPickEyedropperColor,
  onCancelEyedropper,
  onTextOverflow,
  onBeginInteraction,
  onUpdateLayer,
  onCommitDrawing,
  onReplaceDrawingFragments,
  onEraseDrawingMask,
  onMovePageToIndex,
  show3DBoundingBox = false,
  onTripleTapLinkedText,
  showGizmo = true,
  onToggleGizmo,
  onSnapSelectedToPage,
  visibleRectGetterRef,
}: CanvasStageProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<HTMLDivElement | null>(null);
  const pendingPatchRef = useRef<{ id: string; patch: Partial<Layer> } | null>(null);
  const rafRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const emptyLongPressRef = useRef<{
    timer: number;
    startX: number;
    startY: number;
    xPct: number;
    yPct: number;
  } | null>(null);
  const nodeLongPressRef = useRef<{
    timer: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const guidesRef = useRef({ v: false, h: false });
  const zoomRef = useRef(zoom);
  const onZoomChangeRef = useRef(onZoomChange);
  const onBeginInteractionRef = useRef(onBeginInteraction);
  const onUpdateLayerRef = useRef(onUpdateLayer);
  const drawModeRef = useRef(drawMode);
  const editingTextIdRef = useRef(editingTextId);
  const eyedropperRef = useRef(eyedropperTarget);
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
  const pendingDeselectTimerRef = useRef<number | null>(null);
  const lastErasePtRef = useRef<[number, number] | null>(null);
  const facePressTimerRef = useRef<number | null>(null);
  const tapTrackerRef = useRef<{ id: string; count: number; lastTime: number } | null>(null);
  const layerPointerDownRef = useRef<{
    id: string;
    x: number;
    y: number;
    pointerType: string;
    moved: boolean;
    wasPanPassThrough: boolean;
    wasAlreadySelected: boolean;
  } | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const erasedInDragRef = useRef<Set<string>>(new Set());

  const [canvasWidth, setCanvasWidth] = useState(560);
  const [interaction, setInteraction] = useState<InteractionState | null>(null);
  const [pinchActiveLabel, setPinchActiveLabel] = useState<string | null>(null);
  const [zoomMode, setZoomMode] = useState(false);
  const [layerMenuId, setLayerMenuId] = useState<string | null>(null);
  const [meshEditLayerId, setMeshEditLayerId] = useState<string | null>(null);
  const [meshEditMode, setMeshEditMode] = useState<MeshEditMode>('face');
  const [meshFaceColor, setMeshFaceColor] = useState('#FFFC00');
  const [nodeMenu, setNodeMenu] = useState<{
    layerId: string;
    nodeIndex: number;
    xPct: number;
    yPct: number;
  } | null>(null);
  const [emptyCanvasMenu, setEmptyCanvasMenu] = useState<{ xPct: number; yPct: number } | null>(
    null,
  );
  const [guides, setGuides] = useState({ v: false, h: false });
  const [drawPoints, setDrawPoints] = useState<Array<[number, number]>>([]);
  const [textSelection, setTextSelection] = useState<TextSelectionRange>({ start: 0, end: 0 });
  const [thumbMenuIndex, setThumbMenuIndex] = useState<number | null>(null);
  const [stripJumpDraft, setStripJumpDraft] = useState('');
  const [canvasWheelTarget, setCanvasWheelTarget] = useState<'brush' | 'mesh-face' | null>(null);
  const [eraserCursor, setEraserCursor] = useState<{ x: number; y: number } | null>(null);
  const [stripDrag, setStripDrag] = useState<{ fromIdx: number; overIdx: number } | null>(null);
  const stripDragRef = useRef<{ fromIdx: number; overIdx: number } | null>(null);
  const suppressStripClickRef = useRef<boolean>(false);
  const stripHoldRef = useRef<{
    timer: number;
    idx: number;
    startX: number;
    startY: number;
    el: HTMLButtonElement;
    active: boolean;
    isTouch: boolean;
    startScrollLeft: number;
  } | null>(null);
  const stripCentersRef = useRef<Array<{ idx: number; cx: number }>>([]);
  const stripLastPointerXRef = useRef<number>(0);
  const stripRafRef = useRef<number | null>(null);
  const stripContainerRef = useRef<HTMLDivElement | null>(null);
  const onMovePageToIndexRef = useRef(onMovePageToIndex);
  onMovePageToIndexRef.current = onMovePageToIndex;
  const pageLayersRef = useRef<Layer[]>([]);

  const refreshStripCenters = useCallback(() => {
    const scroller = stripContainerRef.current;
    if (!scroller) return;
    const nodes = scroller.querySelectorAll<HTMLElement>('[data-strip-page-idx]');
    const next: Array<{ idx: number; cx: number }> = [];
    nodes.forEach((node) => {
      const idx = Number(node.dataset.stripPageIdx);
      if (!Number.isFinite(idx)) return;
      const r = node.getBoundingClientRect();
      next.push({ idx, cx: r.left + r.width / 2 });
    });
    stripCentersRef.current = next;
  }, []);

  const applyStripDragFrame = useCallback(() => {
    stripRafRef.current = null;
    const hold = stripHoldRef.current;
    const cur = stripDragRef.current;
    if (!hold || !hold.active || !cur) return;
    const scroller = stripContainerRef.current;
    const pointerX = stripLastPointerXRef.current;

    if (scroller) {
      const rect = scroller.getBoundingClientRect();
      const edge = 56;
      const prevScroll = scroller.scrollLeft;
      if (pointerX < rect.left + edge) {
        const strength = Math.max(0.35, 1 - (pointerX - rect.left) / edge);
        scroller.scrollLeft -= Math.round(16 * strength);
      } else if (pointerX > rect.right - edge) {
        const strength = Math.max(0.35, 1 - (rect.right - pointerX) / edge);
        scroller.scrollLeft += Math.round(16 * strength);
      }
      if (scroller.scrollLeft !== prevScroll) {
        refreshStripCenters();
        stripRafRef.current = window.requestAnimationFrame(applyStripDragFrame);
      }
    }

    const scrollDelta = scroller ? scroller.scrollLeft - hold.startScrollLeft : 0;
    const dx = pointerX - hold.startX + scrollDelta;
    hold.el.style.transform = `translate3d(${dx}px, -6px, 0) scale(1.07)`;

    const overIdx = computeStripDropIndex(pointerX, stripCentersRef.current, cur.overIdx);
    if (overIdx !== cur.overIdx) {
      const next = { fromIdx: cur.fromIdx, overIdx };
      stripDragRef.current = next;
      setStripDrag(next);
    }
  }, [refreshStripCenters]);

  const beginStripHold = useCallback(
    (clientX: number, clientY: number, el: HTMLButtonElement, startIdx: number, isTouch: boolean) => {
      if (!onMovePageToIndexRef.current || book.pages.length < 2) return;
      if (stripHoldRef.current) window.clearTimeout(stripHoldRef.current.timer);
      stripLastPointerXRef.current = clientX;
      const startScrollLeft = stripContainerRef.current?.scrollLeft ?? 0;
      const timer = window.setTimeout(() => {
        const hold = stripHoldRef.current;
        if (!hold) return;
        hold.active = true;
        hold.startScrollLeft = stripContainerRef.current?.scrollLeft ?? 0;
        refreshStripCenters();
        hold.el.style.transition = 'none';
        hold.el.style.willChange = 'transform';
        hold.el.style.zIndex = '40';
        hold.el.style.transform = 'translate3d(0px, -6px, 0) scale(1.07)';
        try {
          navigator.vibrate?.(18);
        } catch {
          // ignore
        }
        const initial = { fromIdx: startIdx, overIdx: startIdx };
        stripDragRef.current = initial;
        setStripDrag(initial);
      }, 220);
      stripHoldRef.current = {
        timer,
        idx: startIdx,
        startX: clientX,
        startY: clientY,
        el,
        active: false,
        isTouch,
        startScrollLeft,
      };
    },
    [book.pages.length, refreshStripCenters],
  );

  useEffect(() => {
    const cancelHold = () => {
      if (stripRafRef.current !== null) {
        window.cancelAnimationFrame(stripRafRef.current);
        stripRafRef.current = null;
      }
      if (stripHoldRef.current) {
        window.clearTimeout(stripHoldRef.current.timer);
        const el = stripHoldRef.current.el;
        el.style.transform = '';
        el.style.transition = '';
        el.style.willChange = '';
        el.style.zIndex = '';
        stripHoldRef.current = null;
      }
    };
    const handleMove = (clientX: number, clientY: number, preventDefault?: () => void) => {
      const hold = stripHoldRef.current;
      if (!hold) return;
      if (!hold.active) {
        if (Math.hypot(clientX - hold.startX, clientY - hold.startY) > 10) {
          cancelHold();
        }
        return;
      }
      preventDefault?.();
      stripLastPointerXRef.current = clientX;
      if (stripRafRef.current === null) {
        stripRafRef.current = window.requestAnimationFrame(applyStripDragFrame);
      }
    };
    const handleWinPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      handleMove(e.clientX, e.clientY, () => {
        if (e.cancelable) e.preventDefault();
      });
    };
    const handleWinTouchMove = (e: TouchEvent) => {
      const hold = stripHoldRef.current;
      if (!hold || e.touches.length !== 1) return;
      const t = e.touches[0];
      handleMove(t.clientX, t.clientY, () => {
        if (e.cancelable) e.preventDefault();
      });
    };
    const finishDrag = () => {
      const cur = stripDragRef.current;
      cancelHold();
      if (cur) {
        suppressStripClickRef.current = true;
        window.setTimeout(() => {
          suppressStripClickRef.current = false;
        }, 160);
        if (cur.fromIdx !== cur.overIdx) {
          onMovePageToIndexRef.current?.(cur.fromIdx, cur.overIdx);
        }
        stripDragRef.current = null;
        setStripDrag(null);
      }
    };
    window.addEventListener('pointermove', handleWinPointerMove, { passive: false });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    window.addEventListener('touchmove', handleWinTouchMove, { passive: false });
    window.addEventListener('touchend', finishDrag);
    window.addEventListener('touchcancel', finishDrag);
    return () => {
      cancelHold();
      window.removeEventListener('pointermove', handleWinPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('touchmove', handleWinTouchMove);
      window.removeEventListener('touchend', finishDrag);
      window.removeEventListener('touchcancel', finishDrag);
    };
  }, [applyStripDragFrame]);

  const drawBarDrag = useDraggablePopup('draw-bar');
  const meshPanelDrag = useDraggablePopup('mesh-panel');
  const layerMenuDrag = useDraggablePopup('layer-menu');
  const emptyMenuDrag = useDraggablePopup('empty-menu');
  const lastEditedIdRef = useRef<string | null>(null);
  const [quickAddForm, setQuickAddForm] = useState<{
    layerId: string;
    match: StoryMentionMatch;
    name: string;
    synopsis: string;
  } | null>(null);
  const quickAddNameInputRef = useRef<HTMLInputElement | null>(null);
  const lastThumbTapRef = useRef<{ idx: number; time: number } | null>(null);
  const overflowNotifiedLenRef = useRef<Record<string, number>>({});
  const lastRestingWidthRef = useRef<number>(340);

  const page: BookPage = book.pages[pageIndex] || book.pages[0];
  const aspect = (book.pageSize?.width || 8.5) / (book.pageSize?.height || 11);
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
  eyedropperRef.current = eyedropperTarget;
  canvasWidthRef.current = canvasWidth;
  activeSelectedLayerRef.current = activeSelectedLayer;
  pageLayersRef.current = page.layers;

  const cancelEmptyLongPress = () => {
    if (emptyLongPressRef.current) {
      window.clearTimeout(emptyLongPressRef.current.timer);
      emptyLongPressRef.current = null;
    }
  };

  const cancelNodeLongPress = () => {
    if (nodeLongPressRef.current) {
      window.clearTimeout(nodeLongPressRef.current.timer);
      nodeLongPressRef.current = null;
    }
  };

  useEffect(() => {
    setLayerMenuId(null);
    setNodeMenu(null);
    setEmptyCanvasMenu(null);
    setMeshEditLayerId(null);
  }, [pageIndex]);

  useEffect(() => {
    setNodeMenu(null);
    if (meshEditLayerId && selectedId !== meshEditLayerId) {
      setMeshEditLayerId(null);
    }
  }, [selectedId, meshEditLayerId]);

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
      if (pendingDeselectTimerRef.current !== null) {
        window.clearTimeout(pendingDeselectTimerRef.current);
        pendingDeselectTimerRef.current = null;
      }
      if (facePressTimerRef.current !== null) {
        window.clearTimeout(facePressTimerRef.current);
        facePressTimerRef.current = null;
      }
      cancelEmptyLongPress();
      cancelNodeLongPress();
      if (pinchRafRef.current !== null) {
        window.cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
    };
  }, []);

  // Two-finger pinch gesture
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
        minSize: 2,
        maxScale: 8,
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
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();

        multiTouchActiveRef.current = true;
        pinchCooldownUntilRef.current = Date.now() + 500;
        tapTrackerRef.current = null;
        layerPointerDownRef.current = null;
        cancelEmptyLongPress();
        cancelNodeLongPress();

        if (longPressTimerRef.current !== null) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        if (pendingEditTapTimerRef.current !== null) {
          window.clearTimeout(pendingEditTapTimerRef.current);
          pendingEditTapTimerRef.current = null;
        }
        if (pendingDeselectTimerRef.current !== null) {
          window.clearTimeout(pendingDeselectTimerRef.current);
          pendingDeselectTimerRef.current = null;
        }
        pendingPatchRef.current = null;
        setInteraction(null);
        setDrawPoints([]);

        if (e.touches.length !== 2) return;
        const startDist = getTouchDist(e.touches);
        if (startDist <= 0) return;

        // Whenever ANY layer is already selected (or was just active right before finger 1 touched
        // empty space), pinching anywhere on screen scales ONLY that selected item while locking page zoom!
        const fallbackLayer =
          !activeSelectedLayerRef.current && preTouchSelectedIdRef.current
            ? pageLayersRef.current.find(
                (l) =>
                  l.id === preTouchSelectedIdRef.current &&
                  l.visible !== false &&
                  !l.locked,
              ) || null
            : null;
        const targetLayer =
          zoomModeRef.current || eyedropperRef.current
            ? null
            : activeSelectedLayerRef.current || fallbackLayer;

        if (
          targetLayer &&
          !drawModeRef.current &&
          !editingTextIdRef.current &&
          !targetLayer.locked &&
          targetLayer.visible !== false
        ) {
          if (fallbackLayer) {
            activeSelectedLayerRef.current = fallbackLayer;
            onSelectLayerRef.current(fallbackLayer.id);
          }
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

    el.addEventListener('touchstart', onTouchStart, { passive: false, capture: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true, capture: true });
    el.addEventListener('gesturestart', onGestureBlock, { passive: false });
    el.addEventListener('gesturechange', onGestureBlock, { passive: false });
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart, true);
      el.removeEventListener('touchmove', onTouchMove, true);
      el.removeEventListener('touchend', onTouchEnd, true);
      el.removeEventListener('touchcancel', onTouchEnd, true);
      el.removeEventListener('gesturestart', onGestureBlock);
      el.removeEventListener('gesturechange', onGestureBlock);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  // Measure available stage area and compute crisp fit width.
  // When zoomed in (> 105%), never snap page width to reading scale so the keyboard/editor cannot flash or push text!
  useEffect(() => {
    const updateSize = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const lockReadingScale =
        zoomRef.current <= 105 &&
        (Boolean(editingTextId) || layoutProfile.isKeyboardOpen || focusTextEditing);
      if (lockReadingScale) {
        setCanvasWidth(computeReadingPageWidth(rect.width, lastRestingWidthRef.current, 6));
        return;
      }
      if (zoomRef.current > 105 && (Boolean(editingTextId) || layoutProfile.isKeyboardOpen)) {
        // Keep zoomed canvas dimensions locked rock-solid while typing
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

  // Auto-hug text box height tightly when finishing inline edits so no dead space remains below text,
  // and ensure a selected text box (e.g. newly added at 250% zoom) never clips its last wrapped line.
  useEffect(() => {
    const prevId = lastEditedIdRef.current;
    lastEditedIdRef.current = editingTextId;
    const targetId = prevId && editingTextId !== prevId ? prevId : !editingTextId ? selectedId : null;
    if (!targetId) return;
    const isExitEdit = Boolean(prevId && targetId === prevId && editingTextId !== prevId);
    const layer = page.layers.find((l) => l.id === targetId && l.type === 'text');
    if (!layer || !(layer.text || '').trim()) return;
    const raf = window.requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      const el = canvas?.querySelector(`[data-layer-id="${targetId}"]`) as HTMLElement | null;
      if (!canvas || !el) return;
      const canvasRect = canvas.getBoundingClientRect();
      const boxRect = el.getBoundingClientRect();
      const textNode = el.querySelector('[data-layer-text]') as HTMLElement | null;
      let measured = 0;
      if (textNode && textNode.childNodes.length > 0) {
        const range = document.createRange();
        range.selectNodeContents(textNode);
        measured = range.getBoundingClientRect().height;
      }
      if (measured > 4 && canvasRect.height > 0) {
        const tightH = computeTightTextHeightPct({
          contentHeightPx: measured,
          canvasHeightPx: canvasRect.height,
          paddingPx: 14,
          minHPct: 4,
          maxHPct: 92,
        });
        if (isExitEdit ? Math.abs(tightH - layer.h) > 0.8 : measured + 8 > boxRect.height && tightH > layer.h + 0.4) {
          onUpdateLayerRef.current(targetId, { h: tightH }, false);
        }
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [editingTextId, selectedId, page.layers]);

  // Scroll active text layer cleanly into view only when genuinely outside the visible viewport
  useEffect(() => {
    if (!editingTextId) return;
    const scrollToActive = () => {
      const wrap = wrapRef.current;
      const el = canvasRef.current?.querySelector(`[data-layer-id="${editingTextId}"]`);
      if (!wrap || !(el instanceof HTMLElement)) return;
      const wr = wrap.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      const alreadyVisible =
        er.top >= wr.top + 8 &&
        er.bottom <= wr.bottom - 8 &&
        er.left >= wr.left + 8 &&
        er.right <= wr.right - 8;
      if (alreadyVisible) return;
      const targetTop =
        wrap.scrollTop +
        (er.top - wr.top) -
        Math.max(8, (wr.height - Math.min(er.height, wr.height)) * 0.28);
      const targetLeft =
        wrap.scrollLeft +
        (er.left - wr.left) -
        Math.max(8, (wr.width - Math.min(er.width, wr.width)) * 0.5);
      wrap.scrollTo({ top: Math.max(0, targetTop), left: Math.max(0, targetLeft), behavior: 'smooth' });
    };
    const raf = window.requestAnimationFrame(scrollToActive);
    return () => window.cancelAnimationFrame(raf);
  }, [editingTextId, layoutProfile.isKeyboardOpen, layoutProfile.isCompactLandscape, canvasWidth]);

  // Track active pointer drag / resize / rotate / drawing-node drag
  useEffect(() => {
    if (!interaction) return;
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
              ? interaction.layerType === 'image'
              : false,
          minSize: interaction.layerType === 'text' && (interaction.handle === 'n' || interaction.handle === 's') ? 2 : 3,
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
      } else if (interaction.kind === 'orbit3d') {
        const dx = e.clientX - interaction.startX;
        const dy = e.clientY - interaction.startY;
        const nextRotY = Math.round(((interaction.origRotY + dx * 0.65 + 180) % 360 + 360) % 360 - 180);
        const nextRotX = Math.max(-89, Math.min(89, Math.round(interaction.origRotX - dy * 0.55)));
        ensureHistoryRecorded();
        pendingPatchRef.current = {
          id: interaction.id,
          patch: { rotX: nextRotX, rotY: nextRotY },
        };
        onUpdateLayerRef.current(interaction.id, { rotX: nextRotX, rotY: nextRotY }, false);
        setHudText(`Orbit X ${nextRotX}° · Y ${nextRotY}°`);
      } else if (interaction.kind === 'node') {
        let absX = ((e.clientX - interaction.rect.left) / interaction.rect.width) * 100;
        let absY = ((e.clientY - interaction.rect.top) / interaction.rect.height) * 100;
        if (interaction.rotate || interaction.flipX || interaction.flipY) {
          const pageAspect = interaction.rect.width / Math.max(1, interaction.rect.height);
          const dx = (absX - interaction.origCenterX) * pageAspect;
          const dy = absY - interaction.origCenterY;
          const rad = (-interaction.rotate * Math.PI) / 180;
          const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
          const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
          const fx = interaction.flipX ? -rx : rx;
          const fy = interaction.flipY ? -ry : ry;
          absX = interaction.origCenterX + fx / pageAspect;
          absY = interaction.origCenterY + fy;
        }
        absX = Math.max(-20, Math.min(120, absX));
        absY = Math.max(-20, Math.min(120, absY));

        const updatedNodes = interaction.absNodes.map((n, idx) =>
          idx === interaction.nodeIndex ? { ...n, x: absX, y: absY } : n,
        );
        const repacked = repackDrawingNodes(updatedNodes);

        if (el) {
          el.style.left = `${repacked.x}%`;
          el.style.top = `${repacked.y}%`;
          el.style.width = `${repacked.w}%`;
          el.style.height = `${repacked.h}%`;
          el.querySelectorAll('svg path').forEach((p) => p.setAttribute('d', repacked.path));
        }
        const drawOverlay = canvasRef.current?.querySelector('[data-drawing-overlay]') as HTMLElement | null;
        if (drawOverlay) {
          drawOverlay.style.left = `${repacked.x}%`;
          drawOverlay.style.top = `${repacked.y}%`;
          drawOverlay.style.width = `${repacked.w}%`;
          drawOverlay.style.height = `${repacked.h}%`;
          const skelPath = drawOverlay.querySelector('[data-drawing-skeleton] path');
          if (skelPath) skelPath.setAttribute('d', repacked.path);
          drawOverlay.querySelectorAll('[data-drawing-node-idx]').forEach((btn) => {
            const idxAttr = Number((btn as HTMLElement).dataset.drawingNodeIdx);
            const pt = repacked.nodes[idxAttr];
            if (pt) {
              (btn as HTMLElement).style.left = `${pt.x}%`;
              (btn as HTMLElement).style.top = `${pt.y}%`;
            }
          });
        }
        const moveBtn = canvasRef.current?.querySelector('[data-drawing-move]') as HTMLElement | null;
        if (moveBtn) {
          moveBtn.style.left = `${repacked.x + repacked.w / 2}%`;
          moveBtn.style.top = `${Math.max(1, repacked.y - 4)}%`;
        }

        ensureHistoryRecorded();
        pendingPatchRef.current = {
          id: interaction.id,
          patch: {
            x: repacked.x,
            y: repacked.y,
            w: repacked.w,
            h: repacked.h,
            nodes: repacked.nodes,
            path: repacked.path,
          },
        };
        setHudText(`Dot ${interaction.nodeIndex + 1} · ${Math.round(absX)}%, ${Math.round(absY)}%`);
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
      if (nodeLongPressRef.current) {
        if (
          Math.hypot(
            e.clientX - nodeLongPressRef.current.startX,
            e.clientY - nodeLongPressRef.current.startY,
          ) > 6
        ) {
          nodeLongPressRef.current.moved = true;
          cancelNodeLongPress();
        }
      }
      latestEvent = e;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(applyFrame);
      }
    };

    const handleUp = () => {
      activePointerIdRef.current = null;
      cancelNodeLongPress();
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
    setEmptyCanvasMenu(null);
    setNodeMenu(null);

    if (eyedropperTarget) {
      e.preventDefault();
      e.stopPropagation();
      const pt = toCanvasPercent(e.clientX, e.clientY);
      if (pt) {
        void sampleRenderedPageColorAt(page, book, pt[0], pt[1]).then((hex) => {
          if (hex) onPickEyedropperColor?.(hex);
        });
      }
      return;
    }

    if (drawMode) {
      e.preventDefault();
      e.stopPropagation();
      const pt = toCanvasPercent(e.clientX, e.clientY);
      if (!pt) return;
      if (brush.eraser) {
        erasedInDragRef.current = new Set();
        lastErasePtRef.current = pt;
        setEraserCursor({ x: pt[0], y: pt[1] });
        const radiusPct = Math.max(2.6, brush.width * 0.52);
        const hits = page.layers.filter(
          (l) =>
            l.visible !== false &&
            !l.locked &&
            l.type === 'drawing' &&
            isPointNearDrawingStroke(l, pt[0], pt[1], radiusPct + 1.6),
        );
        for (const hit of hits) {
          const nextMasks = appendEraseCircleToLayer(hit, pt[0], pt[1], radiusPct);
          if (!nextMasks.hit) continue;
          if (onEraseDrawingMask) {
            onEraseDrawingMask(hit.id, nextMasks.erasePaths);
          } else {
            onUpdateLayer(hit.id, { erasePaths: nextMasks.erasePaths }, true);
          }
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        return;
      }
      if (brush.knife) {
        erasedInDragRef.current = new Set();
        lastErasePtRef.current = pt;
        setEraserCursor({ x: pt[0], y: pt[1] });
        const radiusPct = Math.max(2.6, brush.width * 0.52);
        const hit = findDrawingHitAt(page, pt[0], pt[1], radiusPct + 1.2);
        if (hit) {
          if (onReplaceDrawingFragments) {
            const res = cutLayerWithKnife(hit, pt[0], pt[1], radiusPct);
            if (res.changed) {
              onReplaceDrawingFragments(hit.id, res.fragments);
            }
          } else if (onDeleteLayer) {
            erasedInDragRef.current.add(hit.id);
            onDeleteLayer(hit.id);
          }
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        return;
      }
      setDrawPoints([pt]);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (e.target === e.currentTarget) {
      if (e.pointerType === 'touch' && activeSelectedLayerRef.current) {
        // Delay deselection slightly so if a 2nd finger lands anywhere to pinch-scale
        // the selected item, we never lose the selection before onTouchStart fires!
        preTouchSelectedIdRef.current = activeSelectedLayerRef.current.id;
        if (pendingDeselectTimerRef.current !== null) {
          window.clearTimeout(pendingDeselectTimerRef.current);
        }
        pendingDeselectTimerRef.current = window.setTimeout(() => {
          pendingDeselectTimerRef.current = null;
          if (!multiTouchActiveRef.current && !pinchRef.current) {
            onSelectLayerRef.current(null);
            onEditingTextIdChangeRef.current(null);
            setLayerMenuId(null);
          }
        }, 200);
      } else {
        onSelectLayer(null);
        onEditingTextIdChange(null);
        setLayerMenuId(null);
      }

      // Long-press empty canvas -> quick "Add heading / body text here" popup
      const pt = toCanvasPercent(e.clientX, e.clientY);
      if (pt && !zoomMode && onInsertTextAt && !multiTouchActiveRef.current) {
        cancelEmptyLongPress();
        const startX = e.clientX;
        const startY = e.clientY;
        const timer = window.setTimeout(() => {
          emptyLongPressRef.current = null;
          if (multiTouchActiveRef.current || pinchRef.current || zoomModeRef.current) return;
          try {
            navigator.vibrate?.(16);
          } catch {
            // ignore
          }
          setEmptyCanvasMenu({
            xPct: Math.round(Math.max(4, Math.min(72, pt[0]))),
            yPct: Math.round(Math.max(4, Math.min(84, pt[1]))),
          });
        }, 520);
        emptyLongPressRef.current = { timer, startX, startY, xPct: pt[0], yPct: pt[1] };
      }
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (emptyLongPressRef.current) {
      if (
        Math.hypot(
          e.clientX - emptyLongPressRef.current.startX,
          e.clientY - emptyLongPressRef.current.startY,
        ) > 8
      ) {
        cancelEmptyLongPress();
      }
    }

    if (!drawMode) return;
    if (brush.eraser || brush.knife) {
      const pt = toCanvasPercent(e.clientX, e.clientY);
      if (pt) {
        setEraserCursor({ x: pt[0], y: pt[1] });
        if (e.buttons > 0) {
          const last = lastErasePtRef.current;
          if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.9) {
            return;
          }
          lastErasePtRef.current = pt;
          const radiusPct = Math.max(2.6, brush.width * 0.52);
          if (brush.eraser) {
            const hits = page.layers.filter(
              (l) =>
                l.visible !== false &&
                !l.locked &&
                l.type === 'drawing' &&
                isPointNearDrawingStroke(l, pt[0], pt[1], radiusPct + 1.6),
            );
            for (const hit of hits) {
              const nextMasks = appendEraseCircleToLayer(hit, pt[0], pt[1], radiusPct, last ?? undefined);
              if (!nextMasks.hit) continue;
              if (onEraseDrawingMask) {
                onEraseDrawingMask(hit.id, nextMasks.erasePaths);
              } else {
                onUpdateLayer(hit.id, { erasePaths: nextMasks.erasePaths }, false);
              }
            }
          } else {
            const hit = findDrawingHitAt(page, pt[0], pt[1], radiusPct + 1.2);
            if (hit) {
              if (onReplaceDrawingFragments) {
                const res = cutLayerWithKnife(hit, pt[0], pt[1], radiusPct);
                if (res.changed) {
                  onReplaceDrawingFragments(hit.id, res.fragments);
                }
              } else if (!erasedInDragRef.current.has(hit.id) && onDeleteLayer) {
                erasedInDragRef.current.add(hit.id);
                onDeleteLayer(hit.id);
              }
            }
          }
        }
      }
      return;
    }
    if (drawPoints.length === 0) return;
    const pt = toCanvasPercent(e.clientX, e.clientY);
    if (pt) {
      setDrawPoints((prev) => [...prev, pt]);
    }
  };

  const handleStagePointerUp = () => {
    cancelEmptyLongPress();
    if (pendingDeselectTimerRef.current !== null && !multiTouchActiveRef.current && !pinchRef.current) {
      window.clearTimeout(pendingDeselectTimerRef.current);
      pendingDeselectTimerRef.current = null;
      onSelectLayer(null);
      onEditingTextIdChange(null);
      setLayerMenuId(null);
    }
    if (!drawMode) return;
    if (brush.eraser || brush.knife) {
      erasedInDragRef.current = new Set();
      lastErasePtRef.current = null;
      return;
    }
    if (drawPoints.length === 0) return;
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
    setNodeMenu(null);
    setEmptyCanvasMenu(null);
    onEditingTextIdChange(null);
    onSelectLayer(id);
    setLayerMenuId(id);
    try {
      navigator.vibrate?.(16);
    } catch {
      // ignore
    }
  };

  const handleLayerPointerDown = (e: React.PointerEvent<HTMLDivElement>, layer: Layer) => {
    if (eyedropperTarget || zoomMode || drawMode || editingTextId === layer.id || pinchRef.current) {
      return;
    }
    if (multiTouchActiveRef.current || Date.now() < pinchCooldownUntilRef.current) return;

    const panInstead = shouldPanInsteadOfDrag({
      zoomMode,
      zoom,
      isAlreadySelected: selectedId === layer.id,
      pointerType: e.pointerType,
    });

    const wasAlreadySelected = selectedId === layer.id;
    layerPointerDownRef.current = {
      id: layer.id,
      x: e.clientX,
      y: e.clientY,
      pointerType: e.pointerType,
      moved: false,
      wasPanPassThrough: panInstead,
      wasAlreadySelected,
    };

    if (panInstead) return;

    e.stopPropagation();
    setLayerMenuId(null);
    setNodeMenu(null);
    setEmptyCanvasMenu(null);

    if (pendingDeselectTimerRef.current !== null) {
      window.clearTimeout(pendingDeselectTimerRef.current);
      pendingDeselectTimerRef.current = null;
    }
    preTouchSelectedIdRef.current = selectedId;
    if (!wasAlreadySelected) {
      lastSelectionAtRef.current = Date.now();
    }
    onSelectLayer(layer.id);
    activeSelectedLayerRef.current = layer.visible !== false && !layer.locked ? layer : null;
    if (layer.locked || !canvasRef.current) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    pendingPatchRef.current = null;

    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (layer.type === 'text' && wasAlreadySelected && e.pointerType === 'touch') {
      longPressTimerRef.current = window.setTimeout(() => {
        if (multiTouchActiveRef.current || pinchRef.current || zoomModeRef.current) return;
        longPressTimerRef.current = null;
        pendingPatchRef.current = null;
        setInteraction(null);
        try {
          navigator.vibrate?.(18);
        } catch {
          // ignore
        }
        onEditingTextIdChange(layer.id);
      }, 520);
    } else if (is3DLayer(layer)) {
      longPressTimerRef.current = window.setTimeout(() => {
        if (multiTouchActiveRef.current || pinchRef.current || zoomModeRef.current) return;
        longPressTimerRef.current = null;
        pendingPatchRef.current = null;
        setInteraction(null);
        try {
          navigator.vibrate?.(18);
        } catch {
          // ignore
        }
        setMeshEditLayerId(layer.id);
      }, 480);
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
    if (eyedropperTarget || zoomMode || drawMode || editingTextId === layer.id) return;
    if (multiTouchActiveRef.current || pinchRef.current || Date.now() < pinchCooldownUntilRef.current) {
      return;
    }
    if (down.moved || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) {
      return;
    }

    e.stopPropagation();
    const now = Date.now();
    const prev = tapTrackerRef.current;
    const nextCount = prev && prev.id === layer.id && now - prev.lastTime < 520 ? prev.count + 1 : 1;
    tapTrackerRef.current = { id: layer.id, count: nextCount, lastTime: now };

    if (nextCount >= 3) {
      if (pendingDeselectTimerRef.current !== null) {
        window.clearTimeout(pendingDeselectTimerRef.current);
        pendingDeselectTimerRef.current = null;
      }
      if (layer.type === 'text' && layer.linkedChainId && onTripleTapLinkedText) {
        onTripleTapLinkedText(layer.id);
        return;
      }
      openLayerMenu(layer.id);
      return;
    }

    if (nextCount === 2) {
      if (pendingDeselectTimerRef.current !== null) {
        window.clearTimeout(pendingDeselectTimerRef.current);
        pendingDeselectTimerRef.current = null;
      }
      if (layer.type === 'text' && !layer.isSymbol && !layer.locked) {
        if (pendingEditTapTimerRef.current !== null) {
          window.clearTimeout(pendingEditTapTimerRef.current);
        }
        pendingEditTapTimerRef.current = window.setTimeout(() => {
          pendingEditTapTimerRef.current = null;
          if (multiTouchActiveRef.current || pinchRef.current || zoomModeRef.current) return;
          onEditingTextIdChangeRef.current(layer.id);
        }, 220);
      }
      return;
    }

    if (!down.wasAlreadySelected) {
      onSelectLayer(layer.id);
      lastSelectionAtRef.current = now;
    } else if (!down.moved) {
      // Single tap on an already-selected item deselects it (cancelled if user double/triple taps)
      if (pendingDeselectTimerRef.current !== null) {
        window.clearTimeout(pendingDeselectTimerRef.current);
      }
      pendingDeselectTimerRef.current = window.setTimeout(() => {
        pendingDeselectTimerRef.current = null;
        if (multiTouchActiveRef.current || pinchRef.current || zoomModeRef.current) return;
        onSelectLayerRef.current(null);
      }, 240);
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
      // ignore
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
      // ignore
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

  const startDrawingMove = (e: React.PointerEvent<HTMLButtonElement>, layer: Layer) => {
    e.stopPropagation();
    e.preventDefault();
    if (layer.locked || !canvasRef.current) return;
    setNodeMenu(null);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    pendingPatchRef.current = null;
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

  const startNodeDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    layer: Layer,
    nodeIndex: number,
    absNodes: DrawingNode[],
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (layer.locked || !canvasRef.current) return;
    setNodeMenu(null);
    cancelNodeLongPress();

    const startX = e.clientX;
    const startY = e.clientY;
    const dot = absNodes[nodeIndex];
    const timer = window.setTimeout(() => {
      nodeLongPressRef.current = null;
      activePointerIdRef.current = null;
      pendingPatchRef.current = null;
      setInteraction(null);
      try {
        navigator.vibrate?.(16);
      } catch {
        // ignore
      }
      setNodeMenu({
        layerId: layer.id,
        nodeIndex,
        xPct: dot?.x ?? 50,
        yPct: dot?.y ?? 50,
      });
    }, 480);

    nodeLongPressRef.current = { timer, startX, startY, moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    pendingPatchRef.current = null;
    activePointerIdRef.current = e.pointerId;
    setInteraction({
      kind: 'node',
      id: layer.id,
      nodeIndex,
      absNodes,
      origCenterX: layer.x + layer.w / 2,
      origCenterY: layer.y + layer.h / 2,
      rotate: layer.rotate || 0,
      flipX: Boolean(layer.flipX),
      flipY: Boolean(layer.flipY),
      rect: canvasRef.current.getBoundingClientRect(),
    });
  };

  const applyDrawingNodesUpdate = (layer: Layer, absNodes: DrawingNode[], recordUndo = true) => {
    const repacked = repackDrawingNodes(absNodes);
    onUpdateLayer(
      layer.id,
      {
        x: repacked.x,
        y: repacked.y,
        w: repacked.w,
        h: repacked.h,
        nodes: repacked.nodes,
        path: repacked.path,
      },
      recordUndo,
    );
  };

  const renderedWidth = Math.round(canvasWidth * (zoom / 100));
  const textScale = renderedWidth / 620;
  const offPageCount = page.layers.filter(
    (l) => l.visible !== false && !l.locked && !l.allowOutOfBounds && isLayerOutOfView(l),
  ).length;
  const showBleedPrompt =
    !drawMode &&
    !zoomMode &&
    !eyedropperTarget &&
    !editingLayer &&
    Boolean(activeSelectedLayer) &&
    !activeSelectedLayer?.allowOutOfBounds &&
    Boolean(activeSelectedLayer && isLayerOutOfView(activeSelectedLayer));

  const getVisiblePageRect = useCallback((): VisiblePageRect | null => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return null;
    const wrapRect = wrap.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return null;
    const leftPx = Math.max(canvasRect.left, wrapRect.left);
    const topPx = Math.max(canvasRect.top, wrapRect.top);
    const rightPx = Math.min(canvasRect.right, wrapRect.right);
    const bottomPx = Math.min(canvasRect.bottom, wrapRect.bottom);
    if (rightPx <= leftPx || bottomPx <= topPx) return null;
    return {
      leftPct: ((leftPx - canvasRect.left) / canvasRect.width) * 100,
      topPct: ((topPx - canvasRect.top) / canvasRect.height) * 100,
      widthPct: ((rightPx - leftPx) / canvasRect.width) * 100,
      heightPct: ((bottomPx - topPx) / canvasRect.height) * 100,
    };
  }, []);

  useEffect(() => {
    if (!visibleRectGetterRef) return;
    visibleRectGetterRef.current = getVisiblePageRect;
    return () => {
      visibleRectGetterRef.current = null;
    };
  }, [visibleRectGetterRef, getVisiblePageRect]);

  useEffect(() => {
    if (!editingTextId) {
      setQuickAddForm(null);
    } else {
      setQuickAddForm((prev) => (prev && prev.layerId === editingTextId ? prev : null));
    }
  }, [editingTextId]);

  useEffect(() => {
    if (quickAddForm) {
      window.setTimeout(() => quickAddNameInputRef.current?.focus(), 20);
    }
  }, [Boolean(quickAddForm)]);

  const mentionMatch = editingLayer
    ? detectStoryMentionQuery(editingLayer.text || '', textSelection.start)
    : null;
  const activeQuickAdd =
    quickAddForm && editingLayer && quickAddForm.layerId === editingLayer.id
      ? quickAddForm
      : null;
  const effectiveMentionMatch = activeQuickAdd ? activeQuickAdd.match : mentionMatch;
  const mentionEntries = effectiveMentionMatch
    ? filterStoryBibleEntries(storyBible, effectiveMentionMatch.category, effectiveMentionMatch.query)
    : [];
  const mentionCatMeta = effectiveMentionMatch
    ? STORY_BIBLE_CATEGORIES.find((c) => c.id === effectiveMentionMatch.category)
    : null;

  const stageTouchAction =
    zoomMode
      ? 'pan-x pan-y'
      : drawMode || eyedropperTarget || activeSelectedLayer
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

  // Bottom strip windowing (safe for 13,000+ pages!)
  const totalPages = book.pages.length;
  const STRIP_RADIUS = 24;
  const stripStart = totalPages > 50 ? Math.max(0, pageIndex - STRIP_RADIUS) : 0;
  const stripEnd =
    totalPages > 50 ? Math.min(totalPages, stripStart + STRIP_RADIUS * 2 + 1) : totalPages;
  const visibleStripPages = book.pages.slice(stripStart, stripEnd);

  const handleStripJump = () => {
    const n = Number.parseInt(stripJumpDraft, 10);
    if (!Number.isFinite(n)) return;
    onSelectPage(Math.max(0, Math.min(totalPages - 1, n - 1)));
    setStripJumpDraft('');
  };

  return (
    <section className="relative flex min-w-0 flex-1 flex-col bg-[#eae7e1] dark:bg-[#0d0f14] overflow-hidden">
      {/* Compact Canvas Toolbar */}
      {!hideCanvasToolbar && (
        <div
          className={`flex shrink-0 items-center justify-between gap-0.5 sm:gap-1 border-b border-neutral-200/80 dark:border-white/[0.06] bg-white/70 dark:bg-[#12151d]/80 px-1 sm:px-2 backdrop-blur-sm overflow-x-auto ${
            layoutProfile.chromeCompact ? 'h-9' : 'h-10 sm:h-11'
          }`}
        >
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              className="flex h-7 w-6 sm:w-6.5 items-center justify-center rounded text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo"
              title="Redo (Ctrl+Shift+Z)"
              className="flex h-7 w-6 sm:w-6.5 items-center justify-center rounded text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <span className="hidden sm:inline mx-0.5 h-4 w-px bg-neutral-200 dark:bg-white/10" />
            <button
              type="button"
              onClick={() => onZoomChange(100)}
              title="Fit page"
              aria-label="Fit page"
              className="inline-flex h-7 items-center gap-1 rounded px-1 sm:px-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Fit</span>
            </button>
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(MIN_ZOOM, zoom - 15))}
              aria-label="Zoom out"
              className="flex h-7 w-5 sm:w-6 items-center justify-center rounded text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]"
            >
              <Minus className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </button>
            <span className="w-7.5 sm:w-9.5 text-center font-mono text-[9.5px] sm:text-[10.5px] tabular-nums text-neutral-600 dark:text-neutral-400">
              {zoom}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(MAX_ZOOM, zoom + 15))}
              aria-label="Zoom in"
              className="flex h-7 w-5 sm:w-6 items-center justify-center rounded text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]"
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
                  setNodeMenu(null);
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
                  ? `Restore ${offPageCount} extended layer${offPageCount === 1 ? '' : 's'} back inside the page`
                  : 'Restore selected or off-page layers back inside the page'
              }
              className={`inline-flex h-7 items-center gap-0.5 sm:gap-1 rounded px-1 sm:px-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onToggleGuides}
              aria-label="Toggle margin safe guides"
              title="Toggle margin safe guides"
              className={`inline-flex h-7 w-6 sm:w-7 lg:w-auto items-center justify-center gap-1 rounded lg:px-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                showGuides
                  ? 'bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Guides</span>
            </button>
            <button
              type="button"
              onClick={onToggleGridSnap}
              aria-label="Snap layers to grid while dragging"
              title="Snap layers to grid while dragging"
              className={`inline-flex h-7 w-6 sm:w-7 lg:w-auto items-center justify-center gap-1 rounded lg:px-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                gridSnap
                  ? 'bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
              }`}
            >
              <Magnet className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Snap</span>
            </button>
            <span className="hidden sm:inline mx-0.5 h-4 w-px bg-neutral-200 dark:bg-white/10" />
            <button
              type="button"
              onClick={cycleLayoutMode}
              title={layoutTitle}
              aria-label={layoutTitle}
              className="sm:hidden inline-flex h-7 w-6 items-center justify-center rounded border border-neutral-200/80 dark:border-white/10 bg-neutral-100/80 dark:bg-white/[0.04] text-[#9a6b2b] dark:text-[#e5b874]"
            >
              <LayoutIcon
                className={`h-3.5 w-3.5 ${layoutPreference === 'landscape' ? 'rotate-90' : ''}`}
              />
            </button>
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
            <span className="hidden sm:inline mx-0.5 h-4 w-px bg-neutral-200 dark:bg-white/10" />
            <button
              type="button"
              onClick={onAddPage}
              aria-label="Add page"
              className="inline-flex h-7 w-6 sm:w-7 lg:w-auto items-center justify-center gap-1 rounded lg:px-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Page</span>
            </button>
            <button
              type="button"
              onClick={onToggleStrip}
              title="Toggle page strip"
              aria-label={`Toggle page strip (${book.pages.length} pages)`}
              className={`inline-flex h-7 items-center gap-0.5 sm:gap-1 rounded px-1 sm:px-1.5 text-xs font-medium whitespace-nowrap ${
                effectiveShowStrip
                  ? 'bg-neutral-200/80 dark:bg-white/[0.08] text-neutral-900 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="font-mono text-[10px] sm:text-[11px] tabular-nums">
                {book.pages.length}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Formatting-only toolbar while editing canvas text */}
      {editingLayer && (
        <TextEditorBar
          layer={editingLayer}
          compact={layoutProfile.chromeCompact || layoutProfile.isKeyboardOpen || focusTextEditing}
          selection={textSelection}
          minCharCapacity={computeMinTextBoxCapacity({
            pageWidthPx: 620,
            pageHeightPx: 620 / Math.max(0.2, aspect),
            boxWidthPct: editingLayer.w,
            fontSize: editingLayer.fontSize ?? 15,
            lineHeight: editingLayer.lineHeight ?? 1.5,
          })}
          uploadedFonts={uploadedFonts}
          onTriggerFontUpload={onTriggerFontUpload}
          onUpdate={(patch, rec) => onUpdateLayer(editingLayer.id, patch, rec)}
          onDone={() => onEditingTextIdChange(null)}
        />
      )}

      {/* Story Bible @/ch Mention Autocomplete Picker + Inline Quick-Add Form */}
      {editingLayer && effectiveMentionMatch && (
        <div
          role="listbox"
          aria-label={`Story Bible ${mentionCatMeta?.label || ''}`}
          className="sf-panel z-40 flex flex-col gap-1.5 border-b border-[#d9a45b]/50 bg-white dark:bg-[#171b25] px-3 py-2 shadow-lg"
        >
          <div className="flex items-center justify-between text-[10px] font-semibold text-[#9a6b2b] dark:text-[#e5b874]">
            <span className="inline-flex items-center gap-1">
              <BookMarked className="h-3 w-3" />
              {mentionCatMeta?.label || 'Story Bible'} ({effectiveMentionMatch.shortcut})
            </span>
            {effectiveMentionMatch.query && !activeQuickAdd && (
              <span className="font-mono text-neutral-500">Filter: “{effectiveMentionMatch.query}”</span>
            )}
          </div>

          {activeQuickAdd ? (
            <form
              data-bible-quick-add-form=""
              onSubmit={(e) => {
                e.preventDefault();
                const trimmedName = activeQuickAdd.name.trim();
                if (!trimmedName) {
                  quickAddNameInputRef.current?.focus();
                  return;
                }
                const trimmedSynopsis = activeQuickAdd.synopsis.trim();
                const { layerId, match } = activeQuickAdd;
                setQuickAddForm(null);
                onQuickAddBibleEntry?.(layerId, match, trimmedName, trimmedSynopsis);
              }}
              className="flex flex-col gap-2 rounded-lg border border-[#d9a45b]/60 bg-[#d9a45b]/10 p-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <input
                  ref={quickAddNameInputRef}
                  type="text"
                  data-bible-quick-add-name=""
                  value={activeQuickAdd.name}
                  onChange={(e) =>
                    setQuickAddForm((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setQuickAddForm(null);
                    }
                  }}
                  placeholder={mentionCatMeta?.namePlaceholder || `New ${mentionCatMeta?.singular || 'entry'} name`}
                  aria-label={`${mentionCatMeta?.singular || 'Entry'} name`}
                  className="h-8 w-full rounded-md border border-neutral-300 dark:border-white/20 bg-white dark:bg-[#0f1116] px-2.5 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-[#d9a45b] focus:outline-none"
                />
                <input
                  type="text"
                  data-bible-quick-add-synopsis=""
                  value={activeQuickAdd.synopsis}
                  onChange={(e) =>
                    setQuickAddForm((prev) => (prev ? { ...prev, synopsis: e.target.value } : prev))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setQuickAddForm(null);
                    }
                  }}
                  placeholder={`Synopsis (optional)`}
                  aria-label={`${mentionCatMeta?.singular || 'Entry'} synopsis (optional)`}
                  className="h-8 w-full rounded-md border border-neutral-300 dark:border-white/20 bg-white dark:bg-[#0f1116] px-2.5 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-[#d9a45b] focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuickAddForm(null)}
                  className="h-7 rounded-md border border-neutral-300 dark:border-white/15 px-2.5 text-[11px] font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-bible-quick-add-submit=""
                  disabled={!activeQuickAdd.name.trim()}
                  className="h-7 rounded-md bg-[#d9a45b] px-3 text-[11px] font-bold text-[#111318] hover:bg-[#e5b46e] disabled:opacity-45"
                >
                  Save &amp; Insert
                </button>
              </div>
            </form>
          ) : (
            <>
              {mentionEntries.length === 0 ? (
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  No {mentionCatMeta?.label.toLowerCase()} match yet.
                </p>
              ) : (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {mentionEntries.slice(0, 8).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      role="option"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onInsertStoryMention?.(editingLayer.id, effectiveMentionMatch, entry)}
                      className="flex max-w-[200px] shrink-0 flex-col items-start rounded-md border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1 text-left hover:border-[#d9a45b] hover:bg-[#d9a45b]/10 transition-colors"
                    >
                      <span className="truncate max-w-full text-xs font-bold text-neutral-900 dark:text-neutral-100">
                        {entry.name}
                      </span>
                      {entry.synopsis && (
                        <span className="truncate max-w-full text-[10px] text-neutral-500 dark:text-neutral-400">
                          {entry.synopsis}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
              {onQuickAddBibleEntry && (
                <div className="flex items-center pt-0.5">
                  <button
                    type="button"
                    data-bible-quick-add-open=""
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setQuickAddForm({
                        layerId: editingLayer.id,
                        match: effectiveMentionMatch,
                        name: (effectiveMentionMatch.query || '').trim(),
                        synopsis: '',
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-[#d9a45b]/70 bg-[#d9a45b]/15 px-2.5 py-1 text-[11px] font-semibold text-[#8c5d1c] dark:text-[#FFFC00] hover:bg-[#d9a45b]/25 transition-colors"
                  >
                    <Plus className="h-3 w-3" />
                    {effectiveMentionMatch.query.trim()
                      ? `Add “${effectiveMentionMatch.query.trim()}” to ${mentionCatMeta?.singular || 'Bible'}`
                      : `Add new ${mentionCatMeta?.singular || 'entry'}`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Canvas Eyedropper Sampling Banner */}
      {eyedropperTarget && (
        <div
          role="region"
          aria-label="Eyedropper active"
          className="absolute left-1/2 top-12 z-40 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-[#d9a45b] bg-[#14171f]/95 px-3 py-1.5 text-xs text-[#f2f0ec] shadow-xl whitespace-nowrap"
        >
          <Pipette className="h-3.5 w-3.5 text-[#d9a45b]" />
          <span>Tap anywhere on page to sample color</span>
          <button
            type="button"
            onClick={() => onCancelEyedropper?.()}
            className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-medium hover:bg-white/20"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Live Brush Floating Bar (7 Brush Styles + Unified Eraser + Separate Knife) */}
      {drawMode && (
        <div
          style={{
            transform: `translate(calc(-50% + ${drawBarDrag.offset.x}px), ${drawBarDrag.offset.y}px)`,
          }}
          className="sf-panel absolute left-1/2 top-12 z-30 flex w-max max-w-[95vw] flex-col gap-1.5 rounded-xl border border-neutral-200 dark:border-white/12 bg-white/95 dark:bg-[#1a1d27]/95 px-3 py-2 shadow-xl backdrop-blur-sm"
        >
          <div
            {...drawBarDrag.handleProps}
            title={drawBarDrag.locked ? 'Bar locked in place — tap lock icon to move' : 'Drag empty header area to reposition'}
            className={`flex flex-wrap items-center justify-between gap-2 select-none ${
              drawBarDrag.locked ? 'cursor-default' : 'cursor-move'
            }`}
          >
            <div className="flex items-center gap-1 text-xs font-semibold text-neutral-800 dark:text-neutral-100 whitespace-nowrap">
              <GripVertical className={`h-3.5 w-3.5 ${drawBarDrag.locked ? 'opacity-20' : 'opacity-50'}`} />
              <PenTool className="h-3.5 w-3.5 text-[#d9a45b]" />
              <span>{brush.knife ? 'Knife' : brush.eraser ? 'Eraser' : 'Draw'}</span>
            </div>
            <button
              type="button"
              disabled={brush.eraser || Boolean(brush.knife)}
              onClick={() => setCanvasWheelTarget('brush')}
              aria-label="Brush color"
              title="Open spin color wheel for brush"
              className="h-6 w-7 shrink-0 cursor-pointer rounded border border-neutral-300 dark:border-white/25 p-0.5 bg-neutral-100 dark:bg-white/10 disabled:opacity-40"
            >
              <span style={{ backgroundColor: brush.color }} className="block h-full w-full rounded-[3px]" />
            </button>
            <PrecisionHoldSlider
              compact
              label="Size"
              ariaLabel="Brush size"
              min={1}
              max={24}
              unit="px"
              value={brush.width}
              onChange={(val) => onBrushChange({ ...brush, width: val })}
            />
            <button
              type="button"
              aria-pressed={brush.eraser && !brush.knife}
              onClick={() =>
                onBrushChange({ ...brush, eraser: !(brush.eraser && !brush.knife), knife: false })
              }
              title="Smooth circular eraser (keeps drawing as one layer)"
              className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-xs font-medium transition-colors ${
                brush.eraser && !brush.knife
                  ? 'border-[#d9a45b] bg-[#d9a45b] text-[#111318]'
                  : 'border-neutral-200 dark:border-white/15 text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Eraser</span>
            </button>
            <button
              type="button"
              aria-pressed={Boolean(brush.knife)}
              onClick={() =>
                onBrushChange({ ...brush, knife: !brush.knife, eraser: false })
              }
              title="Knife tool — cuts strokes into separate layers"
              className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-xs font-medium transition-colors ${
                brush.knife
                  ? 'border-[#d9a45b] bg-[#d9a45b] text-[#111318]'
                  : 'border-neutral-200 dark:border-white/15 text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]'
              }`}
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>Knife</span>
            </button>
            <button
              type="button"
              data-popup-lock="draw-bar"
              aria-pressed={drawBarDrag.locked}
              aria-label={drawBarDrag.locked ? 'Unlock toolbar position' : 'Lock toolbar position'}
              title={drawBarDrag.locked ? 'Unlock toolbar so you can move it' : 'Lock toolbar in this spot'}
              onClick={drawBarDrag.toggleLock}
              className={`inline-flex h-7 w-7 items-center justify-center rounded border transition-colors ${
                drawBarDrag.locked
                  ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#FFFC00]'
                  : 'border-neutral-200 dark:border-white/15 text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]'
              }`}
            >
              {drawBarDrag.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onExitDrawMode}
              className="inline-flex h-7 items-center gap-1 rounded bg-neutral-100 dark:bg-white/10 px-2.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-white/20"
            >
              <X className="h-3 w-3" />
              <span>Done</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 border-t border-neutral-200/70 dark:border-white/[0.06] pt-1.5">
            {BRUSH_STYLE_OPTIONS.map((opt) => {
              const active = !brush.eraser && !brush.knife && brush.style === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.desc}
                  onClick={() =>
                    onBrushChange({ ...brush, style: opt.id, eraser: false, knife: false })
                  }
                  className={`rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    active
                      ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
                      : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Zoom & Pan Mode Floating Bar */}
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

      {/* Triple-tap / Triple-click Layer Actions Popup (including Z-order for ALL layers & drawings) */}
      {menuLayer && (
        <div
          role="menu"
          aria-label={`Actions for ${menuLayer.name}`}
          style={{
            transform: `translate(calc(-50% + ${layerMenuDrag.offset.x}px), ${layerMenuDrag.offset.y}px)`,
          }}
          className="sf-panel absolute left-1/2 top-14 z-50 w-max max-w-[94vw] rounded-xl border border-[#d9a45b]/60 bg-white/98 dark:bg-[#181c26]/98 shadow-2xl overflow-hidden"
        >
          <div
            {...layerMenuDrag.handleProps}
            title={layerMenuDrag.locked ? 'Menu locked in place' : 'Drag menu to reposition'}
            className={`flex items-center justify-between gap-4 border-b border-neutral-200/80 dark:border-white/10 px-3 py-1.5 select-none ${
              layerMenuDrag.locked ? 'cursor-default' : 'cursor-move'
            }`}
          >
            <div className="flex items-center gap-1 min-w-0">
              <GripVertical className={`h-3 w-3 shrink-0 ${layerMenuDrag.locked ? 'opacity-20' : 'opacity-50'}`} />
              <span className="max-w-[200px] truncate text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">
                {menuLayer.name}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-popup-lock="layer-menu"
                aria-pressed={layerMenuDrag.locked}
                aria-label={layerMenuDrag.locked ? 'Unlock menu position' : 'Lock menu position'}
                title={layerMenuDrag.locked ? 'Unlock menu so you can move it' : 'Lock menu in this spot'}
                onClick={layerMenuDrag.toggleLock}
                className={`flex h-5 w-5 items-center justify-center rounded ${
                  layerMenuDrag.locked
                    ? 'bg-[#d9a45b]/25 text-[#9a6b2b] dark:text-[#FFFC00]'
                    : 'text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-white/10'
                }`}
              >
                {layerMenuDrag.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              </button>
              <button
                type="button"
                aria-label="Close layer menu"
                onClick={() => setLayerMenuId(null)}
                className="flex h-5 w-5 items-center justify-center rounded text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-white/10"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-0.5 p-1.5">
            {menuLayer.type === 'text' && !menuLayer.isSymbol && !menuLayer.locked && (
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
          {onReorderLayerOrder && page.layers.length > 1 && (
            <div className="flex items-center justify-center gap-1 border-t border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] px-2 py-1">
              <span className="mr-1 text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                Order:
              </span>
              {(
                [
                  { mode: 'front', label: 'Front', icon: ArrowUpToLine },
                  { mode: 'up', label: 'Up', icon: ArrowUp },
                  { mode: 'down', label: 'Down', icon: ArrowDown },
                  { mode: 'back', label: 'Back', icon: ArrowDownToLine },
                ] as const
              ).map(({ mode, label, icon: Icon }) => (
                <button
                  key={mode}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const targetId = menuLayer.id;
                    setLayerMenuId(null);
                    onReorderLayerOrder(targetId, mode);
                  }}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-[#d9a45b]/20"
                >
                  <Icon className="h-3 w-3 text-[#9a6b2b] dark:text-[#e5b874]" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Smart Out-of-Bounds Bleed Prompt */}
      {showBleedPrompt && activeSelectedLayer && (
        <div
          role="region"
          aria-label="Out of bounds confirmation"
          className="absolute bottom-3 left-1/2 z-40 flex w-max max-w-[94vw] -translate-x-1/2 items-center gap-2.5 rounded-lg border border-[#d9a45b]/70 bg-[#14171f]/95 px-3 py-2 text-xs text-[#f2f0ec] shadow-2xl"
        >
          <span className="font-medium">Extended past page — keep bleed?</span>
          <button
            type="button"
            onClick={() => onApproveOutOfBounds?.(activeSelectedLayer.id)}
            className="rounded bg-[#d9a45b] px-2.5 py-1 text-[11px] font-semibold text-[#111318] hover:bg-[#e5b46e]"
          >
            Yes, keep
          </button>
          <button
            type="button"
            onClick={() => onRestoreSafeBounds?.(activeSelectedLayer.id)}
            className="rounded border border-white/20 px-2.5 py-1 text-[11px] font-medium text-neutral-200 hover:bg-white/10"
          >
            No, restore
          </button>
        </div>
      )}

      {/* Main Drafting Desk */}
      <div
        ref={wrapRef}
        data-testid="canvas-stage-wrapper"
        style={{ touchAction: stageTouchAction, overscrollBehavior: 'contain' }}
        className={`sf-backdrop studio-dot-grid relative flex flex-1 overflow-auto ${deskPadClass} ${
          eyedropperTarget
            ? 'cursor-crosshair'
            : zoomMode
              ? 'cursor-grab active:cursor-grabbing'
              : ''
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
            if (e.pointerType === 'touch' && activeSelectedLayerRef.current) {
              preTouchSelectedIdRef.current = activeSelectedLayerRef.current.id;
              if (pendingDeselectTimerRef.current !== null) {
                window.clearTimeout(pendingDeselectTimerRef.current);
              }
              pendingDeselectTimerRef.current = window.setTimeout(() => {
                pendingDeselectTimerRef.current = null;
                if (!multiTouchActiveRef.current && !pinchRef.current) {
                  onSelectLayerRef.current(null);
                  onEditingTextIdChangeRef.current(null);
                  setLayerMenuId(null);
                  setNodeMenu(null);
                  setEmptyCanvasMenu(null);
                }
              }, 200);
            } else {
              onSelectLayer(null);
              onEditingTextIdChange(null);
              setLayerMenuId(null);
              setNodeMenu(null);
              setEmptyCanvasMenu(null);
            }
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
          if (pendingDeselectTimerRef.current !== null && !multiTouchActiveRef.current && !pinchRef.current) {
            window.clearTimeout(pendingDeselectTimerRef.current);
            pendingDeselectTimerRef.current = null;
            onSelectLayer(null);
            onEditingTextIdChange(null);
            setLayerMenuId(null);
            setNodeMenu(null);
            setEmptyCanvasMenu(null);
          }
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
          onPointerLeave={() => setEraserCursor(null)}
          onPointerCancel={handleStagePointerUp}
          style={{
            width: `${renderedWidth}px`,
            aspectRatio: `${book.pageSize?.width || 8.5} / ${book.pageSize?.height || 11}`,
            background: page.background || '#fffdf8',
            touchAction: stageTouchAction,
          }}
          className={`m-auto relative shrink-0 shadow-[0_24px_70px_rgba(0,0,0,0.28)] dark:shadow-[0_28px_80px_rgba(0,0,0,0.62)] transition-shadow ${
            drawMode || eyedropperTarget ? 'cursor-crosshair ring-2 ring-[#d9a45b]' : ''
          }`}
        >
          {/* Margin & center alignment guides */}
          {showGuides && (
            <div className="pointer-events-none absolute inset-[7%] z-10 border border-dashed border-[#8a704c]/40" />
          )}
          {guides.v && (
            <div className="pointer-events-none absolute inset-y-0 left-1/2 z-30 w-px -translate-x-1/2 bg-[#d9a45b]" />
          )}
          {guides.h && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 z-30 h-px -translate-y-1/2 bg-[#d9a45b]" />
          )}

          {/* Layer Stack */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            {page.layers.map((layer) => {
              if (layer.visible === false) return null;
              const isInteracting = interaction?.id === layer.id;
              const isEditing = editingTextId === layer.id;
              const isSelected = layer.id === selectedId;
              const allowDirectTouchDrag =
                !layer.locked &&
                !drawMode &&
                !eyedropperTarget &&
                !isEditing &&
                !zoomMode &&
                (zoom <= 100 || isSelected);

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
                    if (eyedropperTarget || zoomMode || drawMode || editingTextId === layer.id) return;
                    if (e.detail === 3) {
                      e.stopPropagation();
                      if (layer.type === 'text' && layer.linkedChainId && onTripleTapLinkedText) {
                        onTripleTapLinkedText(layer.id);
                        return;
                      }
                      openLayerMenu(layer.id);
                    }
                  }}
                  onDoubleClick={(e) => {
                    if (
                      eyedropperTarget ||
                      zoomMode ||
                      multiTouchActiveRef.current ||
                      Date.now() < pinchCooldownUntilRef.current
                    ) {
                      return;
                    }
                    if (layer.type === 'text' && !layer.isSymbol && !layer.locked) {
                      e.stopPropagation();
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
                    pointerEvents:
                      zoomMode || eyedropperTarget || drawMode
                        ? 'none'
                        : layer.type === 'drawing' && !isSelected
                          ? 'none'
                          : 'auto',
                    willChange: isInteracting ? 'left, top, width, height, transform' : undefined,
                    zIndex: isEditing ? 35 : undefined,
                  }}
                  className={`absolute ${
                    eyedropperTarget
                      ? 'cursor-crosshair'
                      : zoomMode
                        ? 'cursor-grab'
                        : layer.locked
                          ? 'cursor-default'
                          : isEditing
                            ? 'cursor-text'
                            : isInteracting
                              ? 'cursor-grabbing'
                              : 'cursor-grab'
                  } ${
                    zoomMode || eyedropperTarget || isSelected || isEditing || layer.type === 'drawing'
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
                    pendingCaretPos={isEditing ? pendingCaretPos : null}
                    onTextChange={(nextText, nextSpans) => {
                      onUpdateLayer(
                        layer.id,
                        { text: nextText, textSpans: nextSpans, isPlaceholder: false },
                        true,
                      );
                    }}
                    onSelectionChange={(range) => {
                      setTextSelection((prev) =>
                        prev.start === range.start && prev.end === range.end ? prev : range,
                      );
                    }}
                    onOverflowCheck={({ scrollHeight, clientHeight, text }) => {
                      // Use canonical unzoomed page dimensions so every text box has a fixed,
                      // consistent minimum character limit regardless of zoom or phone screen size.
                      const minCap = computeMinTextBoxCapacity({
                        pageWidthPx: 620,
                        pageHeightPx: 620 / Math.max(0.2, aspect),
                        boxWidthPct: layer.w,
                        fontSize: layer.fontSize ?? 15,
                        lineHeight: layer.lineHeight ?? 1.5,
                      });
                      if (text.length <= minCap) {
                        overflowNotifiedLenRef.current[layer.id] = 0;
                        return;
                      }
                      const prevLen = overflowNotifiedLenRef.current[layer.id] ?? 0;
                      const rePromptGap = Math.max(40, Math.round(minCap * 0.1));
                      if (prevLen === 0 || text.length - prevLen >= rePromptGap) {
                        overflowNotifiedLenRef.current[layer.id] = text.length;
                        const visibleFraction = Math.max(
                          0.2,
                          Math.min(
                            0.95,
                            scrollHeight > clientHeight + 4
                              ? clientHeight / Math.max(1, scrollHeight)
                              : minCap / Math.max(1, text.length),
                          ),
                        );
                        onTextOverflow(layer.id, text, visibleFraction, minCap);
                      }
                    }}
                    onFinishEdit={() => onEditingTextIdChange(null)}
                  />
                </div>
              );
            })}
          </div>

          {/* Interactive Vector Node Dots for Selected Drawing Layer (NO rectangular bounding box!) */}
          {(() => {
            const sel =
              !drawMode && !eyedropperTarget && selectedId
                ? page.layers.find((l) => l.id === selectedId && l.visible !== false)
                : null;
            if (!sel || sel.type !== 'drawing' || zoomMode) return null;

            const absNodes = getLayerAbsNodes(sel);
            const normNodes =
              Array.isArray(sel.nodes) && sel.nodes.length >= 2
                ? sel.nodes
                : absNodes.map((n) => ({
                    x: ((n.x - sel.x) / Math.max(0.1, sel.w)) * 100,
                    y: ((n.y - sel.y) / Math.max(0.1, sel.h)) * 100,
                    mode: n.mode || 'smooth',
                  }));
            return (
              <div className="pointer-events-none absolute inset-0 z-30">
                {/* Subtle Move / Actions grip above stroke without drawing any rectangular outline */}
                {!sel.locked && (
                  <button
                    type="button"
                    data-drawing-move=""
                    aria-label={`Move ${sel.name}`}
                    style={{
                      left: `${sel.x + sel.w / 2}%`,
                      top: `${Math.max(1, sel.y - 4)}%`,
                      touchAction: 'none',
                    }}
                    onPointerDown={(e) => startDrawingMove(e, sel)}
                    className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full inline-flex items-center gap-1 rounded bg-[#14171f]/90 px-2 py-0.5 text-[10px] font-semibold text-[#f2d09a] ring-1 ring-[#d9a45b]/70 shadow-md hover:bg-[#1f2432] whitespace-nowrap cursor-grab active:cursor-grabbing"
                  >
                    <Move className="h-2.5 w-2.5 text-[#d9a45b]" />
                    <span>{sel.name}</span>
                  </button>
                )}

                {/* Skeleton Spine + On-Curve Draggable Dots in exact layer box + transform */}
                <div
                  data-drawing-overlay=""
                  style={{
                    left: `${sel.x}%`,
                    top: `${sel.y}%`,
                    width: `${sel.w}%`,
                    height: `${sel.h}%`,
                    transform: buildLayerTransform(sel) || undefined,
                  }}
                  className="pointer-events-none absolute"
                >
                  <svg
                    data-drawing-skeleton=""
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none block h-full w-full overflow-visible"
                  >
                    <path
                      d={sel.path || ''}
                      fill="none"
                      stroke="rgba(217, 164, 91, 0.92)"
                      strokeWidth="1.6"
                      strokeDasharray="3.5 2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>

                  {!sel.locked &&
                    normNodes.map((node, nodeIdx) => (
                      <button
                        key={`${sel.id}-node-${nodeIdx}`}
                        type="button"
                        data-drawing-node-idx={nodeIdx}
                        aria-label={`Path dot ${nodeIdx + 1}`}
                        title="Drag to reshape · Hold or right-click for node options"
                        style={{
                          left: `${node.x}%`,
                          top: `${node.y}%`,
                          touchAction: 'none',
                        }}
                        onPointerDown={(e) => startNodeDrag(e, sel, nodeIdx, absNodes)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const abs = absNodes[nodeIdx];
                          setNodeMenu({
                            layerId: sel.id,
                            nodeIndex: nodeIdx,
                            xPct: abs?.x ?? sel.x + (node.x / 100) * sel.w,
                            yPct: abs?.y ?? sel.y + (node.y / 100) * sel.h,
                          });
                        }}
                        className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center focus-visible:outline-none"
                      >
                        <span
                          className={`h-3 w-3 border-2 shadow-sm transition-transform hover:scale-125 ${
                            node.mode === 'spike'
                              ? 'rotate-45 border-white bg-[#d9a45b]'
                              : 'rounded-full border-[#d9a45b] bg-white'
                          }`}
                        />
                      </button>
                    ))}
                </div>

                {/* Node Context Popup (Add dot here / Smooth / Spike corner / Delete dot) */}
                {nodeMenu && nodeMenu.layerId === sel.id && (
                  <div
                    role="menu"
                    aria-label="Drawing node options"
                    style={{
                      left: `${Math.max(10, Math.min(72, nodeMenu.xPct))}%`,
                      top: `${Math.max(6, Math.min(82, nodeMenu.yPct + 4))}%`,
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="sf-panel pointer-events-auto absolute z-50 flex flex-col gap-0.5 rounded-lg border border-[#d9a45b]/70 bg-white dark:bg-[#181c26] p-1 text-xs shadow-2xl min-w-[140px]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onBeginInteraction();
                        const nextNodes = insertNodeNearestSegment(
                          absNodes,
                          nodeMenu.xPct + 3,
                          nodeMenu.yPct + 3,
                        );
                        applyDrawingNodesUpdate(sel, nextNodes, false);
                        setNodeMenu(null);
                      }}
                      className="rounded px-2.5 py-1.5 text-left font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
                    >
                      + Add dot here
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onBeginInteraction();
                        const nextNodes = absNodes.map((n, idx) =>
                          idx === nodeMenu.nodeIndex ? { ...n, mode: 'smooth' as const } : n,
                        );
                        applyDrawingNodesUpdate(sel, nextNodes, false);
                        setNodeMenu(null);
                      }}
                      className="rounded px-2.5 py-1.5 text-left font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
                    >
                      Smooth curve
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onBeginInteraction();
                        const nextNodes = absNodes.map((n, idx) =>
                          idx === nodeMenu.nodeIndex ? { ...n, mode: 'spike' as const } : n,
                        );
                        applyDrawingNodesUpdate(sel, nextNodes, false);
                        setNodeMenu(null);
                      }}
                      className="rounded px-2.5 py-1.5 text-left font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
                    >
                      Spike corner
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={absNodes.length <= 2}
                      onClick={() => {
                        if (absNodes.length <= 2) return;
                        onBeginInteraction();
                        const nextNodes = absNodes.filter((_, idx) => idx !== nodeMenu.nodeIndex);
                        applyDrawingNodesUpdate(sel, nextNodes, false);
                        setNodeMenu(null);
                      }}
                      className="rounded px-2.5 py-1.5 text-left font-medium text-red-600 dark:text-red-400 hover:bg-red-500/15 disabled:opacity-35"
                    >
                      Delete dot
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Selection outline & 8 box handles for NON-drawing layers */}
          {(() => {
            const sel =
              !drawMode && !eyedropperTarget && selectedId
                ? page.layers.find((l) => l.id === selectedId && l.visible !== false)
                : null;
            if (!sel || sel.type === 'drawing' || editingTextId === sel.id || zoomMode) return null;
            const isInteracting = interaction?.id === sel.id;
            // Symbols behave like freehand drawings: NO rectangular bounding box or 8 box handles!
            if (sel.isSymbol) {
              return (
                <div
                  data-selection-overlay=""
                  data-symbol-freehand="true"
                  style={{
                    left: `${sel.x}%`,
                    top: `${sel.y}%`,
                    width: `${sel.w}%`,
                    height: `${sel.h}%`,
                  }}
                  className="pointer-events-none absolute z-30"
                >
                  {!sel.locked && (
                    <div className="pointer-events-auto absolute -top-6 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded bg-[#14171f]/90 px-2 py-0.5 text-[10px] font-semibold text-[#f2d09a] ring-1 ring-[#d9a45b]/70 shadow-md whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Move ${sel.name}`}
                        style={{ touchAction: 'none' }}
                        onPointerDown={(e) => startDrawingMove(e, sel)}
                        className="inline-flex items-center gap-1 hover:text-white cursor-grab active:cursor-grabbing"
                      >
                        <Move className="h-2.5 w-2.5 text-[#d9a45b]" />
                        <span>{sel.name}</span>
                      </button>
                      <span className="opacity-35">|</span>
                      <button
                        type="button"
                        aria-label={`Rotate ${sel.name}`}
                        style={{ touchAction: 'none' }}
                        onPointerDown={(e) => startLayerRotate(e, sel)}
                        className="inline-flex items-center gap-0.5 hover:text-white cursor-grab active:cursor-grabbing"
                        title="Drag to rotate symbol"
                      >
                        <RotateCw className="h-2.5 w-2.5 text-[#d9a45b]" />
                      </button>
                    </div>
                  )}
                </div>
              );
            }
            const hide3DBox = is3DLayer(sel) && !show3DBoundingBox;
            if (hide3DBox) {
              return (
                <div
                  data-selection-overlay=""
                  data-3d-bbox-hidden="true"
                  style={{
                    left: `${sel.x}%`,
                    top: `${sel.y}%`,
                    width: `${sel.w}%`,
                    height: `${sel.h}%`,
                  }}
                  className="pointer-events-none absolute z-30"
                >
                  <div className="pointer-events-auto absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded bg-[#14171f]/90 px-2 py-0.5 text-[10px] font-semibold text-[#f2d09a] ring-1 ring-[#d9a45b]/70 shadow-md whitespace-nowrap">
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        if (sel.locked) return;
                        activePointerIdRef.current = e.pointerId;
                        setInteraction({
                          kind: 'orbit3d',
                          id: sel.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origRotX: sel.rotX ?? 20,
                          origRotY: sel.rotY ?? -30,
                        });
                      }}
                      className="inline-flex items-center gap-1 hover:text-white cursor-grab active:cursor-grabbing"
                      title="Drag to orbit 3D shape"
                    >
                      <RotateCw className="h-2.5 w-2.5 text-[#d9a45b]" />
                      <span>Orbit</span>
                    </button>
                    <span className="opacity-35">|</span>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMeshEditLayerId(sel.id);
                      }}
                      className="inline-flex items-center gap-1 hover:text-white"
                      title="Open 3D face/edge/vertex editor"
                    >
                      <Box className="h-2.5 w-2.5 text-[#d9a45b]" />
                      <span>Edit 3D</span>
                    </button>
                  </div>
                </div>
              );
            }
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

          {/* Long-press empty canvas popup ("Add Heading / Body Text Here") — draggable & lockable */}
          {emptyCanvasMenu && onInsertTextAt && (
            <div
              role="menu"
              data-empty-canvas-menu=""
              aria-label="Insert text at point"
              style={{
                left: `${emptyCanvasMenu.xPct}%`,
                top: `${emptyCanvasMenu.yPct}%`,
                transform: `translate3d(${emptyMenuDrag.offset.x}px, ${emptyMenuDrag.offset.y}px, 0)`,
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="sf-panel absolute z-50 flex flex-col gap-1 rounded-xl border border-[#d9a45b]/70 bg-white dark:bg-[#181c26] p-1.5 shadow-2xl min-w-[178px]"
            >
              <div
                {...emptyMenuDrag.handleProps}
                className={`flex items-center justify-between gap-1.5 rounded-lg border-b border-neutral-200/80 dark:border-white/10 px-1.5 pb-1 text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 select-none ${
                  emptyMenuDrag.locked ? 'cursor-default' : 'cursor-move'
                }`}
              >
                <span className="inline-flex items-center gap-1">
                  <GripVertical className={`h-3 w-3 ${emptyMenuDrag.locked ? 'opacity-30' : 'text-[#d9a45b]'}`} />
                  <span>Quick insert</span>
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    data-popup-lock="empty-menu"
                    aria-pressed={emptyMenuDrag.locked}
                    aria-label={emptyMenuDrag.locked ? 'Unlock popup position' : 'Lock popup position'}
                    title={emptyMenuDrag.locked ? 'Unlock popup' : 'Lock popup in place'}
                    onClick={emptyMenuDrag.toggleLock}
                    className={`flex h-5 w-5 items-center justify-center rounded transition-colors ${
                      emptyMenuDrag.locked
                        ? 'bg-[#d9a45b]/25 text-[#9a6b2b] dark:text-[#FFFC00]'
                        : 'hover:bg-neutral-200/70 dark:hover:bg-white/10'
                    }`}
                  >
                    {emptyMenuDrag.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Close quick insert menu"
                    onClick={() => setEmptyCanvasMenu(null)}
                    className="flex h-5 w-5 items-center justify-center rounded hover:bg-neutral-200/70 dark:hover:bg-white/10"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const { xPct, yPct } = emptyCanvasMenu;
                  setEmptyCanvasMenu(null);
                  onInsertTextAt('heading', xPct, yPct, getVisiblePageRect());
                }}
                className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
              >
                <Heading1 className="h-3.5 w-3.5 text-[#d9a45b]" />
                <span>Add heading here</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const { xPct, yPct } = emptyCanvasMenu;
                  setEmptyCanvasMenu(null);
                  onInsertTextAt('body', xPct, yPct, getVisiblePageRect());
                }}
                className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/20"
              >
                <Type className="h-3.5 w-3.5 text-[#d9a45b]" />
                <span>Add body text here</span>
              </button>
            </div>
          )}

          {/* Live HUD readout */}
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
                  : interaction?.kind === 'orbit3d'
                    ? `Orbit X ${interaction.origRotX}° · Y ${interaction.origRotY}°`
                    : interaction?.kind === 'node'
                      ? `Dot ${interaction.nodeIndex + 1}`
                      : interaction?.kind === 'resize'
                        ? `${Math.round(interaction.origW)}% × ${Math.round(interaction.origH)}%`
                        : `X ${Math.round(interaction?.origX ?? 0)}% · Y ${Math.round(interaction?.origY ?? 0)}%`}
            </div>
          )}

          {/* Live Freehand Drawing Preview */}
          {drawPoints.length > 1 && !brush.eraser && !brush.knife && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 z-40 h-full w-full"
            >
              <polyline
                fill="none"
                stroke={brush.color}
                strokeWidth={
                  brush.style === 'bold'
                    ? brush.width * 1.85
                    : brush.style === 'marker'
                      ? brush.width * 1.6
                      : brush.style === 'airbrush'
                        ? brush.width * 1.7
                        : brush.style === 'paint'
                          ? brush.width * 1.3
                          : brush.width
                }
                opacity={brush.style === 'marker' ? 0.55 : brush.style === 'airbrush' ? 0.72 : 1}
                strokeDasharray={
                  brush.style === 'dust'
                    ? `1.2 ${(brush.width * 1.15).toFixed(1)}`
                    : brush.style === 'dashed'
                      ? `${(brush.width * 2.2).toFixed(1)} ${(brush.width * 1.6).toFixed(1)}`
                      : undefined
                }
                strokeLinecap={brush.style === 'marker' ? 'square' : 'round'}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={drawPoints.map(([x, y]) => `${x},${y}`).join(' ')}
              />
            </svg>
          )}

          {/* Visible Circular Eraser / Knife Cursor Ring */}
          {drawMode && (brush.eraser || brush.knife) && eraserCursor && (
            <div
              data-eraser-cursor=""
              style={{
                left: `${eraserCursor.x}%`,
                top: `${eraserCursor.y}%`,
                width: `${Math.max(2.6, brush.width * 0.52) * 2}%`,
                aspectRatio: '1 / 1',
              }}
              className={`pointer-events-none absolute z-50 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-sm ${
                brush.knife
                  ? 'border-red-500/90 bg-red-500/10'
                  : 'border-[#d9a45b] bg-white/25'
              }`}
            />
          )}
        </div>
      </div>

      {/* Collapsible Windowed Page Thumbnail Strip (instant even for 13,000+ pages!) */}
      {effectiveShowStrip && (
        <div className="relative shrink-0">
          {thumbMenuIndex !== null && book.pages[thumbMenuIndex] && (
            <div
              role="menu"
              aria-label={`Actions for Page ${thumbMenuIndex + 1}`}
              className="sf-panel absolute bottom-full left-3 z-50 mb-2 flex items-center gap-1 rounded-lg border border-[#d9a45b]/60 bg-white dark:bg-[#181c26] p-1.5 shadow-2xl"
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

          {stripDrag && (
            <div className="pointer-events-none absolute -top-7 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#14171f]/95 px-3 py-1 text-[10px] font-semibold text-[#f2d09a] ring-1 ring-[#d9a45b]/70 shadow-lg whitespace-nowrap">
              Moving Page {stripDrag.fromIdx + 1} → Position {stripDrag.overIdx + 1}
            </div>
          )}

          <div
            ref={stripContainerRef}
            className={`flex shrink-0 items-center gap-2.5 sm:gap-3 border-t border-neutral-200/80 dark:border-white/[0.06] bg-white/85 dark:bg-[#12151d]/90 px-3 sm:px-4 ${
              stripDrag ? 'overflow-x-hidden touch-none' : 'overflow-x-auto'
            } ${
              layoutProfile.isCompactLandscape
                ? 'h-[78px] py-1'
                : layoutProfile.isCompactPortrait
                  ? 'h-[82px] py-1.5'
                  : 'h-[104px] py-2'
            }`}
          >
            {totalPages > 50 && (
              <div className="flex shrink-0 flex-col gap-1 pr-2 border-r border-neutral-200 dark:border-white/10">
                <span className="font-mono text-[10px] font-semibold tabular-nums text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                  {pageIndex + 1} / {totalPages.toLocaleString()}
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={totalPages}
                    placeholder="Go #"
                    value={stripJumpDraft}
                    onChange={(e) => setStripJumpDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleStripJump();
                    }}
                    aria-label="Quick jump page"
                    className="w-12 rounded border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#171b25] px-1.5 py-0.5 font-mono text-[10px] tabular-nums focus:border-[#d9a45b] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleStripJump}
                    className="rounded bg-[#d9a45b] px-1.5 py-0.5 text-[10px] font-semibold text-[#111318]"
                  >
                    Go
                  </button>
                </div>
              </div>
            )}

            {visibleStripPages.map((p, offset) => {
              const idx = stripStart + offset;
              const active = idx === pageIndex;
              const thumbDims =
                layoutProfile.isCompactPortrait || layoutProfile.isCompactLandscape
                  ? computeThumbnailDimensions(aspect, 44, 52)
                  : computeThumbnailDimensions(aspect, 54, 68);
              return (
                <StripPageThumbnail
                  key={p.id}
                  page={p}
                  idx={idx}
                  active={active}
                  width={thumbDims.width}
                  height={thumbDims.height}
                  scale={thumbDims.scale}
                  isDragging={stripDrag?.fromIdx === idx}
                  isDropTarget={stripDrag !== null && stripDrag.overIdx === idx && stripDrag.fromIdx !== idx}
                  lastTapRef={lastThumbTapRef}
                  onHoldDragStart={beginStripHold}
                  onSelect={(i) => {
                    if (stripDragRef.current || suppressStripClickRef.current) return;
                    setThumbMenuIndex(null);
                    onSelectPage(i);
                  }}
                  onOpenMenu={(i) => setThumbMenuIndex(i)}
                />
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
      {/* Fixed-size top-right Blender-style XYZ Gizmo (never zooms with canvas) */}
      {(() => {
        const active3D = is3DLayer(activeSelectedLayer)
          ? activeSelectedLayer
          : page.layers.find((l) => l.visible !== false && is3DLayer(l)) || null;
        if (!active3D || !onToggleGizmo || editingLayer) return null;
        return (
          <div className="pointer-events-auto absolute right-2 top-11 z-30">
            <Gizmo3D
              rotX={active3D.rotX ?? 20}
              rotY={active3D.rotY ?? -30}
              rotZ={active3D.rotZ ?? 0}
              enabled={showGizmo}
              onRotate={(next) => {
                onUpdateLayer(active3D.id, next, false);
              }}
              onToggleEnabled={onToggleGizmo}
            />
          </div>
        );
      })()}

      {/* Compact Floating 3D Edit Panel (opened by long-pressing any 3D shape) */}
      {(() => {
        const edit3D = meshEditLayerId
          ? page.layers.find((l) => l.id === meshEditLayerId && is3DLayer(l)) || null
          : null;
        if (!edit3D) return null;
        const faces = get3DFaceIds(edit3D.shape);
        const selectedFaces = edit3D.selectedFaces || [];
        const hiddenFaces = edit3D.hiddenFaces || [];
        const toggleFaceSelect = (faceId: string, multi: boolean) => {
          const next = multi
            ? selectedFaces.includes(faceId)
              ? selectedFaces.filter((f) => f !== faceId)
              : [...selectedFaces, faceId]
            : selectedFaces.includes(faceId) && selectedFaces.length === 1
              ? []
              : [faceId];
          onUpdateLayer(edit3D.id, { selectedFaces: next }, false);
        };
        const recolorSelected = (color: string) => {
          setMeshFaceColor(color);
          const targets = selectedFaces.length > 0 ? selectedFaces : faces.map((f) => f.id);
          const nextColors = { ...(edit3D.faceColors || {}) };
          for (const fid of targets) nextColors[fid] = color;
          onUpdateLayer(edit3D.id, { faceColors: nextColors }, true);
        };
        const allSelectedHidden =
          selectedFaces.length > 0 && selectedFaces.every((id) => hiddenFaces.includes(id));
        const toggleHideSelected = () => {
          if (selectedFaces.length === 0) return;
          if (allSelectedHidden) {
            const nextHidden = hiddenFaces.filter((id) => !selectedFaces.includes(id));
            onUpdateLayer(edit3D.id, { hiddenFaces: nextHidden }, true);
          } else {
            const nextHidden = Array.from(new Set([...hiddenFaces, ...selectedFaces]));
            onUpdateLayer(edit3D.id, { hiddenFaces: nextHidden }, true);
          }
        };
        const applyExtrude = (delta: number) => {
          if (selectedFaces.length === 0) return;
          const nextOffsets = computePushPullOffsets(edit3D, selectedFaces, delta);
          onUpdateLayer(edit3D.id, { vertexOffsets: nextOffsets }, true);
        };
        return (
          <div
            data-mesh-edit-panel=""
            style={{
              transform: `translate(${meshPanelDrag.offset.x}px, ${meshPanelDrag.offset.y}px)`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="sf-panel absolute right-3 bottom-28 z-50 w-[248px] max-w-[90vw] rounded-2xl border border-neutral-200 dark:border-white/15 bg-white/95 dark:bg-[#151822]/95 p-3 shadow-2xl backdrop-blur-md space-y-2.5 text-xs"
          >
            <div
              {...meshPanelDrag.handleProps}
              title={meshPanelDrag.locked ? 'Panel locked in place — tap lock icon to move' : 'Drag panel to reposition'}
              className={`flex items-center justify-between gap-2 select-none ${
                meshPanelDrag.locked ? 'cursor-default' : 'cursor-move'
              }`}
            >
              <div className="flex items-center gap-1 font-semibold text-neutral-900 dark:text-neutral-100">
                <GripVertical className={`h-3.5 w-3.5 shrink-0 ${meshPanelDrag.locked ? 'opacity-20' : 'opacity-50'}`} />
                <Box className="h-3.5 w-3.5 text-[#d9a45b]" />
                <span className="truncate max-w-[120px]">3D Edit · {edit3D.name}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-popup-lock="mesh-panel"
                  aria-pressed={meshPanelDrag.locked}
                  aria-label={meshPanelDrag.locked ? 'Unlock panel position' : 'Lock panel position'}
                  title={meshPanelDrag.locked ? 'Unlock panel so you can move it' : 'Lock panel in this spot'}
                  onClick={meshPanelDrag.toggleLock}
                  className={`flex h-6 w-6 items-center justify-center rounded ${
                    meshPanelDrag.locked
                      ? 'bg-[#d9a45b]/25 text-[#9a6b2b] dark:text-[#FFFC00]'
                      : 'hover:bg-neutral-200/70 dark:hover:bg-white/10 text-neutral-500'
                  }`}
                >
                  {meshPanelDrag.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  aria-label="Close 3D edit panel"
                  onClick={() => setMeshEditLayerId(null)}
                  className="flex h-6 w-6 items-center justify-center rounded hover:bg-neutral-200/70 dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-lg bg-neutral-100 dark:bg-white/[0.06] p-0.5">
              {(['face', 'edge', 'vertex'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMeshEditMode(m);
                    if (m === 'vertex' && !edit3D.showVertices) {
                      onUpdateLayer(edit3D.id, { showVertices: true }, true);
                    }
                  }}
                  className={`rounded-md py-1 text-[10px] font-semibold capitalize transition-colors ${
                    meshEditMode === m
                      ? 'bg-white dark:bg-[#232836] text-[#9a6b2b] dark:text-[#FFFC00] shadow-sm'
                      : 'text-neutral-600 dark:text-neutral-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="max-h-[108px] overflow-y-auto grid grid-cols-3 gap-1">
              {faces.map((f) => {
                const isSel = selectedFaces.includes(f.id);
                const isHid = hiddenFaces.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={(ev) => toggleFaceSelect(f.id, ev.shiftKey)}
                    onPointerDown={() => {
                      if (facePressTimerRef.current !== null) {
                        window.clearTimeout(facePressTimerRef.current);
                      }
                      facePressTimerRef.current = window.setTimeout(() => {
                        facePressTimerRef.current = null;
                        toggleFaceSelect(f.id, true);
                      }, 400);
                    }}
                    onPointerUp={() => {
                      if (facePressTimerRef.current !== null) {
                        window.clearTimeout(facePressTimerRef.current);
                        facePressTimerRef.current = null;
                      }
                    }}
                    className={`truncate rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                      isSel
                        ? 'border-[#d9a45b] bg-[#d9a45b]/25 text-[#9a6b2b] dark:text-[#FFFC00]'
                        : isHid
                          ? 'border-dashed border-neutral-300 dark:border-white/15 opacity-45 line-through'
                          : 'border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setCanvasWheelTarget('mesh-face')}
                className="flex items-center gap-1.5 text-[10px] font-medium text-neutral-600 dark:text-neutral-300"
              >
                <span className="h-6 w-7 rounded border border-neutral-300 dark:border-white/25 p-0.5 bg-neutral-100 dark:bg-white/10">
                  <span style={{ backgroundColor: meshFaceColor }} className="block h-full w-full rounded-[3px]" />
                </span>
                <span>Color face</span>
              </button>
              <button
                type="button"
                data-3d-toggle-visibility=""
                onClick={toggleHideSelected}
                disabled={selectedFaces.length === 0}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium disabled:opacity-40 ${
                  allSelectedHidden
                    ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-neutral-200 dark:border-white/15 hover:border-red-400 hover:text-red-500'
                }`}
              >
                {allSelectedHidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                <span>{allSelectedHidden ? 'Show / Unhide' : 'Hide'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-neutral-200/80 dark:border-white/10">
              <button
                type="button"
                disabled={selectedFaces.length === 0}
                onClick={() => applyExtrude(-0.22)}
                className="rounded border border-neutral-200 dark:border-white/15 px-2 py-1 text-[10px] font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-40"
              >
                Push In −
              </button>
              <button
                type="button"
                disabled={selectedFaces.length === 0}
                onClick={() => applyExtrude(0.22)}
                className="rounded border border-neutral-200 dark:border-white/15 px-2 py-1 text-[10px] font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-40"
              >
                Pull Out +
              </button>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-neutral-200/80 dark:border-white/10">
              <PrecisionHoldSlider
                compact
                label="Rot X"
                ariaLabel="3D rotation X"
                min={-89}
                max={89}
                unit="°"
                value={edit3D.rotX ?? 20}
                onChange={(val) => onUpdateLayer(edit3D.id, { rotX: val }, false)}
              />
              <PrecisionHoldSlider
                compact
                label="Rot Y"
                ariaLabel="3D rotation Y"
                min={-180}
                max={180}
                unit="°"
                value={edit3D.rotY ?? -30}
                onChange={(val) => onUpdateLayer(edit3D.id, { rotY: val }, false)}
              />
              <PrecisionHoldSlider
                compact
                label="Rot Z"
                ariaLabel="3D rotation Z"
                min={-180}
                max={180}
                unit="°"
                value={edit3D.rotZ ?? 0}
                onChange={(val) => onUpdateLayer(edit3D.id, { rotZ: val }, false)}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => onUpdateLayer(edit3D.id, { showVertices: !edit3D.showVertices }, true)}
                className={`rounded border px-2 py-1 text-[10px] font-medium ${
                  edit3D.showVertices
                    ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#FFFC00]'
                    : 'border-neutral-200 dark:border-white/15 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                Vertices {edit3D.showVertices ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateLayer(
                    edit3D.id,
                    {
                      rotX: 20,
                      rotY: -30,
                      rotZ: 0,
                      faceColors: {},
                      hiddenFaces: [],
                      selectedFaces: [],
                      vertexOffsets: {},
                      showVertices: false,
                    },
                    true,
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-neutral-200 dark:border-white/15 px-2 py-1 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>
          </div>
        );
      })()}

      <ProColorWheelModal
        open={canvasWheelTarget !== null}
        label={canvasWheelTarget === 'mesh-face' ? '3D Face Color' : 'Brush Color'}
        value={canvasWheelTarget === 'mesh-face' ? meshFaceColor : brush.color}
        onApply={(hex) => {
          if (canvasWheelTarget === 'mesh-face') {
            setMeshFaceColor(hex);
            if (meshEditLayerId) {
              const target = page.layers.find((l) => l.id === meshEditLayerId && l.type === '3d');
              if (target && target.selectedFaces?.length) {
                const nextColors = { ...(target.faceColors || {}) };
                for (const id of target.selectedFaces) nextColors[id] = hex;
                onUpdateLayer(target.id, { faceColors: nextColors }, true);
              }
            }
          } else if (canvasWheelTarget === 'brush') {
            onBrushChange({ ...brush, color: hex, eraser: false });
          }
        }}
        onClose={() => setCanvasWheelTarget(null)}
      />
    </section>
  );
}
