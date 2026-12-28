import { useEffect, useRef, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';

interface PrecisionHoldSliderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  unit?: string;
  compact?: boolean;
  ariaLabel?: string;
  onChange: (value: number) => void;
}

/**
 * Tap-hold-and-drag precision slider:
 * Prevents accidental slider jumps while scrolling mobile panels by requiring a brief ~170ms hold
 * (or dragging on the track/thumb after hold) while also providing an exact numeric input.
 */
export function PrecisionHoldSlider({
  label,
  value,
  min = 0,
  max = 100,
  unit = '%',
  compact = false,
  ariaLabel,
  onChange,
}: PrecisionHoldSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const armedRef = useRef(false);
  const activePointerRef = useRef<number | null>(null);
  const startCoordRef = useRef<{ x: number; y: number } | null>(null);

  const [armed, setArmed] = useState(false);
  const [draftNumber, setDraftNumber] = useState<string>(String(Math.round(value)));

  useEffect(() => {
    setDraftNumber(String(Math.round(value)));
  }, [value]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const clampVal = (v: number) => Math.max(min, Math.min(max, Math.round(v)));

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const next = clampVal(min + ratio * (max - min));
    onChange(next);
  };

  const disarm = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    armedRef.current = false;
    activePointerRef.current = null;
    startCoordRef.current = null;
    setArmed(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    activePointerRef.current = e.pointerId;
    startCoordRef.current = { x: e.clientX, y: e.clientY };

    // Mouse users get quick precision arming on knob drag; touch requires ~170ms press-hold to scroll safely
    const holdDelay = e.pointerType === 'mouse' ? 60 : 170;
    const clientX = e.clientX;
    const targetEl = e.currentTarget;

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
    }
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (activePointerRef.current !== e.pointerId) return;
      armedRef.current = true;
      setArmed(true);
      try {
        targetEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic test pointers
      }
      try {
        navigator.vibrate?.(12);
      } catch {
        // ignore
      }
      updateFromClientX(clientX);
    }, holdDelay);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    if (!armedRef.current) {
      // Cancel arming if user is scrolling vertically or casually swiping across the track before hold completes
      if (startCoordRef.current) {
        const dx = Math.abs(e.clientX - startCoordRef.current.x);
        const dy = Math.abs(e.clientY - startCoordRef.current.y);
        if (dy > 8 || dx > 12) {
          disarm();
        }
      }
      return;
    }
    e.preventDefault();
    updateFromClientX(e.clientX);
  };

  const pct = max > min ? ((clampVal(value) - min) / (max - min)) * 100 : 0;

  const trackEl = (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel || label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clampVal(value)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={disarm}
      onPointerCancel={disarm}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(clampVal(value + 1));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(clampVal(value - 1));
        }
      }}
      style={{ touchAction: armed ? 'none' : 'pan-y' }}
      className={`relative cursor-pointer select-none rounded-lg border transition-all ${
        compact ? 'h-6 w-24 sm:w-28 p-0.5' : 'h-7 w-full p-1'
      } ${
        armed
          ? 'border-[#d9a45b] bg-[#161a24] shadow-[0_0_16px_rgba(217,164,91,0.38)]'
          : 'border-neutral-200 dark:border-white/12 bg-neutral-100 dark:bg-[#0e1118]'
      }`}
    >
      <div className="relative h-full w-full overflow-hidden rounded-[5px] bg-neutral-200/80 dark:bg-white/[0.06]">
        <div
          style={{ width: `${pct}%` }}
          className={`h-full transition-[width] duration-75 ${
            armed
              ? 'bg-gradient-to-r from-[#b88235] via-[#d9a45b] to-[#f4cf8e]'
              : 'bg-gradient-to-r from-[#9a6b2b]/80 to-[#d9a45b]/80'
          }`}
        />
      </div>
      <div
        style={{ left: `calc(${pct}% - ${compact ? 6 : 8}px)` }}
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-[4px] border shadow-sm transition-transform ${
          compact ? 'h-4 w-3' : 'h-5 w-4'
        } ${
          armed
            ? 'scale-110 border-[#fff7e8] bg-[#d9a45b] shadow-[0_0_10px_#d9a45b]'
            : 'border-neutral-300 dark:border-[#d9a45b]/80 bg-white dark:bg-[#232836]'
        }`}
      />
    </div>
  );

  if (compact) {
    return (
      <div
        data-precision-slider=""
        onPointerDown={(e) => e.stopPropagation()}
        className="flex items-center gap-1.5 whitespace-nowrap"
      >
        <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
          {label}
        </span>
        {trackEl}
        <span className="min-w-[26px] text-right font-mono text-[10.5px] tabular-nums text-neutral-800 dark:text-neutral-200">
          {clampVal(value)}
          {unit}
        </span>
      </div>
    );
  }

  return (
    <div
      data-precision-slider=""
      onPointerDown={(e) => e.stopPropagation()}
      className="space-y-1.5"
    >
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300 font-medium">
          <span>{label}</span>
          <span
            className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-semibold transition-colors ${
              armed
                ? 'bg-[#d9a45b] text-[#111318]'
                : 'bg-neutral-200/70 dark:bg-white/[0.06] text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {armed ? <Unlock className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
            <span>{armed ? 'Scrubbing' : 'Hold & drag'}</span>
          </span>
        </div>

        <label className="flex items-center gap-0.5">
          <input
            type="number"
            aria-label={ariaLabel ? `${ariaLabel} ${unit}` : `${label} ${unit}`}
            min={min}
            max={max}
            value={draftNumber}
            onChange={(e) => {
              const raw = e.target.value;
              setDraftNumber(raw);
              const parsed = Number(raw);
              if (Number.isFinite(parsed) && raw.trim() !== '') {
                onChange(clampVal(parsed));
              }
            }}
            onBlur={() => setDraftNumber(String(clampVal(value)))}
            className="w-12 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-white/[0.04] px-1.5 py-0.5 text-center font-mono text-[11px] tabular-nums text-neutral-800 dark:text-neutral-100 focus:border-[#d9a45b] focus:outline-none"
          />
          <span className="font-mono text-[10px] text-neutral-500">{unit}</span>
        </label>
      </div>

      {trackEl}
    </div>
  );
}
