import { getLayerAbsNodes, repackDrawingNodes } from './geometry';
import type { DrawingNode, Layer } from './model';

/**
 * Segment-by-segment vector eraser for freehand strokes.
 * Subdivides curved spans, removes only points falling inside the eraser circle
 * `(cx, cy, radius)` in page percentage coordinates (0..100), and returns 0, 1,
 * or multiple trimmed stroke fragments so erasing an edge never wipes the whole drawing.
 */
export function eraseLayerAtCircle(
  layer: Layer,
  cx: number,
  cy: number,
  radiusPct: number,
): { changed: boolean; fragments: Array<ReturnType<typeof repackDrawingNodes>> } {
  if (layer.type !== 'drawing') {
    return { changed: false, fragments: [] };
  }
  const absNodes = getLayerAbsNodes(layer);
  if (absNodes.length < 2) {
    return { changed: false, fragments: [] };
  }

  // Subdivide every segment so erasing smoothly shaves small edges instead of snapping entire legs
  const dense: DrawingNode[] = [];
  for (let i = 0; i < absNodes.length - 1; i++) {
    const a = absNodes[i];
    const b = absNodes[i + 1];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(2, Math.ceil(dist / 1.4));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      dense.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        mode: s === 0 ? a.mode : 'smooth',
      });
    }
  }
  dense.push(absNodes[absNodes.length - 1]);

  let hitAny = false;
  const keptRuns: DrawingNode[][] = [];
  let current: DrawingNode[] = [];

  for (const pt of dense) {
    const d = Math.hypot(pt.x - cx, pt.y - cy);
    if (d <= radiusPct) {
      hitAny = true;
      if (current.length >= 2) {
        keptRuns.push(current);
      }
      current = [];
    } else {
      current.push(pt);
    }
  }
  if (current.length >= 2) {
    keptRuns.push(current);
  }

  if (!hitAny) {
    return { changed: false, fragments: [] };
  }

  // Downsample each kept fragment nicely so node editing remains crisp and fast (max 10 dots)
  const fragments = keptRuns.map((run) => {
    const targetCount = Math.max(2, Math.min(10, Math.ceil(run.length / 4)));
    if (run.length <= targetCount) {
      return repackDrawingNodes(run);
    }
    const sampled: DrawingNode[] = [];
    for (let i = 0; i < targetCount; i++) {
      const idx = Math.round((i / (targetCount - 1)) * (run.length - 1));
      sampled.push(run[idx]);
    }
    return repackDrawingNodes(sampled);
  });

  return { changed: true, fragments };
}

/** Check whether a page-space point `(px, py)` lies within `tolerancePct` of any segment of a freehand stroke. */
export function isPointNearDrawingStroke(
  layer: Layer,
  px: number,
  py: number,
  tolerancePct = 3.2,
): boolean {
  const nodes = getLayerAbsNodes(layer);
  if (nodes.length === 0) return false;
  if (nodes.length === 1) {
    return Math.hypot(px - nodes[0].x, py - nodes[0].y) <= tolerancePct;
  }
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby || 1;
    const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / lenSq));
    const projX = a.x + t * abx;
    const projY = a.y + t * aby;
    if (Math.hypot(px - projX, py - projY) <= tolerancePct) {
      return true;
    }
  }
  return false;
}
