import { useState } from 'react';
import { Check, Download, Moon, Pencil, Save, Sun, X } from 'lucide-react';
import type { AppIconPreset } from '../core/branding';
import { SwindleForgeLogo } from './SwindleForgeLogo';

export type WorkspaceMode = 'studio' | 'templates' | 'preview' | 'settings';

interface TopBarProps {
  title: string;
  onTitleChange: (title: string) => void;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  dark: boolean;
  onToggleTheme: () => void;
  onOpenExport: () => void;
  onSaveNow: () => void;
  onOpenProjectsDrawer?: () => void;
  iconPresetId?: AppIconPreset['id'];
  saveState: 'idle' | 'saving' | 'saved' | 'error';
  savedLabel: string;
  compact?: boolean;
}

export function TopBar({
  title,
  onTitleChange,
  mode,
  onModeChange,
  dark,
  onToggleTheme,
  onOpenExport,
  onSaveNow,
  onOpenProjectsDrawer,
  iconPresetId = 'spark-yellow',
  saveState,
  savedLabel,
  compact = false,
}: TopBarProps) {
  const [mobileRenameOpen, setMobileRenameOpen] = useState(false);

  return (
    <div className="relative z-30 shrink-0">
      <header
        className={`sf-panel flex items-center justify-between gap-1 sm:gap-2 lg:gap-4 overflow-hidden border-b border-neutral-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#14171f]/95 px-1.5 sm:px-3 lg:px-5 backdrop-blur-sm transition-[height] ${
          compact ? 'h-10' : 'h-12 sm:h-14'
        }`}
      >
        {/* Zone 1: SwindleForge logo + wordmark (opens Projects & Folders Drawer) + Book title */}
        <div className="flex min-w-0 items-center gap-1 sm:gap-2 lg:gap-2.5 shrink">
          <button
            type="button"
            data-brand-drawer-btn=""
            aria-label="Open SwindleForge Projects & Folders"
            onClick={() => (onOpenProjectsDrawer ? onOpenProjectsDrawer() : onModeChange('studio'))}
            title="Open Projects & Folders"
            className="inline-flex items-center gap-1.5 text-[12px] sm:text-base lg:text-[17px] font-bold tracking-tight text-neutral-900 dark:text-[#f2f0ec] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sf-accent)] rounded-md py-0.5 pr-1 hover:opacity-90"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <SwindleForgeLogo presetId={iconPresetId} size={compact ? 22 : 26} />
            <span className="hidden xs:inline sm:inline">SwindleForge</span>
          </button>
          <span className="hidden lg:inline text-neutral-300 dark:text-white/15 select-none">/</span>
          <input
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            aria-label="Book title"
            title={savedLabel}
            className="hidden md:block min-w-0 max-w-[120px] lg:max-w-[220px] truncate rounded-md border border-transparent bg-transparent px-1.5 lg:px-2 py-1 text-xs lg:text-sm font-medium text-neutral-800 dark:text-neutral-100 hover:border-neutral-200 dark:hover:border-white/10 focus:border-[var(--sf-accent)] focus:bg-neutral-50 dark:focus:bg-white/[0.04] focus:outline-none transition-colors"
          />
          <button
            type="button"
            onClick={() => setMobileRenameOpen((v) => !v)}
            aria-label="Rename book"
            title={`Rename "${title}"`}
            className={`md:hidden inline-flex h-7 w-6 items-center justify-center rounded-md shrink-0 transition-colors ${
              mobileRenameOpen
                ? 'bg-[#d9a45b]/20 text-[#9a6b2b] dark:text-[#e5b874]'
                : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.07]'
            }`}
          >
            <Pencil className="h-3 w-3" />
          </button>
        </div>

        {/* Zone 2: Clean workspace navigation */}
        <nav
          aria-label="Workspace views"
          className="flex items-center gap-0.5 sm:gap-1 rounded-lg bg-neutral-100 dark:bg-white/[0.05] p-0.5 sm:p-1 shrink-0"
        >
          {(
            [
              { id: 'studio', label: 'Studio' },
              { id: 'templates', label: 'Templates' },
              { id: 'preview', label: 'Preview' },
              { id: 'settings', label: 'Settings' },
            ] as const
          ).map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-workspace-tab={item.id}
                onClick={() => onModeChange(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`rounded-md px-1.5 sm:px-2.5 lg:px-3 py-1 sm:py-1.5 text-[10px] sm:text-xs font-medium tracking-tight sm:tracking-normal whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sf-accent)] ${
                  active
                    ? 'bg-white dark:bg-[#232734] text-neutral-900 dark:text-[#f2f0ec] shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Save, Theme, Primary Export */}
        <div className="flex items-center gap-0.5 sm:gap-1 lg:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onSaveNow}
            aria-label="Save book"
            title={savedLabel}
            className={`inline-flex h-7 w-7 sm:h-8 sm:w-auto items-center justify-center sm:gap-1 rounded-md border sm:px-2 lg:px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sf-accent)] ${
              saveState === 'error'
                ? 'border-red-500/60 bg-red-500/10 text-red-600 dark:text-red-300'
                : saveState === 'saved'
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-200 hover:border-[var(--sf-accent)]'
            }`}
          >
            {saveState === 'saved' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {saveState === 'saving'
                ? 'Saving…'
                : saveState === 'saved'
                  ? 'Saved'
                  : saveState === 'error'
                    ? 'Retry'
                    : 'Save'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={dark ? 'Switch to light studio theme' : 'Switch to dark studio theme'}
            title={dark ? 'Light theme' : 'Dark theme'}
            className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-md text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.07] shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sf-accent)]"
          >
            {dark ? <Sun className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Moon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Export book"
            className="sf-accent-bg inline-flex h-7 w-7 sm:h-8 sm:w-auto items-center justify-center sm:gap-1.5 rounded-md bg-[#d9a45b] sm:px-2.5 lg:px-3.5 text-xs font-semibold text-[#111318] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sf-accent)] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#14171f]"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        </div>
      </header>

      {/* Mobile inline book rename bar */}
      {mobileRenameOpen && (
        <div className="sf-panel md:hidden flex items-center gap-2 border-b border-[#d9a45b]/40 bg-white dark:bg-[#171b25] px-3 py-2 shadow-md">
          <label htmlFor="mobile-book-title" className="shrink-0 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
            Book title
          </label>
          <input
            id="mobile-book-title"
            type="text"
            autoFocus
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                setMobileRenameOpen(false);
              }
            }}
            aria-label="Mobile book title"
            placeholder="Untitled Storybook"
            className="min-w-0 flex-1 rounded-md border border-[#d9a45b]/60 bg-neutral-50 dark:bg-[#0f1219] px-2.5 py-1 text-sm font-medium text-neutral-900 dark:text-[#f2f0ec] focus:border-[#d9a45b] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setMobileRenameOpen(false)}
            aria-label="Done renaming book"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#d9a45b] text-[#111318]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
