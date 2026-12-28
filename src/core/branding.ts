export const APP_NAME = 'SwindleForge';
export const APP_VERSION = '2.0.3';
export const GITHUB_REPO = 'prezzy636/Swindle';
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const GITHUB_PAGES_URL = 'https://prezzy636.github.io/Swindle/';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;

export type GlassStyle = 'solid' | 'frosted' | 'liquid';
export type StudioToolTabId = 'create' | 'layers' | 'pages' | 'assets' | 'bible' | 'book';

export const DEFAULT_TOOL_TAB_ORDER: StudioToolTabId[] = [
  'create',
  'layers',
  'pages',
  'assets',
  'bible',
  'book',
];

export interface AppIconPreset {
  id:
    | 'spark-yellow'
    | 'midnight-noir'
    | 'liquid-prism'
    | 'blueprint-ink'
    | 'crimson-studio'
    | 'emerald-pulse'
    | 'paper-gold';
  label: string;
  desc: string;
  bg: string;
  bgSecondary: string;
  fg: string;
  glowLeft: string;
  glowRight: string;
  border: string;
}

export const APP_ICON_PRESETS: AppIconPreset[] = [
  {
    id: 'spark-yellow',
    label: 'Chromatic Yellow',
    desc: 'Signature yellow with red & green side glow',
    bg: '#FFFC00',
    bgSecondary: '#FFE500',
    fg: '#111318',
    glowLeft: '#FE2C55',
    glowRight: '#00E676',
    border: '#111318',
  },
  {
    id: 'midnight-noir',
    label: 'Midnight Noir',
    desc: 'Obsidian glass with red & green edges',
    bg: '#11131a',
    bgSecondary: '#1c202c',
    fg: '#FFFC00',
    glowLeft: '#FE2C55',
    glowRight: '#00E676',
    border: '#2d3344',
  },
  {
    id: 'liquid-prism',
    label: 'Liquid Prism',
    desc: 'Translucent sky glass with bright neon split',
    bg: '#0ea5e9',
    bgSecondary: '#6366f1',
    fg: '#ffffff',
    glowLeft: '#ff2e63',
    glowRight: '#25f4ee',
    border: 'rgba(255,255,255,0.45)',
  },
  {
    id: 'blueprint-ink',
    label: 'Blueprint Ink',
    desc: 'Technical indigo with crisp drafting glow',
    bg: '#0f2547',
    bgSecondary: '#1e3a8a',
    fg: '#f8fafc',
    glowLeft: '#f43f5e',
    glowRight: '#34d399',
    border: '#60a5fa',
  },
  {
    id: 'crimson-studio',
    label: 'Crimson Studio',
    desc: 'Bold editorial scarlet with mint-gold edge',
    bg: '#be123c',
    bgSecondary: '#e11d48',
    fg: '#fffdf8',
    glowLeft: '#FFFC00',
    glowRight: '#00E676',
    border: '#fda4af',
  },
  {
    id: 'emerald-pulse',
    label: 'Emerald Pulse',
    desc: 'Fresh forest green with amber-coral glow',
    bg: '#047857',
    bgSecondary: '#10b981',
    fg: '#fefce8',
    glowLeft: '#FE2C55',
    glowRight: '#FFFC00',
    border: '#6ee7b7',
  },
  {
    id: 'paper-gold',
    label: 'Paper Gold',
    desc: 'Classic cream bookplate with brass ink',
    bg: '#f6efe2',
    bgSecondary: '#eadbc2',
    fg: '#1b1d24',
    glowLeft: '#d97706',
    glowRight: '#059669',
    border: '#d9a45b',
  },
];

export function buildAppIconSvgDataUrl(preset: AppIconPreset): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${preset.bg}"/>
      <stop offset="100%" stop-color="${preset.bgSecondary}"/>
    </linearGradient>
    <filter id="glowL" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="5" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect x="10" y="10" width="108" height="108" rx="28" fill="none" stroke="${preset.glowLeft}" stroke-width="6" transform="translate(-4, 0)" opacity="0.92"/>
  <rect x="10" y="10" width="108" height="108" rx="28" fill="none" stroke="${preset.glowRight}" stroke-width="6" transform="translate(4, 0)" opacity="0.92"/>
  <rect x="10" y="10" width="108" height="108" rx="28" fill="url(#bg)" stroke="${preset.border}" stroke-width="2.5"/>
  <g transform="translate(26,28)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6 14 C18 8, 28 10, 38 18 C48 10, 58 8, 70 14 V60 C58 54, 48 56, 38 64 C28 56, 18 54, 6 60 Z" fill="${preset.fg}" opacity="0.14"/>
    <path d="M6 14 C18 8, 28 10, 38 18 C48 10, 58 8, 70 14 V60 C58 54, 48 56, 38 64 C28 56, 18 54, 6 60 Z" stroke="${preset.fg}" stroke-width="5"/>
    <line x1="38" y1="18" x2="38" y2="64" stroke="${preset.fg}" stroke-width="4.5"/>
    <path d="M18 32 L30 28 M46 28 L58 32 M18 44 L29 41 M47 41 L58 44" stroke="${preset.glowLeft}" stroke-width="3.5"/>
  </g>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface AppPreferences {
  accentColor: string;
  glassStyle: GlassStyle;
  iconPresetId: AppIconPreset['id'];
  toolTabOrder: StudioToolTabId[];
  keepScreenAwake: boolean;
  showGizmo: boolean;
  show3DBoundingBox: boolean;
  skipAccessibilityChecks: boolean;
  ignoredAccessibilityIds: string[];
}

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  accentColor: '#d9a45b',
  glassStyle: 'solid',
  iconPresetId: 'spark-yellow',
  toolTabOrder: [...DEFAULT_TOOL_TAB_ORDER],
  keepScreenAwake: false,
  showGizmo: true,
  show3DBoundingBox: false,
  skipAccessibilityChecks: false,
  ignoredAccessibilityIds: [],
};

const PREFS_KEY = 'swindleforge-preferences-v1';
const SEEN_ONBOARDING_KEY = 'swindleforge-onboarding-seen-v1';
const LAST_VERSION_KEY = 'swindleforge-last-seen-version-v1';

export function normalizeToolTabOrder(raw: unknown): StudioToolTabId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_TOOL_TAB_ORDER];
  const valid = new Set<StudioToolTabId>(DEFAULT_TOOL_TAB_ORDER);
  const out: StudioToolTabId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && valid.has(item as StudioToolTabId) && !out.includes(item as StudioToolTabId)) {
      out.push(item as StudioToolTabId);
    }
  }
  for (const req of DEFAULT_TOOL_TAB_ORDER) {
    if (!out.includes(req)) out.push(req);
  }
  return out;
}

export function loadAppPreferences(): AppPreferences {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_APP_PREFERENCES };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_APP_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    const iconIds = new Set(APP_ICON_PRESETS.map((p) => p.id));
    return {
      accentColor: typeof parsed.accentColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(parsed.accentColor)
        ? parsed.accentColor
        : DEFAULT_APP_PREFERENCES.accentColor,
      glassStyle:
        parsed.glassStyle === 'frosted' || parsed.glassStyle === 'liquid' || parsed.glassStyle === 'solid'
          ? parsed.glassStyle
          : 'solid',
      iconPresetId:
        typeof parsed.iconPresetId === 'string' && iconIds.has(parsed.iconPresetId as AppIconPreset['id'])
          ? (parsed.iconPresetId as AppIconPreset['id'])
          : 'spark-yellow',
      toolTabOrder: normalizeToolTabOrder(parsed.toolTabOrder),
      keepScreenAwake: Boolean(parsed.keepScreenAwake),
      showGizmo: parsed.showGizmo !== false,
      show3DBoundingBox: Boolean(parsed.show3DBoundingBox),
      skipAccessibilityChecks: Boolean(parsed.skipAccessibilityChecks),
      ignoredAccessibilityIds: Array.isArray(parsed.ignoredAccessibilityIds)
        ? parsed.ignoredAccessibilityIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function getStartupModalMode(): 'onboarding' | 'whats-new' | 'none' {
  if (typeof localStorage === 'undefined') return 'none';
  try {
    const seenOnboarding = localStorage.getItem(SEEN_ONBOARDING_KEY);
    const lastVersion = localStorage.getItem(LAST_VERSION_KEY);
    if (!seenOnboarding) {
      // Never show both onboarding and whats-new on fresh install
      return 'onboarding';
    }
    if (lastVersion !== APP_VERSION) {
      return 'whats-new';
    }
    return 'none';
  } catch {
    return 'none';
  }
}

export function markOnboardingCompleted(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SEEN_ONBOARDING_KEY, '1');
    localStorage.setItem(LAST_VERSION_KEY, APP_VERSION);
  } catch {
    // ignore
  }
}

export function markWhatsNewSeen(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LAST_VERSION_KEY, APP_VERSION);
  } catch {
    // ignore
  }
}

export interface WhatsNewSlide {
  id: string;
  title: string;
  tag: string;
  before: string;
  after: string;
  description: string;
  accent: string;
}

export const WHATS_NEW_SLIDES: WhatsNewSlide[] = [
  {
    id: 'real-3d-gizmo',
    title: 'Real 3D Meshes & XYZ Gizmo',
    tag: '3D Studio',
    before: 'Flat 2D circle & fixed cube look',
    after: 'True 3D Sphere, Cube & Cylinder with Blender-style XYZ Gizmo & per-face editing',
    description: 'Long-press any 3D shape to color, hide, or delete individual faces, toggle edge vertices, and orbit via the fixed top-right XYZ gizmo.',
    accent: '#00E676',
  },
  {
    id: 'eraser-hitbox',
    title: 'Direct-Stroke Hit & Edge Eraser',
    tag: 'Freehand',
    before: 'Eraser deleted the whole drawing & invisible box blocked taps',
    after: 'Tap the exact ink stroke to select; erase smoothly edge-by-edge',
    description: 'Empty space inside drawn circles now clicks right through to objects underneath, and the eraser trims only the segment you touch.',
    accent: '#FE2C55',
  },
  {
    id: 'settings-glass',
    title: 'Settings, Liquid Glass & 7 App Icons',
    tag: 'Personalize',
    before: 'Fixed theme, icon, and tab order',
    after: 'Custom accent colors, Frosted/Liquid Glass, 7 icons, drag-reorder tabs & GitHub updater',
    description: 'Stay 100% offline — whenever you open SwindleForge online, check for new GitHub releases and monitor real download progress inside Settings.',
    accent: '#FFFC00',
  },
  {
    id: 'text-bible',
    title: 'Tight Text Hug & Inline Bible Add',
    tag: 'Writing',
    before: 'Dead space below text & dead @/ empty popup',
    after: 'Snug bounds, stroke/label/shadow/word-spacing, individual word/letter styling & +Add inside @/',
    description: 'New entries can be added directly from @/ mentions while typing, and every Bible category now has its own instant search bar.',
    accent: '#38bdf8',
  },
];

export interface GuideStep {
  title: string;
  body: string;
  badge: string;
}

export const APP_GUIDE_STEPS: GuideStep[] = [
  {
    badge: 'Welcome',
    title: 'Your Offline Book Studio',
    body: 'Tap the SwindleForge logo anytime to open your Projects & Folders drawer. Everything saves locally on your device and works completely offline.',
  },
  {
    badge: 'Canvas',
    title: 'Tap, Pinch & Freehand',
    body: 'Single-tap a selected item again to deselect it. Pinch anywhere on the stage with two fingers to resize the selected item, or draw with direct-stroke selection and edge-by-edge erasing.',
  },
  {
    badge: '3D & Text',
    title: 'Blender-Style 3D & Rich Text',
    body: 'Add 3D cubes, spheres, cylinders, or semicircles. Long-press a 3D shape to edit individual faces/edges, and use the fixed XYZ gizmo at top-right to orbit smoothly.',
  },
  {
    badge: 'Bible & Settings',
    title: 'Story Bible, Glass & Updates',
    body: 'Type @/ch, @/lo, or @/ev inside text to link characters or add new entries inline. Open Settings to pick any accent color, Liquid Glass, 7 app icons, reorder tabs, manage cache, or update from GitHub.',
  },
];

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(217, 164, 91, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Compare two semantic version strings (e.g. "v2.0.0" vs "1.0.6").
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (raw: string): [number, number, number] => {
    const cleaned = String(raw || '').trim().replace(/^v/i, '').split('-')[0];
    const parts = cleaned.split('.').map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

/** Format GitHub release asset names with distinct file extensions so duplicate platforms are clear. */
export function formatReleaseAssetLabel(filename: string): string {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.apk')) return 'Android APK';
  if (lower.includes('web-app') && lower.endsWith('.zip')) return 'Web App (.zip)';
  if (lower.endsWith('.dmg')) return 'macOS (.dmg)';
  if (lower.includes('macos') && lower.endsWith('.zip')) return 'macOS (.zip)';
  if (lower.includes('macos')) return 'macOS';
  if (lower.endsWith('.exe')) return 'Windows Portable (.exe)';
  if (lower.includes('windows') && lower.endsWith('.zip')) return 'Windows Portable (.zip)';
  if (lower.includes('windows')) return 'Windows Portable';
  if (lower.endsWith('.ipa')) return 'iOS (unsigned .ipa)';
  if (lower.includes('ios') && lower.endsWith('.zip')) return 'iOS (unsigned .zip)';
  return filename;
}
