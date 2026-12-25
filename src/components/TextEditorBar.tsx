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
  getRangeStyleSummary,
  stripSpanProp,
  TEXT_COLOR_SWATCHES,
} from '../core/richText';
import { FONT_CATEGORIES, FONT_OPTIONS } from '../core/templates';
import type { TextSelectionRange } from './LayerContent';

interface TextEditorBarProps {
  layer: Layer;
  compact: boolean;
  selection: TextSelectionRange;
  uploadedFonts: UploadedFont[];
  onTriggerFontUpload: () => void;
  onUpdate: (patch: Partial<Layer>, recordUndo?: boolean) => void;
  onDone: () => void;
}

const LINE_HEIGHT_OPTIONS = [
  { value: 1.2, label: 'Tight' },
  { value: 1.45, label: 'Book' },
  { value: 1.75, label: 'Airy' },
] as const;

/**
 * Sleek formatting-only toolbar shown while the user writes directly inside the
 * book page text layer on the canvas — no cramped detached textarea or word chips.
 */
export function TextEditorBar({
  layer,
  compact,
  selection,
  uploadedFonts,
  onTriggerFontUpload,
  onUpdate,
  onDone,
}: TextEditorBarProps) {
  const text = layer.text ?? '';
  const selStart = Math.max(0, Math.min(text.length, selection.start));
  const selEnd = Math.max(selStart, Math.min(text.length, selection.end));
  const hasSelection = selEnd > selStart;

  const defaults = {
    fill: layer.fill || '#1e2028',
    bold: Boolean(layer.bold),
    italic: Boolean(layer.italic),
    underline: Boolean(layer.underline),
    fontFamily: layer.fontFamily || DEFAULT_TEXT_FONT,
  };
  const activeStyle = getRangeStyleSummary(text, layer.textSpans, selStart, selEnd, defaults);
  const hasAnySpans = Array.isArray(layer.textSpans) && layer.textSpans.length > 0;
  const activeColor = activeStyle.fill.startsWith('#') ? activeStyle.fill : '#1e2028';
  const curLineHeight = layer.lineHeight ?? 1.45;

  const applyColor = (hex: string, forceWhole = false) => {
    if (!forceWhole && hasSelection) {
      const nextSpans = applyStyleToRange(text, layer.textSpans, selStart, selEnd, { fill: hex });
      onUpdate({ textSpans: nextSpans }, true);
    } else {
      onUpdate({ fill: hex, textSpans: stripSpanProp(layer.textSpans, 'fill') }, true);
    }
  };

  const applyFont = (fontFamily: string, forceWhole = false) => {
    if (!forceWhole && hasSelection) {
      const nextSpans = applyStyleToRange(text, layer.textSpans, selStart, selEnd, { fontFamily });
      onUpdate({ textSpans: nextSpans }, true);
    } else {
      onUpdate({ fontFamily, textSpans: stripSpanProp(layer.textSpans, 'fontFamily') }, true);
    }
  };

  const toggleFormat = (prop: 'bold' | 'italic' | 'underline') => {
    if (hasSelection) {
      const nextSpans = applyStyleToRange(text, layer.textSpans, selStart, selEnd, {
        [prop]: !activeStyle[prop],
      });
      onUpdate({ textSpans: nextSpans }, true);
    } else {
      onUpdate({ [prop]: !defaults[prop] }, true);
    }
  };

  const clearFormatting = () => {
    if (hasSelection) {
      const nextSpans = clearStyleInRange(text, layer.textSpans, selStart, selEnd);
      onUpdate({ textSpans: nextSpans }, true);
    } else {
      onUpdate({ textSpans: [] }, true);
    }
  };

  const cycleLineHeight = () => {
    const idx = LINE_HEIGHT_OPTIONS.findIndex((o) => Math.abs(o.value - curLineHeight) < 0.1);
    const next = LINE_HEIGHT_OPTIONS[(idx + 1) % LINE_HEIGHT_OPTIONS.length];
    onUpdate({ lineHeight: next.value }, true);
  };

  const lhLabel =
    curLineHeight <= 1.28 ? '1.2' : curLineHeight <= 1.58 ? '1.45' : '1.75';

  const scopeBadge = (
    <span
      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
        hasSelection
          ? 'bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
          : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-500 dark:text-neutral-400'
      }`}
    >
      {hasSelection ? `${selEnd - selStart} sel` : compact ? 'Editing' : 'Writing on page'}
    </span>
  );

  const colorPicker = (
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
  );

  const swatchButtons = (
    <div className="flex items-center gap-1 shrink-0">
      {TEXT_COLOR_SWATCHES.map((swatch) => (
        <button
          key={swatch}
          type="button"
          aria-label={`Set ${hasSelection ? 'selected' : 'whole'} text color ${swatch}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyColor(swatch, false)}
          style={{ backgroundColor: swatch }}
          className={`h-4.5 w-4.5 shrink-0 rounded-full border transition-transform hover:scale-110 ${
            activeColor.toLowerCase() === swatch.toLowerCase()
              ? 'border-[#d9a45b] ring-2 ring-[#d9a45b]/50'
              : 'border-neutral-300 dark:border-white/25'
          }`}
        />
      ))}
    </div>
  );

  const doneButton = (
    <button
      type="button"
      onClick={onDone}
      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-[#d9a45b] px-2.5 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] transition-colors whitespace-nowrap"
    >
      <Check className="h-3.5 w-3.5" />
      <span>Done</span>
    </button>
  );

  const formatRow = (
    <>
      <select
        aria-label={hasSelection ? 'Selected text font style' : 'Font style'}
        value={activeStyle.fontFamily}
        onMouseDown={(e) => e.stopPropagation()}
        onChange={(e) => applyFont(e.target.value, false)}
        style={{ fontFamily: activeStyle.fontFamily }}
        className="h-7 w-[112px] sm:w-[155px] shrink-0 rounded border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#0f1219] px-1.5 text-xs text-neutral-900 dark:text-neutral-100 focus:border-[#d9a45b] focus:outline-none"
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

      <button
        type="button"
        onClick={onTriggerFontUpload}
        title="Import custom font (.ttf, .otf, .woff, .woff2)"
        aria-label="Import custom font"
        className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded border border-neutral-200 dark:border-white/10 px-1.5 text-[10px] font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
      >
        <Upload className="h-3 w-3" />
        <span>.ttf</span>
      </button>

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          aria-label="Decrease font size"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onUpdate({ fontSize: Math.max(8, (layer.fontSize ?? 24) - 2) }, true)}
          className="flex h-7 w-6 items-center justify-center rounded border border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
        >
          <Minus className="h-3 w-3" />
        </button>
        <span className="w-7 text-center font-mono text-[10px] tabular-nums text-neutral-700 dark:text-neutral-300">
          {Math.round(layer.fontSize ?? 24)}
        </span>
        <button
          type="button"
          aria-label="Increase font size"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onUpdate({ fontSize: Math.min(160, (layer.fontSize ?? 24) + 2) }, true)}
          className="flex h-7 w-6 items-center justify-center rounded border border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>

      <button
        type="button"
        aria-label="Toggle line spacing"
        title="Cycle line spacing (Tight / Book / Airy)"
        onMouseDown={(e) => e.preventDefault()}
        onClick={cycleLineHeight}
        className="inline-flex h-7 shrink-0 items-center rounded border border-neutral-200 dark:border-white/10 px-1.5 font-mono text-[10px] tabular-nums text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
      >
        LH {lhLabel}
      </button>

      <button
        type="button"
        aria-label={hasSelection ? 'Toggle bold on selection' : 'Toggle bold'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => toggleFormat('bold')}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border ${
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
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => toggleFormat('italic')}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border ${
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
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => toggleFormat('underline')}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border ${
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
          onMouseDown={(e) => e.preventDefault()}
          onClick={clearFormatting}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300 hover:border-red-400 hover:text-red-500"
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
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onUpdate({ align }, true)}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border ${
            (layer.align || 'left') === align
              ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
              : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </>
  );

  if (compact) {
    return (
      <div
        role="region"
        aria-label={`Formatting ${layer.name}`}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.preventDefault()}
        className="z-40 shrink-0 border-b border-[#d9a45b]/50 bg-white/98 dark:bg-[#171b25]/98 px-2 py-1 shadow-md"
      >
        <div className="flex items-center gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            {scopeBadge}
            {colorPicker}
            {formatRow}
            {swatchButtons}
          </div>
          {doneButton}
        </div>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label={`Formatting ${layer.name}`}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
      className="z-40 shrink-0 border-b border-[#d9a45b]/50 bg-white/98 dark:bg-[#171b25]/98 px-2.5 sm:px-3 py-1.5 shadow-md"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-1.5">
        {/* Row 1: Scope badge + quick colors + Done */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
            {scopeBadge}
            {colorPicker}
            {swatchButtons}
          </div>
          {doneButton}
        </div>

        {/* Row 2: Font, Size, B/I/U, Line spacing, Align */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {formatRow}
        </div>
      </div>
    </div>
  );
}
