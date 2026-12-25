import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Italic,
  Minus,
  Plus,
  RemoveFormatting,
  Underline,
  Upload,
} from 'lucide-react';
import type { Layer, UploadedFont } from '../core/model';
import {
  applyStyleToRange,
  clearStyleInRange,
  DEFAULT_TEXT_FONT,
  extractWordTokens,
  getRangeStyleSummary,
  shiftSpansForTextEdit,
  stripSpanProp,
  TEXT_COLOR_SWATCHES,
} from '../core/richText';
import { FONT_CATEGORIES, FONT_OPTIONS } from '../core/templates';

interface TextEditorBarProps {
  layer: Layer;
  compact: boolean;
  uploadedFonts: UploadedFont[];
  onTriggerFontUpload: () => void;
  onUpdate: (patch: Partial<Layer>, recordUndo?: boolean) => void;
  onDone: () => void;
}

/**
 * Keyboard-safe rich text editor bar anchored inside the visible canvas region.
 * Supports whole-container text color/font/styles AND individual selected-word
 * recoloring, bold, italic, underline, font family, and clickable mobile word chips.
 */
export function TextEditorBar({
  layer,
  compact,
  uploadedFonts,
  onTriggerFontUpload,
  onUpdate,
  onDone,
}: TextEditorBarProps) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const selRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const [sel, setSel] = useState<{ start: number; end: number }>({ start: 0, end: 0 });

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
    selRef.current = { start: len, end: len };
    setSel({ start: len, end: len });
  }, [layer.id]);

  const syncSelection = () => {
    const el = inputRef.current;
    if (!el) return;
    const next = { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 };
    if (selRef.current.start !== next.start || selRef.current.end !== next.end) {
      selRef.current = next;
      setSel(next);
    }
  };

  useEffect(() => {
    const onSelectionChange = () => {
      if (document.activeElement === inputRef.current) {
        syncSelection();
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  const restoreSelection = (start: number, end: number) => {
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      const max = el.value.length;
      el.setSelectionRange(Math.min(start, max), Math.min(end, max));
    });
  };

  const selectWordRange = (start: number, end: number) => {
    selRef.current = { start, end };
    setSel({ start, end });
    restoreSelection(start, end);
  };

  const text = layer.text ?? '';
  const wordTokens = useMemo(() => extractWordTokens(text, 24), [text]);
  const hasSelection = sel.end > sel.start;
  const defaults = {
    fill: layer.fill || '#1e2028',
    bold: Boolean(layer.bold),
    italic: Boolean(layer.italic),
    underline: Boolean(layer.underline),
    fontFamily: layer.fontFamily || DEFAULT_TEXT_FONT,
  };
  const activeStyle = getRangeStyleSummary(text, layer.textSpans, sel.start, sel.end, defaults);
  const hasAnySpans = Array.isArray(layer.textSpans) && layer.textSpans.length > 0;

  const applyColor = (hex: string, forceWhole = false) => {
    const current = selRef.current;
    if (!forceWhole && current.end > current.start) {
      const nextSpans = applyStyleToRange(text, layer.textSpans, current.start, current.end, {
        fill: hex,
      });
      onUpdate({ textSpans: nextSpans }, true);
      restoreSelection(current.start, current.end);
    } else {
      onUpdate({ fill: hex, textSpans: stripSpanProp(layer.textSpans, 'fill') }, true);
    }
  };

  const applyFont = (fontFamily: string, forceWhole = false) => {
    const current = selRef.current;
    if (!forceWhole && current.end > current.start) {
      const nextSpans = applyStyleToRange(text, layer.textSpans, current.start, current.end, {
        fontFamily,
      });
      onUpdate({ textSpans: nextSpans }, true);
      restoreSelection(current.start, current.end);
    } else {
      onUpdate({ fontFamily, textSpans: stripSpanProp(layer.textSpans, 'fontFamily') }, true);
    }
  };

  const toggleFormat = (prop: 'bold' | 'italic' | 'underline') => {
    const current = selRef.current;
    if (current.end > current.start) {
      const summary = getRangeStyleSummary(
        text,
        layer.textSpans,
        current.start,
        current.end,
        defaults,
      );
      const nextSpans = applyStyleToRange(text, layer.textSpans, current.start, current.end, {
        [prop]: !summary[prop],
      });
      onUpdate({ textSpans: nextSpans }, true);
      restoreSelection(current.start, current.end);
    } else {
      onUpdate({ [prop]: !defaults[prop] }, true);
    }
  };

  const clearFormatting = () => {
    const current = selRef.current;
    if (current.end > current.start) {
      const nextSpans = clearStyleInRange(text, layer.textSpans, current.start, current.end);
      onUpdate({ textSpans: nextSpans }, true);
      restoreSelection(current.start, current.end);
    } else {
      onUpdate({ textSpans: [] }, true);
    }
  };

  const activeColor = activeStyle.fill.startsWith('#') ? activeStyle.fill : '#1e2028';

  return (
    <div
      role="region"
      aria-label={`Editing ${layer.name}`}
      onPointerDown={(e) => e.stopPropagation()}
      className="z-40 shrink-0 border-b border-[#d9a45b]/50 bg-white dark:bg-[#171b25] px-3 py-2 shadow-lg"
    >
      <div className={`mx-auto flex max-w-2xl flex-col ${compact ? 'gap-1.5' : 'gap-2'}`}>
        <div className="flex items-start gap-2">
          <textarea
            ref={inputRef}
            rows={compact ? 1 : 2}
            value={text}
            onSelect={syncSelection}
            onKeyUp={syncSelection}
            onMouseUp={syncSelection}
            onTouchEnd={syncSelection}
            onChange={(e) => {
              const nextText = e.target.value;
              const shiftedSpans = shiftSpansForTextEdit(text, nextText, layer.textSpans);
              onUpdate({ text: nextText, textSpans: shiftedSpans }, false);
              selRef.current = {
                start: e.target.selectionStart ?? nextText.length,
                end: e.target.selectionEnd ?? nextText.length,
              };
              setSel(selRef.current);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onDone();
              }
            }}
            placeholder="Highlight or tap a word below to style it..."
            aria-label={`Text content for ${layer.name}`}
            className="min-w-0 flex-1 resize-none rounded-md border border-neutral-300 dark:border-white/15 bg-neutral-50 dark:bg-[#0f1219] px-2.5 py-1.5 text-sm leading-snug text-neutral-900 dark:text-[#f2f0ec] focus:border-[#d9a45b] focus:outline-none"
          />
          <button
            type="button"
            onClick={onDone}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-[#d9a45b] px-3 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] transition-colors whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Done</span>
          </button>
        </div>

        {/* One-tap word selector strip (great for phones when dragging selection handles feels small) */}
        {wordTokens.length > 0 && (
          <div
            aria-label="Quick word selection"
            className="flex items-center gap-1 overflow-x-auto pb-0.5"
          >
            <span className="shrink-0 text-[10px] font-medium text-neutral-400 mr-0.5">
              Words:
            </span>
            {wordTokens.map((tok) => {
              const selected = sel.start === tok.start && sel.end === tok.end;
              return (
                <button
                  key={`${tok.start}-${tok.end}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectWordRange(tok.start, tok.end)}
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
                      : 'border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.03] text-neutral-700 dark:text-neutral-300 hover:border-[#d9a45b]'
                  }`}
                >
                  {tok.word}
                </button>
              );
            })}
            {hasSelection && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectWordRange(text.length, text.length)}
                className="shrink-0 rounded border border-neutral-200 dark:border-white/10 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 whitespace-nowrap"
              >
                All
              </button>
            )}
          </div>
        )}

        {/* Text color & selection scope row */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                hasSelection
                  ? 'bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-500 dark:text-neutral-400'
              }`}
            >
              {hasSelection ? `${sel.end - sel.start} selected` : 'All text'}
            </span>
            <label
              title={hasSelection ? 'Color selected text' : 'Color whole text'}
              className="relative flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded border border-neutral-300 dark:border-white/20"
            >
              <input
                type="color"
                aria-label={hasSelection ? 'Selected text color' : 'Whole text color'}
                value={activeColor}
                onChange={(e) => applyColor(e.target.value, false)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              <span style={{ backgroundColor: activeColor }} className="h-full w-full" />
            </label>
            <div className="flex items-center gap-1">
              {TEXT_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Set ${hasSelection ? 'selected' : 'whole'} text color ${swatch}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyColor(swatch, false)}
                  style={{ backgroundColor: swatch }}
                  className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                    activeColor.toLowerCase() === swatch.toLowerCase()
                      ? 'border-[#d9a45b] ring-2 ring-[#d9a45b]/50'
                      : 'border-neutral-300 dark:border-white/25'
                  }`}
                />
              ))}
            </div>
          </div>

          {hasSelection && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyColor(activeColor, true)}
              className="rounded border border-neutral-200 dark:border-white/10 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b] hover:text-[#9a6b2b] dark:hover:text-[#e5b874] whitespace-nowrap"
            >
              Apply color to all
            </button>
          )}
        </div>

        {/* Selection-aware Font selector + import custom font row */}
        <div className="flex items-center gap-1.5">
          <select
            aria-label={hasSelection ? 'Selected text font style' : 'Font style'}
            value={activeStyle.fontFamily}
            onChange={(e) => applyFont(e.target.value, false)}
            style={{ fontFamily: activeStyle.fontFamily }}
            className="min-w-0 flex-1 h-7 rounded border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#0f1219] px-2 text-xs text-neutral-900 dark:text-neutral-100 focus:border-[#d9a45b] focus:outline-none"
          >
            {FONT_CATEGORIES.map((category) => (
              <optgroup key={category} label={category}>
                {FONT_OPTIONS.filter((opt) => opt.category === category).map((opt) => (
                  <option key={opt.value} value={opt.value} style={{ fontFamily: opt.value }}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            ))}
            {uploadedFonts.length > 0 && (
              <optgroup label="Imported Fonts">
                {uploadedFonts.map((f) => {
                  const val = `"${f.family}", serif`;
                  return (
                    <option key={f.family} value={val} style={{ fontFamily: val }}>
                      {f.name} (Custom)
                    </option>
                  );
                })}
              </optgroup>
            )}
          </select>
          {hasSelection && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFont(activeStyle.fontFamily, true)}
              title="Apply this font to all text in the box"
              className="inline-flex h-7 shrink-0 items-center rounded border border-neutral-200 dark:border-white/10 px-1.5 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b] whitespace-nowrap"
            >
              Font → all
            </button>
          )}
          <button
            type="button"
            onClick={onTriggerFontUpload}
            title="Import custom font (.ttf, .otf, .woff, .woff2)"
            aria-label="Import custom font"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-neutral-200 dark:border-white/10 px-2 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b] hover:text-[#9a6b2b] dark:hover:text-[#e5b874] transition-colors whitespace-nowrap"
          >
            <Upload className="h-3 w-3" />
            <span>.ttf</span>
          </button>
        </div>

        {/* Size + Bold/Italic/Underline/Clear + Align */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Decrease font size"
              onClick={() =>
                onUpdate({ fontSize: Math.max(8, (layer.fontSize ?? 24) - 2) }, true)
              }
              className="flex h-7 w-7 items-center justify-center rounded border border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="w-10 text-center font-mono text-[11px] tabular-nums text-neutral-700 dark:text-neutral-300">
              {Math.round(layer.fontSize ?? 24)}px
            </span>
            <button
              type="button"
              aria-label="Increase font size"
              onClick={() =>
                onUpdate({ fontSize: Math.min(160, (layer.fontSize ?? 24) + 2) }, true)
              }
              className="flex h-7 w-7 items-center justify-center rounded border border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={hasSelection ? 'Toggle bold on selection' : 'Toggle bold'}
              title={hasSelection ? 'Bold selection' : 'Bold all'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleFormat('bold')}
              className={`flex h-7 w-7 items-center justify-center rounded border ${
                activeStyle.bold
                  ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={hasSelection ? 'Toggle italic on selection' : 'Toggle italic'}
              title={hasSelection ? 'Italic selection' : 'Italic all'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleFormat('italic')}
              className={`flex h-7 w-7 items-center justify-center rounded border ${
                activeStyle.italic
                  ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={hasSelection ? 'Toggle underline on selection' : 'Toggle underline'}
              title={hasSelection ? 'Underline selection' : 'Underline all'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleFormat('underline')}
              className={`flex h-7 w-7 items-center justify-center rounded border ${
                activeStyle.underline
                  ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Underline className="h-3.5 w-3.5" />
            </button>
            {(hasAnySpans || activeStyle.hasOverrides) && (
              <button
                type="button"
                aria-label={hasSelection ? 'Clear selection styles' : 'Clear custom word styles'}
                title={hasSelection ? 'Clear selection styles' : 'Clear all custom word styles'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={clearFormatting}
                className="flex h-7 w-7 items-center justify-center rounded border border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300 hover:border-red-400 hover:text-red-500"
              >
                <RemoveFormatting className="h-3.5 w-3.5" />
              </button>
            )}
            {(
              [
                { align: 'left', icon: AlignLeft },
                { align: 'center', icon: AlignCenter },
                { align: 'right', icon: AlignRight },
              ] as const
            ).map(({ align, icon: Icon }) => (
              <button
                key={align}
                type="button"
                aria-label={`Align text ${align}`}
                onClick={() => onUpdate({ align }, true)}
                className={`flex h-7 w-7 items-center justify-center rounded border ${
                  (layer.align || 'left') === align
                    ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                    : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
