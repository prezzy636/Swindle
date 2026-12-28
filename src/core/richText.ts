import type { TextSpan } from './model';

export interface TextStyleDefaults {
  fill: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontFamily: string;
}

export interface TextStylePatch {
  fill?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontFamily?: string;
}

export interface StyledSegment {
  start: number;
  end: number;
  text: string;
  fill: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontFamily: string;
}

export interface WordToken {
  word: string;
  start: number;
  end: number;
}

export const TEXT_COLOR_SWATCHES = [
  '#1e2028',
  '#ffffff',
  '#d9a45b',
  '#c94a38',
  '#2f7d57',
  '#2563eb',
  '#7c3aed',
  '#db2777',
] as const;

export const DEFAULT_TEXT_FONT = '"Fraunces", Georgia, serif';

function sameSpanStyle(a: TextSpan, b: TextSpan): boolean {
  return (
    a.fill === b.fill &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.fontFamily === b.fontFamily
  );
}

function isEmptySpanStyle(span: TextSpan): boolean {
  return (
    span.fill === undefined &&
    span.bold === undefined &&
    span.italic === undefined &&
    span.underline === undefined &&
    span.fontFamily === undefined
  );
}

/** Extract clickable word ranges for effortless touch word-selection on mobile. */
export function extractWordTokens(text: string, maxWords = 24): WordToken[] {
  if (!text) return [];
  const tokens: WordToken[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null && tokens.length < maxWords) {
    tokens.push({
      word: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

/** Clamp, deduplicate boundaries, strip empty styles, and merge adjacent identical spans. */
export function normalizeSpans(spans: TextSpan[] | undefined, textLength: number): TextSpan[] {
  if (!spans || spans.length === 0 || textLength <= 0) return [];
  const valid = spans
    .map((s) => ({
      start: Math.max(0, Math.min(textLength, Math.floor(s.start))),
      end: Math.max(0, Math.min(textLength, Math.floor(s.end))),
      ...(s.fill !== undefined ? { fill: s.fill } : {}),
      ...(s.bold !== undefined ? { bold: s.bold } : {}),
      ...(s.italic !== undefined ? { italic: s.italic } : {}),
      ...(s.underline !== undefined ? { underline: s.underline } : {}),
      ...(s.fontFamily !== undefined ? { fontFamily: s.fontFamily } : {}),
    }))
    .filter((s) => s.end > s.start && !isEmptySpanStyle(s));

  if (valid.length === 0) return [];

  const points = new Set<number>();
  for (const s of valid) {
    points.add(s.start);
    points.add(s.end);
  }
  const sorted = Array.from(points).sort((a, b) => a - b);

  const merged: TextSpan[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;

    const composed: TextSpan = { start, end };
    // Later spans take precedence on overlapping ranges.
    for (const s of valid) {
      if (s.start <= start && s.end >= end) {
        if (s.fill !== undefined) composed.fill = s.fill;
        if (s.bold !== undefined) composed.bold = s.bold;
        if (s.italic !== undefined) composed.italic = s.italic;
        if (s.underline !== undefined) composed.underline = s.underline;
        if (s.fontFamily !== undefined) composed.fontFamily = s.fontFamily;
      }
    }

    if (isEmptySpanStyle(composed)) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.end === start && sameSpanStyle(prev, composed)) {
      prev.end = end;
    } else {
      merged.push(composed);
    }
  }
  return merged;
}

/** Apply a partial style override to character range [start, end). */
export function applyStyleToRange(
  text: string,
  spans: TextSpan[] | undefined,
  rawStart: number,
  rawEnd: number,
  patch: TextStylePatch,
): TextSpan[] {
  const start = Math.max(0, Math.min(text.length, Math.min(rawStart, rawEnd)));
  const end = Math.max(0, Math.min(text.length, Math.max(rawStart, rawEnd)));
  const base = normalizeSpans(spans, text.length);
  if (end <= start) return base;

  const added: TextSpan = {
    start,
    end,
    ...(patch.fill !== undefined ? { fill: patch.fill } : {}),
    ...(patch.bold !== undefined ? { bold: patch.bold } : {}),
    ...(patch.italic !== undefined ? { italic: patch.italic } : {}),
    ...(patch.underline !== undefined ? { underline: patch.underline } : {}),
    ...(patch.fontFamily !== undefined ? { fontFamily: patch.fontFamily } : {}),
  };
  return normalizeSpans([...base, added], text.length);
}

/** Clear all style overrides intersecting [start, end). */
export function clearStyleInRange(
  text: string,
  spans: TextSpan[] | undefined,
  rawStart: number,
  rawEnd: number,
): TextSpan[] {
  const start = Math.max(0, Math.min(text.length, Math.min(rawStart, rawEnd)));
  const end = Math.max(0, Math.min(text.length, Math.max(rawStart, rawEnd)));
  const base = normalizeSpans(spans, text.length);
  if (end <= start) return base;

  const next: TextSpan[] = [];
  for (const s of base) {
    if (s.end <= start || s.start >= end) {
      next.push(s);
      continue;
    }
    if (s.start < start) {
      next.push({ ...s, end: start });
    }
    if (s.end > end) {
      next.push({ ...s, start: end });
    }
  }
  return normalizeSpans(next, text.length);
}

/** Remove one specific override key (e.g. fill or fontFamily) from all spans when applying globally. */
export function stripSpanProp(
  spans: TextSpan[] | undefined,
  prop: 'fill' | 'fontFamily' | 'bold' | 'italic' | 'underline',
): TextSpan[] {
  if (!spans || spans.length === 0) return [];
  return spans
    .map((s) => {
      const copy: TextSpan = { ...s };
      delete copy[prop];
      return copy;
    })
    .filter((s) => !isEmptySpanStyle(s));
}

/** Adjust span character indices cleanly when text is inserted or deleted. */
export function shiftSpansForTextEdit(
  prevText: string,
  nextText: string,
  spans: TextSpan[] | undefined,
): TextSpan[] {
  if (!spans || spans.length === 0) return [];
  if (prevText === nextText) return normalizeSpans(spans, nextText.length);
  if (nextText.length === 0) return [];

  let prefix = 0;
  const minLen = Math.min(prevText.length, nextText.length);
  while (prefix < minLen && prevText[prefix] === nextText[prefix]) {
    prefix++;
  }

  let prevSuffix = prevText.length;
  let nextSuffix = nextText.length;
  while (
    prevSuffix > prefix &&
    nextSuffix > prefix &&
    prevText[prevSuffix - 1] === nextText[nextSuffix - 1]
  ) {
    prevSuffix--;
    nextSuffix--;
  }

  const delta = nextText.length - prevText.length;
  const adjusted: TextSpan[] = [];

  for (const s of spans) {
    let start = s.start;
    let end = s.end;

    if (end <= prefix) {
      adjusted.push(s);
      continue;
    }
    if (start >= prevSuffix) {
      adjusted.push({ ...s, start: start + delta, end: end + delta });
      continue;
    }
    if (start < prefix && end <= prevSuffix) {
      end = Math.max(start, Math.min(nextSuffix, prefix));
    } else if (start >= prefix && end > prevSuffix) {
      start = Math.min(end + delta, nextSuffix);
      end = end + delta;
    } else if (start < prefix && end > prevSuffix) {
      end = end + delta;
    } else {
      continue;
    }

    if (end > start) {
      adjusted.push({ ...s, start, end });
    }
  }

  return normalizeSpans(adjusted, nextText.length);
}

/** Split text into contiguous rendered segments combining layer defaults and span overrides. */
export function buildStyledSegments(
  text: string,
  spans: TextSpan[] | undefined,
  defaults: TextStyleDefaults,
): StyledSegment[] {
  if (!text) return [];
  const norm = normalizeSpans(spans, text.length);
  if (norm.length === 0) {
    return [
      {
        start: 0,
        end: text.length,
        text,
        fill: defaults.fill,
        bold: defaults.bold,
        italic: defaults.italic,
        underline: defaults.underline,
        fontFamily: defaults.fontFamily,
      },
    ];
  }

  const segments: StyledSegment[] = [];
  let cursor = 0;

  for (const s of norm) {
    if (s.start > cursor) {
      segments.push({
        start: cursor,
        end: s.start,
        text: text.slice(cursor, s.start),
        fill: defaults.fill,
        bold: defaults.bold,
        italic: defaults.italic,
        underline: defaults.underline,
        fontFamily: defaults.fontFamily,
      });
    }
    segments.push({
      start: s.start,
      end: s.end,
      text: text.slice(s.start, s.end),
      fill: s.fill ?? defaults.fill,
      bold: s.bold ?? defaults.bold,
      italic: s.italic ?? defaults.italic,
      underline: s.underline ?? defaults.underline,
      fontFamily: s.fontFamily ?? defaults.fontFamily,
    });
    cursor = s.end;
  }

  if (cursor < text.length) {
    segments.push({
      start: cursor,
      end: text.length,
      text: text.slice(cursor),
      fill: defaults.fill,
      bold: defaults.bold,
      italic: defaults.italic,
      underline: defaults.underline,
      fontFamily: defaults.fontFamily,
    });
  }

  return segments;
}

/** Compute effective style flags across [start, end) so toolbar buttons reflect active selection. */
export function getRangeStyleSummary(
  text: string,
  spans: TextSpan[] | undefined,
  rawStart: number,
  rawEnd: number,
  defaults: TextStyleDefaults,
): {
  fill: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontFamily: string;
  hasOverrides: boolean;
} {
  const start = Math.max(0, Math.min(text.length, Math.min(rawStart, rawEnd)));
  const end = Math.max(0, Math.min(text.length, Math.max(rawStart, rawEnd)));
  const norm = normalizeSpans(spans, text.length);

  if (end <= start) {
    return { ...defaults, hasOverrides: norm.length > 0 };
  }

  const segments = buildStyledSegments(text, norm, defaults).filter(
    (seg) => seg.end > start && seg.start < end,
  );
  if (segments.length === 0) {
    return { ...defaults, hasOverrides: norm.length > 0 };
  }

  const hasOverrides = norm.some((s) => s.end > start && s.start < end);
  return {
    fill: segments[0].fill,
    bold: segments.every((seg) => seg.bold),
    italic: segments.every((seg) => seg.italic),
    underline: segments.every((seg) => seg.underline),
    fontFamily: segments[0].fontFamily,
    hasOverrides,
  };
}

export interface SplitTextResult {
  firstText: string;
  firstSpans: TextSpan[];
  restText: string;
  restSpans: TextSpan[];
  splitIndex: number;
}

/**
 * Split text cleanly near `preferredIndex` (preferring paragraph breaks, then
 * sentence ends, then spaces) while preserving styled `textSpans` accurately in both halves.
 */
export function splitTextAtBoundary(
  text: string,
  spans: TextSpan[] | undefined,
  preferredIndex: number,
): SplitTextResult {
  const len = text.length;
  if (len <= 1) {
    return {
      firstText: text,
      firstSpans: normalizeSpans(spans, len),
      restText: '',
      restSpans: [],
      splitIndex: len,
    };
  }

  const clamped = Math.max(1, Math.min(len - 1, Math.floor(preferredIndex)));
  const searchStart = Math.max(1, clamped - Math.min(80, Math.floor(len * 0.25)));

  let splitIdx = -1;
  // Prefer paragraph break (\n\n) before clamped point
  const dblNl = text.lastIndexOf('\n\n', clamped);
  if (dblNl >= searchStart) {
    splitIdx = dblNl;
  }
  // Next prefer single newline
  if (splitIdx === -1) {
    const nl = text.lastIndexOf('\n', clamped);
    if (nl >= searchStart) {
      splitIdx = nl;
    }
  }
  // Next prefer whitespace word boundary
  if (splitIdx === -1) {
    for (let i = clamped; i >= 1; i--) {
      if (/\s/.test(text[i])) {
        splitIdx = i;
        break;
      }
    }
  }
  if (splitIdx <= 0 || splitIdx >= len) {
    splitIdx = clamped;
  }

  const firstRaw = text.slice(0, splitIdx);
  const firstText = firstRaw.replace(/\s+$/, '');
  const trimmedHeadEnd = firstText.length;

  let restStart = splitIdx;
  while (restStart < len && /\s/.test(text[restStart])) {
    restStart++;
  }
  const restText = text.slice(restStart);

  const norm = normalizeSpans(spans, len);
  const firstSpans = normalizeSpans(
    norm
      .filter((s) => s.start < trimmedHeadEnd)
      .map((s) => ({ ...s, end: Math.min(trimmedHeadEnd, s.end) })),
    firstText.length,
  );
  const restSpans = normalizeSpans(
    norm
      .filter((s) => s.end > restStart)
      .map((s) => ({
        ...s,
        start: Math.max(0, s.start - restStart),
        end: Math.max(0, s.end - restStart),
      })),
    restText.length,
  );

  return {
    firstText,
    firstSpans,
    restText,
    restSpans,
    splitIndex: splitIdx,
  };
}

export const PLACEHOLDER_HEADING_TEXT = 'Chapter Heading';
export const PLACEHOLDER_BODY_TEXT = 'Double-click to edit your story text right on the page.';

export function isDefaultPlaceholderText(text: string | undefined): boolean {
  const trimmed = String(text ?? '').trim();
  return trimmed === PLACEHOLDER_HEADING_TEXT || trimmed === PLACEHOLDER_BODY_TEXT;
}

/**
 * Compute the minimum character count a text box must hold before triggering overflow,
 * assuming it spanned from the top of the page down to the bottom margin.
 */
export function computeMinTextBoxCapacity(params: {
  pageWidthPx?: number;
  pageHeightPx?: number;
  boxWidthPct?: number;
  fontSize?: number;
  lineHeight?: number;
}): number {
  const pageW = Math.max(240, params.pageWidthPx ?? 620);
  const pageH = Math.max(320, params.pageHeightPx ?? 802);
  const widthPct = Math.max(20, Math.min(100, params.boxWidthPct ?? 80));
  const fontSize = Math.max(8, Math.min(160, params.fontSize ?? 18));
  const lineHeight = Math.max(1.0, Math.min(3.0, params.lineHeight ?? 1.45));

  const usableW = pageW * (widthPct / 100) - 12;
  const usableH = pageH * 0.88;
  const avgCharW = Math.max(4.5, fontSize * 0.54);
  const lineH = fontSize * lineHeight;

  const charsPerLine = Math.max(12, Math.floor(usableW / avgCharW));
  const linesPerPage = Math.max(6, Math.floor(usableH / lineH));
  return Math.max(180, Math.round(charsPerLine * linesPerPage * 0.92));
}

export type ListModeType = 'none' | 'bullet' | 'number' | 'alpha';

function formatAlphaIndex(idx: number): string {
  // 0 -> a, 25 -> z, 26 -> aa
  let n = Math.max(0, Math.floor(idx));
  let out = '';
  do {
    out = String.fromCharCode(97 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

function parseAlphaIndex(letters: string): number {
  const clean = letters.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return -1;
  let val = 0;
  for (let i = 0; i < clean.length; i++) {
    val = val * 26 + (clean.charCodeAt(i) - 96);
  }
  return val - 1;
}

/**
 * Given the current text and caret position before Enter is pressed, return the next
 * list prefix (e.g. `• `, `2. `, `b. `) to insert automatically when `listMode` is active.
 */
export function getNextListPrefix(
  listMode: ListModeType | undefined,
  text: string,
  caretPos: number,
): string | null {
  if (!listMode || listMode === 'none') return null;
  const safeCaret = Math.max(0, Math.min(text.length, caretPos));
  const before = text.slice(0, safeCaret);
  const lineStart = before.lastIndexOf('\n') + 1;
  const currentLine = before.slice(lineStart);

  if (listMode === 'bullet') {
    return '• ';
  }
  if (listMode === 'number') {
    const match = currentLine.match(/^\s*(\d+)[.)]\s+/);
    const nextNum = match ? Number.parseInt(match[1], 10) + 1 : 1;
    return `${nextNum}. `;
  }
  if (listMode === 'alpha') {
    const match = currentLine.match(/^\s*([a-zA-Z]+)[.)]\s+/);
    const prevIdx = match ? parseAlphaIndex(match[1]) : -1;
    return `${formatAlphaIndex(prevIdx + 1)}. `;
  }
  return null;
}

/**
 * Pure helper to compute the next text and caret position when Enter is pressed
 * inside a list-enabled text box. Never cuts characters before the caret.
 */
export function insertListContinuation(
  text: string,
  selStart: number,
  selEnd: number,
  listMode: ListModeType | undefined,
): { nextText: string; nextCaret: number; prefix: string } | null {
  const safeStart = Math.max(0, Math.min(text.length, Math.min(selStart, selEnd)));
  const safeEnd = Math.max(safeStart, Math.min(text.length, Math.max(selStart, selEnd)));
  const prefix = getNextListPrefix(listMode, text, safeStart);
  if (!prefix) return null;
  const before = text.slice(0, safeStart);
  const after = text.slice(safeEnd);
  const nextText = `${before}\n${prefix}${after}`;
  const nextCaret = before.length + 1 + prefix.length;
  return { nextText, nextCaret, prefix };
}

/** Toggle or apply a list prefix style across all non-empty lines in `text`. */
export function applyListModeToText(text: string, mode: ListModeType): string {
  const lines = String(text ?? '').split('\n');
  const stripPrefix = (line: string) =>
    line.replace(/^(?:•\s+|-\s+|\*\s+|\d+[.)]\s+|[a-zA-Z]{1,3}[.)]\s+)/, '');

  if (mode === 'none') {
    return lines.map(stripPrefix).join('\n');
  }
  let counter = 0;
  return lines
    .map((raw) => {
      const clean = stripPrefix(raw);
      if (lines.length > 1 && clean.trim() === '') return raw;
      if (mode === 'bullet') return `• ${clean}`;
      if (mode === 'number') {
        counter += 1;
        return `${counter}. ${clean}`;
      }
      const prefix = `${formatAlphaIndex(counter)}. `;
      counter += 1;
      return `${prefix}${clean}`;
    })
    .join('\n');
}
