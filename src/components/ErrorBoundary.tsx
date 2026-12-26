import { Component, type ErrorInfo, type ReactNode } from 'react';
import { idbGet } from '../core/storage';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
  busy: boolean;
  statusNote: string | null;
}

const BOOK_KEY = 'storyforge-studio-book-v3';
const CLEAR_KEYS = [
  'storyforge-studio-book-v3',
  'storyforge-custom-templates-v3',
  'storyforge-uploaded-assets-v1',
  'storyforge-custom-fonts-v1',
  'storyforge-layout-pref-v1',
];

async function clearPersistedWorkspace(): Promise<void> {
  try {
    for (const k of CLEAR_KEYS) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
  if (typeof indexedDB !== 'undefined') {
    await new Promise<void>((resolve) => {
      try {
        const req = indexedDB.open('storyforge-studio-db', 1);
        req.onsuccess = () => {
          try {
            const db = req.result;
            if (db.objectStoreNames.contains('kv')) {
              const tx = db.transaction('kv', 'readwrite');
              const store = tx.objectStore('kv');
              for (const k of CLEAR_KEYS) store.delete(k);
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
            } else {
              resolve();
            }
          } catch {
            resolve();
          }
        };
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    error: null,
    busy: false,
    statusNote: null,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('StoryForge render boundary caught error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleExportBackup = async () => {
    this.setState({ busy: true, statusNote: null });
    try {
      let data: unknown = await idbGet(BOOK_KEY);
      if (!data) {
        const raw = localStorage.getItem(BOOK_KEY);
        if (raw) data = JSON.parse(raw);
      }
      if (!data) {
        this.setState({
          busy: false,
          statusNote: 'No saved book data was found in browser storage.',
        });
        return;
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `StoryForge_Recovery_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      this.setState({
        busy: false,
        statusNote: 'Saved JSON recovery backup downloaded.',
      });
    } catch {
      this.setState({
        busy: false,
        statusNote: 'Could not read saved workspace data for backup.',
      });
    }
  };

  private handleResetWorkspace = async () => {
    this.setState({ busy: true, statusNote: 'Resetting corrupted workspace…' });
    await clearPersistedWorkspace();
    window.location.reload();
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="flex min-h-screen w-full items-center justify-center bg-[#101218] p-6 text-[#f2f0ec]"
      >
        <div className="w-full max-w-md rounded-xl border border-[#d9a45b]/40 bg-[#171b25] p-6 shadow-2xl space-y-4">
          <div className="space-y-1.5">
            <h1
              className="text-xl font-semibold text-[#f2f0ec]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              StoryForge paused to protect your work
            </h1>
            <p className="text-xs leading-relaxed text-neutral-300">
              An older or partial saved project prevented the workspace from opening. You can export
              a backup copy first, reload, or reset saved workspace data to start clean.
            </p>
          </div>

          {this.state.statusNote && (
            <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {this.state.statusNote}
            </p>
          )}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={this.state.busy}
              onClick={this.handleReload}
              className="w-full rounded-lg bg-[#d9a45b] px-4 py-2.5 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] disabled:opacity-60 transition-colors"
            >
              Reload Studio
            </button>
            <button
              type="button"
              disabled={this.state.busy}
              onClick={() => void this.handleExportBackup()}
              className="w-full rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-[#f2f0ec] hover:border-[#d9a45b] disabled:opacity-60 transition-colors"
            >
              Export saved backup (.json)
            </button>
            <button
              type="button"
              disabled={this.state.busy}
              onClick={() => void this.handleResetWorkspace()}
              className="w-full rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-200 hover:bg-red-500/20 disabled:opacity-60 transition-colors"
            >
              Reset saved workspace &amp; reopen clean
            </button>
          </div>

          <details className="pt-1 text-[11px] text-neutral-400">
            <summary className="cursor-pointer hover:text-neutral-200">Technical detail</summary>
            <pre className="mt-2 max-h-28 overflow-auto rounded bg-black/40 p-2 font-mono text-[10px] text-neutral-300 whitespace-pre-wrap">
              {this.state.error.message || 'Unknown workspace error'}
            </pre>
          </details>
        </div>
      </div>
    );
  }
}
