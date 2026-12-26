import {
  createId,
  type StoryBible,
  type StoryBibleCategory,
  type StoryBibleEntry,
  type TextSpan,
} from './model';
import { applyStyleToRange, shiftSpansForTextEdit } from './richText';

export interface StoryBibleCategoryMeta {
  id: StoryBibleCategory;
  label: string;
  singular: string;
  shortcut: string;
  namePlaceholder: string;
  synopsisPlaceholder: string;
}

export const STORY_BIBLE_CATEGORIES: StoryBibleCategoryMeta[] = [
  {
    id: 'characters',
    label: 'Characters',
    singular: 'Character',
    shortcut: '@/ch',
    namePlaceholder: 'e.g. Lyra Vance',
    synopsisPlaceholder: 'Role, personality, appearance, arc…',
  },
  {
    id: 'locations',
    label: 'Locations',
    singular: 'Location',
    shortcut: '@/lo',
    namePlaceholder: 'e.g. Amber Observatory',
    synopsisPlaceholder: 'Setting details, mood, landmarks…',
  },
  {
    id: 'props',
    label: 'Props',
    singular: 'Prop',
    shortcut: '@/pr',
    namePlaceholder: 'e.g. Brass Compass',
    synopsisPlaceholder: 'Object appearance, significance, owner…',
  },
  {
    id: 'extras',
    label: 'Extras',
    singular: 'Extra',
    shortcut: '@/ex',
    namePlaceholder: 'e.g. Clockmaker Guild',
    synopsisPlaceholder: 'Supporting lore, factions, notes…',
  },
  {
    id: 'events',
    label: 'Events',
    singular: 'Event',
    shortcut: '@/ev',
    namePlaceholder: 'e.g. The Lantern Truce',
    synopsisPlaceholder: 'Timeline, stakes, outcome…',
  },
  {
    id: 'themes',
    label: 'Themes',
    singular: 'Theme',
    shortcut: '@/th',
    namePlaceholder: 'e.g. Found Family',
    synopsisPlaceholder: 'Core message, motif, visual cues…',
  },
];

const SHORTCUT_TO_CATEGORY: Record<string, StoryBibleCategory> = {
  ch: 'characters',
  lo: 'locations',
  pr: 'props',
  ex: 'extras',
  ev: 'events',
  th: 'themes',
};

export function createEmptyStoryBible(): StoryBible {
  return {
    characters: [],
    locations: [],
    props: [],
    extras: [],
    events: [],
    themes: [],
  };
}

export function normalizeStoryBible(raw?: Partial<StoryBible> | null): StoryBible {
  const empty = createEmptyStoryBible();
  if (!raw || typeof raw !== 'object') return empty;
  for (const cat of STORY_BIBLE_CATEGORIES) {
    const arr = raw[cat.id];
    if (Array.isArray(arr)) {
      empty[cat.id] = arr
        .filter((e): e is StoryBibleEntry => Boolean(e && typeof e.name === 'string'))
        .map((e) => ({
          id: typeof e.id === 'string' && e.id ? e.id : createId(),
          category: cat.id,
          name: e.name,
          synopsis: typeof e.synopsis === 'string' ? e.synopsis : '',
        }));
    }
  }
  return empty;
}

export interface StoryMentionMatch {
  category: StoryBibleCategory;
  shortcut: string;
  query: string;
  triggerStart: number;
  triggerEnd: number;
}

/**
 * Detect `@/ch`, `@/lo`, `@/pr`, `@/ex`, `@/ev`, `@/th` (plus optional filter text on same line)
 * immediately before the user's text cursor.
 */
export function detectStoryMentionQuery(
  fullText: string,
  cursorPos: number,
): StoryMentionMatch | null {
  const clamped = Math.max(0, Math.min(fullText.length, cursorPos));
  const before = fullText.slice(0, clamped);
  const match = before.match(/(?:^|[\s(\["'])@\/(ch|lo|pr|ex|ev|th)(?:\s+([^\n@]{0,24}))?$/i);
  if (!match) return null;

  const code = match[1].toLowerCase();
  const category = SHORTCUT_TO_CATEGORY[code];
  if (!category) return null;

  const atIndex = before.lastIndexOf('@/');
  if (atIndex < 0) return null;

  return {
    category,
    shortcut: `@/${code}`,
    query: (match[2] || '').trim(),
    triggerStart: atIndex,
    triggerEnd: clamped,
  };
}

export function filterStoryBibleEntries(
  bible: StoryBible | undefined,
  category: StoryBibleCategory,
  query: string,
): StoryBibleEntry[] {
  const normalized = normalizeStoryBible(bible);
  const entries = normalized[category] || [];
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter(
    (item) =>
      item.name.toLowerCase().includes(q) || item.synopsis.toLowerCase().includes(q),
  );
}

/**
 * Replace `@/ch ...` trigger inside `text` with the chosen Story Bible entry's **bold** name,
 * shifting any existing formatted `TextSpan` ranges cleanly.
 */
export function applyStoryMention(
  text: string,
  spans: TextSpan[] | undefined,
  triggerStart: number,
  triggerEnd: number,
  entryName: string,
): { nextText: string; nextSpans: TextSpan[]; caretPos: number } {
  const start = Math.max(0, Math.min(text.length, triggerStart));
  const end = Math.max(start, Math.min(text.length, triggerEnd));
  const cleanName = entryName.trim();
  const suffix = text.slice(end);
  const needsSpace = suffix.length === 0 || !/^[\s.,!?;:)'"\]]/.test(suffix);
  const inserted = needsSpace ? `${cleanName} ` : cleanName;
  const nextText = text.slice(0, start) + inserted + suffix;
  const shifted = shiftSpansForTextEdit(text, nextText, spans);
  const bolded = applyStyleToRange(nextText, shifted, start, start + cleanName.length, {
    bold: true,
  });
  return {
    nextText,
    nextSpans: bolded,
    caretPos: start + inserted.length,
  };
}
