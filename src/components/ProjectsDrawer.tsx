import { FolderOpen, FilePlus2, Trash2, X, HardDrive, FileText, Folder } from 'lucide-react';
import { SwindleForgeLogo } from './SwindleForgeLogo';
import type { AppIconPreset } from '../core/branding';
import type { CustomTemplate } from '../core/model';

export interface ProjectFolderSummary {
  folderLabel?: string;
  folderName?: string;
  activeFileName: string;
}

interface ProjectsDrawerProps {
  open: boolean;
  iconPresetId: AppIconPreset['id'];
  bookTitle: string;
  pageCount: number;
  binding: ProjectFolderSummary | null;
  customTemplates: CustomTemplate[];
  onClose: () => void;
  onNewBlank: () => void;
  onOpenProjectFile: () => void;
  onOpenFolderBrowser: () => void;
  onLoadTemplate: (tpl: CustomTemplate) => void;
  onDeleteTemplate: (id: string) => void;
  onClearCache: () => void;
}

export function ProjectsDrawer({
  open,
  iconPresetId,
  bookTitle,
  pageCount,
  binding,
  customTemplates,
  onClose,
  onNewBlank,
  onOpenProjectFile,
  onOpenFolderBrowser,
  onLoadTemplate,
  onDeleteTemplate,
  onClearCache,
}: ProjectsDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex" data-projects-drawer="">
      <button
        type="button"
        aria-label="Close projects drawer"
        onClick={onClose}
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
      />
      <aside className="sf-panel relative z-10 flex h-full w-[86vw] max-w-[330px] flex-col border-r border-neutral-200 dark:border-white/10 bg-[#ffffff] dark:bg-[#13161f] text-neutral-900 dark:text-[#f2f0ec] shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <SwindleForgeLogo presetId={iconPresetId} size={30} />
            <div>
              <div className="font-display text-[15px] font-bold leading-tight">SwindleForge</div>
              <div className="text-[10px] text-neutral-500 dark:text-neutral-400">Projects &amp; Device Folders</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 dark:border-white/10 hover:bg-neutral-100 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onNewBlank();
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-[#d9a45b] sf-accent-bg px-3 py-2.5 text-[12px] font-semibold text-[#111318] hover:opacity-90"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              New Blank
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProjectFile();
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-neutral-300 dark:border-white/15 px-3 py-2.5 text-[12px] font-medium hover:bg-neutral-100 dark:hover:bg-white/10"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Open .sfz
            </button>
          </div>

          <section className="rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              <FileText className="h-3.5 w-3.5" />
              Active Project
            </div>
            <div className="text-[13px] font-semibold truncate">{bookTitle || 'Untitled Storybook'}</div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
              {pageCount} page{pageCount === 1 ? '' : 's'} · Auto-saved locally
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                <Folder className="h-3.5 w-3.5" />
                Linked Device Folder
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFolderBrowser();
                }}
                className="text-[11px] font-medium text-[#b58134] dark:text-[#FFFC00] hover:underline"
              >
                Browse
              </button>
            </div>
            <div className="rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] p-3 text-[11.5px]">
              {binding ? (
                <>
                  <div className="font-semibold truncate">{binding.folderLabel || binding.folderName}</div>
                  <div className="text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                    File: {binding.activeFileName}
                  </div>
                </>
              ) : (
                <div className="text-neutral-500 dark:text-neutral-400">
                  No folder linked yet. Tap <strong>New Blank</strong> or <strong>Browse</strong> to save exports directly to device storage.
                </div>
              )}
            </div>
          </section>

          <section className="space-y-2">
            <div className="px-0.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Saved Projects &amp; Templates ({customTemplates.length})
            </div>
            {customTemplates.length === 0 ? (
              <div className="rounded-xl border border-dashed border-neutral-300 dark:border-white/15 p-3 text-[11px] text-neutral-500 dark:text-neutral-400">
                No saved snapshots yet. Save as template from the Book tab to keep quick copies here.
              </div>
            ) : (
              <div className="space-y-1.5">
                {customTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 dark:border-white/10 px-2.5 py-2 hover:bg-neutral-50 dark:hover:bg-white/5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onLoadTemplate(tpl);
                        onClose();
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-[12px] font-medium">{tpl.name}</div>
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                        {tpl.book.pages.length} pages · {tpl.category}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTemplate(tpl.id)}
                      aria-label={`Delete ${tpl.name}`}
                      className="rounded p-1 text-neutral-400 hover:bg-rose-500/15 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                <HardDrive className="h-3.5 w-3.5" />
                Cache Files
              </div>
              <button
                type="button"
                onClick={onClearCache}
                className="text-[11px] font-medium text-rose-500 hover:underline"
              >
                Clear cache
              </button>
            </div>
            <p className="mt-1 text-[10.5px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
              Clearing temporary browser cache never deletes your saved books or device folder files.
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
