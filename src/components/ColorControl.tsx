import { useEffect, useState } from 'react';
import { Ban, Pipette } from 'lucide-react';
import { isValidHex, normalizeHex6 } from '../core/color';
import { ProColorWheelModal } from './ProColorWheelModal';

interface ColorControlProps {
  label: string;
  value: string;
  swatches?: readonly string[];
  allowNone?: boolean;
  eyedropperActive?: boolean;
  onToggleEyedropper?: () => void;
  onChange: (nextColor: string) => void;
}

const DEFAULT_SWATCHES = [
  '#14171f',
  '#1e2028',
  '#ffffff',
  '#fffdf8',
  '#d9a45b',
  '#c94a38',
  '#2563eb',
  '#16a34a',
  '#7c3aed',
];

/**
 * Compact Inspector Color Control supporting swatches, editable `#hex`,
 * Pro Spin Color Wheel modal, optional `'none'` transparent fill/stroke, and Canvas Eyedropper sampling.
 */
export function ColorControl({
  label,
  value,
  swatches = DEFAULT_SWATCHES,
  allowNone = false,
  eyedropperActive = false,
  onToggleEyedropper,
  onChange,
}: ColorControlProps) {
  const isNone = value === 'none';
  const pickerHex = isNone ? '#d9a45b' : normalizeHex6(value || '#d9a45b');
  const [hexDraft, setHexDraft] = useState<string>(isNone ? 'none' : value || '#d9a45b');
  const [wheelOpen, setWheelOpen] = useState(false);

  useEffect(() => {
    setHexDraft(isNone ? 'none' : value || '#d9a45b');
  }, [value, isNone]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs text-neutral-700 dark:text-neutral-300">
        <span className="font-medium text-[11px]">{label}</span>
        <div className="flex items-center gap-1">
          {allowNone && (
            <button
              type="button"
              onClick={() => onChange(isNone ? '#d9a45b' : 'none')}
              aria-label={isNone ? `Enable ${label}` : `Clear ${label} (none)`}
              aria-pressed={isNone}
              title={isNone ? 'Restore color' : 'No fill / transparent'}
              className={`inline-flex h-6 items-center gap-0.5 rounded border px-1.5 text-[10px] font-medium transition-colors ${
                isNone
                  ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                  : 'border-neutral-200 dark:border-white/12 text-neutral-500 dark:text-neutral-400 hover:border-[#d9a45b]'
              }`}
            >
              <Ban className="h-3 w-3" />
              <span>None</span>
            </button>
          )}
          {onToggleEyedropper && (
            <button
              type="button"
              onClick={onToggleEyedropper}
              aria-label={`Sample ${label} from canvas`}
              aria-pressed={eyedropperActive}
              title={eyedropperActive ? 'Tap page to pick color (tap to cancel)' : 'Eyedropper — pick color from page'}
              className={`flex h-6 w-6 items-center justify-center rounded border transition-colors ${
                eyedropperActive
                  ? 'border-[#d9a45b] bg-[#d9a45b] text-[#111318] shadow-sm'
                  : 'border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]'
              }`}
            >
              <Pipette className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            data-open-color-wheel=""
            onClick={() => setWheelOpen(true)}
            aria-label={`${label} color picker`}
            title={`Open spin color wheel for ${label}`}
            className="h-6 w-7 shrink-0 cursor-pointer rounded border border-neutral-300 dark:border-white/25 p-0.5 bg-neutral-100 dark:bg-white/10 hover:border-[#d9a45b] transition-colors"
          >
            <span
              style={{
                background: isNone
                  ? 'repeating-linear-gradient(45deg,#ccc,#ccc 2px,#fff 2px,#fff 4px)'
                  : pickerHex,
              }}
              className="block h-full w-full rounded-[3px]"
            />
          </button>
          <input
            type="text"
            aria-label={`${label} hex value`}
            value={hexDraft}
            onChange={(e) => {
              const raw = e.target.value.trim();
              setHexDraft(raw);
              if (allowNone && raw.toLowerCase() === 'none') {
                onChange('none');
              } else if (isValidHex(raw)) {
                onChange(raw.toLowerCase());
              }
            }}
            onBlur={() => setHexDraft(isNone ? 'none' : value || '#d9a45b')}
            className="w-[64px] rounded border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] tabular-nums focus:border-[#d9a45b] focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {swatches.map((swatch) => {
          const active = !isNone && pickerHex.toLowerCase() === swatch.toLowerCase();
          return (
            <button
              key={swatch}
              type="button"
              aria-label={`Set ${label} ${swatch}`}
              onClick={() => onChange(swatch)}
              style={{ backgroundColor: swatch }}
              className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                active
                  ? 'border-[#d9a45b] ring-2 ring-[#d9a45b]/50'
                  : 'border-neutral-300 dark:border-white/25'
              }`}
            />
          );
        })}
      </div>

      <ProColorWheelModal
        open={wheelOpen}
        label={label}
        value={pickerHex}
        onApply={(hex) => onChange(hex)}
        onRequestCanvasEyedropper={onToggleEyedropper}
        onClose={() => setWheelOpen(false)}
      />
    </div>
  );
}
