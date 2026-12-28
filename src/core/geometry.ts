import type { DrawingNode, Layer, LayerSafeBounds } from './model';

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

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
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

/**
 * Restore a layer back to its exact previously saved in-bounds position/size when available,
 * falling back cleanly to `bringLayerBackToPage` only when no prior safe snapshot exists.
 */
export function restoreLayerToSafeBounds(layer: {
  x: number;
  y: number;
  w: number;
  h: number;
  type?: Layer['type'];
  fontSize?: number;
  lastSafeBounds?: LayerSafeBounds;
}): ProportionalResizeResult {
  const safe = layer.lastSafeBounds;
  if (
    safe &&
    Number.isFinite(safe.x) &&
    Number.isFinite(safe.y) &&
    Number.isFinite(safe.w) &&
    Number.isFinite(safe.h) &&
    safe.w >= MIN_SIZE &&
    safe.h >= MIN_SIZE &&
    !isLayerOutOfView(safe)
  ) {
    return safe.fontSize !== undefined
      ? { x: safe.x, y: safe.y, w: safe.w, h: safe.h, fontSize: safe.fontSize }
      : { x: safe.x, y: safe.y, w: safe.w, h: safe.h };
  }
  return bringLayerBackToPage(layer);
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

/**
 * Sample a drawn stroke into clean editable `DrawingNode`s:
 * - Preserves tip start, equidistant + corner-aware body dots, and bottom end.
 */
export function sampleStrokeToAbsNodes(points: Array<[number, number]>): DrawingNode[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [{ x: round2(points[0][0]), y: round2(points[0][1]), mode: 'smooth' }];
  if (points.length === 2) {
    const [a, b] = points;
    return [
      { x: round2(a[0]), y: round2(a[1]), mode: 'smooth' },
      { x: round2(a[0] + (b[0] - a[0]) * 0.33), y: round2(a[1] + (b[1] - a[1]) * 0.33), mode: 'smooth' },
      { x: round2(a[0] + (b[0] - a[0]) * 0.66), y: round2(a[1] + (b[1] - a[1]) * 0.66), mode: 'smooth' },
      { x: round2(b[0]), y: round2(b[1]), mode: 'smooth' },
    ];
  }

  // Compute cumulative arc length to pick evenly spaced tip, body dots, and end dot
  const dists: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const seg = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    dists.push(dists[i - 1] + seg);
  }
  const totalLen = dists[dists.length - 1];
  if (totalLen < 0.5) {
    const first = points[0];
    const last = points[points.length - 1];
    return [
      { x: round2(first[0]), y: round2(first[1]), mode: 'smooth' },
      { x: round2(last[0]), y: round2(last[1]), mode: 'smooth' },
    ];
  }

  // Preserve key corners + keep between 4 and 12 editable dots directly on the stroke skeleton
  const desiredCount = clamp(Math.round(totalLen / 13) + 2, 4, 12);
  const chosenIndices = new Set<number>([0, points.length - 1]);
  for (let k = 1; k < desiredCount - 1; k++) {
    const targetDist = (k / (desiredCount - 1)) * totalLen;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < dists.length; i++) {
      const diff = Math.abs(dists[i] - targetDist);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    chosenIndices.add(bestIdx);
  }

  const ordered = Array.from(chosenIndices).sort((a, b) => a - b);
  const sampled: DrawingNode[] = [];
  for (let k = 0; k < ordered.length; k++) {
    const idx = ordered[k];
    const [px, py] = points[idx];
    const lastNode = sampled[sampled.length - 1];
    if (!lastNode || Math.hypot(px - lastNode.x, py - lastNode.y) > 0.5 || idx === points.length - 1) {
      sampled.push({ x: round2(px), y: round2(py), mode: 'smooth' });
    }
  }
  return sampled;
}

function clampTangent(tx: number, ty: number, chord: number): [number, number] {
  const maxLen = chord * 0.45;
  const len = Math.hypot(tx, ty);
  if (len <= maxLen || len === 0) return [tx, ty];
  const s = maxLen / len;
  return [tx * s, ty * s];
}

/**
 * Build an SVG path (`0..100` normalized coordinates) from `DrawingNode[]` where
 * EVERY dot sits mathematically 100% ON the rendered spline/segment:
 * - `'smooth'` nodes use pass-through Catmull-Rom cubic Bezier segments (`C cp1 cp2 end`)
 *   so every node point is an exact curve vertex rather than an off-curve handle.
 * - `'spike'` nodes drop tangents at that vertex for razor-sharp corners.
 */
export function buildPathFromNodes(nodes: DrawingNode[]): string {
  if (nodes.length === 0) return '';
  if (nodes.length === 1) return `M ${nodes[0].x} ${nodes[0].y}`;
  if (nodes.length === 2) return `M ${nodes[0].x} ${nodes[0].y} L ${nodes[1].x} ${nodes[1].y}`;

  const parts: string[] = [`M ${nodes[0].x} ${nodes[0].y}`];

  for (let i = 0; i < nodes.length - 1; i++) {
    const p1 = nodes[i];
    const p2 = nodes[i + 1];
    if (p1.mode === 'spike' && p2.mode === 'spike') {
      parts.push(`L ${p2.x} ${p2.y}`);
      continue;
    }

    const p0 = i > 0 ? nodes[i - 1] : p1;
    const p3 = i + 2 < nodes.length ? nodes[i + 2] : p2;
    const chord = Math.hypot(p2.x - p1.x, p2.y - p1.y);

    let cp1x = p1.x;
    let cp1y = p1.y;
    if (p1.mode !== 'spike' && chord > 0) {
      const [tx, ty] = clampTangent((p2.x - p0.x) / 6, (p2.y - p0.y) / 6, chord);
      cp1x = round2(p1.x + tx);
      cp1y = round2(p1.y + ty);
    }

    let cp2x = p2.x;
    let cp2y = p2.y;
    if (p2.mode !== 'spike' && chord > 0) {
      const [tx, ty] = clampTangent((p3.x - p1.x) / 6, (p3.y - p1.y) / 6, chord);
      cp2x = round2(p2.x - tx);
      cp2y = round2(p2.y - ty);
    }

    parts.push(`C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${p2.x} ${p2.y}`);
  }

  return parts.join(' ');
}

/** Convert absolute page-space node coordinates (`0..100%`) into normalized layer bounds + nodes + path. */
export function repackDrawingNodes(absNodes: DrawingNode[]): {
  x: number;
  y: number;
  w: number;
  h: number;
  nodes: DrawingNode[];
  path: string;
} {
  if (absNodes.length === 0) {
    return { x: 10, y: 10, w: 10, h: 10, nodes: [], path: '' };
  }
  const xs = absNodes.map((n) => n.x);
  const ys = absNodes.map((n) => n.y);
  const x = round2(Math.min(...xs));
  const y = round2(Math.min(...ys));
  const maxX = round2(Math.max(...xs));
  const maxY = round2(Math.max(...ys));
  const w = Math.max(2, round2(maxX - x));
  const h = Math.max(2, round2(maxY - y));

  const normalized: DrawingNode[] = absNodes.map((n) => ({
    x: round2(((n.x - x) / w) * 100),
    y: round2(((n.y - y) / h) * 100),
    mode: n.mode || 'smooth',
  }));

  return {
    x,
    y,
    w,
    h,
    nodes: normalized,
    path: buildPathFromNodes(normalized),
  };
}

/** Convert normalized layer nodes back into absolute page-space `%` coordinates. */
export function getLayerAbsNodes(layer: Layer): DrawingNode[] {
  if (Array.isArray(layer.nodes) && layer.nodes.length >= 2) {
    return layer.nodes.map((n) => ({
      x: round2(layer.x + (n.x / 100) * layer.w),
      y: round2(layer.y + (n.y / 100) * layer.h),
      mode: n.mode || 'smooth',
    }));
  }
  // Parse basic M / L / Q / C endpoints from legacy SVG path strings so older strokes get node dots too
  const nums = (layer.path || '').match(/-?\d+(?:\.\d+)?/g);
  if (nums && nums.length >= 4) {
    const firstX = Number(nums[0]);
    const firstY = Number(nums[1]);
    const lastX = Number(nums[nums.length - 2]);
    const lastY = Number(nums[nums.length - 1]);
    const mid1X = firstX + (lastX - firstX) * 0.33;
    const mid1Y = firstY + (lastY - firstY) * 0.33;
    const mid2X = firstX + (lastX - firstX) * 0.66;
    const mid2Y = firstY + (lastY - firstY) * 0.66;
    return [
      { x: round2(layer.x + (firstX / 100) * layer.w), y: round2(layer.y + (firstY / 100) * layer.h), mode: 'smooth' },
      { x: round2(layer.x + (mid1X / 100) * layer.w), y: round2(layer.y + (mid1Y / 100) * layer.h), mode: 'smooth' },
      { x: round2(layer.x + (mid2X / 100) * layer.w), y: round2(layer.y + (mid2Y / 100) * layer.h), mode: 'smooth' },
      { x: round2(layer.x + (lastX / 100) * layer.w), y: round2(layer.y + (lastY / 100) * layer.h), mode: 'smooth' },
    ];
  }
  return [];
}

/** Insert a new dot at the closest segment along `absNodes`. */
export function insertNodeNearestSegment(
  absNodes: DrawingNode[],
  absX: number,
  absY: number,
): DrawingNode[] {
  if (absNodes.length < 2) {
    return [...absNodes, { x: round2(absX), y: round2(absY), mode: 'smooth' }];
  }
  let bestIdx = 1;
  let bestDist = Infinity;
  for (let i = 0; i < absNodes.length - 1; i++) {
    const a = absNodes[i];
    const b = absNodes[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby || 1;
    const t = clamp(((absX - a.x) * abx + (absY - a.y) * aby) / lenSq, 0, 1);
    const projX = a.x + t * abx;
    const projY = a.y + t * aby;
    const d = Math.hypot(absX - projX, absY - projY);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i + 1;
    }
  }
  const next = [...absNodes];
  next.splice(bestIdx, 0, { x: round2(absX), y: round2(absY), mode: 'smooth' });
  return next;
}

/** Build SVG path + editable nodes from raw percentage points relative to bounding box. */
export function buildDrawingLayerBounds(points: Array<[number, number]>): {
  x: number;
  y: number;
  w: number;
  h: number;
  path: string;
  nodes: DrawingNode[];
} {
  const sampled = sampleStrokeToAbsNodes(points);
  if (sampled.length >= 2) {
    return repackDrawingNodes(sampled);
  }
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  const w = Math.max(2, maxX - minX);
  const h = Math.max(2, maxY - minY);
  const path = `M 0 0 L 100 100`;
  return { x: round1(minX), y: round1(minY), w: round1(w), h: round1(h), path, nodes: [{ x: 0, y: 0, mode: 'smooth' }, { x: 100, y: 100, mode: 'smooth' }] };
}

export function getLayerTransform(layer: Layer): LayerTransform {
  return { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
}

/**
 * Compute the nearest drop slot index in a horizontal page strip from pointer X
 * and cached thumbnail center positions (zero DOM hit-testing during drag frames).
 */
export function computeStripDropIndex(
  pointerX: number,
  centers: ReadonlyArray<{ idx: number; cx: number }>,
  fallbackIdx: number,
): number {
  if (centers.length === 0) return fallbackIdx;
  let bestIdx = centers[0].idx;
  let bestDist = Math.abs(pointerX - centers[0].cx);
  for (let i = 1; i < centers.length; i++) {
    const d = Math.abs(pointerX - centers[i].cx);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = centers[i].idx;
    }
  }
  return bestIdx;
}

