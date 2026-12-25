import { useState } from 'react';
import { BookOpen, FileJson, FileText, ImageDown, Printer, Upload, X } from 'lucide-react';
import {
  downloadProjectJson,
  exportBookAsEpub,
  exportBookAsPdf,
  exportPageAsPng,
} from '../core/export';
import type { BookDocument } from '../core/model';
import { isNativePlatform, type NativeSaveResult } from '../core/nativeBridge';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  book: BookDocument;
  pageIndex: number;
  onPrint: () => void;
  onTriggerImport: () => void;
  onNotify: (msg: string) => void;
}

function describeSave(filename: string, save: NativeSaveResult): string {
  if (save.mode === 'share') {
    return save.location
      ? `Saved ${filename} (${save.location}) and opened Save / Share.`
      : `Choose where to save ${filename} in the Save / Share menu.`;
  }
  if (save.mode === 'documents' && save.location) {
    return `Saved ${filename} to ${save.location}.`;
  }
  return `Downloaded ${filename}.`;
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
  const [busy, setBusy] = useState<'epub' | 'png' | 'pdf' | 'json' | null>(null);
  const [pdfProgress, setPdfProgress] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const native = isNativePlatform();

  const handleEpub = async () => {
    setBusy('epub');
    setError(null);
    try {
      const res = await exportBookAsEpub(book);
      onNotify(describeSave(res.filename, res.save));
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
      const res = await exportPageAsPng(book.pages[pageIndex], book, pageIndex + 1);
      onNotify(describeSave(res.filename, res.save));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PNG export failed.');
    } finally {
      setBusy(null);
    }
  };

  const handlePdf = async () => {
    setBusy('pdf');
    setError(null);
    setPdfProgress(`Rendering page 1 of ${book.pages.length}...`);
    try {
      const res = await exportBookAsPdf(book, (cur, total) => {
        setPdfProgress(`Rendering page ${cur} of ${total}...`);
      });
      onNotify(describeSave(res.filename, res.save));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setBusy(null);
      setPdfProgress('');
    }
  };

  const handleJson = async () => {
    setBusy('json');
    setError(null);
    try {
      const res = await downloadProjectJson(book);
      onNotify(describeSave(res.filename, res.save));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup export failed.');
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
        if (e.target === e.currentTarget && busy === null) onClose();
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
                {native
                  ? 'Saves to Documents/Swindle and lets you pick a folder or app.'
                  : 'Packages all pages, navigation, metadata, and alt text offline.'}
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handlePdf}
            className="flex w-full items-center gap-3.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] p-3.5 text-left hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
          >
            <FileText className="h-5 w-5 shrink-0 text-neutral-600 dark:text-neutral-300" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                {busy === 'pdf' ? pdfProgress || 'Building PDF...' : 'Export Book as PDF'}
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                Builds a real multi-page PDF file offline—works on Android &amp; desktop.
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

          {!native && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => {
                onClose();
                onNotify('Opening print dialog…');
                onPrint();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200/80 dark:border-white/[0.08] py-2 text-xs text-neutral-600 dark:text-neutral-400 hover:border-[#d9a45b] hover:text-neutral-900 dark:hover:text-neutral-200 disabled:opacity-50 transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Open browser print dialog</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleJson}
              className="flex items-center justify-center gap-2 rounded-lg border border-neutral-200 dark:border-white/10 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
            >
              <FileJson className="h-4 w-4" />
              <span>{busy === 'json' ? 'Saving...' : 'Save JSON backup'}</span>
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => {
                onClose();
                onTriggerImport();
              }}
              className="flex items-center justify-center gap-2 rounded-lg border border-neutral-200 dark:border-white/10 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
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
