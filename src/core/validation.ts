import type { BookDocument, BookPage, Layer } from './model';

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
  if (input.pageSize !== undefined && !isObject(input.pageSize)) {
    issues.push({
      path: 'pageSize',
      message: 'Page size must be an object.',
      severity: 'error',
    });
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

  if (!book.title || !book.title.trim()) {
    issues.push({
      id: 'missing-title',
      severity: 'error',
      message: 'Add a book title in the header or Book panel.',
    });
  }

  if (!book.meta?.language || !book.meta.language.trim()) {
    issues.push({
      id: 'missing-lang',
      severity: 'error',
      message: 'Set a book language code (e.g. "en", "es", "fr") for screen readers.',
    });
  }

  if (!book.meta?.author || !book.meta.author.trim()) {
    issues.push({
      id: 'missing-author',
      severity: 'warning',
      message: 'Add an author name to complete EPUB publishing metadata.',
    });
  }

  book.pages.forEach((page, pageIndex) => {
    const hasImageBg = page.layers.some(
      (l) => l.type === 'image' && l.visible !== false && l.w >= 70 && l.h >= 70,
    );
    page.layers.forEach((layer) => {
      if (layer.visible === false) return;
      if (layer.type === 'image' && !layer.decorative && (!layer.alt || !layer.alt.trim())) {
        issues.push({
          id: `img-alt-${layer.id}`,
          severity: 'error',
          message: `Page ${pageIndex + 1}: "${layer.name}" needs alt text or a decorative flag.`,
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
            message: `Page ${pageIndex + 1}: "${layer.name}" is below 12px and may be hard to read.`,
            pageIndex,
            layerId: layer.id,
            actionLabel: 'Select layer',
          });
        }
        // Only run background hex contrast when not floating over a full-bleed photo
        if (!hasImageBg && page.background.startsWith('#') && layer.fill?.startsWith('#')) {
          const ratio = contrastRatio(layer.fill, page.background);
          const minRatio = (layer.fontSize ?? 16) >= 24 ? 3 : 4.5;
          if (ratio !== null && ratio < minRatio) {
            issues.push({
              id: `text-contrast-${layer.id}`,
              severity: 'warning',
              message: `Page ${pageIndex + 1}: "${layer.name}" contrast is ${ratio}:1 (target ${minRatio}:1+).`,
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
  return page.layers;
}
