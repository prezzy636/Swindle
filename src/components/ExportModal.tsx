import { useState } from 'react';
import { BookOpen, FileJson, ImageDown, Printer, Upload, X } from 'lucide-react';
import { downloadProjectJson, exportBookAsEpub, exportPageAsPng } from '../core/export';
import type { BookDocument } from '../core/model';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  book: BookDocument;
  pageIndex: number;
  onPrint: () => void;
  onTriggerImport: () => void;
  onNotify: (msg: string) => void;
}

export function ExportModal({
  open,
  onClose,
  book,
  pageIndex,
  onPrint,
  onTriggerImport,
  onNotify,
}: ExportModalProps) {
  const [busy, setBusy] = useState<'epub' | 'png' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleEpub = async () => {
    setBusy('epub');
    setError(null);
    try {
      const res = await exportBookAsEpub(book);
      onNotify(`Exported ${res.filename} (${res.imageCount} embedded images).`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'EPUB export failed.');
    } finally {
      setBusy(null);
    }
  };

  const handlePng = async () => {
    setBusy('png');
    setError(null);
    try {
      const filename = await exportPageAsPng(book.pages[pageIndex], book, pageIndex + 1);
      onNotify(`Saved ${filename}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export and backup options"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#161922] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-neutral-200/80 dark:border-white/[0.08] px-5 py-4">
          <div>
            <h2
              className="text-lg font-semibold text-neutral-900 dark:text-[#f2f0ec]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Export &amp; project backup
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {book.title} · {book.pages.length} {book.pages.length === 1 ? 'page' : 'pages'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-2.5">
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleEpub}
            className="flex w-full items-center gap-3.5 rounded-lg border border-[#d9a45b]/50 bg-[#d9a45b]/10 p-3.5 text-left hover:bg-[#d9a45b]/18 disabled:opacity-50 transition-colors"
          >
            <BookOpen className="h-5 w-5 shrink-0 text-[#9a6b2b] dark:text-[#e5b874]" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-neutral-900 dark:text-[#f2f0ec]">
                {busy === 'epub' ? 'Building EPUB 3 package...' : 'Export Accessible EPUB 3'}
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400">
                Packages all pages, navigation, metadata, and alt text offline.
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handlePng}
            className="flex w-full items-center gap-3.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] p-3.5 text-left hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
          >
            <ImageDown className="h-5 w-5 shrink-0 text-neutral-600 dark:text-neutral-300" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                {busy === 'png'
                  ? 'Rendering PNG...'
                  : `Export Page ${pageIndex + 1} as PNG`}
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                High-resolution image snapshot of the active page.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onNotify('Opening print / PDF dialog…');
              onPrint();
            }}
            className="flex w-full items-center gap-3.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] p-3.5 text-left hover:border-[#d9a45b] transition-colors"
          >
            <Printer className="h-5 w-5 shrink-0 text-neutral-600 dark:text-neutral-300" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                Print / Save as PDF
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                Uses your browser print dialog with clean full-page margins.
              </div>
            </div>
          </button>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                downloadProjectJson(book);
                onNotify('Project backup downloaded.');
                onClose();
              }}
              className="flex items-center justify-center gap-2 rounded-lg border border-neutral-200 dark:border-white/10 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] transition-colors"
            >
              <FileJson className="h-4 w-4" />
              <span>Save JSON backup</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onTriggerImport();
              }}
              className="flex items-center justify-center gap-2 rounded-lg border border-neutral-200 dark:border-white/10 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] transition-colors"
            >
              <Upload className="h-4 w-4" />
              <span>Open JSON backup</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200/80 dark:border-white/[0.08] pt-3 mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            <a
              href="https://prezzy636.github.io/Swindle/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#9a6b2b] dark:hover:text-[#e5b874] underline-offset-2 hover:underline"
            >
              Open GitHub Pages ↗
            </a>
            <a
              href="https://github.com/prezzy636/Swindle"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#9a6b2b] dark:hover:text-[#e5b874] underline-offset-2 hover:underline"
            >
              View GitHub repository ↗
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
