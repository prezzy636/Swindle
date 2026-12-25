import type { CSSProperties } from 'react';
import type { Layer } from './model';

/** Build the unified CSS transform string for a layer (rotate, skew, flip). */
export function buildLayerTransform(layer: Layer, rotateOverride?: number): string {
  const rotate = rotateOverride !== undefined ? rotateOverride : layer.rotate ?? 0;
  return [
    rotate ? `rotate(${rotate}deg)` : '',
    layer.skewX ? `skewX(${layer.skewX}deg)` : '',
    layer.skewY ? `skewY(${layer.skewY}deg)` : '',
    layer.flipX ? 'scaleX(-1)' : '',
    layer.flipY ? 'scaleY(-1)' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Scale a layer blur radius relative to the 620px reference page width. */
export function computeScaledBlur(blur: number | undefined, scale: number): number {
  if (!blur || blur <= 0) return 0;
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return Math.max(0.2, Number((blur * safeScale).toFixed(2)));
}

/**
 * Shared visual styles applied identically across the live canvas,
 * bottom page thumbnails, book preview, and print/PDF layout.
 */
export function buildLayerVisualStyle(
  layer: Layer,
  scale: number,
  rotateOverride?: number,
): CSSProperties {
  const blurPx = computeScaledBlur(layer.blur, scale);
  const transform = buildLayerTransform(layer, rotateOverride);
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;

  return {
    opacity: layer.opacity ?? 1,
    filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
    mixBlendMode: layer.blend || 'normal',
    transform: transform || undefined,
    boxShadow:
      layer.shadow && layer.type !== 'text'
        ? `0 ${Math.max(1, 10 * safeScale).toFixed(1)}px ${Math.max(2, 28 * safeScale).toFixed(1)}px rgba(0, 0, 0, 0.22)`
        : undefined,
  };
}

export interface DrawRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Compute destination draw rect for Canvas 2D matching CSS object-fit
 * (`cover`, `contain`, or `fill`) inside the clipped box (boxX, boxY, boxW, boxH).
 */
export function computeObjectFitRect(
  naturalWidth: number,
  naturalHeight: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  fit: 'cover' | 'contain' | 'fill' = 'cover',
): DrawRect {
  if (
    fit === 'fill' ||
    naturalWidth <= 0 ||
    naturalHeight <= 0 ||
    boxW <= 0 ||
    boxH <= 0
  ) {
    return { x: boxX, y: boxY, w: boxW, h: boxH };
  }

  const natRatio = naturalWidth / naturalHeight;
  const boxRatio = boxW / boxH;

  if (fit === 'cover') {
    if (natRatio > boxRatio) {
      const h = boxH;
      const w = h * natRatio;
      return { x: boxX + (boxW - w) / 2, y: boxY, w, h };
    }
    const w = boxW;
    const h = w / natRatio;
    return { x: boxX, y: boxY + (boxH - h) / 2, w, h };
  }

  // contain
  if (natRatio > boxRatio) {
    const w = boxW;
    const h = w / natRatio;
    return { x: boxX, y: boxY + (boxH - h) / 2, w, h };
  }
  const h = boxH;
  const w = h * natRatio;
  return { x: boxX + (boxW - w) / 2, y: boxY, w, h };
}

/** Compute exact thumbnail box dimensions preserving page aspect ratio within maxW x maxH. */
export function computeThumbnailDimensions(
  aspect: number,
  maxW = 54,
  maxH = 68,
): { width: number; height: number; scale: number } {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 8.5 / 11;
  let width = maxW;
  let height = width / safeAspect;
  if (height > maxH) {
    height = maxH;
    width = height * safeAspect;
  }
  const w = Math.max(24, Math.round(width));
  const h = Math.max(24, Math.round(height));
  return { width: w, height: h, scale: w / 620 };
}
