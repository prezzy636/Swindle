import type { Layer } from './model';

export type ResizeHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

export interface LayerTransform {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PointerDelta {
  dx: number;
  dy: number;
}

export interface SmartGuides {
  verticalCenter: boolean;
  horizontalCenter: boolean;
  snappedX: number;
  snappedY: number;
}

const MIN_SIZE = 2;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Move an object in page-relative percentage coordinates. */
export function moveLayer(
  layer: LayerTransform,
  delta: PointerDelta,
  bounds = 100,
): LayerTransform {
  return {
    ...layer,
    x: round1(clamp(layer.x + delta.dx, -40, bounds)),
    y: round1(clamp(layer.y + delta.dy, -40, bounds)),
  };
}

/** Resize from any of the eight handles while preserving the opposite edge. */
export function resizeLayer(
  layer: LayerTransform,
  handle: ResizeHandle,
  delta: PointerDelta,
  minSize = MIN_SIZE,
): LayerTransform {
  let { x, y, w, h } = layer;
  if (handle.includes('e')) w = Math.max(minSize, layer.w + delta.dx);
  if (handle.includes('s')) h = Math.max(minSize, layer.h + delta.dy);
  if (handle.includes('w')) {
    const nextWidth = Math.max(minSize, layer.w - delta.dx);
    x = layer.x + layer.w - nextWidth;
    w = nextWidth;
  }
  if (handle.includes('n')) {
    const nextHeight = Math.max(minSize, layer.h - delta.dy);
    y = layer.y + layer.h - nextHeight;
    h = nextHeight;
  }
  return {
    x: round1(x),
    y: round1(y),
    w: round1(w),
    h: round1(h),
  };
}

export function isCornerHandle(handle: ResizeHandle): boolean {
  return handle === 'nw' || handle === 'ne' || handle === 'sw' || handle === 'se';
}

export interface ProportionalResizeInput {
  orig: LayerTransform;
  handle: ResizeHandle;
  delta: PointerDelta;
  layerType: Layer['type'];
  origFontSize?: number;
  lockAspect?: boolean;
  minSize?: number;
}

export interface ProportionalResizeResult extends LayerTransform {
  fontSize?: number;
}

/**
 * Resize a layer while scaling internal content when dragging corner handles:
 * - Corner handles proportionally scale text fontSize and lock image aspect ratio (unless lockAspect is false).
 * - Side handles adjust width or height independently for text wrapping and cropping.
 */
export function resizeLayerWithContent({
  orig,
  handle,
  delta,
  layerType,
  origFontSize,
  lockAspect,
  minSize = MIN_SIZE,
}: ProportionalResizeInput): ProportionalResizeResult {
  const corner = isCornerHandle(handle);
  const raw = resizeLayer(orig, handle, delta, minSize);

  const shouldLockAspect =
    corner &&
    (lockAspect !== undefined ? lockAspect : layerType === 'image' || layerType === 'text');

  let result: LayerTransform = raw;

  if (shouldLockAspect && orig.w > 0 && orig.h > 0) {
    const scaleX = raw.w / orig.w;
    const scaleY = raw.h / orig.h;
    const dominantScale =
      Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
    const minScale = Math.max(minSize / orig.w, minSize / orig.h);
    const safeScale = Math.max(minScale, dominantScale);

    const nextW = round1(orig.w * safeScale);
    const nextH = round1(orig.h * safeScale);
    const nextX = handle.includes('w') ? round1(orig.x + orig.w - nextW) : orig.x;
    const nextY = handle.includes('n') ? round1(orig.y + orig.h - nextH) : orig.y;

    result = { x: nextX, y: nextY, w: nextW, h: nextH };
  }

  if (corner && layerType === 'text' && origFontSize && orig.w > 0) {
    const factor = result.w / orig.w;
    return {
      ...result,
      fontSize: round1(clamp(origFontSize * factor, 8, 160)),
    };
  }

  return result;
}

export interface PinchScaleLayerInput {
  orig: LayerTransform;
  initialDistance: number;
  currentDistance: number;
  layerType: Layer['type'];
  origFontSize?: number;
  minSize?: number;
  maxScale?: number;
}

export interface PinchScaleLayerResult extends LayerTransform {
  fontSize?: number;
  scale: number;
}

/**
 * Proportionally scale any layer around its center point from a two-finger pinch gesture.
 * Keeps center coordinates fixed, clamps size/scale safely, and scales fontSize for text layers.
 */
export function scaleLayerFromCenter({
  orig,
  initialDistance,
  currentDistance,
  layerType,
  origFontSize,
  minSize = 3,
  maxScale = 5,
}: PinchScaleLayerInput): PinchScaleLayerResult {
  if (
    !Number.isFinite(initialDistance) ||
    initialDistance <= 0 ||
    !Number.isFinite(currentDistance) ||
    currentDistance <= 0 ||
    orig.w <= 0 ||
    orig.h <= 0
  ) {
    return {
      ...orig,
      ...(layerType === 'text' && origFontSize !== undefined ? { fontSize: origFontSize } : {}),
      scale: 1,
    };
  }

  const rawScale = currentDistance / initialDistance;
  const minScale = Math.max(minSize / orig.w, minSize / orig.h);
  const hardMaxScale = Math.min(maxScale, Math.max(1, 200 / orig.w, 200 / orig.h));
  const safeScale = clamp(rawScale, minScale, Math.max(minScale, hardMaxScale));

  const cx = orig.x + orig.w / 2;
  const cy = orig.y + orig.h / 2;
  const nextW = round1(orig.w * safeScale);
  const nextH = round1(orig.h * safeScale);
  const nextX = round1(cx - nextW / 2);
  const nextY = round1(cy - nextH / 2);

  if (layerType === 'text' && origFontSize !== undefined) {
    return {
      x: nextX,
      y: nextY,
      w: nextW,
      h: nextH,
      fontSize: round1(clamp(origFontSize * safeScale, 8, 160)),
      scale: Number(safeScale.toFixed(3)),
    };
  }

  return {
    x: nextX,
    y: nextY,
    w: nextW,
    h: nextH,
    scale: Number(safeScale.toFixed(3)),
  };
}

/** Bring a layer fully inside the 0..100% page bounds. */
export function snapToPage(layer: LayerTransform): LayerTransform {
  const w = round1(clamp(layer.w, MIN_SIZE, 100));
  const h = round1(clamp(layer.h, MIN_SIZE, 100));
  return {
    x: round1(clamp(layer.x, 0, 100 - w)),
    y: round1(clamp(layer.y, 0, 100 - h)),
    w,
    h,
  };
}

/** Return true if any part of a layer extends outside the 0..100% page canvas. */
export function isLayerOutOfView(layer: LayerTransform, tolerance = 0.2): boolean {
  return (
    layer.x < -tolerance ||
    layer.y < -tolerance ||
    layer.x + layer.w > 100 + tolerance ||
    layer.y + layer.h > 100 + tolerance
  );
}

/**
 * Pull any off-canvas or oversized layer cleanly back inside the visible page.
 * Oversized layers shrink proportionally (including text fontSize) to fit within 96% bounds.
 */
export function bringLayerBackToPage(layer: {
  x: number;
  y: number;
  w: number;
  h: number;
  type?: Layer['type'];
  fontSize?: number;
}): ProportionalResizeResult {
  const maxDim = 96;
  const safeW = Math.max(MIN_SIZE, layer.w);
  const safeH = Math.max(MIN_SIZE, layer.h);

  let nextW = safeW;
  let nextH = safeH;
  let fontSize: number | undefined;

  if (safeW > maxDim || safeH > maxDim) {
    const shrinkScale = Math.min(maxDim / safeW, maxDim / safeH);
    nextW = Math.max(MIN_SIZE, round1(safeW * shrinkScale));
    nextH = Math.max(MIN_SIZE, round1(safeH * shrinkScale));
    if (layer.type === 'text' && layer.fontSize !== undefined) {
      fontSize = round1(clamp(layer.fontSize * shrinkScale, 8, 160));
    }
  }

  const nextX = round1(clamp(layer.x, 0, Math.max(0, 100 - nextW)));
  const nextY = round1(clamp(layer.y, 0, Math.max(0, 100 - nextH)));

  return fontSize !== undefined
    ? { x: nextX, y: nextY, w: nextW, h: nextH, fontSize }
    : { x: nextX, y: nextY, w: nextW, h: nextH };
}

/** Align a layer relative to the page or safe margin. */
export function alignLayer(layer: LayerTransform, mode: AlignMode, margin = 0): LayerTransform {
  switch (mode) {
    case 'left':
      return { ...layer, x: margin };
    case 'centerX':
      return { ...layer, x: round1((100 - layer.w) / 2) };
    case 'right':
      return { ...layer, x: round1(100 - layer.w - margin) };
    case 'top':
      return { ...layer, y: margin };
    case 'centerY':
      return { ...layer, y: round1((100 - layer.h) / 2) };
    case 'bottom':
      return { ...layer, y: round1(100 - layer.h - margin) };
  }
}

/** Compute optional center-line smart snapping guides while dragging. */
export function computeSmartGuides(
  layer: LayerTransform,
  threshold = 1.6,
): SmartGuides {
  const cx = layer.x + layer.w / 2;
  const cy = layer.y + layer.h / 2;
  const verticalCenter = Math.abs(cx - 50) <= threshold;
  const horizontalCenter = Math.abs(cy - 50) <= threshold;
  return {
    verticalCenter,
    horizontalCenter,
    snappedX: verticalCenter ? round1(50 - layer.w / 2) : layer.x,
    snappedY: horizontalCenter ? round1(50 - layer.h / 2) : layer.y,
  };
}

/** Snap coordinate value to grid step if enabled. */
export function snapToGrid(value: number, gridSize = 2.5): number {
  return round1(Math.round(value / gridSize) * gridSize);
}

/** Build SVG path from raw percentage points relative to bounding box. */
export function buildDrawingLayerBounds(points: Array<[number, number]>): {
  x: number;
  y: number;
  w: number;
  h: number;
  path: string;
} {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  const w = Math.max(2, maxX - minX);
  const h = Math.max(2, maxY - minY);

  const normalized = points.map(([px, py]) => [
    round1(((px - minX) / (maxX - minX || 1)) * 100),
    round1(((py - minY) / (maxY - minY || 1)) * 100),
  ]);

  let path = `M ${normalized[0][0]} ${normalized[0][1]}`;
  if (normalized.length === 2) {
    path += ` L ${normalized[1][0]} ${normalized[1][1]}`;
  } else {
    for (let i = 1; i < normalized.length - 1; i++) {
      const midX = round1((normalized[i][0] + normalized[i + 1][0]) / 2);
      const midY = round1((normalized[i][1] + normalized[i + 1][1]) / 2);
      path += ` Q ${normalized[i][0]} ${normalized[i][1]} ${midX} ${midY}`;
    }
    const last = normalized[normalized.length - 1];
    path += ` L ${last[0]} ${last[1]}`;
  }

  return { x: round1(minX), y: round1(minY), w: round1(w), h: round1(h), path };
}

export function getLayerTransform(layer: Layer): LayerTransform {
  return { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
}
