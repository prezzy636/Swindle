import { useEffect, useRef } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Italic,
  Minus,
  Plus,
  Upload,
} from 'lucide-react';
import type { Layer, UploadedFont } from '../core/model';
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
 * Keyboard-safe text editor bar anchored inside the visible canvas region.
 * On mobile portrait and landscape, typing here keeps the active text visible
 * above the soft keyboard instead of pushing or clipping the book page.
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

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
  }, [layer.id]);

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
            value={layer.text ?? ''}
            onChange={(e) => onUpdate({ text: e.target.value }, false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onDone();
              }
            }}
            placeholder="Type your story text..."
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

        {/* Font selector + import custom font row */}
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Font style"
            value={layer.fontFamily || '"Fraunces", Georgia, serif'}
            onChange={(e) => onUpdate({ fontFamily: e.target.value }, true)}
            style={{ fontFamily: layer.fontFamily || '"Fraunces", Georgia, serif' }}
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
              aria-label="Toggle bold"
              onClick={() => onUpdate({ bold: !layer.bold }, true)}
              className={`flex h-7 w-7 items-center justify-center rounded border ${
                layer.bold
                  ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Toggle italic"
              onClick={() => onUpdate({ italic: !layer.italic }, true)}
              className={`flex h-7 w-7 items-center justify-center rounded border ${
                layer.italic
                  ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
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
