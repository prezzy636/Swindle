import {
  createId,
  type BookDocument,
  type BookMetadata,
  type BookPage,
  type CustomTemplate,
  type DrawingNode,
  type Layer,
  type PageSize,
  type StarterAsset,
  type TextSpan,
  type UploadedFont,
} from './model';
import { normalizeStoryBible } from './storyBible';

export interface ValidationIssue {
  path: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface AccessibilityIssue {
  id: string;
  severity: 'error' | 'warning';
  message: string;
  pageIndex?: number;
  layerId?: string;
  actionLabel?: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const positiveFiniteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;

const stringOr = (value: unknown, fallback: string): string =>
  typeof value === 'string' ? value : fallback;

function sanitizeTextSpans(raw: unknown): TextSpan[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: TextSpan[] = [];
  for (const item of raw) {
    if (!isObject(item)) continue;
    if (
      typeof item.start !== 'number' ||
      !Number.isFinite(item.start) ||
      typeof item.end !== 'number' ||
      !Number.isFinite(item.end)
    ) {
      continue;
    }
    const span: TextSpan = {
      start: Math.max(0, Math.floor(item.start)),
      end: Math.max(0, Math.floor(item.end)),
    };
    if (typeof item.fill === 'string') span.fill = item.fill;
    if (typeof item.bold === 'boolean') span.bold = item.bold;
    if (typeof item.italic === 'boolean') span.italic = item.italic;
    if (typeof item.underline === 'boolean') span.underline = item.underline;
    if (typeof item.fontFamily === 'string') span.fontFamily = item.fontFamily;
    if (span.end > span.start) cleaned.push(span);
  }
  return cleaned;
}

function sanitizeDrawingNodes(raw: unknown): DrawingNode[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: DrawingNode[] = [];
  for (const item of raw) {
    if (!isObject(item)) continue;
    if (
      typeof item.x !== 'number' ||
      !Number.isFinite(item.x) ||
      typeof item.y !== 'number' ||
      !Number.isFinite(item.y)
    ) {
      continue;
    }
    cleaned.push({
      x: item.x,
      y: item.y,
      ...(item.mode === 'spike' || item.mode === 'smooth' ? { mode: item.mode } : {}),
    });
  }
  return cleaned;
}

function normalizeLayer(raw: unknown, layerIndex: number): Layer | null {
  if (!isObject(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id : `layer_${layerIndex + 1}_${createId()}`;
  const type = typeof raw.type === 'string' && raw.type.trim() ? raw.type : 'text';
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name
      : `${type[0]?.toUpperCase() || 'L'}${type.slice(1)} ${layerIndex + 1}`;

  const layer: Layer = {
    ...raw,
    id,
    type,
    name,
    x: finiteOr(raw.x, 10),
    y: finiteOr(raw.y, 10),
    w: positiveFiniteOr(raw.w, 60),
    h: positiveFiniteOr(raw.h, 20),
  };

  if (raw.textSpans !== undefined) {
    layer.textSpans = sanitizeTextSpans(raw.textSpans);
  }
  if (raw.nodes !== undefined) {
    layer.nodes = sanitizeDrawingNodes(raw.nodes);
  }
  if (layer.fill !== undefined && typeof layer.fill !== 'string') {
    delete layer.fill;
  }
  if (layer.stroke !== undefined && typeof layer.stroke !== 'string') {
    delete layer.stroke;
  }
  if (layer.text !== undefined && typeof layer.text !== 'string') {
    layer.text = String(layer.text ?? '');
  }
  return layer;
}

/**
 * Repair partial or legacy v1.0.2/v1.0.3 BookDocument objects into a crash-safe,
 * complete BookDocument (`pageSize`, `meta`, `pages[i].background`, valid `layers`).
 * Returns null only if the top-level structure is unusable (not an object or zero valid pages).
 */
export function normalizeBookDocument(input: unknown): BookDocument | null {
  if (!isObject(input)) return null;
  const candidate = isObject(input.book) && !Array.isArray(input.pages) ? input.book : input;
  if (!Array.isArray(candidate.pages) || candidate.pages.length === 0) return null;

  const pages: BookPage[] = [];
  candidate.pages.forEach((rawPage, idx) => {
    if (!isObject(rawPage)) return;
    const rawLayers = Array.isArray(rawPage.layers) ? rawPage.layers : [];
    const layers: Layer[] = [];
    rawLayers.forEach((rawLayer, lIdx) => {
      const normalized = normalizeLayer(rawLayer, lIdx);
      if (normalized) layers.push(normalized);
    });
    pages.push({
      ...rawPage,
      id: typeof rawPage.id === 'string' && rawPage.id.trim() ? rawPage.id : `page_${idx + 1}_${createId()}`,
      name: typeof rawPage.name === 'string' && rawPage.name.trim() ? rawPage.name : `Page ${idx + 1}`,
      background:
        typeof rawPage.background === 'string' && rawPage.background.trim()
          ? rawPage.background
          : '#fffdf8',
      layers,
    });
  });

  if (pages.length === 0) return null;

  const rawPageSize = isObject(candidate.pageSize) ? candidate.pageSize : {};
  const rawUnit = rawPageSize.unit;
  const unit: PageSize['unit'] = rawUnit === 'px' || rawUnit === 'mm' || rawUnit === 'in' ? rawUnit : 'in';
  const pageSize: PageSize = {
    width: positiveFiniteOr(rawPageSize.width, 8.5),
    height: positiveFiniteOr(rawPageSize.height, 11),
    unit,
  };

  const rawMeta = isObject(candidate.meta) ? candidate.meta : {};
  const meta: BookMetadata = {
    ...rawMeta,
    author: typeof rawMeta.author === 'string' ? rawMeta.author : '',
    language: typeof rawMeta.language === 'string' && rawMeta.language.trim() ? rawMeta.language : 'en',
    description: typeof rawMeta.description === 'string' ? rawMeta.description : '',
    rights: typeof rawMeta.rights === 'string' ? rawMeta.rights : '',
  };

  const normalized: BookDocument = {
    ...candidate,
    title: stringOr(candidate.title, 'Untitled Storybook'),
    pageSize,
    pages,
    meta,
    ...(candidate.storyBible !== undefined
      ? { storyBible: normalizeStoryBible(candidate.storyBible as BookDocument['storyBible']) }
      : {}),
  };

  return normalized;
}

export function normalizeCustomTemplates(input: unknown): CustomTemplate[] {
  if (!Array.isArray(input)) return [];
  const valid: CustomTemplate[] = [];
  for (const item of input) {
    if (!isObject(item)) continue;
    const normalizedBook = normalizeBookDocument(item.book);
    if (!normalizedBook) continue;
    valid.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id : createId(),
      name: typeof item.name === 'string' && item.name.trim() ? item.name : normalizedBook.title,
      category: typeof item.category === 'string' && item.category.trim() ? item.category : 'Custom',
      savedAt: typeof item.savedAt === 'string' ? item.savedAt : new Date().toISOString(),
      book: normalizedBook,
    });
  }
  return valid;
}

export function normalizeStarterAssets(input: unknown): StarterAsset[] {
  if (!Array.isArray(input)) return [];
  return input.filter(
    (item): item is StarterAsset =>
      isObject(item) &&
      typeof item.id === 'string' &&
      typeof item.src === 'string' &&
      item.src.length > 0 &&
      typeof item.title === 'string',
  );
}

export function normalizeUploadedFonts(input: unknown): UploadedFont[] {
  if (!Array.isArray(input)) return [];
  return input.filter(
    (f): f is UploadedFont =>
      isObject(f) &&
      typeof f.name === 'string' &&
      typeof f.family === 'string' &&
      typeof f.dataUrl === 'string' &&
      f.dataUrl.length > 0,
  );
}

/** Validate imported project data before it enters the editor. */
export function validateBook(input: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!isObject(input)) {
    return [{ path: '$', message: 'Project must be a JSON object.', severity: 'error' }];
  }
  if (!Array.isArray(input.pages) || input.pages.length === 0) {
    issues.push({
      path: 'pages',
      message: 'A book must contain at least one page.',
      severity: 'error',
    });
  } else {
    input.pages.forEach((candidate: unknown, pageIndex: number) => {
      const path = `pages[${pageIndex}]`;
      if (!isObject(candidate)) {
        issues.push({ path, message: 'Page data must be an object.', severity: 'error' });
        return;
      }
      if (!Array.isArray(candidate.layers)) {
        issues.push({
          path: `${path}.layers`,
          message: 'Page layers must be an array.',
          severity: 'error',
        });
        return;
      }
      candidate.layers.forEach((layer: unknown, layerIndex: number) => {
        const layerPath = `${path}.layers[${layerIndex}]`;
        if (!isObject(layer)) {
          issues.push({
            path: layerPath,
            message: 'Layer data must be an object.',
            severity: 'error',
          });
          return;
        }
        for (const key of ['x', 'y', 'w', 'h'] as const) {
          if (typeof layer[key] !== 'number' || !Number.isFinite(layer[key])) {
            issues.push({
              path: `${layerPath}.${key}`,
              message: `Layer ${key} must be a finite number.`,
              severity: 'error',
            });
          }
        }
        if (typeof layer.id !== 'string' || typeof layer.type !== 'string') {
          issues.push({
            path: layerPath,
            message: 'Every layer needs a string id and type.',
            severity: 'error',
          });
        }
      });
    });
  }
  if (input.pageSize !== undefined) {
    if (!isObject(input.pageSize)) {
      issues.push({
        path: 'pageSize',
        message: 'Page size must be an object.',
        severity: 'error',
      });
    } else if (
      (input.pageSize.width !== undefined &&
        (typeof input.pageSize.width !== 'number' ||
          !Number.isFinite(input.pageSize.width) ||
          input.pageSize.width <= 0)) ||
      (input.pageSize.height !== undefined &&
        (typeof input.pageSize.height !== 'number' ||
          !Number.isFinite(input.pageSize.height) ||
          input.pageSize.height <= 0))
    ) {
      issues.push({
        path: 'pageSize',
        message: 'Page size width and height must be positive numbers.',
        severity: 'error',
      });
    }
  }
  return issues;
}

export function isValidBook(input: unknown): input is BookDocument {
  return validateBook(input).every((issue) => issue.severity !== 'error');
}

/** Parse hex colors into RGB tuple for WCAG contrast checks. */
function parseHex(hex?: string): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const match = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  const raw = match[1];
  if (raw.length === 3) {
    return [
      parseInt(raw[0] + raw[0], 16),
      parseInt(raw[1] + raw[1], 16),
      parseInt(raw[2] + raw[2], 16),
    ];
  }
  return [
    parseInt(raw.slice(0, 2), 16),
    parseInt(raw.slice(2, 4), 16),
    parseInt(raw.slice(4, 6), 16),
  ];
}

function luminance([r, g, b]: [number, number, number]): number {
  const linear = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/** Calculate WCAG 2.1 contrast ratio between two hex colors. */
export function contrastRatio(colorA: string, colorB: string): number | null {
  const rgbA = parseHex(colorA);
  const rgbB = parseHex(colorB);
  if (!rgbA || !rgbB) return null;
  const l1 = luminance(rgbA);
  const l2 = luminance(rgbB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/** Run publishing and accessibility checks across the whole book. */
export function checkAccessibility(book: BookDocument): AccessibilityIssue[] {
  const issues: AccessibilityIssue[] = [];

  if (!book?.title || typeof book.title !== 'string' || !book.title.trim()) {
    issues.push({
      id: 'missing-title',
      severity: 'error',
      message: 'Add a book title in the header or Book panel.',
    });
  }

  if (!book?.meta?.language || typeof book.meta.language !== 'string' || !book.meta.language.trim()) {
    issues.push({
      id: 'missing-lang',
      severity: 'error',
      message: 'Set a book language code (e.g. "en", "es", "fr") for screen readers.',
    });
  }

  if (!book?.meta?.author || typeof book.meta.author !== 'string' || !book.meta.author.trim()) {
    issues.push({
      id: 'missing-author',
      severity: 'warning',
      message: 'Add an author name to complete EPUB publishing metadata.',
    });
  }

  const pages = Array.isArray(book?.pages) ? book.pages : [];
  pages.forEach((page, pageIndex) => {
    const layers = Array.isArray(page?.layers) ? page.layers : [];
    const pageBg = typeof page?.background === 'string' ? page.background : '#fffdf8';
    const hasImageBg = layers.some(
      (l) => l && l.type === 'image' && l.visible !== false && l.w >= 70 && l.h >= 70,
    );
    layers.forEach((layer) => {
      if (!layer || layer.visible === false) return;
      const layerLabel = typeof layer.name === 'string' && layer.name.trim() ? layer.name : 'Layer';
      if (layer.type === 'image' && !layer.decorative && (!layer.alt || !layer.alt.trim())) {
        issues.push({
          id: `img-alt-${layer.id}`,
          severity: 'error',
          message: `Page ${pageIndex + 1}: "${layerLabel}" needs alt text or a decorative flag.`,
          pageIndex,
          layerId: layer.id,
          actionLabel: 'Select layer',
        });
      }
      if (layer.type === 'text') {
        if ((layer.fontSize ?? 16) < 12) {
          issues.push({
            id: `text-size-${layer.id}`,
            severity: 'warning',
            message: `Page ${pageIndex + 1}: "${layerLabel}" is below 12px and may be hard to read.`,
            pageIndex,
            layerId: layer.id,
            actionLabel: 'Select layer',
          });
        }
        // Only run background hex contrast when not floating over a full-bleed photo
        if (!hasImageBg && pageBg.startsWith('#') && typeof layer.fill === 'string' && layer.fill.startsWith('#')) {
          const ratio = contrastRatio(layer.fill, pageBg);
          const minRatio = (layer.fontSize ?? 16) >= 24 ? 3 : 4.5;
          if (ratio !== null && ratio < minRatio) {
            issues.push({
              id: `text-contrast-${layer.id}`,
              severity: 'warning',
              message: `Page ${pageIndex + 1}: "${layerLabel}" contrast is ${ratio}:1 (target ${minRatio}:1+).`,
              pageIndex,
              layerId: layer.id,
              actionLabel: 'Select layer',
            });
          }
        }
      }
    });
  });

  return issues;
}

export function getPageLayers(page: BookPage): Layer[] {
  return Array.isArray(page?.layers) ? page.layers : [];
}
