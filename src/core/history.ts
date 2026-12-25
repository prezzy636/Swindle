import type { BookDocument, BookPage, Layer } from './model';

export const MAX_HISTORY_ENTRIES = 40;
export const COALESCE_WINDOW_MS = 700;

/**
 * Create a lightweight structural snapshot of a BookDocument that preserves
 * exact string references for large image data URLs and SVG markup, avoiding
 * expensive JSON deep clones and multi-megabyte RAM duplication on phones.
 */
export function snapshotBookStructural(book: BookDocument): BookDocument {
  return {
    ...book,
    meta: { ...book.meta },
    pageSize: { ...book.pageSize },
    pages: book.pages.map(
      (page): BookPage => ({
        ...page,
        layers: page.layers.map(
          (layer): Layer => ({
            ...layer,
            textSpans: layer.textSpans ? layer.textSpans.map((s) => ({ ...s })) : undefined,
          }),
        ),
      }),
    ),
  };
}

export interface HistoryState {
  past: BookDocument[];
  future: BookDocument[];
  lastKey: string | null;
  lastTimestamp: number;
}

export function createEmptyHistory(): HistoryState {
  return { past: [], future: [], lastKey: null, lastTimestamp: 0 };
}

/**
 * Record an undo snapshot before applying a state change.
 * When `coalesceKey` matches the previous edit within `COALESCE_WINDOW_MS`
 * (e.g., typing a sentence or dragging a slider), the existing snapshot is reused
 * so the whole typing/drag burst counts as a single undo step.
 */
export function pushHistorySnapshot(
  state: HistoryState,
  currentBook: BookDocument,
  options?: { coalesceKey?: string; now?: number; maxEntries?: number },
): HistoryState {
  const now = options?.now ?? Date.now();
  const maxEntries = options?.maxEntries ?? MAX_HISTORY_ENTRIES;
  const key = options?.coalesceKey ?? null;

  if (
    key &&
    state.lastKey === key &&
    state.past.length > 0 &&
    now - state.lastTimestamp <= COALESCE_WINDOW_MS
  ) {
    return {
      past: state.past,
      future: [],
      lastKey: key,
      lastTimestamp: now,
    };
  }

  const nextPast = [...state.past.slice(-(maxEntries - 1)), snapshotBookStructural(currentBook)];
  return {
    past: nextPast,
    future: [],
    lastKey: key,
    lastTimestamp: now,
  };
}

export function stepUndo(
  state: HistoryState,
  currentBook: BookDocument,
): { state: HistoryState; book: BookDocument } | null {
  if (state.past.length === 0) return null;
  const previous = state.past[state.past.length - 1];
  return {
    book: snapshotBookStructural(previous),
    state: {
      past: state.past.slice(0, -1),
      future: [snapshotBookStructural(currentBook), ...state.future].slice(0, MAX_HISTORY_ENTRIES),
      lastKey: null,
      lastTimestamp: 0,
    },
  };
}

export function stepRedo(
  state: HistoryState,
  currentBook: BookDocument,
): { state: HistoryState; book: BookDocument } | null {
  if (state.future.length === 0) return null;
  const next = state.future[0];
  return {
    book: snapshotBookStructural(next),
    state: {
      past: [...state.past.slice(-(MAX_HISTORY_ENTRIES - 1)), snapshotBookStructural(currentBook)],
      future: state.future.slice(1),
      lastKey: null,
      lastTimestamp: 0,
    },
  };
}
