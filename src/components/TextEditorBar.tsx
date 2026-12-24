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
} from 'lucide-react';
import type { Layer } from '../core/model';

interface TextEditorBarProps {
  layer: Layer;
  compact: boolean;
  onUpdate: (patch: Partial<Layer>, recordUndo?: boolean) => void;
  onDone: () => void;
}

/**
 * Keyboard-safe text editor bar anchored inside the visible canvas region.
 * On mobile portrait and landscape, typing here keeps the active text visible
 * above the soft keyboard instead of pushing or clipping the book page.
 */
export function TextEditorBar({ layer, compact, onUpdate, onDone }: TextEditorBarProps) {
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
                onUpdate({ fontSize: Math.min(140, (layer.fontSize ?? 24) + 2) }, true)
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
