import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pipette, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  computeColorHarmonies,
  DESIGNER_PALETTE,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  hsvToHsl,
  isValidHex,
  loadRecentColors,
  normalizeHex6,
  pushRecentColor,
  rgbToHex,
  rgbToHsv,
  type HsvColor,
} from '../core/color';

export interface ProColorWheelModalProps {
  open: boolean;
  label?: string;
  value: string;
  onApply: (hex: string) => void;
  onLivePreview?: (hex: string) => void;
  onRequestCanvasEyedropper?: () => void;
  onClose: () => void;
}

const WHEEL_SIZE = 228;
const OUTER_R = WHEEL_SIZE / 2 - 4;
const RING_W = 24;
const INNER_R = OUTER_R - RING_W;
const SQUARE_HALF = Math.floor((INNER_R - 8) * Math.SQRT1_2);

export function ProColorWheelModal({
  open,
  label = 'Color Studio',
  value,
  onApply,
  onLivePreview,
  onRequestCanvasEyedropper,
  onClose,
}: ProColorWheelModalProps) {
  const initialHex = normalizeHex6(value === 'none' ? '#d9a45b' : value || '#d9a45b');
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(initialHex));
  const [hexDraft, setHexDraft] = useState(initialHex);
  const [mode, setMode] = useState<'hex' | 'rgb' | 'hsl'>('hex');
  const [recentColors, setRecentColors] = useState<string[]>(() => loadRecentColors());
  const [eyeDropBusy, setEyeDropBusy] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ringDragRef = useRef<'ring' | 'sv' | null>(null);
  const lastPreviewHexRef = useRef<string>(initialHex);

  const activeHex = useMemo(() => hsvToHex(hsv), [hsv]);
  const activeRgb = useMemo(() => hexToRgb(activeHex), [activeHex]);
  const activeHsl = useMemo(() => hsvToHsl(hsv), [hsv]);
  const harmonies = useMemo(() => computeColorHarmonies(activeHex), [activeHex]);

  // Reset picker state whenever opened with a new color value
  useEffect(() => {
    if (!open) return;
    const norm = normalizeHex6(value === 'none' ? '#d9a45b' : value || '#d9a45b');
    setHsv(hexToHsv(norm));
    setHexDraft(norm);
    lastPreviewHexRef.current = norm;
    setRecentColors(loadRecentColors());
  }, [open, value]);

  useEffect(() => {
    setHexDraft(activeHex);
    if (open && onLivePreview && lastPreviewHexRef.current !== activeHex) {
      lastPreviewHexRef.current = activeHex;
      onLivePreview(activeHex);
    }
  }, [activeHex, open, onLivePreview]);

  // Close cleanly on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Draw crisp Retina spin hue ring + inscribed SV gradient square
  const drawWheel = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== WHEEL_SIZE * dpr || canvas.height !== WHEEL_SIZE * dpr) {
      canvas.width = WHEEL_SIZE * dpr;
      canvas.height = WHEEL_SIZE * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, WHEEL_SIZE, WHEEL_SIZE);

    const cx = WHEEL_SIZE / 2;
    const cy = WHEEL_SIZE / 2;

    // Subtle outer glow backing
    ctx.beginPath();
    ctx.arc(cx, cy, OUTER_R + 1, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();

    // Smooth 360° Hue Ring
    for (let deg = 0; deg < 360; deg += 1) {
      const start = ((deg - 90.6) * Math.PI) / 180;
      const end = ((deg - 89.2) * Math.PI) / 180;
      ctx.beginPath();
      ctx.arc(cx, cy, OUTER_R - RING_W / 2, start, end);
      ctx.strokeStyle = `hsl(${deg}, 100%, 50%)`;
      ctx.lineWidth = RING_W;
      ctx.stroke();
    }

    // Crisp dark ring inner bezel
    ctx.beginPath();
    ctx.arc(cx, cy, INNER_R, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(15,17,22,0.85)';
    ctx.stroke();

    // Inscribed Saturation / Value Square for the active hue
    const sx = cx - SQUARE_HALF;
    const sy = cy - SQUARE_HALF;
    const size = SQUARE_HALF * 2;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(sx, sy, size, size, 10);
    ctx.clip();

    // Horizontal saturation gradient (white -> pure hue)
    const satGrad = ctx.createLinearGradient(sx, sy, sx + size, sy);
    satGrad.addColorStop(0, '#ffffff');
    satGrad.addColorStop(1, `hsl(${hsv.h}, 100%, 50%)`);
    ctx.fillStyle = satGrad;
    ctx.fillRect(sx, sy, size, size);

    // Vertical value gradient (transparent -> black)
    const valGrad = ctx.createLinearGradient(sx, sy, sx, sy + size);
    valGrad.addColorStop(0, 'rgba(0,0,0,0)');
    valGrad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = valGrad;
    ctx.fillRect(sx, sy, size, size);
    ctx.restore();

    // Thin bezel around SV square
    ctx.beginPath();
    ctx.roundRect(sx, sy, size, size, 10);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();

    // Hue ring floating thumb
    const angle = ((hsv.h - 90) * Math.PI) / 180;
    const ringMid = OUTER_R - RING_W / 2;
    const hx = cx + Math.cos(angle) * ringMid;
    const hy = cy + Math.sin(angle) * ringMid;

    ctx.beginPath();
    ctx.arc(hx, hy, 10, 0, Math.PI * 2);
    ctx.fillStyle = `hsl(${hsv.h}, 100%, 50%)`;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.stroke();

    // SV square floating thumb
    const px = sx + (hsv.s / 100) * size;
    const py = sy + (1 - hsv.v / 100) * size;
    ctx.beginPath();
    ctx.arc(px, py, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = activeHex;
    ctx.fill();
    ctx.lineWidth = 2.75;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.stroke();

    ctx.restore();
  }, [hsv, activeHex]);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(drawWheel);
    return () => window.cancelAnimationFrame(raf);
  }, [open, drawWheel]);

  const updateFromPointer = (clientX: number, clientY: number, target: 'ring' | 'sv') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = WHEEL_SIZE / rect.width;
    const x = (clientX - rect.left) * scale;
    const y = (clientY - rect.top) * scale;
    const cx = WHEEL_SIZE / 2;
    const cy = WHEEL_SIZE / 2;

    if (target === 'ring') {
      const deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;
      const h = ((Math.round(deg) % 360) + 360) % 360;
      setHsv((prev) => ({ ...prev, h }));
      return;
    }

    const sx = cx - SQUARE_HALF;
    const sy = cy - SQUARE_HALF;
    const size = SQUARE_HALF * 2;
    const s = Math.max(0, Math.min(100, Math.round(((x - sx) / size) * 100)));
    const v = Math.max(0, Math.min(100, Math.round((1 - (y - sy) / size) * 100)));
    setHsv((prev) => ({ ...prev, s, v }));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = canvas.getBoundingClientRect();
    const scale = WHEEL_SIZE / rect.width;
    const x = (e.clientX - rect.left) * scale;
    const y = (e.clientY - rect.top) * scale;
    const cx = WHEEL_SIZE / 2;
    const cy = WHEEL_SIZE / 2;
    const dist = Math.hypot(x - cx, y - cy);
    const sx = cx - SQUARE_HALF;
    const sy = cy - SQUARE_HALF;
    const inSquare =
      x >= sx - 10 && x <= sx + SQUARE_HALF * 2 + 10 && y >= sy - 10 && y <= sy + SQUARE_HALF * 2 + 10;

    const kind: 'ring' | 'sv' = dist >= INNER_R - 6 || !inSquare ? 'ring' : 'sv';
    ringDragRef.current = kind;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    updateFromPointer(e.clientX, e.clientY, kind);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ringDragRef.current) return;
    e.preventDefault();
    updateFromPointer(e.clientX, e.clientY, ringDragRef.current);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ringDragRef.current) return;
    ringDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleEyedropper = async () => {
    // Prefer native browser EyeDropper API when available (Chrome/Edge desktop)
    const EyeDropperCtor = (window as unknown as {
      EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
    }).EyeDropper;

    if (EyeDropperCtor) {
      try {
        setEyeDropBusy(true);
        const result = await new EyeDropperCtor().open();
        if (result?.sRGBHex && isValidHex(result.sRGBHex)) {
          setHsv(hexToHsv(result.sRGBHex));
        }
      } catch {
        // user canceled eyedropper
      } finally {
        setEyeDropBusy(false);
      }
      return;
    }

    // Fallback: use SwindleForge's live canvas pixel sampler (works on all phones!)
    if (onRequestCanvasEyedropper) {
      onClose();
      onRequestCanvasEyedropper();
    }
  };

  const handleApply = () => {
    const saved = pushRecentColor(activeHex);
    setRecentColors(saved);
    onApply(activeHex);
    onClose();
  };

  const pickPreset = (hex: string) => {
    const norm = normalizeHex6(hex);
    setHsv(hexToHsv(norm));
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${label} color wheel`}
      data-color-wheel-modal=""
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        className="sf-panel w-full max-w-[344px] rounded-3xl border border-neutral-200 dark:border-white/15 bg-white/95 dark:bg-[#12151e]/95 p-4 text-neutral-900 dark:text-neutral-100 shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl space-y-3.5 max-h-[92dvh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[14px] font-bold tracking-tight truncate">{label}</h3>
            <p className="text-[10.5px] text-neutral-400">Spin the hue ring or drag inside</p>
          </div>
          <div className="flex items-center gap-1.5">
            {(typeof (window as unknown as { EyeDropper?: unknown }).EyeDropper !== 'undefined' ||
              Boolean(onRequestCanvasEyedropper)) && (
              <button
                type="button"
                data-color-wheel-eyedropper=""
                disabled={eyeDropBusy}
                onClick={() => void handleEyedropper()}
                title="Eyedropper — sample any color"
                aria-label="Sample color with eyedropper"
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-2.5 text-[11px] font-semibold text-neutral-100 hover:border-[#d9a45b] hover:bg-[#d9a45b]/15 transition-colors"
              >
                <Pipette className="h-3.5 w-3.5 text-[#d9a45b]" />
                <span>Pick</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close color wheel"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-neutral-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* High-DPI Spin Color Wheel + Inscribed SV Square */}
        <div className="flex flex-col items-center gap-2.5">
          <canvas
            ref={canvasRef}
            width={WHEEL_SIZE}
            height={WHEEL_SIZE}
            data-color-wheel-canvas=""
            style={{ width: WHEEL_SIZE, height: WHEEL_SIZE, touchAction: 'none' }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="cursor-crosshair select-none"
          />

          {/* Before / New Split Swatch + Value Copy */}
          <div className="flex w-full items-center gap-2">
            <div className="flex h-10 w-24 shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-inner">
              <button
                type="button"
                title={`Reset to ${initialHex}`}
                onClick={() => pickPreset(initialHex)}
                style={{ backgroundColor: initialHex }}
                className="flex-1 h-full"
                aria-label="Reset to previous color"
              />
              <div style={{ backgroundColor: activeHex }} className="flex-1 h-full" />
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] p-0.5 text-[10px] font-semibold">
                {(['hex', 'rgb', 'hsl'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`flex-1 rounded-md py-0.5 uppercase transition-colors ${
                      mode === m
                        ? 'bg-[#d9a45b] text-[#111318]'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              {mode === 'hex' && (
                <input
                  type="text"
                  aria-label="Hex color value"
                  value={hexDraft}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    setHexDraft(raw);
                    if (isValidHex(raw)) setHsv(hexToHsv(raw));
                  }}
                  onBlur={() => setHexDraft(activeHex)}
                  className="h-7 w-full rounded-lg border border-white/15 bg-black/35 px-2 font-mono text-[11.5px] uppercase text-white focus:border-[#d9a45b] focus:outline-none"
                />
              )}

              {mode === 'rgb' && (
                <div className="grid grid-cols-3 gap-1">
                  {(['r', 'g', 'b'] as const).map((ch) => (
                    <input
                      key={ch}
                      type="number"
                      min={0}
                      max={255}
                      aria-label={ch.toUpperCase()}
                      value={activeRgb[ch]}
                      onChange={(e) => {
                        const n = Math.max(0, Math.min(255, Number(e.target.value) || 0));
                        setHsv(rgbToHsv({ ...activeRgb, [ch]: n }));
                      }}
                      className="h-7 w-full rounded-lg border border-white/15 bg-black/35 px-1.5 font-mono text-[11px] text-white focus:border-[#d9a45b] focus:outline-none"
                    />
                  ))}
                </div>
              )}

              {mode === 'hsl' && (
                <div className="grid grid-cols-3 gap-1 font-mono text-[10.5px]">
                  <span className="flex h-7 items-center justify-center rounded-lg border border-white/10 bg-black/30">
                    {activeHsl.h}°
                  </span>
                  <span className="flex h-7 items-center justify-center rounded-lg border border-white/10 bg-black/30">
                    {activeHsl.s}%
                  </span>
                  <span className="flex h-7 items-center justify-center rounded-lg border border-white/10 bg-black/30">
                    {activeHsl.l}%
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Fine Hue & Brightness Spin Sliders */}
        <div className="space-y-2">
          <label className="block space-y-1">
            <div className="flex justify-between text-[10px] font-medium text-neutral-400">
              <span>Hue angle</span>
              <span className="font-mono">{hsv.h}°</span>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              value={hsv.h}
              onChange={(e) => setHsv((prev) => ({ ...prev, h: Number(e.target.value) }))}
              style={{
                background:
                  'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
              }}
              className="h-2.5 w-full cursor-pointer appearance-none rounded-full ring-1 ring-white/15 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#151822] [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#151822] [&::-moz-range-thumb]:bg-white"
            />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-[10px] font-medium text-neutral-400">
              <span>Brightness</span>
              <span className="font-mono">{hsv.v}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={hsv.v}
              onChange={(e) => setHsv((prev) => ({ ...prev, v: Number(e.target.value) }))}
              style={{
                background: `linear-gradient(to right, #000000, ${hsvToHex({ h: hsv.h, s: hsv.s, v: 100 })})`,
              }}
              className="h-2.5 w-full cursor-pointer appearance-none rounded-full ring-1 ring-white/15 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#151822] [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#151822] [&::-moz-range-thumb]:bg-white"
            />
          </label>
        </div>

        {/* Live Color Harmonies */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-400">
            <Sparkles className="h-3 w-3 text-[#d9a45b]" />
            <span>Harmonies</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[
              { hex: harmonies.complementary, tag: 'Comp' },
              { hex: harmonies.analogous[0], tag: 'Ana-' },
              { hex: harmonies.analogous[1], tag: 'Ana+' },
              { hex: harmonies.triadic[0], tag: 'Tri 1' },
              { hex: harmonies.triadic[1], tag: 'Tri 2' },
            ].map((item) => (
              <button
                key={item.tag}
                type="button"
                onClick={() => pickPreset(item.hex)}
                className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1 hover:border-[#d9a45b] transition-colors"
              >
                <span
                  style={{ backgroundColor: item.hex }}
                  className="h-5 w-full rounded-lg border border-black/25"
                />
                <span className="text-[9px] font-mono text-neutral-400">{item.tag}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Designer Palette & Recent */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            {DESIGNER_PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Choose ${hex}`}
                onClick={() => pickPreset(hex)}
                style={{ backgroundColor: hex }}
                className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 ${
                  activeHex.toLowerCase() === hex.toLowerCase()
                    ? 'scale-110 border-white ring-2 ring-[#d9a45b]'
                    : 'border-white/25'
                }`}
              />
            ))}
          </div>
          {recentColors.length > 0 && (
            <div className="flex items-center gap-1.5 pt-0.5">
              <span className="text-[9.5px] font-medium text-neutral-500">Recent</span>
              <div className="flex flex-wrap gap-1">
                {recentColors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Recent color ${hex}`}
                    onClick={() => pickPreset(hex)}
                    style={{ backgroundColor: hex }}
                    className="h-4.5 w-4.5 rounded-full border border-white/25 hover:scale-110 transition-transform"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              pickPreset(initialHex);
              onClose();
            }}
            className="inline-flex h-10 items-center justify-center gap-1 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 text-xs font-semibold text-neutral-300 hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Cancel</span>
          </button>
          <button
            type="button"
            data-color-wheel-apply=""
            onClick={handleApply}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#d9a45b] px-4 text-xs font-bold text-[#111318] shadow-lg hover:bg-[#e5b46e]"
          >
            <Check className="h-4 w-4" />
            <span>Apply {activeHex.toUpperCase()}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
