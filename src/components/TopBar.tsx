import { Download, Moon, Redo2, Sun, Undo2 } from 'lucide-react';

export type WorkspaceMode = 'studio' | 'templates' | 'preview';

interface TopBarProps {
  title: string;
  onTitleChange: (title: string) => void;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  dark: boolean;
  onToggleTheme: () => void;
  onOpenExport: () => void;
  savedLabel: string;
  compact?: boolean;
}

export function TopBar({
  title,
  onTitleChange,
  mode,
  onModeChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  dark,
  onToggleTheme,
  onOpenExport,
  savedLabel,
  compact = false,
}: TopBarProps) {
  return (
    <header
      className={`relative z-30 flex shrink-0 items-center justify-between gap-2 sm:gap-4 border-b border-neutral-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#14171f]/95 px-2.5 sm:px-5 backdrop-blur-sm transition-[height] ${
        compact ? 'h-10' : 'h-14'
      }`}
    >
      {/* Zone 1: Wordmark + Book title */}
      <div className="flex min-w-0 items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => onModeChange('studio')}
          className="text-[15px] sm:text-lg font-semibold tracking-tight text-neutral-900 dark:text-[#f2f0ec] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9a45b] rounded"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          StoryForge
        </button>
        <span className="hidden md:inline text-neutral-300 dark:text-white/15 select-none">/</span>
        <input
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          aria-label="Book title"
          title={savedLabel}
          className="hidden md:block min-w-0 max-w-[200px] lg:max-w-[240px] truncate rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-neutral-800 dark:text-neutral-100 hover:border-neutral-200 dark:hover:border-white/10 focus:border-[#d9a45b] focus:bg-neutral-50 dark:focus:bg-white/[0.04] focus:outline-none transition-colors"
        />
      </div>

      {/* Zone 2: Clean workspace navigation */}
      <nav aria-label="Workspace views" className="flex items-center gap-0.5 sm:gap-1 rounded-lg bg-neutral-100 dark:bg-white/[0.05] p-0.5 sm:p-1 shrink-0">
        {(
          [
            { id: 'studio', label: 'Studio' },
            { id: 'templates', label: 'Templates' },
            { id: 'preview', label: 'Preview' },
          ] as const
        ).map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onModeChange(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`rounded-md px-2 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9a45b] ${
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

      {/* Zone 3: Undo/Redo, Theme, Primary Export */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <div className="hidden lg:flex items-center gap-0.5 mr-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo (Ctrl+Z)"
            title="Undo (Ctrl+Z)"
            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.07] disabled:opacity-35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9a45b]"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo (Ctrl+Shift+Z)"
            title="Redo (Ctrl+Shift+Z)"
            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.07] disabled:opacity-35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9a45b]"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={dark ? 'Switch to light studio theme' : 'Switch to dark studio theme'}
          title={dark ? 'Light theme' : 'Dark theme'}
          className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.07] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9a45b]"
        >
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          aria-label="Export book"
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#d9a45b] px-2 sm:px-3.5 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9a45b] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#14171f]"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Export</span>
        </button>
      </div>
    </header>
  );
}
