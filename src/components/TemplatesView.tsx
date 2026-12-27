import { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { BookDocument, CustomTemplate } from '../core/model';
import {
  buildBookFromTemplate,
  createBlankBook,
  TEMPLATE_CATEGORIES,
  TEMPLATE_SPECS,
  type TemplateSpec,
} from '../core/templates';

interface TemplatesViewProps {
  customTemplates: CustomTemplate[];
  onStartBook: (book: BookDocument) => void;
  onRequestBlankBook?: () => void;
  onDeleteCustomTemplate: (id: string) => void;
  onSaveCurrentAsTemplate: (name: string) => void;
  currentBookTitle: string;
}

function formatSavedDate(iso: string | undefined): string {
  if (!iso) return 'Saved';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Saved';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function TemplatesView({
  customTemplates,
  onStartBook,
  onRequestBlankBook,
  onDeleteCustomTemplate,
  onSaveCurrentAsTemplate,
  currentBookTitle,
}: TemplatesViewProps) {
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [newTplName, setNewTplName] = useState('');

  const filteredBuiltIn = useMemo(() => {
    if (category === 'Custom') return [];
    const q = query.trim().toLowerCase();
    return TEMPLATE_SPECS.filter((spec) => {
      const catMatch = category === 'All' || spec.category === category;
      const qMatch =
        !q ||
        spec.name.toLowerCase().includes(q) ||
        spec.category.toLowerCase().includes(q) ||
        spec.subtitle.toLowerCase().includes(q);
      return catMatch && qMatch;
    });
  }, [category, query]);

  const filteredCustom = useMemo(() => {
    if (category !== 'All' && category !== 'Custom') return [];
    const q = query.trim().toLowerCase();
    return customTemplates.filter((t) => !q || t.name.toLowerCase().includes(q));
  }, [category, query, customTemplates]);

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newTplName.trim() || `${currentBookTitle} Template`;
    onSaveCurrentAsTemplate(label);
    setNewTplName('');
    setCategory('Custom');
  };

  return (
    <div className="sf-backdrop flex-1 overflow-y-auto bg-[#f4f2ee] dark:bg-[#0f1116]">
      <div className="mx-auto max-w-6xl px-6 py-10 space-y-8">
        {/* Hero header */}
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium text-[#9a6b2b] dark:text-[#d9a45b]">
              {TEMPLATE_SPECS.length} starting styles · Features The Ember Cat 2.5D
            </p>
            <h1
              className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-900 dark:text-[#f2f0ec]"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              Start a new storybook your way
            </h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Open a blank canvas, explore our featured 2.5D animated tale &ldquo;The Ember Cat&rdquo;,
              or save your current book as a reusable template.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (onRequestBlankBook) {
                onRequestBlankBook();
              } else {
                onStartBook(createBlankBook('Untitled Storybook', 'portrait'));
              }
            }}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-[#d9a45b] px-5 text-sm font-semibold text-[#111318] hover:bg-[#e5b46e] transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Start blank book</span>
          </button>
        </div>

        {/* Save current book as custom template */}
        <form
          onSubmit={handleSaveTemplate}
          className="flex flex-col sm:flex-row sm:items-center gap-3 border-y border-neutral-200 dark:border-white/[0.08] py-4"
        >
          <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
            Save current book as template:
          </span>
          <input
            type="text"
            value={newTplName}
            onChange={(e) => setNewTplName(e.target.value)}
            placeholder={`${currentBookTitle} Template`}
            className="flex-1 rounded-md border border-neutral-300 dark:border-white/12 bg-white dark:bg-[#171a22] px-3 py-1.5 text-sm focus:border-[#d9a45b] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md border border-neutral-300 dark:border-white/15 bg-white dark:bg-[#1c202a] px-4 py-1.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100 hover:border-[#d9a45b] transition-colors whitespace-nowrap"
          >
            Save template
          </button>
        </form>

        {/* Filter & Search bar */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="sf-card flex flex-wrap items-center gap-1 rounded-lg bg-neutral-200/70 dark:bg-white/[0.05] p-1">
            {TEMPLATE_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#232734] text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
          <label className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search templates..."
              className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#171a22] py-2 pl-9 pr-3 text-xs focus:border-[#d9a45b] focus:outline-none"
            />
          </label>
        </div>

        {/* Custom saved templates */}
        {filteredCustom.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Your saved templates
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {filteredCustom.map((tpl) => (
                <div
                  key={tpl.id}
                  className="sf-panel group flex flex-col overflow-hidden rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#171a22]"
                >
                  <button
                    type="button"
                    onClick={() => onStartBook(JSON.parse(JSON.stringify(tpl.book)))}
                    className="flex flex-1 flex-col text-left"
                  >
                    <div
                      style={{ background: tpl.book?.pages?.[0]?.background || '#f5eee7' }}
                      className="flex aspect-[3/4] items-center justify-center p-6 text-center"
                    >
                      <span
                        className="text-lg font-semibold leading-tight text-neutral-900 mix-blend-difference invert"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {tpl.name}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {tpl.name}
                      </div>
                      <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        Custom · {tpl.book?.pages?.length || 1} {(tpl.book?.pages?.length || 1) === 1 ? 'page' : 'pages'}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-[#9a6b2b] dark:text-[#e5b874]">
                        Saved {formatSavedDate(tpl.savedAt)}
                      </div>
                    </div>
                  </button>
                  <div className="flex justify-end border-t border-neutral-100 dark:border-white/[0.06] px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onDeleteCustomTemplate(tpl.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 hover:text-red-500"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Built-in 22 templates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {filteredBuiltIn.map((spec: TemplateSpec) => (
            <button
              key={spec.id}
              type="button"
              onClick={() => onStartBook(buildBookFromTemplate(spec))}
              className="sf-panel group flex flex-col overflow-hidden rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#171a22] text-left hover:border-[#d9a45b] transition-colors"
            >
              <div
                style={{ background: spec.background }}
                className="relative flex aspect-[3/4] w-full flex-col items-center justify-center overflow-hidden p-5 text-center"
              >
                {spec.coverImage ? (
                  <>
                    <img
                      src={spec.coverImage}
                      alt={spec.coverAlt || spec.name}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/55 to-black/70" />
                    <span
                      className="relative z-10 mt-2 rounded-lg bg-black/25 px-2.5 py-1 text-lg font-semibold leading-snug text-[#fbf5ea] drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] backdrop-blur-[1px]"
                      style={{ fontFamily: spec.font }}
                    >
                      {spec.name}
                    </span>
                  </>
                ) : (
                  <div
                    style={{ borderColor: spec.accent }}
                    className="flex h-full w-full flex-col items-center justify-center border border-dashed/50 p-4"
                  >
                    <span
                      style={{ color: spec.ink, fontFamily: spec.font }}
                      className="text-lg font-semibold leading-tight"
                    >
                      {spec.name}
                    </span>
                    <span style={{ color: spec.accent }} className="mt-2 text-[11px]">
                      {spec.shape}
                    </span>
                  </div>
                )}
              </div>
              <div className="p-3.5 space-y-0.5">
                <div className="truncate text-sm font-semibold text-neutral-900 dark:text-[#f2f0ec]">
                  {spec.name}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 min-w-0">
                  <span className="whitespace-nowrap shrink-0">{spec.category}</span>
                  <span aria-hidden="true" className="shrink-0">·</span>
                  <span className="truncate">{spec.subtitle}</span>
                </div>
              </div>
            </button>
          ))}
        </div>

        {filteredBuiltIn.length === 0 && filteredCustom.length === 0 && (
          <div className="rounded-lg border border-dashed border-neutral-300 dark:border-white/15 py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
            No templates match that filter.
          </div>
        )}
      </div>
    </div>
  );
}
