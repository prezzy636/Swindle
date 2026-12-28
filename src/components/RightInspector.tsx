import { memo, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Italic,
  PenTool,
  RemoveFormatting,
  Scissors,
  Trash2,
  Type,
  Underline,
  Upload,
  X,
} from 'lucide-react';
import type { AlignMode } from '../core/geometry';
import type { BlendMode, BookDocument, BookPage, BrushStyle, Layer, UploadedFont } from '../core/model';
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
import { BRUSH_STYLE_OPTIONS } from '../core/shapes';
import {
  BACKGROUND_SWATCHES,
  FONT_CATEGORIES,
  FONT_OPTIONS,
  PAGE_SIZE_PRESETS,
} from '../core/templates';
import { ColorControl } from './ColorControl';
import { PrecisionHoldSlider } from './PrecisionHoldSlider';
import { ProColorWheelModal } from './ProColorWheelModal';

export type EyedropperTarget = 'page-bg' | 'text' | 'layer-fill' | 'layer-stroke' | null;

interface RightInspectorProps {
  mobileOpen: boolean;
  compactLandscape?: boolean;
  onCloseMobile: () => void;
  book: BookDocument;
  page: BookPage;
  selectedLayer: Layer | null;
  uploadedFonts: UploadedFont[];
  eyedropperTarget?: EyedropperTarget;
  onToggleEyedropper?: (target: Exclude<EyedropperTarget, null>) => void;
  onUpdatePage: (patch: Partial<BookPage>) => void;
  onUpdatePageSize: (width: number, height: number) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>, recordUndo?: boolean) => void;
  onAlignLayer: (id: string, mode: AlignMode) => void;
  onReorderLayer: (id: string, dir: 'up' | 'down') => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onReplaceImage: () => void;
  onTriggerFontUpload: () => void;
  onQuickAddText: () => void;
  onQuickAddImage: () => void;
  onClearPage: () => void;
  drawMode?: boolean;
  brush?: { color: string; width: number; style: BrushStyle; eraser: boolean; knife?: boolean };
  onActivateDrawingTool?: (tool: 'draw' | 'erase' | 'knife') => void;
}

const BLEND_MODES: BlendMode[] = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten'];

export const RightInspector = memo(function RightInspector({
  mobileOpen,
  compactLandscape = false,
  onCloseMobile,
  book,
  page,
  selectedLayer,
  uploadedFonts,
  eyedropperTarget = null,
  onToggleEyedropper,
  onUpdatePage,
  onUpdatePageSize,
  onUpdateLayer,
  onAlignLayer,
  onReorderLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onReplaceImage,
  onTriggerFontUpload,
  onQuickAddText,
  onQuickAddImage,
  onClearPage,
  drawMode = false,
  brush,
  onActivateDrawingTool,
}: RightInspectorProps) {
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const textSelRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const [textSel, setTextSel] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  const [textEffectTab, setTextEffectTab] = useState<'none' | 'spacing' | 'label' | 'shadow' | 'outline' | 'border'>('none');
  const [effectWheelTarget, setEffectWheelTarget] = useState<'textBg' | 'textShadowColor' | 'textStroke' | 'textBorder' | null>(null);

  useEffect(() => {
    textSelRef.current = { start: 0, end: 0 };
    setTextSel({ start: 0, end: 0 });
    setTextEffectTab('none');
  }, [selectedLayer?.id]);

  const syncTextSel = () => {
    const el = textInputRef.current;
    if (!el) return;
    const next = { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 };
    if (textSelRef.current.start !== next.start || textSelRef.current.end !== next.end) {
      textSelRef.current = next;
      setTextSel(next);
    }
  };

  useEffect(() => {
    const onSelectionChange = () => {
      if (document.activeElement === textInputRef.current) {
        syncTextSel();
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  const restoreTextSel = (start: number, end: number) => {
    window.requestAnimationFrame(() => {
      const el = textInputRef.current;
      if (!el) return;
      el.focus();
      const max = el.value.length;
      el.setSelectionRange(Math.min(start, max), Math.min(end, max));
    });
  };

  return (
    <>
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className={`fixed inset-x-0 top-0 z-40 bg-black/20 lg:hidden ${
            compactLandscape ? 'bottom-12' : 'bottom-14'
          }`}
        />
      )}

      <aside
        aria-label="Inspector"
        className={`sf-panel fixed z-50 flex shrink-0 flex-col border-neutral-200/90 dark:border-white/[0.08] bg-white dark:bg-[#14171f] transition-transform duration-200 lg:static lg:inset-auto lg:z-auto lg:h-auto lg:max-h-none lg:w-[272px] lg:translate-x-0 lg:translate-y-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none ${
          compactLandscape
            ? `inset-y-0 bottom-11 right-0 w-[240px] max-w-[44vw] border-l ${
                mobileOpen ? 'translate-x-0 shadow-2xl' : 'translate-x-full pointer-events-none lg:pointer-events-auto'
              }`
            : `inset-x-0 bottom-14 max-h-[44dvh] w-full rounded-t-2xl border-t ${
                mobileOpen ? 'translate-y-0 shadow-2xl' : 'translate-y-[120%] pointer-events-none lg:pointer-events-auto'
              }`
        }`}
      >
        {!compactLandscape && (
          <div aria-hidden="true" className="flex shrink-0 justify-center pt-1.5 pb-0.5 lg:hidden">
            <span className="h-1 w-9 rounded-full bg-neutral-300 dark:bg-white/20" />
          </div>
        )}
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-neutral-200/80 dark:border-white/[0.06] px-4 lg:h-11">
          <h2 className="truncate text-xs font-semibold tracking-wide text-neutral-900 dark:text-neutral-100">
            {selectedLayer ? selectedLayer.name : 'Page settings'}
          </h2>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close inspector"
            className="flex h-7 w-7 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {!selectedLayer ? (
            /* PAGE PROPERTIES WHEN NOTHING IS SELECTED */
            <>
              <div className="space-y-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                    Page name
                  </span>
                  <input
                    type="text"
                    value={page.name}
                    onChange={(e) => onUpdatePage({ name: e.target.value })}
                    className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                    Dimensions
                  </span>
                  <select
                    value={`${book.pageSize?.width || 8.5}x${book.pageSize?.height || 11}`}
                    onChange={(e) => {
                      const preset = PAGE_SIZE_PRESETS.find(
                        (p) => `${p.size.width}x${p.size.height}` === e.target.value,
                      );
                      if (preset) onUpdatePageSize(preset.size.width, preset.size.height);
                    }}
                    className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                  >
                    {PAGE_SIZE_PRESETS.map((p) => (
                      <option key={p.id} value={`${p.size.width}x${p.size.height}`}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-4">
                <ColorControl
                  label="Page background"
                  value={page.background || '#fffdf8'}
                  swatches={BACKGROUND_SWATCHES}
                  eyedropperActive={eyedropperTarget === 'page-bg'}
                  onToggleEyedropper={
                    onToggleEyedropper
                      ? () => {
                          onToggleEyedropper('page-bg');
                          onCloseMobile();
                        }
                      : undefined
                  }
                  onChange={(c) => onUpdatePage({ background: c })}
                />
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-4 space-y-2">
                <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  Quick add
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onQuickAddText}
                    className="flex items-center justify-center gap-1.5 rounded-md border border-neutral-200 dark:border-white/10 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b]"
                  >
                    <Type className="h-3.5 w-3.5 text-[#d9a45b]" />
                    <span>Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={onQuickAddImage}
                    className="flex items-center justify-center gap-1.5 rounded-md border border-neutral-200 dark:border-white/10 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b]"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-[#d9a45b]" />
                    <span>Image</span>
                  </button>
                </div>
                {page.layers.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearPage}
                    className="mt-2 w-full rounded-md border border-neutral-200 dark:border-white/10 py-1.5 text-[11px] font-medium text-neutral-500 hover:border-red-400 hover:text-red-500 transition-colors"
                  >
                    Clear page layers
                  </button>
                )}
              </div>

              <p className="text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400 pt-2">
                Click any object on the canvas to inspect its layout, typography, or image
                accessibility. Double-click text to edit in place.
              </p>
            </>
          ) : (
            /* SELECTED LAYER INSPECTOR */
            <>
              <div className="space-y-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                    Layer name
                  </span>
                  <input
                    type="text"
                    value={selectedLayer.name}
                    onChange={(e) => onUpdateLayer(selectedLayer.id, { name: e.target.value })}
                    className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                  />
                </label>

                {/* Alignment toolbar */}
                <div className="grid grid-cols-6 gap-1 pt-1">
                  {(
                    [
                      { mode: 'left', icon: AlignStartVertical, label: 'Align left' },
                      { mode: 'centerX', icon: AlignCenterHorizontal, label: 'Center horizontally' },
                      { mode: 'right', icon: AlignEndVertical, label: 'Align right' },
                      { mode: 'top', icon: AlignStartHorizontal, label: 'Align top' },
                      { mode: 'centerY', icon: AlignCenterVertical, label: 'Center vertically' },
                      { mode: 'bottom', icon: AlignEndHorizontal, label: 'Align bottom' },
                    ] as const
                  ).map(({ mode, icon: Icon, label }) => (
                    <button
                      key={mode}
                      type="button"
                      aria-label={label}
                      title={label}
                      onClick={() => onAlignLayer(selectedLayer.id, mode)}
                      className="flex h-7 items-center justify-center rounded border border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b] hover:text-[#d9a45b]"
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>

                {/* Quick actions */}
                <div className="grid grid-cols-5 gap-1">
                  <button
                    type="button"
                    aria-label="Flip horizontally"
                    title="Flip horizontally"
                    onClick={() => onUpdateLayer(selectedLayer.id, { flipX: !selectedLayer.flipX })}
                    className={`flex h-7 items-center justify-center rounded border text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b] ${
                      selectedLayer.flipX
                        ? 'border-[#d9a45b] text-[#d9a45b]'
                        : 'border-neutral-200/80 dark:border-white/[0.08]'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Flip vertically"
                    title="Flip vertically"
                    onClick={() => onUpdateLayer(selectedLayer.id, { flipY: !selectedLayer.flipY })}
                    className={`flex h-7 items-center justify-center rounded border text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b] ${
                      selectedLayer.flipY
                        ? 'border-[#d9a45b] text-[#d9a45b]'
                        : 'border-neutral-200/80 dark:border-white/[0.08]'
                    }`}
                  >
                    <FlipVertical2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Bring forward"
                    title="Bring forward"
                    onClick={() => onReorderLayer(selectedLayer.id, 'up')}
                    className="flex h-7 items-center justify-center rounded border border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Send backward"
                    title="Send backward"
                    onClick={() => onReorderLayer(selectedLayer.id, 'down')}
                    className="flex h-7 items-center justify-center rounded border border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Duplicate layer"
                    title="Duplicate (Ctrl+D)"
                    onClick={() => onDuplicateLayer(selectedLayer.id)}
                    className="flex h-7 items-center justify-center rounded border border-neutral-200/80 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Transform */}
              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3.5 space-y-2.5">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Transform
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: 'x', label: 'X %', val: selectedLayer.x },
                      { key: 'y', label: 'Y %', val: selectedLayer.y },
                      { key: 'w', label: 'W %', val: selectedLayer.w },
                      { key: 'h', label: 'H %', val: selectedLayer.h },
                      { key: 'rotate', label: 'Rotate °', val: selectedLayer.rotate ?? 0 },
                      { key: 'radius', label: 'Radius', val: selectedLayer.radius ?? 0 },
                    ] as const
                  ).map(({ key, label, val }) => (
                    <label key={key} className="block space-y-1">
                      <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                        {label}
                      </span>
                      <input
                        type="number"
                        step={key === 'rotate' || key === 'radius' ? 1 : 0.5}
                        value={Number(val.toFixed(1))}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, { [key]: Number(e.target.value) })
                        }
                        className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2 py-1 font-mono text-xs tabular-nums focus:border-[#d9a45b] focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Text Controls */}
              {selectedLayer.type === 'text' && (() => {
                const rawText = selectedLayer.text ?? '';
                const wordTokens = extractWordTokens(rawText, 24);
                const selActive = textSel.end > textSel.start;
                const defaults = {
                  fill: selectedLayer.fill || '#1e2028',
                  bold: Boolean(selectedLayer.bold),
                  italic: Boolean(selectedLayer.italic),
                  underline: Boolean(selectedLayer.underline),
                  fontFamily: selectedLayer.fontFamily || DEFAULT_TEXT_FONT,
                };
                const activeStyle = getRangeStyleSummary(
                  rawText,
                  selectedLayer.textSpans,
                  textSel.start,
                  textSel.end,
                  defaults,
                );
                const hasAnySpans =
                  Array.isArray(selectedLayer.textSpans) && selectedLayer.textSpans.length > 0;
                const activeColor = activeStyle.fill.startsWith('#') ? activeStyle.fill : '#1e2028';

                const selectWordRange = (start: number, end: number) => {
                  textSelRef.current = { start, end };
                  setTextSel({ start, end });
                  restoreTextSel(start, end);
                };

                const applyColor = (hex: string, forceWhole = false) => {
                  const cur = textSelRef.current;
                  if (!forceWhole && cur.end > cur.start) {
                    const nextSpans = applyStyleToRange(
                      rawText,
                      selectedLayer.textSpans,
                      cur.start,
                      cur.end,
                      { fill: hex },
                    );
                    onUpdateLayer(selectedLayer.id, { textSpans: nextSpans }, true);
                    restoreTextSel(cur.start, cur.end);
                  } else {
                    onUpdateLayer(
                      selectedLayer.id,
                      { fill: hex, textSpans: stripSpanProp(selectedLayer.textSpans, 'fill') },
                      true,
                    );
                  }
                };

                const applyFont = (fontFamily: string, forceWhole = false) => {
                  const cur = textSelRef.current;
                  if (!forceWhole && cur.end > cur.start) {
                    const nextSpans = applyStyleToRange(
                      rawText,
                      selectedLayer.textSpans,
                      cur.start,
                      cur.end,
                      { fontFamily },
                    );
                    onUpdateLayer(selectedLayer.id, { textSpans: nextSpans }, true);
                    restoreTextSel(cur.start, cur.end);
                  } else {
                    onUpdateLayer(
                      selectedLayer.id,
                      {
                        fontFamily,
                        textSpans: stripSpanProp(selectedLayer.textSpans, 'fontFamily'),
                      },
                      true,
                    );
                  }
                };

                const toggleStyle = (prop: 'bold' | 'italic' | 'underline') => {
                  const cur = textSelRef.current;
                  if (cur.end > cur.start) {
                    const summary = getRangeStyleSummary(
                      rawText,
                      selectedLayer.textSpans,
                      cur.start,
                      cur.end,
                      defaults,
                    );
                    const nextSpans = applyStyleToRange(
                      rawText,
                      selectedLayer.textSpans,
                      cur.start,
                      cur.end,
                      { [prop]: !summary[prop] },
                    );
                    onUpdateLayer(selectedLayer.id, { textSpans: nextSpans }, true);
                    restoreTextSel(cur.start, cur.end);
                  } else {
                    onUpdateLayer(selectedLayer.id, { [prop]: !defaults[prop] }, true);
                  }
                };

                return (
                  <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                        Typography
                      </h3>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          selActive
                            ? 'bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
                            : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {selActive ? `${textSel.end - textSel.start} selected` : 'All text'}
                      </span>
                    </div>
                    <textarea
                      ref={textInputRef}
                      rows={3}
                      aria-label="Text content"
                      value={rawText}
                      onSelect={syncTextSel}
                      onKeyUp={syncTextSel}
                      onMouseUp={syncTextSel}
                      onTouchEnd={syncTextSel}
                      onChange={(e) => {
                        const nextText = e.target.value;
                        const shiftedSpans = shiftSpansForTextEdit(
                          rawText,
                          nextText,
                          selectedLayer.textSpans,
                        );
                        onUpdateLayer(selectedLayer.id, {
                          text: nextText,
                          textSpans: shiftedSpans,
                        });
                        textSelRef.current = {
                          start: e.target.selectionStart ?? nextText.length,
                          end: e.target.selectionEnd ?? nextText.length,
                        };
                        setTextSel(textSelRef.current);
                      }}
                      placeholder="Highlight or tap a word below to style it..."
                      className="w-full resize-y rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                    />

                    {wordTokens.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {wordTokens.map((tok) => {
                          const activeWord = textSel.start === tok.start && textSel.end === tok.end;
                          return (
                            <button
                              key={`${tok.start}-${tok.end}`}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => selectWordRange(tok.start, tok.end)}
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                                activeWord
                                  ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
                                  : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]'
                              }`}
                            >
                              {tok.word}
                            </button>
                          );
                        })}
                        {selActive && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => selectWordRange(rawText.length, rawText.length)}
                            className="rounded border border-neutral-200 dark:border-white/10 px-1.5 py-0.5 text-[10px] text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                          >
                            All
                          </button>
                        )}
                      </div>
                    )}

                    {/* Whole / selected text color picker + swatches + Eyedropper */}
                    <div className="space-y-1.5">
                      <ColorControl
                        label={selActive ? 'Selected text color' : 'Text color'}
                        value={activeColor}
                        swatches={TEXT_COLOR_SWATCHES}
                        eyedropperActive={eyedropperTarget === 'text'}
                        onToggleEyedropper={
                          onToggleEyedropper
                            ? () => {
                                onToggleEyedropper('text');
                                onCloseMobile();
                              }
                            : undefined
                        }
                        onChange={(hex) => applyColor(hex, false)}
                      />
                      {(selActive || hasAnySpans) && (
                        <div className="flex items-center gap-1.5 pt-0.5">
                          {selActive && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => applyColor(activeColor, true)}
                              className="flex-1 rounded border border-neutral-200 dark:border-white/10 py-1 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]"
                            >
                              Color all text
                            </button>
                          )}
                          {hasAnySpans && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                const cur = textSelRef.current;
                                if (cur.end > cur.start) {
                                  onUpdateLayer(
                                    selectedLayer.id,
                                    {
                                      textSpans: clearStyleInRange(
                                        rawText,
                                        selectedLayer.textSpans,
                                        cur.start,
                                        cur.end,
                                      ),
                                    },
                                    true,
                                  );
                                  restoreTextSel(cur.start, cur.end);
                                } else {
                                  onUpdateLayer(selectedLayer.id, { textSpans: [] }, true);
                                }
                              }}
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-neutral-200 dark:border-white/10 py-1 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-red-400 hover:text-red-500"
                            >
                              <RemoveFormatting className="h-3 w-3" />
                              <span>{selActive ? 'Clear selection' : 'Reset styles'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <select
                        aria-label={selActive ? 'Selected text font' : 'Typeface'}
                        value={activeStyle.fontFamily}
                        onChange={(e) => applyFont(e.target.value, false)}
                        style={{
                          fontFamily: activeStyle.fontFamily,
                        }}
                        className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                      >
                        {FONT_CATEGORIES.map((category) => (
                          <optgroup key={category} label={category}>
                            {FONT_OPTIONS.filter((opt) => opt.category === category).map((opt) => (
                              <option
                                key={opt.value}
                                value={opt.value}
                                style={{ fontFamily: opt.value }}
                              >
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
                      {selActive && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applyFont(activeStyle.fontFamily, true)}
                          className="w-full rounded border border-neutral-200 dark:border-white/10 py-1 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]"
                        >
                          Apply font to all text
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onTriggerFontUpload}
                        className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-neutral-300 dark:border-white/15 py-1.5 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 hover:border-[#d9a45b] hover:text-[#9a6b2b] dark:hover:text-[#e5b874] transition-colors"
                      >
                        <Upload className="h-3 w-3" />
                        <span>Import custom font (.ttf, .otf, .woff2)</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                          Size (px)
                        </span>
                        <input
                          type="number"
                          min={8}
                          max={140}
                          value={selectedLayer.fontSize ?? 24}
                          onChange={(e) =>
                            onUpdateLayer(selectedLayer.id, { fontSize: Number(e.target.value) })
                          }
                          className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2 py-1 font-mono text-xs tabular-nums focus:border-[#d9a45b] focus:outline-none"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                          Line height
                        </span>
                        <input
                          type="number"
                          min={0.8}
                          max={3}
                          step={0.05}
                          value={selectedLayer.lineHeight ?? 1.25}
                          onChange={(e) =>
                            onUpdateLayer(selectedLayer.id, { lineHeight: Number(e.target.value) })
                          }
                          className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2 py-1 font-mono text-xs tabular-nums focus:border-[#d9a45b] focus:outline-none"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      <button
                        type="button"
                        aria-label={selActive ? 'Bold selection' : 'Bold'}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleStyle('bold')}
                        className={`flex h-7 items-center justify-center rounded border ${
                          activeStyle.bold
                            ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                            : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
                        }`}
                      >
                        <Bold className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={selActive ? 'Italic selection' : 'Italic'}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleStyle('italic')}
                        className={`flex h-7 items-center justify-center rounded border ${
                          activeStyle.italic
                            ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                            : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
                        }`}
                      >
                        <Italic className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={selActive ? 'Underline selection' : 'Underline'}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleStyle('underline')}
                        className={`flex h-7 items-center justify-center rounded border ${
                          activeStyle.underline
                            ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                            : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
                        }`}
                      >
                        <Underline className="h-3.5 w-3.5" />
                      </button>
                      {(
                        [
                          { a: 'left', icon: AlignLeft },
                          { a: 'center', icon: AlignCenter },
                          { a: 'right', icon: AlignRight },
                        ] as const
                      ).map(({ a, icon: Icon }) => (
                        <button
                          key={a}
                          type="button"
                          aria-label={`Align text ${a}`}
                          onClick={() => onUpdateLayer(selectedLayer.id, { align: a })}
                          className={`flex h-7 items-center justify-center rounded border ${
                            (selectedLayer.align || 'left') === a
                              ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                              : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </div>

                    {/* Modular Text Effect Sections — tap any pill to activate */}
                    <div className="border-t border-neutral-200/70 dark:border-white/[0.06] pt-2.5 space-y-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                        Text effects (tap to open)
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {([
                          { id: 'spacing', label: 'Spacing' },
                          { id: 'label', label: 'Label' },
                          { id: 'shadow', label: 'Shadow' },
                          { id: 'outline', label: 'Outline' },
                          { id: 'border', label: 'Border' },
                        ] as const).map((tab) => {
                          const active = textEffectTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              data-inspector-effect-tab={tab.id}
                              aria-pressed={active}
                              onClick={() => setTextEffectTab((cur) => (cur === tab.id ? 'none' : tab.id))}
                              className={`h-7 rounded-md border px-2 text-[10.5px] font-medium transition-colors ${
                                active
                                  ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#FFFC00]'
                                  : 'border-neutral-200 dark:border-white/12 bg-neutral-50/70 dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]/60'
                              }`}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>

                      {textEffectTab === 'spacing' && (
                        <div className="sf-card rounded-lg border border-neutral-200/80 dark:border-white/10 bg-neutral-50/50 dark:bg-white/[0.02] p-2.5 space-y-2">
                          <PrecisionHoldSlider
                            label="Word spacing"
                            ariaLabel="Word spacing"
                            min={-4}
                            max={28}
                            unit="px"
                            value={selectedLayer.wordSpacing ?? 0}
                            onChange={(val) => onUpdateLayer(selectedLayer.id, { wordSpacing: val })}
                          />
                        </div>
                      )}

                      {textEffectTab === 'label' && (
                        <div className="sf-card rounded-lg border border-neutral-200/80 dark:border-white/10 bg-neutral-50/50 dark:bg-white/[0.02] p-2.5 space-y-2.5">
                          <label className="block space-y-1">
                            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">Label design</span>
                            <select
                              value={selectedLayer.textBadgeStyle || 'none'}
                              onChange={(e) => {
                                const styleVal = e.target.value as Layer['textBadgeStyle'];
                                onUpdateLayer(
                                  selectedLayer.id,
                                  styleVal === 'none'
                                    ? { textBadgeStyle: 'none', textBg: undefined }
                                    : {
                                        textBadgeStyle: styleVal,
                                        textBg: selectedLayer.textBg || '#FFFC00',
                                      },
                                  true,
                                );
                              }}
                              className="sf-input w-full rounded-md border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#0f1219] px-2 py-1.5 text-[11px]"
                            >
                              <option value="none">None</option>
                              <option value="pill">Pill</option>
                              <option value="ribbon">Ribbon</option>
                              <option value="callout">Callout</option>
                              <option value="banner">Banner</option>
                            </select>
                          </label>
                          <button
                            type="button"
                            onClick={() => setEffectWheelTarget('textBg')}
                            className="flex w-full items-center justify-between gap-2 rounded-md border border-neutral-200 dark:border-white/12 px-2.5 py-1.5 text-[11px] hover:border-[#d9a45b]"
                          >
                            <span>Badge bg color</span>
                            <span className="h-5 w-7 rounded border border-neutral-300 dark:border-white/25 p-0.5">
                              <span
                                style={{ backgroundColor: selectedLayer.textBg || '#FFFC00' }}
                                className="block h-full w-full rounded-[2px]"
                              />
                            </span>
                          </button>
                          {(selectedLayer.textBadgeStyle || 'none') !== 'none' && (
                            <div className="space-y-2 border-t border-neutral-200/70 dark:border-white/[0.08] pt-2">
                              <PrecisionHoldSlider
                                label="Label Left / Right"
                                ariaLabel="Label horizontal position"
                                min={-60}
                                max={60}
                                unit="%"
                                value={selectedLayer.textBgOffsetX ?? 0}
                                onChange={(val) => onUpdateLayer(selectedLayer.id, { textBgOffsetX: val })}
                              />
                              <PrecisionHoldSlider
                                label="Label Up / Down"
                                ariaLabel="Label vertical position"
                                min={-60}
                                max={60}
                                unit="%"
                                value={selectedLayer.textBgOffsetY ?? 0}
                                onChange={(val) => onUpdateLayer(selectedLayer.id, { textBgOffsetY: val })}
                              />
                              <PrecisionHoldSlider
                                label="Label Width Pad"
                                ariaLabel="Label horizontal padding"
                                min={0}
                                max={48}
                                unit="px"
                                value={selectedLayer.textBgPadX ?? 0}
                                onChange={(val) => onUpdateLayer(selectedLayer.id, { textBgPadX: val })}
                              />
                              <PrecisionHoldSlider
                                label="Label Height Pad"
                                ariaLabel="Label vertical padding"
                                min={0}
                                max={36}
                                unit="px"
                                value={selectedLayer.textBgPadY ?? 0}
                                onChange={(val) => onUpdateLayer(selectedLayer.id, { textBgPadY: val })}
                              />
                              <PrecisionHoldSlider
                                label="Label Corner Radius"
                                ariaLabel="Label corner radius"
                                min={0}
                                max={80}
                                unit="px"
                                value={selectedLayer.textBgRadius ?? (selectedLayer.textBadgeStyle === 'pill' ? 80 : selectedLayer.textBadgeStyle === 'callout' ? 14 : 4)}
                                onChange={(val) => onUpdateLayer(selectedLayer.id, { textBgRadius: val })}
                              />
                              {(selectedLayer.textBgOffsetX || selectedLayer.textBgOffsetY || selectedLayer.textBgPadX || selectedLayer.textBgPadY || selectedLayer.textBgRadius !== undefined) ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateLayer(
                                      selectedLayer.id,
                                      {
                                        textBgOffsetX: 0,
                                        textBgOffsetY: 0,
                                        textBgPadX: 0,
                                        textBgPadY: 0,
                                        textBgRadius: undefined,
                                      },
                                      true,
                                    )
                                  }
                                  className="w-full rounded-md border border-neutral-200 dark:border-white/15 py-1 text-[10.5px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]"
                                >
                                  Reset label position
                                </button>
                              ) : null}
                            </div>
                          )}
                        </div>
                      )}

                      {textEffectTab === 'shadow' && (
                        <div className="sf-card rounded-lg border border-neutral-200/80 dark:border-white/10 bg-neutral-50/50 dark:bg-white/[0.02] p-2.5 space-y-2">
                          <label className="block space-y-1">
                            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">Shadow mode</span>
                            <select
                              value={selectedLayer.textShadowMode || (selectedLayer.shadow ? 'soft' : 'none')}
                              onChange={(e) => {
                                const mode = e.target.value as Layer['textShadowMode'];
                                onUpdateLayer(selectedLayer.id, {
                                  textShadowMode: mode,
                                  shadow: mode !== 'none',
                                }, true);
                              }}
                              className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#0f1219] px-2 py-1.5 text-[11px]"
                            >
                              <option value="none">None</option>
                              <option value="soft">Soft</option>
                              <option value="hard">Hard</option>
                              <option value="glow">Neon Glow</option>
                            </select>
                          </label>
                          <button
                            type="button"
                            onClick={() => setEffectWheelTarget('textShadowColor')}
                            className="flex w-full items-center justify-between gap-2 rounded-md border border-neutral-200 dark:border-white/12 px-2.5 py-1.5 text-[11px] hover:border-[#d9a45b]"
                          >
                            <span>Shadow hue</span>
                            <span className="h-5 w-7 rounded border border-neutral-300 dark:border-white/25 p-0.5">
                              <span
                                style={{ backgroundColor: selectedLayer.textShadowColor || '#000000' }}
                                className="block h-full w-full rounded-[2px]"
                              />
                            </span>
                          </button>
                        </div>
                      )}

                      {textEffectTab === 'outline' && (
                        <div className="sf-card rounded-lg border border-neutral-200/80 dark:border-white/10 bg-neutral-50/50 dark:bg-white/[0.02] p-2.5 space-y-2">
                          <button
                            type="button"
                            onClick={() => setEffectWheelTarget('textStroke')}
                            className="flex w-full items-center justify-between gap-2 rounded-md border border-neutral-200 dark:border-white/12 px-2.5 py-1.5 text-[11px] hover:border-[#d9a45b]"
                          >
                            <span>Outline color</span>
                            <span className="h-5 w-7 rounded border border-neutral-300 dark:border-white/25 p-0.5">
                              <span
                                style={{ backgroundColor: selectedLayer.textStroke || '#111318' }}
                                className="block h-full w-full rounded-[2px]"
                              />
                            </span>
                          </button>
                          <PrecisionHoldSlider
                            label="Outline size"
                            ariaLabel="Text outline size"
                            min={0}
                            max={8}
                            unit="px"
                            value={selectedLayer.textStrokeWidth ?? 0}
                            onChange={(val) => onUpdateLayer(selectedLayer.id, { textStrokeWidth: val })}
                          />
                        </div>
                      )}

                      {textEffectTab === 'border' && (
                        <div className="sf-card rounded-lg border border-neutral-200/80 dark:border-white/10 bg-neutral-50/50 dark:bg-white/[0.02] p-2.5 space-y-2">
                          <button
                            type="button"
                            onClick={() => setEffectWheelTarget('textBorder')}
                            className="flex w-full items-center justify-between gap-2 rounded-md border border-neutral-200 dark:border-white/12 px-2.5 py-1.5 text-[11px] hover:border-[#d9a45b]"
                          >
                            <span>Border color</span>
                            <span className="h-5 w-7 rounded border border-neutral-300 dark:border-white/25 p-0.5">
                              <span
                                style={{ backgroundColor: selectedLayer.textBorder || '#111318' }}
                                className="block h-full w-full rounded-[2px]"
                              />
                            </span>
                          </button>
                          <PrecisionHoldSlider
                            label="Border width"
                            ariaLabel="Text border width"
                            min={0}
                            max={10}
                            unit="px"
                            value={selectedLayer.textBorderWidth ?? 0}
                            onChange={(val) => onUpdateLayer(selectedLayer.id, { textBorderWidth: val })}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Image Controls */}
              {selectedLayer.type === 'image' && (
                <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3.5 space-y-2.5">
                  <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                    Image &amp; accessibility
                  </h3>
                  <button
                    type="button"
                    onClick={onReplaceImage}
                    className="w-full rounded-md border border-neutral-200 dark:border-white/10 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b]"
                  >
                    Replace image file
                  </button>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                      Image fit
                    </span>
                    <select
                      value={selectedLayer.fit || 'cover'}
                      onChange={(e) =>
                        onUpdateLayer(selectedLayer.id, {
                          fit: e.target.value as 'cover' | 'contain' | 'fill',
                        })
                      }
                      className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                    >
                      <option value="cover">Cover (fill frame)</option>
                      <option value="contain">Contain (show all)</option>
                      <option value="fill">Stretch</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                      Alt text description
                    </span>
                    <textarea
                      rows={2}
                      disabled={Boolean(selectedLayer.decorative)}
                      placeholder="Describe this image for screen readers..."
                      value={selectedLayer.alt || ''}
                      onChange={(e) => onUpdateLayer(selectedLayer.id, { alt: e.target.value })}
                      className="w-full resize-none rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2 py-1.5 text-xs disabled:opacity-45 focus:border-[#d9a45b] focus:outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedLayer.decorative)}
                      onChange={(e) =>
                        onUpdateLayer(selectedLayer.id, { decorative: e.target.checked })
                      }
                      className="rounded border-neutral-300 accent-[#d9a45b]"
                    />
                    <span>Mark as decorative</span>
                  </label>
                </div>
              )}

              {/* Appearance */}
              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3.5 space-y-3">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Appearance
                </h3>

                {selectedLayer.type !== 'image' && selectedLayer.type !== 'text' && (
                  <>
                    <ColorControl
                      label={selectedLayer.type === 'drawing' ? 'Brush color' : 'Fill color'}
                      value={selectedLayer.fill || '#d9a45b'}
                      allowNone={selectedLayer.type !== 'drawing'}
                      eyedropperActive={eyedropperTarget === 'layer-fill'}
                      onToggleEyedropper={
                        onToggleEyedropper
                          ? () => {
                              onToggleEyedropper('layer-fill');
                              onCloseMobile();
                            }
                          : undefined
                      }
                      onChange={(c) => onUpdateLayer(selectedLayer.id, { fill: c }, true)}
                    />

                    <ColorControl
                      label={selectedLayer.type === 'drawing' ? 'Outline color' : 'Stroke color'}
                      value={selectedLayer.stroke || 'none'}
                      allowNone
                      eyedropperActive={eyedropperTarget === 'layer-stroke'}
                      onToggleEyedropper={
                        onToggleEyedropper
                          ? () => {
                              onToggleEyedropper('layer-stroke');
                              onCloseMobile();
                            }
                          : undefined
                      }
                      onChange={(c) =>
                        onUpdateLayer(
                          selectedLayer.id,
                          {
                            stroke: c,
                            strokeWidth:
                              c !== 'none' && !(selectedLayer.strokeWidth && selectedLayer.strokeWidth > 0)
                                ? 2
                                : selectedLayer.strokeWidth,
                          },
                          true,
                        )
                      }
                    />

                    <PrecisionHoldSlider
                      label={selectedLayer.type === 'drawing' ? 'Brush size' : 'Stroke width'}
                      ariaLabel={selectedLayer.type === 'drawing' ? 'Brush size' : 'Stroke width'}
                      min={selectedLayer.type === 'drawing' ? 1 : 0}
                      max={20}
                      unit="px"
                      value={selectedLayer.strokeWidth ?? (selectedLayer.type === 'drawing' ? 3 : 0)}
                      onChange={(val) => onUpdateLayer(selectedLayer.id, { strokeWidth: val })}
                    />
                  </>
                )}

                {selectedLayer.type === 'drawing' && (
                  <div className="space-y-2.5">
                    {onActivateDrawingTool && (
                      <div className="space-y-1.5" data-inspector-freehand-tools="">
                        <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                          Freehand tools
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            data-inspector-draw-btn=""
                            onClick={() => {
                              onActivateDrawingTool('draw');
                              onCloseMobile();
                            }}
                            className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                              drawMode && !brush?.eraser && !brush?.knife
                                ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#FFFC00]'
                                : 'border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]'
                            }`}
                          >
                            <PenTool className="h-3.5 w-3.5" />
                            <span>Draw</span>
                          </button>
                          <button
                            type="button"
                            data-inspector-erase-btn=""
                            onClick={() => {
                              onActivateDrawingTool('erase');
                              onCloseMobile();
                            }}
                            className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                              drawMode && brush?.eraser && !brush?.knife
                                ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#FFFC00]'
                                : 'border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]'
                            }`}
                          >
                            <Eraser className="h-3.5 w-3.5" />
                            <span>Erase</span>
                          </button>
                          <button
                            type="button"
                            data-inspector-knife-btn=""
                            onClick={() => {
                              onActivateDrawingTool('knife');
                              onCloseMobile();
                            }}
                            className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                              drawMode && brush?.knife
                                ? 'border-red-400 bg-red-500/20 text-red-600 dark:text-red-300'
                                : 'border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-200 hover:border-red-400'
                            }`}
                          >
                            <Scissors className="h-3.5 w-3.5" />
                            <span>Knife</span>
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                        Brush style
                      </span>
                      <div className="grid grid-cols-4 gap-1">
                        {BRUSH_STYLE_OPTIONS.map((opt) => {
                          const active = (selectedLayer.brushStyle || 'ink') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              title={opt.desc}
                              onClick={() =>
                                onUpdateLayer(
                                  selectedLayer.id,
                                  { brushStyle: opt.id as BrushStyle },
                                  true,
                                )
                              }
                              className={`rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                                active
                                  ? 'border-[#d9a45b] bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
                                  : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {(selectedLayer.shape === 'cube' ||
                  selectedLayer.shape === 'sphere' ||
                  selectedLayer.shape === 'cylinder') && (
                  <div className="border-t border-neutral-200/70 dark:border-white/[0.06] pt-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                        3D Mesh Orbit
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { rotX: 26, rotY: -34, rotZ: 0, faceColors: {}, hiddenFaces: [], selectedFaces: [] },
                            true,
                          )
                        }
                        className="text-[10px] font-medium text-[#b58134] dark:text-[#FFFC00] hover:underline"
                      >
                        Reset mesh
                      </button>
                    </div>
                    <PrecisionHoldSlider
                      label="Rotate X"
                      ariaLabel="3D Rotate X"
                      min={-89}
                      max={89}
                      unit="°"
                      value={Math.round(selectedLayer.rotX ?? 26)}
                      onChange={(val) => onUpdateLayer(selectedLayer.id, { rotX: val })}
                    />
                    <PrecisionHoldSlider
                      label="Rotate Y"
                      ariaLabel="3D Rotate Y"
                      min={-180}
                      max={180}
                      unit="°"
                      value={Math.round(selectedLayer.rotY ?? -34)}
                      onChange={(val) => onUpdateLayer(selectedLayer.id, { rotY: val })}
                    />
                    <PrecisionHoldSlider
                      label="Rotate Z"
                      ariaLabel="3D Rotate Z"
                      min={-180}
                      max={180}
                      unit="°"
                      value={Math.round(selectedLayer.rotZ ?? 0)}
                      onChange={(val) => onUpdateLayer(selectedLayer.id, { rotZ: val })}
                    />
                    <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedLayer.showVertices)}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, { showVertices: e.target.checked }, true)
                        }
                        className="rounded border-neutral-300 accent-[#d9a45b]"
                      />
                      <span>Show edge vertices &amp; wireframe</span>
                    </label>
                  </div>
                )}

                <PrecisionHoldSlider
                  label="Opacity"
                  ariaLabel="Layer opacity"
                  min={5}
                  max={100}
                  unit="%"
                  value={Math.round((selectedLayer.opacity ?? 1) * 100)}
                  onChange={(pct) => onUpdateLayer(selectedLayer.id, { opacity: pct / 100 })}
                />

                <PrecisionHoldSlider
                  label="Blur"
                  ariaLabel="Layer blur"
                  min={0}
                  max={100}
                  unit="%"
                  value={Math.round(((selectedLayer.blur ?? 0) / 20) * 100)}
                  onChange={(pct) =>
                    onUpdateLayer(selectedLayer.id, { blur: Math.round((pct / 100) * 20 * 10) / 10 })
                  }
                />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-neutral-600 dark:text-neutral-300">
                    Blend mode
                  </span>
                  <select
                    value={selectedLayer.blend || 'normal'}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { blend: e.target.value as BlendMode })
                    }
                    className="rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2 py-1 text-xs capitalize focus:border-[#d9a45b] focus:outline-none"
                  >
                    {BLEND_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedLayer.shadow)}
                    onChange={(e) => onUpdateLayer(selectedLayer.id, { shadow: e.target.checked })}
                    className="rounded border-neutral-300 accent-[#d9a45b]"
                  />
                  <span>Soft drop shadow</span>
                </label>
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3.5">
                <button
                  type="button"
                  onClick={() => onDeleteLayer(selectedLayer.id)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-red-200 dark:border-red-500/30 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete layer</span>
                </button>
              </div>
            </>
          )}
        </div>
      </aside>

      {selectedLayer && effectWheelTarget && (
        <ProColorWheelModal
          open={true}
          label={
            effectWheelTarget === 'textBg'
              ? 'Badge Background'
              : effectWheelTarget === 'textShadowColor'
                ? 'Shadow Hue'
                : effectWheelTarget === 'textStroke'
                  ? 'Text Outline Color'
                  : 'Text Border Color'
          }
          value={
            effectWheelTarget === 'textBg'
              ? selectedLayer.textBg || '#FFFC00'
              : effectWheelTarget === 'textShadowColor'
                ? selectedLayer.textShadowColor || '#000000'
                : effectWheelTarget === 'textStroke'
                  ? selectedLayer.textStroke || '#111318'
                  : selectedLayer.textBorder || '#111318'
          }
          onApply={(hex) => {
            if (effectWheelTarget === 'textBg') {
              onUpdateLayer(
                selectedLayer.id,
                {
                  textBg: hex,
                  textBadgeStyle:
                    selectedLayer.textBadgeStyle && selectedLayer.textBadgeStyle !== 'none'
                      ? selectedLayer.textBadgeStyle
                      : 'pill',
                },
                true,
              );
            } else if (effectWheelTarget === 'textShadowColor') {
              onUpdateLayer(selectedLayer.id, { textShadowColor: hex }, true);
            } else if (effectWheelTarget === 'textStroke') {
              onUpdateLayer(
                selectedLayer.id,
                {
                  textStroke: hex,
                  textStrokeWidth: Math.max(0.8, selectedLayer.textStrokeWidth ?? 1.2),
                },
                true,
              );
            } else if (effectWheelTarget === 'textBorder') {
              onUpdateLayer(
                selectedLayer.id,
                {
                  textBorder: hex,
                  textBorderWidth: Math.max(1, selectedLayer.textBorderWidth ?? 2),
                },
                true,
              );
            }
          }}
          onRequestCanvasEyedropper={
            onToggleEyedropper
              ? () => {
                  onToggleEyedropper('text');
                  onCloseMobile();
                }
              : undefined
          }
          onClose={() => setEffectWheelTarget(null)}
        />
      )}
    </>
  );
});
