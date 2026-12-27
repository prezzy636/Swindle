import { useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, ArrowRight, CheckCircle2, BookOpen } from 'lucide-react';
import { APP_GUIDE_STEPS, APP_VERSION, WHATS_NEW_SLIDES, type AppIconPreset } from '../core/branding';
import { SwindleForgeLogo } from './SwindleForgeLogo';

interface StartupModalsProps {
  mode: 'onboarding' | 'whats-new' | 'none';
  iconPresetId: AppIconPreset['id'];
  onDone: () => void;
}

/**
 * First-install App Guide vs Update "What's New" scrubbable Before/After carousel.
 * Onboarding runs ONLY on first install; updates show ONLY the What's New carousel.
 */
export function StartupModals({ mode, iconPresetId, onDone }: StartupModalsProps) {
  const [index, setIndex] = useState(0);

  if (mode === 'none') return null;

  if (mode === 'onboarding') {
    const step = APP_GUIDE_STEPS[Math.min(index, APP_GUIDE_STEPS.length - 1)];
    const isLast = index >= APP_GUIDE_STEPS.length - 1;
    return (
      <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm" data-onboarding-modal="">
        <div className="sf-panel w-full max-w-md rounded-2xl border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#151822] p-5 text-neutral-900 dark:text-[#f2f0ec] shadow-2xl">
          <div className="flex items-center gap-3 mb-4">
            <SwindleForgeLogo presetId={iconPresetId} size={40} />
            <div>
              <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#b58134] dark:text-[#FFFC00]">
                <BookOpen className="h-3 w-3" />
                App Guide · {index + 1} / {APP_GUIDE_STEPS.length}
              </div>
              <h2 className="font-display text-lg font-bold leading-snug">{step.title}</h2>
            </div>
          </div>

          <div className="sf-card rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] p-4 min-h-[112px]">
            <span className="inline-block rounded sf-accent-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#111318] mb-2">
              {step.badge}
            </span>
            <p className="text-[13px] leading-relaxed text-neutral-700 dark:text-neutral-200">{step.body}</p>
          </div>

          <div className="mt-4 flex items-center gap-1.5 justify-center">
            {APP_GUIDE_STEPS.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Guide step ${i + 1}`}
                onClick={() => setIndex(i)}
                className={`h-2 rounded-full transition-all ${
                  i === index ? 'w-7 sf-accent-bg' : 'w-2 bg-neutral-300 dark:bg-white/25 hover:bg-neutral-400 dark:hover:bg-white/40'
                }`}
              />
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onDone}
              className="text-[12px] font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            >
              Skip guide
            </button>
            <div className="flex items-center gap-2">
              {index > 0 && (
                <button
                  type="button"
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-neutral-300 dark:border-white/15 px-3 text-[12px] font-medium"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={() => (isLast ? onDone() : setIndex((i) => i + 1))}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#d9a45b] sf-accent-bg px-4 text-[12px] font-semibold text-[#111318]"
              >
                {isLast ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Start Creating
                  </>
                ) : (
                  <>
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // What's New carousel (shown strictly on version updates)
  const slide = WHATS_NEW_SLIDES[Math.min(index, WHATS_NEW_SLIDES.length - 1)];
  const isLast = index >= WHATS_NEW_SLIDES.length - 1;
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm" data-whats-new-modal="">
      <div className="sf-panel w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#151822] p-5 text-neutral-900 dark:text-[#f2f0ec] shadow-2xl">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <SwindleForgeLogo presetId={iconPresetId} size={34} />
            <div>
              <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#FE2C55] dark:text-[#FFFC00]">
                <Sparkles className="h-3 w-3" />
                What&apos;s New in v{APP_VERSION}
              </div>
              <h2 className="font-display text-lg font-bold leading-snug">{slide.title}</h2>
            </div>
          </div>
          <span className="sf-card shrink-0 whitespace-nowrap rounded-full bg-neutral-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
            {index + 1} / {WHATS_NEW_SLIDES.length}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch gap-2.5 mb-3">
          <div className="sf-card rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-rose-500 mb-1">Before</div>
            <p className="text-[12px] leading-snug">{slide.before}</p>
          </div>
          <div className="hidden sm:flex items-center justify-center text-neutral-400">
            <ArrowRight className="h-4 w-4" />
          </div>
          <div className="sf-card rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-500 mb-1">After</div>
            <p className="text-[12px] font-semibold leading-snug">{slide.after}</p>
          </div>
        </div>

        <p className="text-[12.5px] leading-relaxed text-neutral-600 dark:text-neutral-300 mb-4">
          {slide.description}
        </p>

        {/* Clickable dot slide indicators */}
        <div className="mb-4 flex items-center justify-center gap-2" role="tablist" aria-label="What's New slides">
          {WHATS_NEW_SLIDES.map((s, i) => (
            <button
              key={s.title}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Slide ${i + 1}: ${s.title}`}
              onClick={() => setIndex(i)}
              className={`h-2 rounded-full transition-all ${
                i === index
                  ? 'w-7 sf-accent-bg shadow-sm'
                  : 'w-2 bg-neutral-300 dark:bg-white/25 hover:bg-neutral-400 dark:hover:bg-white/45'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            disabled={index === 0}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-neutral-300 dark:border-white/15 px-3 text-[12px] font-medium disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <button
            type="button"
            onClick={() => (isLast ? onDone() : setIndex((i) => i + 1))}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#d9a45b] sf-accent-bg px-4 text-[12px] font-semibold text-[#111318]"
          >
            {isLast ? 'Continue to Studio' : 'Next slide'}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
