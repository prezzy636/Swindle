export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface HsvColor {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export interface ColorHarmonies {
  complementary: string;
  analogous: [string, string];
  triadic: [string, string];
  split: [string, string];
}

const RECENT_COLORS_KEY = 'swindleforge-recent-colors-v1';

export const DESIGNER_PALETTE: readonly string[] = [
  '#ffffff',
  '#f4f2ee',
  '#111318',
  '#2a2d34',
  '#d9a45b',
  '#fffc00',
  '#fe2c55',
  '#ff6b35',
  '#00e676',
  '#10b981',
  '#38bdf8',
  '#2563eb',
  '#8b5cf6',
  '#ec4899',
];

export function isValidHex(val: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(val || '').trim());
}

export function normalizeHex6(val: string, fallback = '#d9a45b'): string {
  const trimmed = String(val || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback.toLowerCase();
}

export function hexToRgb(hex: string): RgbColor {
  const norm = normalizeHex6(hex);
  return {
    r: Number.parseInt(norm.slice(1, 3), 16),
    g: Number.parseInt(norm.slice(3, 5), 16),
    b: Number.parseInt(norm.slice(5, 7), 16),
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbToHsv({ r, g, b }: RgbColor): HsvColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return {
    h: Math.round(h) % 360,
    s: Math.round(s),
    v: Math.round(v),
  };
}

export function hsvToRgb({ h, s, v }: HsvColor): RgbColor {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const vv = Math.max(0, Math.min(100, v)) / 100;

  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hh < 60) {
    r = c; g = x; b = 0;
  } else if (hh < 120) {
    r = x; g = c; b = 0;
  } else if (hh < 180) {
    r = 0; g = c; b = x;
  } else if (hh < 240) {
    r = 0; g = x; b = c;
  } else if (hh < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

export function hexToHsv(hex: string): HsvColor {
  return rgbToHsv(hexToRgb(hex));
}

export function hsvToHex(hsv: HsvColor): string {
  return rgbToHex(hsvToRgb(hsv));
}

export function hsvToHsl({ h, s, v }: HsvColor): HslColor {
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const l = vn * (1 - sn / 2);
  const sl = l === 0 || l === 1 ? 0 : (vn - l) / Math.min(l, 1 - l);
  return {
    h: Math.round(((h % 360) + 360) % 360),
    s: Math.round(sl * 100),
    l: Math.round(l * 100),
  };
}

export function computeColorHarmonies(hex: string): ColorHarmonies {
  const hsv = hexToHsv(hex);
  const rot = (deg: number) => hsvToHex({ h: (hsv.h + deg + 360) % 360, s: Math.max(25, hsv.s), v: Math.max(35, hsv.v) });
  return {
    complementary: rot(180),
    analogous: [rot(-30), rot(30)],
    triadic: [rot(120), rot(240)],
    split: [rot(150), rot(210)],
  };
}

export function loadRecentColors(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_COLORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is string => typeof c === 'string' && isValidHex(c))
      .map((c) => normalizeHex6(c))
      .slice(0, 8);
  } catch {
    return [];
  }
}

export function pushRecentColor(hex: string): string[] {
  if (!isValidHex(hex)) return loadRecentColors();
  const norm = normalizeHex6(hex);
  const next = [norm, ...loadRecentColors().filter((c) => c !== norm)].slice(0, 8);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}
