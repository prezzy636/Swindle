import { useEffect, useState } from 'react';
import { FolderOpen, FolderPlus, HardDrive, X } from 'lucide-react';
import {
  createAndBindRealBookFile,
  createDeviceFolder,
  hasBrowserDirectoryPicker,
  listDeviceSubfolders,
  listSavedBookFiles,
  openCapacitorBookFile,
  resolveProjectFileName,
  sanitizeFileSlug,
  type DeviceRootLocation,
} from '../core/deviceFiles';
import type { BookDocument } from '../core/model';
import { isNativePlatform } from '../core/nativeBridge';

interface DeviceFileDialogProps {
  open: boolean;
  mode: 'create-blank' | 'link-existing';
  book: BookDocument;
  onClose: () => void;
  onCreatedOrLinked: (nextBook: BookDocument, locationLabel: string) => void;
  onOpenedSavedProject?: (openedBook: BookDocument, locationLabel: string) => void;
  onSkipCreateBlank?: (title: string) => void;
}

export function DeviceFileDialog({
  open,
  mode,
  book,
  onClose,
  onCreatedOrLinked,
  onOpenedSavedProject,
  onSkipCreateBlank,
}: DeviceFileDialogProps) {
  const native = isNativePlatform();
  const hasPicker = hasBrowserDirectoryPicker();

  const [title, setTitle] = useState(
    mode === 'create-blank' ? 'Untitled Storybook' : book.title || 'Untitled Storybook',
  );
  const [fileName, setFileName] = useState(
    resolveProjectFileName(mode === 'create-blank' ? 'Untitled Storybook' : book.title),
  );
  const [rootLoc, setRootLoc] = useState<DeviceRootLocation>(book.linkedDirectory || 'documents');
  const [folderPath, setFolderPath] = useState(
    book.linkedFolderLabel || `Swindle/${sanitizeFileSlug(mode === 'create-blank' ? 'Untitled Storybook' : book.title)}`,
  );
  const [subfolders, setSubfolders] = useState<string[]>(['Swindle']);
  const [savedFiles, setSavedFiles] = useState<string[]>([]);
  const [newFolderDraft, setNewFolderDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const baseTitle =
      mode === 'create-blank' ? 'Untitled Storybook' : book.title || 'Untitled Storybook';
    setTitle(baseTitle);
    setFileName(resolveProjectFileName(baseTitle));
    const initialDir = book.linkedDirectory || 'documents';
    setRootLoc(initialDir);
    const initialFolder =
      book.linkedFolderLabel || `Swindle/${sanitizeFileSlug(baseTitle)}`;
    setFolderPath(initialFolder);
    setError(null);
    if (native) {
      void listDeviceSubfolders(initialDir).then(setSubfolders);
    }
    void listSavedBookFiles(initialFolder, initialDir).then(setSavedFiles);
  }, [open, mode, book.title, book.linkedFolderLabel, book.linkedDirectory, native]);

  useEffect(() => {
    if (!open) return;
    void listSavedBookFiles(folderPath, rootLoc).then(setSavedFiles);
  }, [open, folderPath, rootLoc]);

  if (!open) return null;

  const handleCreateFolder = async () => {
    const clean = newFolderDraft.trim();
    if (!clean) return;
    setError(null);
    try {
      const res = await createDeviceFolder(clean, rootLoc);
      setFolderPath(res.path);
      if (!subfolders.includes(res.path)) {
        setSubfolders((prev) => [...prev, res.path].sort((a, b) => a.localeCompare(b)));
      }
      setNewFolderDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create folder.');
    }
  };

  const handleConfirm = async (useBrowserFolderPicker = false) => {
    setBusy(true);
    setError(null);
    try {
      const nextTitle = title.trim() || 'Untitled Storybook';
      const updatedBook: BookDocument = {
        ...book,
        title: nextTitle,
        updatedAt: Date.now(),
      };
      const res = await createAndBindRealBookFile(updatedBook, {
        fileName: resolveProjectFileName(nextTitle),
        folderPath,
        directory: rootLoc,
        useBrowserFolderPicker,
      });
      updatedBook.linkedFileName = res.target.fileName;
      updatedBook.linkedFolderLabel = res.target.folderPath;
      updatedBook.linkedDirectory = res.target.directory || rootLoc;
      onCreatedOrLinked(updatedBook, res.locationLabel);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create book file on device.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSaved = async (savedName: string) => {
    if (!onOpenedSavedProject) return;
    setBusy(true);
    setError(null);
    try {
      const opened = await openCapacitorBookFile(savedName, folderPath, rootLoc);
      onOpenedSavedProject(opened, `${folderPath}/${savedName}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not open ${savedName}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create-blank' ? 'Create blank book file' : 'Project folder and backup file'}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="sf-panel flex max-h-[90dvh] w-full max-w-md flex-col rounded-xl border border-neutral-200 dark:border-white/12 bg-white dark:bg-[#171b25] shadow-2xl overflow-hidden">
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-200/80 dark:border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <HardDrive className="h-4 w-4 text-[#d9a45b] shrink-0" />
            <h2
              className="truncate text-base font-semibold text-neutral-900 dark:text-[#f2f0ec]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {mode === 'create-blank' ? 'New Project Folder & File' : 'Project Folder & Save File'}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close file dialog"
            className="flex h-7 w-7 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          <p className="rounded-lg border border-[#d9a45b]/30 bg-[#d9a45b]/10 px-3 py-2 text-[11px] leading-relaxed text-neutral-700 dark:text-neutral-200">
            Your project file and every exported book (PDF, EPUB, images, text) will be saved inside this folder.
          </p>

          {error && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              {error}
            </div>
          )}

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
              Project title
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                const next = e.target.value;
                setTitle(next);
                setFileName(resolveProjectFileName(next));
              }}
              className="w-full rounded-md border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-white/[0.04] px-3 py-2 text-xs focus:border-[#d9a45b] focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
              Synced project file name (.storyforge.sfz)
            </span>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              className="w-full rounded-md border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-white/[0.04] px-3 py-2 font-mono text-xs focus:border-[#d9a45b] focus:outline-none"
            />
          </label>

          {native && (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
                Android storage area
              </span>
              <select
                value={rootLoc}
                onChange={(e) => {
                  const next = e.target.value as DeviceRootLocation;
                  setRootLoc(next);
                  void listDeviceSubfolders(next).then(setSubfolders);
                }}
                className="w-full rounded-md border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-white/[0.04] px-3 py-2 text-xs focus:border-[#d9a45b] focus:outline-none"
              >
                <option value="documents">Documents (recommended)</option>
                <option value="external">Shared Device Storage</option>
                <option value="data">Private App Storage</option>
              </select>
            </label>
          )}

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
              Project folder path
            </span>
            <input
              type="text"
              value={folderPath}
              onChange={(e) => setFolderPath(e.target.value)}
              placeholder="Swindle/MyNovel"
              className="w-full rounded-md border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-white/[0.04] px-3 py-2 font-mono text-xs focus:border-[#d9a45b] focus:outline-none"
            />
            {subfolders.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {subfolders.slice(0, 6).map((sf) => (
                  <button
                    key={sf}
                    type="button"
                    onClick={() => setFolderPath(sf)}
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      folderPath === sf
                        ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                        : 'border-neutral-200 dark:border-white/12 text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]'
                    }`}
                  >
                    {sf}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newFolderDraft}
              onChange={(e) => setNewFolderDraft(e.target.value)}
              placeholder="Create new folder (e.g. Swindle/Vol1)"
              className="min-w-0 flex-1 rounded-md border border-neutral-200 dark:border-white/12 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCreateFolder()}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-neutral-200 dark:border-white/15 px-2.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
            >
              <FolderPlus className="h-3.5 w-3.5 text-[#d9a45b]" />
              <span>New folder</span>
            </button>
          </div>

          {savedFiles.length > 0 && onOpenedSavedProject && (
            <div className="space-y-1.5 rounded-lg border border-neutral-200 dark:border-white/10 p-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                <FolderOpen className="h-3.5 w-3.5 text-[#d9a45b]" />
                <span>Saved projects in this folder</span>
              </div>
              <div className="max-h-28 space-y-1 overflow-y-auto">
                {savedFiles.map((sf) => (
                  <button
                    key={sf}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleOpenSaved(sf)}
                    className="flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-[11px] text-neutral-700 dark:text-neutral-200 hover:bg-[#d9a45b]/15 hover:text-[#9a6b2b] dark:hover:text-[#e5b874]"
                  >
                    <span className="truncate">{sf}</span>
                    <span className="shrink-0 text-[10px] font-sans font-semibold text-[#d9a45b]">
                      Open
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2 pt-2">
            {hasPicker && !native && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirm(true)}
                className="w-full rounded-lg bg-[#d9a45b] px-4 py-2.5 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] disabled:opacity-50 transition-colors"
              >
                {busy ? 'Linking folder & saving…' : 'Choose device folder & save project'}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirm(false)}
              className={`w-full rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                hasPicker && !native
                  ? 'border border-neutral-200 dark:border-white/15 text-neutral-800 dark:text-neutral-100 hover:border-[#d9a45b]'
                  : 'bg-[#d9a45b] text-[#111318] hover:bg-[#e5b46e]'
              }`}
            >
              {busy
                ? 'Creating project file…'
                : native
                  ? `Set folder & save "${fileName}"`
                  : 'Save folder link & download .sfz'}
            </button>
            {mode === 'create-blank' && onSkipCreateBlank && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onSkipCreateBlank(title.trim() || 'Untitled Storybook');
                  onClose();
                }}
                className="w-full rounded-lg py-1.5 text-center text-[11px] font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white"
              >
                Open in Studio without creating a disk file yet
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
