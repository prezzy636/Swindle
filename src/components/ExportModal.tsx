import { useEffect, useState } from 'react';
import {
  BookOpen,
  FileArchive,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  ImageDown,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadProjectJson,
  exportBookAsEpub,
  exportBookAsHtml,
  exportBookAsMarkdown,
  exportBookAsPdf,
  exportBookAsRtf,
  exportBookAsSfz,
  exportBookAsTxt,
  exportPageAsImage,
  type ImageExportFormat,
  type PdfExportMode,
} from '../core/export';
import type { BookDocument, UploadedFont } from '../core/model';
import { isNativePlatform, type NativeSaveResult } from '../core/nativeBridge';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  book: BookDocument;
  pageIndex: number;
  uploadedFonts?: UploadedFont[];
  activeFolderLabel?: string | null;
  onOpenDeviceFolder?: () => void;
  onBusyChange?: (isBusy: boolean) => void;
  onPrint: () => void;
  onTriggerImport: () => void;
  onNotify: (msg: string) => void;
  skipAccessibilityChecks?: boolean;
  onToggleSkipAccessibility?: () => void;
}

const IMAGE_FORMAT_OPTIONS: Array<{ id: ImageExportFormat; label: string; hint: string }> = [
  { id: 'png', label: 'PNG', hint: 'Lossless raster snapshot' },
  { id: 'jpeg', label: 'JPG', hint: 'Smaller photo file' },
  { id: 'webp', label: 'WebP', hint: 'Compact modern web image' },
  { id: 'svg', label: 'SVG', hint: 'Scalable vector artwork' },
];

function describeSave(filename: string, save: NativeSaveResult): string {
  if (save.mode === 'directory' && save.location) {
    return `Saved ${filename} into folder (${save.location}).`;
  }
  if (save.mode === 'documents' && save.location) {
    return `Saved ${filename} to ${save.location}.`;
  }
  if (save.mode === 'share') {
    return save.location
      ? `Saved ${filename} (${save.location}) and opened Save / Share.`
      : `Choose where to save ${filename} in the Save / Share menu.`;
  }
  return `Downloaded ${filename}.`;
}

export function ExportModal({
  open,
  onClose,
  book,
  pageIndex,
  uploadedFonts,
  activeFolderLabel,
  onOpenDeviceFolder,
  onBusyChange,
  onPrint,
  onTriggerImport,
  onNotify,
  skipAccessibilityChecks = false,
  onToggleSkipAccessibility,
}: ExportModalProps) {
  const [busy, setBusy] = useState<
    'epub' | 'img' | 'pdf' | 'pdf-exact' | 'rtf' | 'html' | 'md' | 'txt' | 'json' | 'sfz' | null
  >(null);
  const [imageFormat, setImageFormat] = useState<ImageExportFormat>('png');
  const [pdfProgress, setPdfProgress] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onBusyChange?.(busy !== null);
    return () => {
      onBusyChange?.(false);
    };
  }, [busy, onBusyChange]);

  if (!open) return null;

  const native = isNativePlatform();
  const formatMeta = IMAGE_FORMAT_OPTIONS.find((f) => f.id === imageFormat) || IMAGE_FORMAT_OPTIONS[0];

  const runAction = async (
    key: NonNullable<typeof busy>,
    action: () => Promise<{ filename: string; save: NativeSaveResult }>,
    fallbackMsg: string,
  ) => {
    setBusy(key);
    setError(null);
    try {
      const res = await action();
      onNotify(describeSave(res.filename, res.save));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackMsg);
    } finally {
      setBusy(null);
      setPdfProgress('');
    }
  };

  const handlePdf = (mode: PdfExportMode) => {
    const key = mode === 'vector' ? 'pdf' : 'pdf-exact';
    setPdfProgress(`Building page 1 of ${book.pages.length}...`);
    void runAction(
      key,
      () =>
        exportBookAsPdf(
          book,
          (cur, total) => setPdfProgress(`Building page ${cur} of ${total}...`),
          mode,
        ),
      'PDF export failed.',
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export and backup options"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && busy === null) onClose();
      }}
    >
      <div className="sf-panel flex max-h-[92dvh] w-full max-w-lg flex-col rounded-xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#161922] shadow-2xl overflow-hidden">
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-200/80 dark:border-white/[0.08] px-5 py-3.5">
          <div className="min-w-0">
            <h2
              className="text-lg font-semibold text-neutral-900 dark:text-[#f2f0ec] truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Export &amp; project backup
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              {book.title} · {book.pages.length} {book.pages.length === 1 ? 'page' : 'pages'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.03] px-3 py-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-2">
              <FolderOpen className="h-4 w-4 shrink-0 text-[#d9a45b]" />
              <div className="min-w-0">
                <span className="text-neutral-500 dark:text-neutral-400">Export folder: </span>
                <span className="font-mono font-medium text-neutral-800 dark:text-neutral-100 truncate">
                  {activeFolderLabel || (native ? 'Documents/Swindle' : 'Browser Downloads')}
                </span>
              </div>
            </div>
            {onOpenDeviceFolder && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  onClose();
                  onOpenDeviceFolder();
                }}
                className="shrink-0 rounded border border-[#d9a45b]/50 px-2 py-0.5 text-[10px] font-semibold text-[#9a6b2b] dark:text-[#e5b874] hover:bg-[#d9a45b]/15"
              >
                {activeFolderLabel ? 'Change' : 'Set folder'}
              </button>
            )}
          </div>

          {onToggleSkipAccessibility && (
            <label className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 dark:border-white/10 bg-neutral-50/60 dark:bg-white/[0.02] px-3 py-2 text-[11px] cursor-pointer">
              <span className="text-neutral-600 dark:text-neutral-300">
                Skip accessibility checks (contrast, font size, alt text) — never blocks save or export
              </span>
              <input
                type="checkbox"
                checked={skipAccessibilityChecks}
                onChange={onToggleSkipAccessibility}
                className="h-4 w-4 shrink-0 accent-[#d9a45b]"
              />
            </label>
          )}

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Real-Text Vector PDF (Default) */}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => handlePdf('vector')}
            className="flex w-full items-center gap-3.5 rounded-lg border border-[#d9a45b]/60 bg-[#d9a45b]/12 p-3.5 text-left hover:bg-[#d9a45b]/20 disabled:opacity-50 transition-colors"
          >
            <FileText className="h-5 w-5 shrink-0 text-[#9a6b2b] dark:text-[#e5b874]" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-neutral-900 dark:text-[#f2f0ec]">
                {busy === 'pdf' ? pdfProgress || 'Building real-text PDF...' : 'Export PDF (Real Text & Vectors)'}
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400">
                Real visible selectable, searchable text + vector shapes + crisp images.
              </div>
            </div>
          </button>

          {/* Truthful Positioned EPUB 3 */}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void runAction('epub', () => exportBookAsEpub(book), 'EPUB export failed.')}
            className="flex w-full items-center gap-3.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] p-3.5 text-left hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
          >
            <BookOpen className="h-5 w-5 shrink-0 text-neutral-700 dark:text-neutral-200" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-neutral-900 dark:text-[#f2f0ec]">
                {busy === 'epub' ? 'Building EPUB 3 package...' : 'Export EPUB 3 (Positioned Real Text)'}
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                {native
                  ? 'Live positioned HTML text, images & vector artwork. Saves directly to your project folder.'
                  : 'Keeps real live text placed exactly where it sits on each page.'}
              </div>
            </div>
          </button>

          {/* More real-text document formats */}
          <div className="rounded-lg border border-neutral-200 dark:border-white/[0.08] p-3 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              More real-text book formats
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void runAction('rtf', () => exportBookAsRtf(book), 'RTF export failed.')}
                className="flex items-center gap-2 rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] px-2.5 py-2 text-left text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#9a6b2b] dark:text-[#e5b874]" />
                <span className="whitespace-nowrap">{busy === 'rtf' ? 'Saving RTF...' : 'RTF (Word)'}</span>
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void runAction('html', () => exportBookAsHtml(book), 'HTML export failed.')}
                className="flex items-center gap-2 rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] px-2.5 py-2 text-left text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
              >
                <Globe className="h-4 w-4 shrink-0 text-[#9a6b2b] dark:text-[#e5b874]" />
                <span className="whitespace-nowrap">{busy === 'html' ? 'Saving HTML...' : 'HTML Book'}</span>
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void runAction('md', () => exportBookAsMarkdown(book), 'Markdown export failed.')}
                className="flex items-center gap-2 rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] px-2.5 py-2 text-left text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
              >
                <FileCode2 className="h-4 w-4 shrink-0 text-[#9a6b2b] dark:text-[#e5b874]" />
                <span className="whitespace-nowrap">{busy === 'md' ? 'Saving MD...' : 'Markdown'}</span>
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void runAction('txt', () => exportBookAsTxt(book), 'TXT export failed.')}
                className="flex items-center gap-2 rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] px-2.5 py-2 text-left text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
              >
                <FileText className="h-4 w-4 shrink-0 text-[#9a6b2b] dark:text-[#e5b874]" />
                <span className="whitespace-nowrap">{busy === 'txt' ? 'Saving TXT...' : 'Plain Text'}</span>
              </button>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handlePdf('flattened')}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-neutral-300 dark:border-white/15 py-1.5 text-[11px] font-medium text-neutral-600 dark:text-neutral-400 hover:border-[#d9a45b] hover:text-neutral-900 dark:hover:text-neutral-200 disabled:opacity-50 transition-colors"
            >
              <span>
                {busy === 'pdf-exact'
                  ? pdfProgress || 'Rendering exact PDF...'
                  : 'PDF (Image Snapshot — for custom .ttf fonts & emojis)'}
              </span>
            </button>
          </div>

          {/* Single-page image/vector export */}
          <div className="rounded-lg border border-neutral-200 dark:border-white/[0.08] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
                Page {pageIndex + 1} image / vector format
              </span>
              <div
                role="radiogroup"
                aria-label="Export image format"
                className="flex items-center gap-1 rounded-md bg-neutral-100 dark:bg-white/[0.06] p-0.5"
              >
                {IMAGE_FORMAT_OPTIONS.map((opt) => {
                  const active = opt.id === imageFormat;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={busy !== null}
                      onClick={() => setImageFormat(opt.id)}
                      className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#d9a45b] text-[#14171f]'
                          : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void runAction(
                  'img',
                  () =>
                    exportPageAsImage(
                      book.pages[pageIndex],
                      book,
                      pageIndex + 1,
                      imageFormat,
                      uploadedFonts,
                    ),
                  `${formatMeta.label} export failed.`,
                )
              }
              className="flex w-full items-center gap-3 rounded-lg bg-neutral-100/80 dark:bg-white/[0.05] px-3 py-2.5 text-left hover:bg-[#d9a45b]/15 disabled:opacity-50 transition-colors"
            >
              <ImageDown className="h-4.5 w-4.5 shrink-0 text-[#9a6b2b] dark:text-[#e5b874]" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {busy === 'img'
                    ? `Rendering ${formatMeta.label}...`
                    : `Export Page ${pageIndex + 1} as ${formatMeta.label}`}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {formatMeta.hint}
                </div>
              </div>
            </button>
          </div>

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

          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runAction('sfz', () => exportBookAsSfz(book), 'Compressed archive export failed.')}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#d9a45b]/50 bg-[#d9a45b]/10 py-2.5 px-3 text-xs font-semibold text-[#9a6b2b] dark:text-[#e5b874] hover:bg-[#d9a45b]/20 disabled:opacity-50 transition-colors"
            >
              <FileArchive className="h-4 w-4 shrink-0" />
              <span>{busy === 'sfz' ? 'Compressing lossless archive...' : 'Save lossless compressed archive (.sfz)'}</span>
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void runAction('json', () => downloadProjectJson(book), 'Backup export failed.')}
                className="flex items-center justify-center gap-2 rounded-lg border border-neutral-200 dark:border-white/10 py-2.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] disabled:opacity-50 transition-colors"
              >
                <FileJson className="h-4 w-4" />
                <span>{busy === 'json' ? 'Saving...' : 'Save JSON'}</span>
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
                <span>Open .sfz / .json</span>
              </button>
            </div>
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
