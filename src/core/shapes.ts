import type { BrushStyle, Layer, ShapeKind } from './model';

export const SHAPE_OPTIONS: Array<{ kind: ShapeKind; label: string; is3D?: boolean }> = [
  { kind: 'rect', label: 'Rectangle' },
  { kind: 'ellipse', label: 'Circle / Oval' },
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

/** Return inner SVG markup string for shape and 2.5D primitive layers (also usable in EPUB/print/SVG export). */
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
    case 'cube': {
      const cubeStroke = hasStroke ? stroke : 'rgba(0,0,0,0.22)';
      const cubeSw = hasStroke ? sw : 1.2;
      return `<g stroke="${cubeStroke}" stroke-width="${cubeSw}" stroke-linejoin="round">
        <polygon points="50,8 90,28 50,48 10,28" fill="${fill}" />
        <polygon points="10,28 50,48 50,92 10,72" fill="${fill}" opacity="0.78" />
        <polygon points="90,28 50,48 50,92 90,72" fill="${fill}" opacity="0.54" />
      </g>`;
    }
    case 'sphere': {
      const gradId = `sph_${layer.id}`;
      const baseColor = fill === 'none' ? '#d9a45b' : fill;
      return `<defs><radialGradient id="${gradId}" cx="32%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.72" />
        <stop offset="35%" stop-color="${baseColor}" />
        <stop offset="100%" stop-color="#111318" stop-opacity="0.62" />
      </radialGradient></defs>
      <circle cx="50" cy="50" r="46" fill="${fill === 'none' ? 'none' : `url(#${gradId})`}" stroke="${stroke}" stroke-width="${sw}" />`;
    }
    case 'cylinder': {
      const cylStroke = hasStroke ? stroke : 'rgba(0,0,0,0.22)';
      const cylSw = hasStroke ? sw : 1.2;
      return `<g>
        <path d="M14 22 V78 A36 14 0 0 0 86 78 V22 Z" fill="${fill}" opacity="0.82" stroke="${stroke}" stroke-width="${sw}" />
        <ellipse cx="50" cy="22" rx="36" ry="14" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />
        <ellipse cx="50" cy="22" rx="36" ry="14" fill="rgba(255,255,255,0.22)" />
        <path d="M14 22 V78 A36 14 0 0 0 86 78 V22" fill="none" stroke="${cylStroke}" stroke-width="${cylSw}" />
      </g>`;
    }
    case 'rect':
    default:
      return `<rect x="2" y="2" width="96" height="96" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`;
  }
}

/** Build shared inner SVG markup for a freehand drawing layer supporting brush styles + optional fill/stroke. */
export function buildDrawingInnerSvg(layer: Layer): string {
  const path = layer.path || '';
  if (!path) return '';
  const style: BrushStyle = layer.brushStyle || 'ink';
  const color = layer.fill && layer.fill !== 'none' ? layer.fill : '#20232a';
  const baseWidth = Math.max(1, layer.strokeWidth ?? 3);
  const filterId = `br_${layer.id}`;
  const hasOutline = Boolean(layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0);
  const outlineStroke = layer.stroke && layer.stroke !== 'none' ? layer.stroke : '';

  const widthMult =
    style === 'bold' ? 1.85 : style === 'marker' ? 1.6 : style === 'airbrush' ? 1.7 : style === 'paint' ? 1.3 : 1;
  const strokeOpacity =
    style === 'marker' ? 0.55 : style === 'airbrush' ? 0.72 : style === 'paint' ? 0.9 : 1;
  const lineCap = style === 'marker' ? 'square' : 'round';
  const dashAttr =
    style === 'dust'
      ? ` stroke-dasharray="1.2 ${(baseWidth * 1.15).toFixed(1)}"`
      : style === 'dashed'
        ? ` stroke-dasharray="${(baseWidth * 2.2).toFixed(1)} ${(baseWidth * 1.6).toFixed(1)}"`
        : '';

  let defs = '';
  let filterAttr = '';
  if (style === 'paint') {
    defs = `<defs><filter id="${filterId}" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="0.85"/></filter></defs>`;
    filterAttr = ` filter="url(#${filterId})"`;
  } else if (style === 'airbrush') {
    defs = `<defs><filter id="${filterId}" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="2.1"/></filter></defs>`;
    filterAttr = ` filter="url(#${filterId})"`;
  }

  const parts: string[] = [];
  if (defs) parts.push(defs);

  // Optional closed/backing fill if user assigned stroke vs fill separately
  if (hasOutline && outlineStroke && outlineStroke !== color) {
    parts.push(
      `<path d="${path}" fill="none" stroke="${outlineStroke}" stroke-width="${(baseWidth * widthMult + 2.5).toFixed(2)}" stroke-linecap="${lineCap}" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity="${strokeOpacity}"/>`,
    );
  }

  parts.push(
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="${(baseWidth * widthMult).toFixed(2)}" stroke-linecap="${lineCap}" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity="${strokeOpacity}"${dashAttr}${filterAttr}/>`,
  );

  return parts.join('');
}
