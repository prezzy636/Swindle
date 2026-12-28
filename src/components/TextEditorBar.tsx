import { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Italic,
  List,
  ListOrdered,
  Minus,
  Palette,
  Plus,
  RemoveFormatting,
  Type,
  Underline,
  Upload,
} from 'lucide-react';
import type { Layer, TextListMode, UploadedFont } from '../core/model';
import {
  applyListModeToText,
  applyStyleToRange,
  clearStyleInRange,
  DEFAULT_TEXT_FONT,
  getRangeStyleSummary,
  isDefaultPlaceholderText,
  stripSpanProp,
  TEXT_COLOR_SWATCHES,
} from '../core/richText';
import { FONT_CATEGORIES, FONT_OPTIONS } from '../core/templates';
import type { TextSelectionRange } from './LayerContent';
import { ProColorWheelModal } from './ProColorWheelModal';

interface TextEditorBarProps {
  layer: Layer;
  compact: boolean;
  selection: TextSelectionRange;
  minCharCapacity?: number;
  uploadedFonts: UploadedFont[];
  onTriggerFontUpload: () => void;
  onUpdate: (patch: Partial<Layer>, recordUndo?: boolean) => void;
  onDone: () => void;
}

type ToolPanel = 'none' | 'color' | 'font' | 'size' | 'style' | 'align' | 'list';

const LINE_HEIGHT_OPTIONS = [
  { value: 1.2, label: 'Tight' },
  { value: 1.45, label: 'Book' },
  { value: 1.75, label: 'Airy' },
] as const;

/**
 * Modular, zero-jitter formatting bar shown while writing directly inside a page text layer.
 * Every section (Color, Font, Size, Style, Align) activates cleanly on tap so nothing crowds
 * or pushes the zoomed canvas while typing.
 */
export function TextEditorBar({
  layer,
  compact,
  selection,
  minCharCapacity,
  uploadedFonts,
  onTriggerFontUpload,
  onUpdate,
  onDone,
}: TextEditorBarProps) {
  const [activePanel, setActivePanel] = useState<ToolPanel>('none');
  const [wheelOpen, setWheelOpen] = useState(false);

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

  const togglePanel = (panel: Exclude<ToolPanel, 'none'>) => {
    setActivePanel((cur) => (cur === panel ? 'none' : panel));
  };

  const chipBtnClass = (panel: Exclude<ToolPanel, 'none'>) =>
    `inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
      activePanel === panel
        ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#FFFC00]'
        : 'border-neutral-200 dark:border-white/12 bg-neutral-50/70 dark:bg-white/[0.04] text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]/70'
    }`;

  return (
    <div
      role="region"
      aria-label={`Formatting ${layer.name}`}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
      className="sf-panel z-40 shrink-0 border-b border-[#d9a45b]/50 bg-white/98 dark:bg-[#151822]/98 px-2 py-1.5 shadow-md"
    >
      {/* Top Row: Compact modular section activators + Done */}
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
              hasSelection
                ? 'bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {hasSelection ? `${selEnd - selStart} sel` : compact ? 'Edit' : 'Text'}
          </span>

          <button
            type="button"
            data-text-tool-chip="color"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePanel('color')}
            className={chipBtnClass('color')}
            aria-expanded={activePanel === 'color'}
          >
            <span
              style={{ backgroundColor: activeColor }}
              className="h-3.5 w-3.5 rounded-full border border-neutral-300 dark:border-white/30"
            />
            <span>Color</span>
          </button>

          <button
            type="button"
            data-text-tool-chip="font"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePanel('font')}
            className={chipBtnClass('font')}
            aria-expanded={activePanel === 'font'}
          >
            <Type className="h-3 w-3" />
            <span>Font</span>
          </button>

          <button
            type="button"
            data-text-tool-chip="size"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePanel('size')}
            className={chipBtnClass('size')}
            aria-expanded={activePanel === 'size'}
          >
            <span className="font-mono text-[10.5px]">{Math.round(layer.fontSize ?? 24)}</span>
          </button>

          <button
            type="button"
            data-text-tool-chip="style"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePanel('style')}
            className={chipBtnClass('style')}
            aria-expanded={activePanel === 'style'}
          >
            <Bold className="h-3 w-3" />
            <span>B/I</span>
          </button>

          <button
            type="button"
            data-text-tool-chip="align"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePanel('align')}
            className={chipBtnClass('align')}
            aria-expanded={activePanel === 'align'}
          >
            {(layer.align || 'left') === 'center' ? (
              <AlignCenter className="h-3 w-3" />
            ) : (layer.align || 'left') === 'right' ? (
              <AlignRight className="h-3 w-3" />
            ) : (
              <AlignLeft className="h-3 w-3" />
            )}
          </button>

          <button
            type="button"
            data-text-tool-chip="list"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => togglePanel('list')}
            className={chipBtnClass('list')}
            aria-expanded={activePanel === 'list'}
            aria-label="List options"
            title="Bullet, numbered, or alphabetical list"
          >
            {layer.listMode === 'number' ? (
              <ListOrdered className="h-3 w-3" />
            ) : (
              <List className="h-3 w-3" />
            )}
            <span className="hidden min-[380px]:inline">List</span>
          </button>
        </div>

        {typeof minCharCapacity === 'number' && minCharCapacity > 0 && (() => {
          const count = isDefaultPlaceholderText(text) ? 0 : text.length;
          const ratio = count / minCharCapacity;
          const tone =
            ratio > 1
              ? 'text-red-500 dark:text-red-400 font-semibold'
              : ratio >= 0.9
                ? 'text-amber-600 dark:text-amber-400 font-medium'
                : 'text-neutral-500 dark:text-neutral-400';
          return (
            <span
              data-text-char-count=""
              title={`Page text capacity: ${count} / ${minCharCapacity} characters`}
              className={`shrink-0 font-mono text-[10px] tabular-nums whitespace-nowrap ${tone}`}
            >
              {count}/{minCharCapacity}
            </span>
          );
        })()}

        <button
          type="button"
          onClick={onDone}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-[#d9a45b] px-2.5 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] transition-colors whitespace-nowrap"
        >
          <Check className="h-3.5 w-3.5" />
          <span>Done</span>
        </button>
      </div>

      {/* Expandable Active Section (only one shown when tapped) */}
      {activePanel === 'color' && (
        <div
          data-text-tool-panel="color"
          className="mx-auto mt-1.5 flex max-w-3xl items-center gap-1.5 overflow-x-auto border-t border-neutral-200/70 dark:border-white/[0.08] pt-1.5"
        >
          <button
            type="button"
            data-text-bar-open-wheel=""
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setWheelOpen(true)}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-[#d9a45b]/70 bg-[#d9a45b]/15 px-2.5 text-[11px] font-semibold text-[#9a6b2b] dark:text-[#FFFC00] hover:bg-[#d9a45b]/25"
          >
            <Palette className="h-3.5 w-3.5" />
            <span>Spin Wheel</span>
          </button>
          {TEXT_COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Set ${hasSelection ? 'selected' : 'whole'} text color ${swatch}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyColor(swatch, false)}
              style={{ backgroundColor: swatch }}
              className={`h-6 w-6 shrink-0 rounded-full border transition-transform hover:scale-110 ${
                activeColor.toLowerCase() === swatch.toLowerCase()
                  ? 'border-[#d9a45b] ring-2 ring-[#d9a45b]/60'
                  : 'border-neutral-300 dark:border-white/25'
              }`}
            />
          ))}
        </div>
      )}

      {activePanel === 'font' && (
        <div
          data-text-tool-panel="font"
          className="mx-auto mt-1.5 flex max-w-3xl items-center gap-1.5 border-t border-neutral-200/70 dark:border-white/[0.08] pt-1.5"
        >
          <select
            aria-label={hasSelection ? 'Selected text font style' : 'Font style'}
            value={activeStyle.fontFamily}
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => applyFont(e.target.value, false)}
            style={{ fontFamily: activeStyle.fontFamily }}
            className="h-8 flex-1 min-w-0 rounded-md border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-[#0f1219] px-2 text-xs text-neutral-900 dark:text-neutral-100 focus:border-[#d9a45b] focus:outline-none"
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
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-neutral-200 dark:border-white/12 px-2.5 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>.ttf</span>
          </button>
        </div>
      )}

      {activePanel === 'size' && (
        <div
          data-text-tool-panel="size"
          className="mx-auto mt-1.5 flex max-w-3xl flex-wrap items-center justify-between gap-2 border-t border-neutral-200/70 dark:border-white/[0.08] pt-1.5"
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Decrease font size"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onUpdate({ fontSize: Math.max(8, (layer.fontSize ?? 24) - 2) }, true)}
              className="flex h-7 w-7 items-center justify-center rounded border border-neutral-200 dark:border-white/12 hover:border-[#d9a45b]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-9 text-center font-mono text-xs tabular-nums">
              {Math.round(layer.fontSize ?? 24)}px
            </span>
            <button
              type="button"
              aria-label="Increase font size"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onUpdate({ fontSize: Math.min(160, (layer.fontSize ?? 24) + 2) }, true)}
              className="flex h-7 w-7 items-center justify-center rounded border border-neutral-200 dark:border-white/12 hover:border-[#d9a45b]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1">
            {LINE_HEIGHT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onUpdate({ lineHeight: opt.value }, true)}
                className={`h-7 rounded border px-2 text-[11px] font-medium ${
                  Math.abs(curLineHeight - opt.value) < 0.1
                    ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#FFFC00]'
                    : 'border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {activePanel === 'style' && (
        <div
          data-text-tool-panel="style"
          className="mx-auto mt-1.5 flex max-w-3xl items-center gap-1.5 border-t border-neutral-200/70 dark:border-white/[0.08] pt-1.5"
        >
          <button
            type="button"
            aria-label={hasSelection ? 'Toggle bold on selection' : 'Toggle bold'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => toggleFormat('bold')}
            className={`inline-flex h-7 flex-1 items-center justify-center gap-1 rounded border text-[11px] font-semibold ${
              activeStyle.bold
                ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
            <span>Bold</span>
          </button>
          <button
            type="button"
            aria-label={hasSelection ? 'Toggle italic on selection' : 'Toggle italic'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => toggleFormat('italic')}
            className={`inline-flex h-7 flex-1 items-center justify-center gap-1 rounded border text-[11px] font-medium ${
              activeStyle.italic
                ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            <Italic className="h-3.5 w-3.5" />
            <span>Italic</span>
          </button>
          <button
            type="button"
            aria-label={hasSelection ? 'Toggle underline on selection' : 'Toggle underline'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => toggleFormat('underline')}
            className={`inline-flex h-7 flex-1 items-center justify-center gap-1 rounded border text-[11px] font-medium ${
              activeStyle.underline
                ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            <Underline className="h-3.5 w-3.5" />
            <span>Underline</span>
          </button>
          {(hasAnySpans || activeStyle.hasOverrides) && (
            <button
              type="button"
              aria-label={hasSelection ? 'Clear selection styles' : 'Clear custom word styles'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={clearFormatting}
              className="flex h-7 w-8 shrink-0 items-center justify-center rounded border border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300 hover:border-red-400 hover:text-red-500"
            >
              <RemoveFormatting className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {activePanel === 'align' && (
        <div
          data-text-tool-panel="align"
          className="mx-auto mt-1.5 flex max-w-3xl items-center gap-1.5 border-t border-neutral-200/70 dark:border-white/[0.08] pt-1.5"
        >
          {(
            [
              { align: 'left', label: 'Left', icon: AlignLeft },
              { align: 'center', label: 'Center', icon: AlignCenter },
              { align: 'right', label: 'Right', icon: AlignRight },
            ] as const
          ).map(({ align, label, icon: Icon }) => (
            <button
              key={align}
              type="button"
              aria-label={`Align text ${align}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onUpdate({ align }, true)}
              className={`inline-flex h-7 flex-1 items-center justify-center gap-1 rounded border text-[11px] font-medium ${
                (layer.align || 'left') === align
                  ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}

      {activePanel === 'list' && (
        <div
          data-text-tool-panel="list"
          className="mx-auto mt-1.5 flex max-w-3xl items-center gap-1.5 border-t border-neutral-200/70 dark:border-white/[0.08] pt-1.5"
        >
          {(
            [
              { mode: 'none', label: 'Off', sample: '¶' },
              { mode: 'bullet', label: 'Bullets', sample: '•' },
              { mode: 'number', label: '1. 2. 3.', sample: '1.' },
              { mode: 'alpha', label: 'a. b. c.', sample: 'a.' },
            ] as Array<{ mode: TextListMode; label: string; sample: string }>
          ).map(({ mode, label, sample }) => {
            const curMode = layer.listMode || 'none';
            const active = curMode === mode;
            return (
              <button
                key={mode}
                type="button"
                data-list-mode={mode}
                aria-pressed={active}
                aria-label={`Set list mode ${label}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const baseText =
                    isDefaultPlaceholderText(layer.text) && mode !== 'none' ? '' : layer.text || '';
                  const nextMode: TextListMode = active && mode !== 'none' ? 'none' : mode;
                  const nextText = applyListModeToText(baseText, nextMode);
                  onUpdate({ listMode: nextMode, text: nextText, isPlaceholder: false }, true);
                }}
                className={`inline-flex h-7 flex-1 items-center justify-center gap-1 rounded border text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#FFFC00]'
                    : 'border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]/60'
                }`}
              >
                <span className="font-mono text-[11px] font-bold">{sample}</span>
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      )}

      <ProColorWheelModal
        open={wheelOpen}
        label={hasSelection ? 'Selected Text Color' : 'Text Color'}
        value={activeColor}
        onApply={(hex) => applyColor(hex, false)}
        onClose={() => setWheelOpen(false)}
      />
    </div>
  );
}
