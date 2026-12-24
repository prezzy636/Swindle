import type { Layer, ShapeKind } from './model';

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

/** Return inner SVG markup string for shape and 2.5D primitive layers (also usable in EPUB/print). */
export function buildShapeInnerSvg(layer: Layer): string {
  const fill = layer.fill || '#d9a45b';
  const stroke = layer.stroke && layer.stroke !== 'none' ? layer.stroke : 'none';
  const sw = layer.strokeWidth ?? 0;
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
    case 'cube':
      return `<g stroke="rgba(0,0,0,0.22)" stroke-width="1.2" stroke-linejoin="round">
        <polygon points="50,8 90,28 50,48 10,28" fill="${fill}" />
        <polygon points="10,28 50,48 50,92 10,72" fill="${fill}" opacity="0.78" />
        <polygon points="90,28 50,48 50,92 90,72" fill="${fill}" opacity="0.54" />
      </g>`;
    case 'sphere': {
      const gradId = `sph_${layer.id}`;
      return `<defs><radialGradient id="${gradId}" cx="32%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.72" />
        <stop offset="35%" stop-color="${fill}" />
        <stop offset="100%" stop-color="#111318" stop-opacity="0.62" />
      </radialGradient></defs>
      <circle cx="50" cy="50" r="46" fill="url(#${gradId})" />`;
    }
    case 'cylinder':
      return `<g>
        <path d="M14 22 V78 A36 14 0 0 0 86 78 V22 Z" fill="${fill}" opacity="0.82" />
        <ellipse cx="50" cy="22" rx="36" ry="14" fill="${fill}" />
        <ellipse cx="50" cy="22" rx="36" ry="14" fill="rgba(255,255,255,0.22)" />
        <path d="M14 22 V78 A36 14 0 0 0 86 78 V22" fill="none" stroke="rgba(0,0,0,0.22)" stroke-width="1.2" />
      </g>`;
    case 'rect':
    default:
      return `<rect x="2" y="2" width="96" height="96" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`;
  }
}
