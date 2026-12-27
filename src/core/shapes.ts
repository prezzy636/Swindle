import type { BrushStyle, Layer, ShapeKind } from './model';
import { build3DShapeInnerSvg } from './shapes3d';

export const SHAPE_OPTIONS: Array<{ kind: ShapeKind; label: string; is3D?: boolean }> = [
  { kind: 'rect', label: 'Rectangle' },
  { kind: 'ellipse', label: 'Circle / Oval' },
  { kind: 'semicircle', label: 'Semicircle' },
  { kind: 'triangle', label: 'Triangle' },
  { kind: 'star', label: 'Star' },
  { kind: 'diamond', label: 'Diamond' },
  { kind: 'heart', label: 'Heart' },
  { kind: 'bubble', label: 'Bubble' },
  { kind: 'cube', label: '3D Cube', is3D: true },
  { kind: 'sphere', label: '3D Sphere', is3D: true },
  { kind: 'cylinder', label: '3D Cylinder', is3D: true },
];

export const BRUSH_STYLE_OPTIONS: Array<{
  id: BrushStyle;
  label: string;
  desc: string;
}> = [
  { id: 'ink', label: 'Ink', desc: 'Crisp smooth fountain stroke' },
  { id: 'paint', label: 'Paint', desc: 'Soft feathered pigment wash' },
  { id: 'bold', label: 'Bold', desc: 'Heavy graphic comic ink' },
  { id: 'dust', label: 'Dust', desc: 'Chalk & stippled grain texture' },
  { id: 'airbrush', label: 'Airbrush', desc: 'Soft atmospheric spray glow' },
  { id: 'marker', label: 'Marker', desc: 'Translucent chisel highlighter' },
  { id: 'dashed', label: 'Dashed', desc: 'Crisp stitched comic trail' },
];

/** Return inner SVG markup string for shape and 3D primitive layers (also usable in EPUB/print/SVG export). */
export function buildShapeInnerSvg(layer: Layer): string {
  const fill = layer.fill && layer.fill !== 'none' ? layer.fill : layer.fill === 'none' ? 'none' : '#d9a45b';
  const hasStroke = Boolean(layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0);
  const stroke = hasStroke ? layer.stroke! : 'none';
  const sw = hasStroke ? layer.strokeWidth ?? 2 : 0;
  const shape = layer.shape || 'rect';
  const r = Math.min(48, Math.max(0, layer.radius ?? 0));

  switch (shape) {
    case 'ellipse':
      return `<ellipse cx="50" cy="50" rx="46" ry="46" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`;
    case 'semicircle':
      return `<path d="M 4 74 A 46 46 0 0 1 96 74 Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    case 'triangle':
      return `<polygon points="50,6 94,92 6,92" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    case 'star':
      return `<polygon points="50,5 62,36 96,38 70,60 78,94 50,76 22,94 30,60 4,38 38,36" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    case 'diamond':
      return `<polygon points="50,4 96,50 50,96 4,50" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    case 'heart':
      return `<path d="M50 88 C20 66 6 48 6 30 C6 15 18 6 31 6 C40 6 46 11 50 18 C54 11 60 6 69 6 C82 6 94 15 94 30 C94 48 80 66 50 88 Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`;
    case 'bubble':
      return `<path d="M12 10 H88 A8 8 0 0 1 96 18 V62 A8 8 0 0 1 88 70 H42 L22 92 L26 70 H12 A8 8 0 0 1 4 62 V18 A8 8 0 0 1 12 10 Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" />`;
    case 'cube':
    case 'sphere':
    case 'cylinder':
      return build3DShapeInnerSvg(layer);
    case 'rect':
    default:
      return `<rect x="2" y="2" width="96" height="96" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`;
  }
}

/**
 * Build shared inner SVG markup for a freehand drawing layer supporting brush styles + optional fill/stroke.
 * Passing `scale` (e.g. thumbnailWidth / pageWidth) keeps strokes proportional in small previews while
 * `vector-effect="non-scaling-stroke"` prevents aspect-ratio distortion.
 */
export function buildDrawingInnerSvg(layer: Layer, scale = 1): string {
  const path = layer.path || '';
  if (!path) return '';
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const style: BrushStyle = layer.brushStyle || 'ink';
  const color = layer.fill && layer.fill !== 'none' ? layer.fill : '#20232a';
  const baseWidth = Math.max(0.4, (layer.strokeWidth ?? 3) * safeScale);
  const filterId = `br_${layer.id}_${safeScale < 0.5 ? 'sm' : 'lg'}`;
  const hasOutline = Boolean(layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0);
  const outlineStroke = layer.stroke && layer.stroke !== 'none' ? layer.stroke : '';

  const widthMult =
    style === 'bold' ? 1.85 : style === 'marker' ? 1.6 : style === 'airbrush' ? 1.7 : style === 'paint' ? 1.3 : 1;
  const strokeOpacity =
    style === 'marker' ? 0.55 : style === 'airbrush' ? 0.72 : style === 'paint' ? 0.9 : 1;
  const lineCap = style === 'marker' ? 'square' : 'round';
  const dashAttr =
    style === 'dust'
      ? ` stroke-dasharray="${Math.max(0.4, 1.2 * safeScale).toFixed(2)} ${(baseWidth * 1.15).toFixed(2)}"`
      : style === 'dashed'
        ? ` stroke-dasharray="${(baseWidth * 2.2).toFixed(2)} ${(baseWidth * 1.6).toFixed(2)}"`
        : '';

  const maskId = `emask_${layer.id}_${safeScale < 0.5 ? 'sm' : 'lg'}`;
  const erasePaths = Array.isArray(layer.erasePaths) ? layer.erasePaths : [];
  const hasEraseMask = erasePaths.length > 0;

  let defsInner = '';
  let filterAttr = '';
  if (style === 'paint' && safeScale >= 0.3) {
    defsInner += `<filter id="${filterId}" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${(0.85 * safeScale).toFixed(2)}"/></filter>`;
    filterAttr = ` filter="url(#${filterId})"`;
  } else if (style === 'airbrush' && safeScale >= 0.3) {
    defsInner += `<filter id="${filterId}" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="${(2.1 * safeScale).toFixed(2)}"/></filter>`;
    filterAttr = ` filter="url(#${filterId})"`;
  }
  if (hasEraseMask) {
    const maskCutouts = erasePaths
      .map(
        (ep) =>
          `<path d="${ep.d}" fill="none" stroke="black" stroke-width="${Math.max(1, ep.width).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`,
      )
      .join('');
    defsInner += `<mask id="${maskId}" maskUnits="userSpaceOnUse" x="-40" y="-40" width="180" height="180"><rect x="-40" y="-40" width="180" height="180" fill="white"/>${maskCutouts}</mask>`;
  }

  const parts: string[] = [];
  if (defsInner) parts.push(`<defs>${defsInner}</defs>`);

  const maskAttr = hasEraseMask ? ` mask="url(#${maskId})"` : '';
  const innerParts: string[] = [];

  // Optional backing outline if user assigned stroke vs fill separately
  if (hasOutline && outlineStroke && outlineStroke !== color) {
    innerParts.push(
      `<path d="${path}" fill="none" stroke="${outlineStroke}" stroke-width="${(baseWidth * widthMult + 2.5 * safeScale).toFixed(2)}" stroke-linecap="${lineCap}" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity="${strokeOpacity}"/>`,
    );
  }

  innerParts.push(
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="${(baseWidth * widthMult).toFixed(2)}" stroke-linecap="${lineCap}" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity="${strokeOpacity}"${dashAttr}${filterAttr}/>`,
  );

  parts.push(hasEraseMask ? `<g${maskAttr}>${innerParts.join('')}</g>` : innerParts.join(''));
  return parts.join('');
}

export const SYMBOL_ARROWS: string[] = [
  '→', '←', '↑', '↓', '↗', '↘', '↙', '↖',
  '↔', '↕', '⇒', '⇐', '⇑', '⇓', '⇔', '➜',
  '➔', '➤', '▸', '◂', '▴', '▾', '»', '«',
  '》', '《', '↪', '↩', '↺', '↻', '⇄', '⇅',
];

export const SYMBOL_MARKS: string[] = [
  '%', '@', '#', '!', '_', '-', '?', '¡',
  '¿', '*', '&', '^', '~', '`', '\\', '/',
  '|', '(', ')', '[', ']', '{', '}', '…',
  '●', '○', '°', '•', '☆', '★', '▪', '▫',
  '◇', '◆', '△', '▽', '§', '¶', '†', '‡',
  '©', '®', '™', '±', '×', '÷', '∞', '✓',
];

