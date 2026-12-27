import type { Layer } from './model';

export type CubeFaceId = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
export type CylinderFaceId = 'top' | 'bottom' | 'side-0' | 'side-1' | 'side-2' | 'side-3' | 'side-4' | 'side-5' | 'side-6' | 'side-7';
export type MeshEditMode = 'face' | 'edge' | 'vertex';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface ProjectedPoint {
  x: number;
  y: number;
  z: number;
}

function rotatePoint(p: Vec3, rxDeg: number, ryDeg: number, rzDeg: number): Vec3 {
  const rx = (rxDeg * Math.PI) / 180;
  const ry = (ryDeg * Math.PI) / 180;
  const rz = (rzDeg * Math.PI) / 180;

  // Rotate X
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y1 = p.y * cx - p.z * sx;
  const z1 = p.y * sx + p.z * cx;
  const x1 = p.x;

  // Rotate Y
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = x1 * cy + z1 * sy;
  const z2 = -x1 * sy + z1 * cy;
  const y2 = y1;

  // Rotate Z
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  return {
    x: x2 * cz - y2 * sz,
    y: x2 * sz + y2 * cz,
    z: z2,
  };
}

function project(p: Vec3, scale = 34): ProjectedPoint {
  const fov = 4.2;
  const depth = fov / Math.max(1.2, fov - p.z);
  return {
    x: Number((50 + p.x * scale * depth).toFixed(2)),
    y: Number((50 + p.y * scale * depth).toFixed(2)),
    z: p.z,
  };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = (hex || '#d9a45b').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [217, 164, 91];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const adj = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  const rr = adj(r).toString(16).padStart(2, '0');
  const gg = adj(g).toString(16).padStart(2, '0');
  const bb = adj(b).toString(16).padStart(2, '0');
  return `#${rr}${gg}${bb}`;
}

function computeLightFactor(a: Vec3, b: Vec3, c: Vec3): number {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const uz = b.z - a.z;
  const vx = c.x - a.x;
  const vy = c.y - a.y;
  const vz = c.z - a.z;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  // Soft key light from upper-left-front
  const lx = -0.45;
  const ly = -0.65;
  const lz = 0.62;
  const dot = Math.max(-1, Math.min(1, (nx * lx + ny * ly + nz * lz) / len));
  return 0.52 + (dot * 0.5 + 0.5) * 0.62;
}

export interface Rendered3DFace {
  id: string;
  label: string;
  points: string;
  fill: string;
  avgZ: number;
  selected: boolean;
}

export interface Rendered3DScene {
  faces: Rendered3DFace[];
  vertices: Array<{ id: string; x: number; y: number; z: number }>;
  edges: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }>;
}

export function get3DFaceIds(shape: Layer['shape']): Array<{ id: string; label: string }> {
  if (shape === 'cylinder') {
    return [
      { id: 'top', label: 'Top cap' },
      { id: 'bottom', label: 'Bottom cap' },
      ...Array.from({ length: 8 }, (_, i) => ({ id: `side-${i}`, label: `Side ${i + 1}` })),
    ];
  }
  if (shape === 'sphere') {
    const out: Array<{ id: string; label: string }> = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 6; c++) {
        out.push({ id: `band-${r}-${c}`, label: `Patch ${r + 1}.${c + 1}` });
      }
    }
    return out;
  }
  return [
    { id: 'top', label: 'Top' },
    { id: 'front', label: 'Front' },
    { id: 'right', label: 'Right' },
    { id: 'left', label: 'Left' },
    { id: 'back', label: 'Back' },
    { id: 'bottom', label: 'Bottom' },
  ];
}

export function build3DScene(layer: Layer): Rendered3DScene {
  const shape = layer.shape || 'cube';
  const rx = typeof layer.rotX === 'number' ? layer.rotX : shape === 'sphere' ? 18 : 26;
  const ry = typeof layer.rotY === 'number' ? layer.rotY : shape === 'sphere' ? -24 : -34;
  const rz = typeof layer.rotZ === 'number' ? layer.rotZ : 0;
  const baseFill = layer.fill && layer.fill !== 'none' ? layer.fill : '#d9a45b';
  const faceColors = (layer.faceColors || {}) as Record<string, string>;
  const hiddenSet = new Set(Array.isArray(layer.hiddenFaces) ? layer.hiddenFaces : []);
  const selectedSet = new Set(Array.isArray(layer.selectedFaces) ? layer.selectedFaces : []);
  const vOffsets = (layer.vertexOffsets || {}) as Record<string, { x: number; y: number; z: number }>;

  const applyOffset = (id: string, v: Vec3): Vec3 => {
    const o = vOffsets[id];
    if (!o) return v;
    return { x: v.x + (o.x || 0), y: v.y + (o.y || 0), z: v.z + (o.z || 0) };
  };

  const faces: Rendered3DFace[] = [];
  const vertices: Array<{ id: string; x: number; y: number; z: number }> = [];
  const edges: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }> = [];

  if (shape === 'cube') {
    const rawVerts: Vec3[] = [
      { x: -1, y: -1, z: -1 }, // 0
      { x: 1, y: -1, z: -1 },  // 1
      { x: 1, y: 1, z: -1 },   // 2
      { x: -1, y: 1, z: -1 },  // 3
      { x: -1, y: -1, z: 1 },  // 4
      { x: 1, y: -1, z: 1 },   // 5
      { x: 1, y: 1, z: 1 },    // 6
      { x: -1, y: 1, z: 1 },   // 7
    ].map((v, idx) => applyOffset(`v${idx}`, v));
    const rv = rawVerts.map((v) => rotatePoint(v, rx, ry, rz));
    const pv = rv.map((v) => project(v, 24));
    pv.forEach((p, idx) => vertices.push({ id: `v${idx}`, x: p.x, y: p.y, z: p.z }));

    const edgePairs: Array<[number, number]> = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    edgePairs.forEach(([a, b], i) => {
      edges.push({ id: `e${i}`, x1: pv[a].x, y1: pv[a].y, x2: pv[b].x, y2: pv[b].y });
    });

    const defs: Array<{ id: CubeFaceId; label: string; idx: [number, number, number, number] }> = [
      { id: 'front', label: 'Front', idx: [4, 5, 6, 7] },
      { id: 'back', label: 'Back', idx: [1, 0, 3, 2] },
      { id: 'top', label: 'Top', idx: [0, 1, 5, 4] },
      { id: 'bottom', label: 'Bottom', idx: [7, 6, 2, 3] },
      { id: 'right', label: 'Right', idx: [5, 1, 2, 6] },
      { id: 'left', label: 'Left', idx: [0, 4, 7, 3] },
    ];

    for (const def of defs) {
      if (hiddenSet.has(def.id)) continue;
      const [i0, i1, i2, i3] = def.idx;
      const avgZ = (rv[i0].z + rv[i1].z + rv[i2].z + rv[i3].z) / 4;
      const light = computeLightFactor(rv[i0], rv[i1], rv[i2]);
      const base = faceColors[def.id] || baseFill;
      faces.push({
        id: def.id,
        label: def.label,
        points: def.idx.map((i) => `${pv[i].x},${pv[i].y}`).join(' '),
        fill: shadeHex(base, Math.max(0.45, Math.min(1.22, light))),
        avgZ,
        selected: selectedSet.has(def.id),
      });
    }
  } else if (shape === 'cylinder') {
    const segs = 12;
    const topRaw: Vec3[] = [];
    const botRaw: Vec3[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const cx = Math.cos(a) * 0.92;
      const cz = Math.sin(a) * 0.92;
      topRaw.push(applyOffset(`vt${i}`, { x: cx, y: -1.05, z: cz }));
      botRaw.push(applyOffset(`vb${i}`, { x: cx, y: 1.05, z: cz }));
    }
    const rTop = topRaw.map((v) => rotatePoint(v, rx, ry, rz));
    const rBot = botRaw.map((v) => rotatePoint(v, rx, ry, rz));
    const pTop = rTop.map((v) => project(v, 24));
    const pBot = rBot.map((v) => project(v, 24));

    for (let i = 0; i < segs; i++) {
      vertices.push({ id: `vt${i}`, x: pTop[i].x, y: pTop[i].y, z: pTop[i].z });
      vertices.push({ id: `vb${i}`, x: pBot[i].x, y: pBot[i].y, z: pBot[i].z });
      const ni = (i + 1) % segs;
      edges.push({ id: `et${i}`, x1: pTop[i].x, y1: pTop[i].y, x2: pTop[ni].x, y2: pTop[ni].y });
      edges.push({ id: `eb${i}`, x1: pBot[i].x, y1: pBot[i].y, x2: pBot[ni].x, y2: pBot[ni].y });
      if (i % 2 === 0) {
        edges.push({ id: `es${i}`, x1: pTop[i].x, y1: pTop[i].y, x2: pBot[i].x, y2: pBot[i].y });
      }
      const fId = `side-${i % 8}`;
      if (!hiddenSet.has(fId)) {
        const avgZ = (rTop[i].z + rTop[ni].z + rBot[ni].z + rBot[i].z) / 4;
        const light = computeLightFactor(rTop[i], rTop[ni], rBot[ni]);
        const base = faceColors[fId] || baseFill;
        faces.push({
          id: fId,
          label: `Side ${(i % 8) + 1}`,
          points: `${pTop[i].x},${pTop[i].y} ${pTop[ni].x},${pTop[ni].y} ${pBot[ni].x},${pBot[ni].y} ${pBot[i].x},${pBot[i].y}`,
          fill: shadeHex(base, Math.max(0.45, Math.min(1.22, light))),
          avgZ,
          selected: selectedSet.has(fId),
        });
      }
    }

    if (!hiddenSet.has('top')) {
      const topZ = rTop.reduce((s, p) => s + p.z, 0) / segs;
      const topBase = faceColors.top || baseFill;
      faces.push({
        id: 'top',
        label: 'Top cap',
        points: pTop.map((p) => `${p.x},${p.y}`).join(' '),
        fill: shadeHex(topBase, 1.15),
        avgZ: topZ,
        selected: selectedSet.has('top'),
      });
    }
    if (!hiddenSet.has('bottom')) {
      const botZ = rBot.reduce((s, p) => s + p.z, 0) / segs;
      const botBase = faceColors.bottom || baseFill;
      faces.push({
        id: 'bottom',
        label: 'Bottom cap',
        points: pBot.map((p) => `${p.x},${p.y}`).join(' '),
        fill: shadeHex(botBase, 0.58),
        avgZ: botZ,
        selected: selectedSet.has('bottom'),
      });
    }
  } else {
    // True 3D UV-Sphere with latitude/longitude facets + wireframe + pole/equator vertices
    const stacks = 6;
    const slices = 10;
    const gridR: Vec3[][] = [];
    const gridP: ProjectedPoint[][] = [];
    for (let r = 0; r <= stacks; r++) {
      const phi = (r / stacks) * Math.PI - Math.PI / 2;
      const rowR: Vec3[] = [];
      const rowP: ProjectedPoint[] = [];
      for (let c = 0; c <= slices; c++) {
        const theta = (c / slices) * Math.PI * 2;
        const v: Vec3 = {
          x: Math.cos(phi) * Math.cos(theta) * 1.12,
          y: Math.sin(phi) * 1.12,
          z: Math.cos(phi) * Math.sin(theta) * 1.12,
        };
        const rv = rotatePoint(v, rx, ry, rz);
        rowR.push(rv);
        rowP.push(project(rv, 32));
        if (c < slices && r > 0 && r < stacks && c % 2 === 0 && r % 2 === 0) {
          vertices.push({ id: `vs-${r}-${c}`, x: rowP[c].x, y: rowP[c].y, z: rv.z });
        }
      }
      gridR.push(rowR);
      gridP.push(rowP);
    }

    for (let r = 0; r < stacks; r++) {
      for (let c = 0; c < slices; c++) {
        const id = `band-${r % 5}-${c % 6}`;
        if (hiddenSet.has(id)) continue;
        const a = gridR[r][c];
        const b = gridR[r][c + 1];
        const d = gridR[r + 1][c + 1];
        const e = gridR[r + 1][c];
        const avgZ = (a.z + b.z + d.z + e.z) / 4;
        if (avgZ < -0.35) continue;
        const pa = gridP[r][c];
        const pb = gridP[r][c + 1];
        const pd = gridP[r + 1][c + 1];
        const pe = gridP[r + 1][c];
        const light = computeLightFactor(a, b, d);
        const base = faceColors[id] || baseFill;
        faces.push({
          id,
          label: `Patch ${(r % 5) + 1}.${(c % 6) + 1}`,
          points: `${pa.x},${pa.y} ${pb.x},${pb.y} ${pd.x},${pd.y} ${pe.x},${pe.y}`,
          fill: shadeHex(base, Math.max(0.42, Math.min(1.28, light))),
          avgZ,
          selected: selectedSet.has(id),
        });
      }
    }

    // Add latitude/longitude meridian highlight arcs for unmistakably 3D reading
    for (let r = 1; r < stacks; r += 2) {
      for (let c = 0; c < slices; c++) {
        const p1 = gridP[r][c];
        const p2 = gridP[r][c + 1];
        if ((gridR[r][c].z + gridR[r][c + 1].z) * 0.5 > -0.05) {
          edges.push({ id: `lat-${r}-${c}`, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
        }
      }
    }
    for (let c = 0; c < slices; c += 2) {
      for (let r = 0; r < stacks; r++) {
        const p1 = gridP[r][c];
        const p2 = gridP[r + 1][c];
        if ((gridR[r][c].z + gridR[r + 1][c].z) * 0.5 > -0.05) {
          edges.push({ id: `lon-${r}-${c}`, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
        }
      }
    }
  }

  faces.sort((a, b) => a.avgZ - b.avgZ);
  return { faces, vertices, edges };
}

export function build3DShapeInnerSvg(layer: Layer): string {
  const scene = build3DScene(layer);
  const hasStroke = Boolean(layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0);
  const strokeColor = hasStroke ? layer.stroke! : 'rgba(15,17,22,0.34)';
  const strokeWidth = hasStroke ? Math.max(0.5, layer.strokeWidth ?? 1) : 0.7;
  const showVerts = Boolean(layer.showVertices);

  const faceSvg = scene.faces
    .map((f) => {
      const fStroke = f.selected ? '#FFFC00' : strokeColor;
      const fSw = f.selected ? Math.max(1.8, strokeWidth * 1.4) : strokeWidth;
      return `<polygon data-3d-face="${f.id}" points="${f.points}" fill="${f.fill}" stroke="${fStroke}" stroke-width="${fSw}" stroke-linejoin="round"/>`;
    })
    .join('');

  const wireSvg =
    layer.shape === 'sphere' || showVerts
      ? scene.edges
          .map(
            (e) =>
              `<line x1="${e.x1}" y1="${e.y1}" x2="${e.x2}" y2="${e.y2}" stroke="${
                showVerts ? 'rgba(255,252,0,0.72)' : 'rgba(255,255,255,0.22)'
              }" stroke-width="${showVerts ? '0.9' : '0.45'}" stroke-linecap="round"/>`,
          )
          .join('')
      : '';

  const vertSvg = showVerts
    ? scene.vertices
        .filter((v) => v.z > -0.6)
        .map(
          (v) =>
            `<circle data-3d-vertex="${v.id}" cx="${v.x}" cy="${v.y}" r="2.1" fill="#FFFC00" stroke="#111318" stroke-width="0.6"/>`,
        )
        .join('')
    : '';

  return `<g>${faceSvg}${wireSvg}${vertSvg}</g>`;
}

/** Return vertex IDs and outward push/pull normal vector for a cube or cylinder face/edge/vertex. */
export function get3DFacePushInfo(
  shape: Layer['shape'],
  faceId: string,
): { vertexIds: string[]; normal: Vec3 } {
  if (shape === 'cylinder') {
    const segs = 12;
    if (faceId === 'top') {
      return {
        vertexIds: Array.from({ length: segs }, (_, i) => `vt${i}`),
        normal: { x: 0, y: -1, z: 0 },
      };
    }
    if (faceId === 'bottom') {
      return {
        vertexIds: Array.from({ length: segs }, (_, i) => `vb${i}`),
        normal: { x: 0, y: 1, z: 0 },
      };
    }
    const sideMatch = faceId.match(/^side-(\d+)$/);
    if (sideMatch) {
      const targetSide = Number.parseInt(sideMatch[1], 10);
      const ids: string[] = [];
      let sx = 0;
      let sz = 0;
      let count = 0;
      for (let i = 0; i < segs; i++) {
        if (i % 8 === targetSide) {
          const ni = (i + 1) % segs;
          ids.push(`vt${i}`, `vt${ni}`, `vb${i}`, `vb${ni}`);
          const a = ((i + 0.5) / segs) * Math.PI * 2;
          sx += Math.cos(a);
          sz += Math.sin(a);
          count += 1;
        }
      }
      const len = Math.hypot(sx, sz) || 1;
      return {
        vertexIds: Array.from(new Set(ids)),
        normal: { x: count ? sx / len : 1, y: 0, z: count ? sz / len : 0 },
      };
    }
    return { vertexIds: [], normal: { x: 0, y: 0, z: 1 } };
  }

  // Cube default
  switch (faceId) {
    case 'front':
      return { vertexIds: ['v4', 'v5', 'v6', 'v7'], normal: { x: 0, y: 0, z: 1 } };
    case 'back':
      return { vertexIds: ['v0', 'v1', 'v2', 'v3'], normal: { x: 0, y: 0, z: -1 } };
    case 'top':
      return { vertexIds: ['v0', 'v1', 'v4', 'v5'], normal: { x: 0, y: -1, z: 0 } };
    case 'bottom':
      return { vertexIds: ['v2', 'v3', 'v6', 'v7'], normal: { x: 0, y: 1, z: 0 } };
    case 'right':
      return { vertexIds: ['v1', 'v2', 'v5', 'v6'], normal: { x: 1, y: 0, z: 0 } };
    case 'left':
      return { vertexIds: ['v0', 'v3', 'v4', 'v7'], normal: { x: -1, y: 0, z: 0 } };
    default:
      return { vertexIds: [], normal: { x: 0, y: 0, z: 1 } };
  }
}

/**
 * Push, pull, or extrude the selected faces on a 3D shape along each face's outward normal,
 * returning an updated `vertexOffsets` map while keeping all untouched vertices intact.
 */
export function computePushPullOffsets(
  layer: Layer,
  selectedFaces: string[],
  amount: number,
): Record<string, Vec3> {
  const next: Record<string, Vec3> = {};
  const existing = (layer.vertexOffsets || {}) as Record<string, Vec3>;
  for (const [k, v] of Object.entries(existing)) {
    next[k] = { x: v.x || 0, y: v.y || 0, z: v.z || 0 };
  }
  const shape = layer.shape || 'cube';
  const targets = selectedFaces.length > 0 ? selectedFaces : [];
  for (const fid of targets) {
    const info = get3DFacePushInfo(shape, fid);
    for (const vid of info.vertexIds) {
      const cur = next[vid] || { x: 0, y: 0, z: 0 };
      next[vid] = {
        x: Number(Math.max(-1.8, Math.min(1.8, cur.x + info.normal.x * amount)).toFixed(3)),
        y: Number(Math.max(-1.8, Math.min(1.8, cur.y + info.normal.y * amount)).toFixed(3)),
        z: Number(Math.max(-1.8, Math.min(1.8, cur.z + info.normal.z * amount)).toFixed(3)),
      };
    }
  }
  return next;
}

