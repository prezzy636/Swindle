import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  RefreshCw,
  CheckCircle2,
  Wifi,
  WifiOff,
  HardDrive,
  Trash2,
  GripVertical,
  RotateCcw,
  Sun,
  BookOpen,
  Sparkles,
  Palette,
  Layers,
} from 'lucide-react';
import {
  APP_ICON_PRESETS,
  APP_VERSION,
  DEFAULT_TOOL_TAB_ORDER,
  GITHUB_RELEASES_API,
  GITHUB_REPO_URL,
  compareSemver,
  formatReleaseAssetLabel,
  type AppPreferences,
  type GlassStyle,
  type StudioToolTabId,
} from '../core/branding';
import { SwindleForgeLogo } from './SwindleForgeLogo';
import { ProColorWheelModal } from './ProColorWheelModal';
import { probeNetworkOnline } from '../core/network';

interface SettingsViewProps {
  prefs: AppPreferences;
  onUpdatePrefs: (patch: Partial<AppPreferences>) => void;
  onOpenGuide: () => void;
  onOpenWhatsNew: () => void;
  onClearCache: () => Promise<void>;
}

const TOOL_TAB_LABELS: Record<StudioToolTabId, string> = {
  create: 'Create (+)',
  layers: 'Layers',
  pages: 'Pages',
  assets: 'Assets',
  bible: 'Bible',
  book: 'Book',
};

const QUICK_ACCENTS = ['#d9a45b', '#FFFC00', '#FE2C55', '#00E676', '#38bdf8', '#a855f7', '#f97316'];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function SettingsView({
  prefs,
  onUpdatePrefs,
  onOpenGuide,
  onOpenWhatsNew,
  onClearCache,
}: SettingsViewProps) {
  const [online, setOnline] = useState<boolean>(false);
  const [checkingConn, setCheckingConn] = useState<boolean>(true);
  const [updateState, setUpdateState] = useState<'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'ready' | 'error'>('idle');
  const [latestTag, setLatestTag] = useState<string>('');
  const [releaseNotes, setReleaseNotes] = useState<string>('');
  const [releaseHtmlUrl, setReleaseHtmlUrl] = useState<string>(`${GITHUB_REPO_URL}/releases/latest`);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadBytes, setDownloadBytes] = useState<string>('');
  const [updateMessage, setUpdateMessage] = useState<string>('');
  const [downloadUrl, setDownloadUrl] = useState<string>('');
  const [releaseAssets, setReleaseAssets] = useState<
    Array<{ name: string; url: string; size?: number }>
  >([]);

  const [storageInfo, setStorageInfo] = useState<{ usage: number; quota: number; cacheCount: number }>({
    usage: 0,
    quota: 0,
    cacheCount: 0,
  });
  const [cacheNotice, setCacheNotice] = useState<string>('');
  const [dragTabIdx, setDragTabIdx] = useState<number | null>(null);
  const [accentPickerOpen, setAccentPickerOpen] = useState(false);

  const verifyConnectivity = useCallback(async () => {
    setCheckingConn(true);
    const reachable = await probeNetworkOnline();
    setOnline(reachable);
    setCheckingConn(false);
    return reachable;
  }, []);

  useEffect(() => {
    let active = true;
    const runProbe = () => {
      void probeNetworkOnline().then((reachable) => {
        if (!active) return;
        setOnline(reachable);
        setCheckingConn(false);
      });
    };
    const onOffline = () => {
      setOnline(false);
      setCheckingConn(false);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') runProbe();
    };
    runProbe();
    window.addEventListener('online', runProbe);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', runProbe);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(runProbe, 15000);
    return () => {
      active = false;
      window.removeEventListener('online', runProbe);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', runProbe);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, []);

  const refreshStorage = useCallback(async () => {
    try {
      const est = await navigator.storage?.estimate?.();
      let cacheCount = 0;
      if ('caches' in window) {
        const keys = await window.caches.keys();
        cacheCount = keys.length;
      }
      setStorageInfo({
        usage: est?.usage ?? 0,
        quota: est?.quota ?? 0,
        cacheCount,
      });
    } catch {
      // ignore storage estimate errors in restricted WebViews
    }
  }, []);

  useEffect(() => {
    void refreshStorage();
  }, [refreshStorage]);

  const checkForUpdates = async () => {
    setUpdateState('checking');
    setUpdateMessage('Checking connection & GitHub releases…');
    const reachable = await verifyConnectivity();
    if (!reachable) {
      setUpdateState('error');
      setUpdateMessage('Offline right now. SwindleForge keeps working offline — connect to check GitHub.');
      return;
    }
    try {
      const res = await fetch(GITHUB_RELEASES_API, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        tag_name?: string;
        html_url?: string;
        body?: string;
        assets?: Array<{ name: string; browser_download_url: string; size?: number }>;
        tarball_url?: string;
      };
      const tag = String(data.tag_name || '').replace(/^v/i, '');
      const assets = Array.isArray(data.assets) ? data.assets : [];
      setLatestTag(tag || APP_VERSION);
      if (data.html_url) {
        setReleaseHtmlUrl(data.html_url);
      }
      const cleanNotes = String(data.body || '')
        .replace(/^#{1,6}\s*/gm, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim()
        .slice(0, 360);
      setReleaseNotes(cleanNotes);
      setReleaseAssets(
        assets.map((a) => ({
          name: a.name,
          url: a.browser_download_url,
          size: a.size,
        })),
      );
      const apkAsset = assets.find((a) => a.name.toLowerCase().endsWith('.apk'));
      setDownloadUrl(apkAsset?.browser_download_url || assets[0]?.browser_download_url || data.tarball_url || '');

      if (tag && compareSemver(tag, APP_VERSION) > 0) {
        setUpdateState('available');
        setUpdateMessage(`New version v${tag} is ready to download.`);
      } else {
        setUpdateState('up-to-date');
        setUpdateMessage(
          tag && compareSemver(tag, APP_VERSION) < 0
            ? `You are ahead of GitHub's latest release (running v${APP_VERSION}, latest release is v${tag}).`
            : `You are already running the latest SwindleForge (v${APP_VERSION}).`,
        );
      }
    } catch {
      const stillOnline = await verifyConnectivity();
      if (!stillOnline) {
        setUpdateState('error');
        setUpdateMessage('Offline right now. SwindleForge keeps working offline — connect to check GitHub.');
      } else {
        setUpdateState('up-to-date');
        setUpdateMessage(`No newer GitHub release found yet. Current build is v${APP_VERSION}.`);
      }
    }
  };

  const triggerNativeDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    if (filename) a.download = filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const downloadUpdate = async (overrideUrl?: string, overrideName?: string) => {
    const targetUrl = overrideUrl || downloadUrl;
    const targetName =
      overrideName ||
      releaseAssets.find((a) => a.url === targetUrl)?.name ||
      `SwindleForge-v${latestTag || APP_VERSION}.apk`;

    if (!targetUrl) {
      window.location.assign(releaseHtmlUrl || `${GITHUB_REPO_URL}/releases/latest`);
      return;
    }

    // GitHub Release asset URLs redirect (302) to objects.githubusercontent.com without CORS
    // headers, so browser/WebView fetch() is always blocked. Hand GitHub downloads directly
    // to the browser / Android Download Manager instead!
    const isGitHubReleaseAsset =
      /github\.com\/.+\/releases\/download\//i.test(targetUrl) ||
      /githubusercontent\.com/i.test(targetUrl);

    if (isGitHubReleaseAsset) {
      setUpdateState('downloading');
      setDownloadProgress(100);
      setDownloadBytes(targetName);
      try {
        triggerNativeDownload(targetUrl, targetName);
        setUpdateState('ready');
        setUpdateMessage(
          `Started downloading ${targetName}. Check your phone's Downloads / notification bar, then tap the file to install.`,
        );
      } catch {
        setUpdateState('error');
        setUpdateMessage('Could not start direct download. Tap "Open Releases" to download manually.');
      }
      return;
    }

    setUpdateState('downloading');
    setDownloadProgress(0);
    setDownloadBytes('Starting stream…');
    try {
      const res = await fetch(targetUrl);
      if (!res.ok || !res.body) {
        throw new Error('stream unavailable');
      }
      const total = Number(res.headers.get('content-length') || '0');
      const reader = res.body.getReader();
      let loaded = 0;
      const chunks: Uint8Array[] = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.length;
          const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : Math.min(95, Math.round(loaded / 80000));
          setDownloadProgress(pct);
          setDownloadBytes(total > 0 ? `${formatBytes(loaded)} / ${formatBytes(total)}` : formatBytes(loaded));
        }
      }
      setDownloadProgress(100);
      setDownloadBytes(formatBytes(loaded));
      setUpdateState('ready');
      setUpdateMessage(`Update v${latestTag || APP_VERSION} downloaded (${formatBytes(loaded)}).`);
      const blob = new Blob(chunks as BlobPart[]);
      const blobUrl = URL.createObjectURL(blob);
      triggerNativeDownload(blobUrl, targetName);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
    } catch {
      // Seamless fallback to native browser/Android downloader
      triggerNativeDownload(targetUrl, targetName);
      setUpdateState('ready');
      setUpdateMessage(
        `Opened ${targetName} via your device downloader. Check your Downloads folder to install.`,
      );
    }
  };

  const handleDropTab = (targetIdx: number) => {
    if (dragTabIdx === null || dragTabIdx === targetIdx) {
      setDragTabIdx(null);
      return;
    }
    const next = [...prefs.toolTabOrder];
    const [moved] = next.splice(dragTabIdx, 1);
    next.splice(targetIdx, 0, moved);
    onUpdatePrefs({ toolTabOrder: next });
    setDragTabIdx(null);
  };

  const handleClearCache = async () => {
    await onClearCache();
    await refreshStorage();
    setCacheNotice('Temporary cache cleared. Your saved books are untouched.');
    window.setTimeout(() => setCacheNotice(''), 3500);
  };

  return (
    <div className="sf-backdrop h-full overflow-y-auto bg-[#f4f2ee] dark:bg-[#0f1116] p-4 sm:p-6" data-settings-view="">
      <div className="mx-auto max-w-4xl space-y-5 pb-16">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SwindleForgeLogo presetId={prefs.iconPresetId} size={42} />
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight">SwindleForge Settings</h1>
              <p className="text-[12.5px] text-neutral-500 dark:text-neutral-400">
                Version v{APP_VERSION} · Offline-first studio customization
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-white/15 bg-white dark:bg-[#171b24] px-3 text-[12px] font-medium hover:bg-neutral-50 dark:hover:bg-white/10"
            >
              <BookOpen className="h-3.5 w-3.5" />
              App Guide
            </button>
            <button
              type="button"
              onClick={onOpenWhatsNew}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-white/15 bg-white dark:bg-[#171b24] px-3 text-[12px] font-medium hover:bg-neutral-50 dark:hover:bg-white/10"
            >
              <Sparkles className="h-3.5 w-3.5" />
              What&apos;s New
            </button>
          </div>
        </header>

        {/* Version & GitHub Updater */}
        <section className="sf-panel min-w-0 overflow-hidden rounded-2xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#151822] p-4 space-y-3">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold flex items-center gap-2">
                <Download className="h-4 w-4 shrink-0 sf-accent-text" />
                App Updates &amp; GitHub
              </h2>
              <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400">
                Checks GitHub only when you have internet. Offline editing is never interrupted.
              </p>
            </div>
            <button
              type="button"
              data-connectivity-badge=""
              onClick={() => void verifyConnectivity()}
              title="Tap to re-check internet connection"
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                checkingConn
                  ? 'bg-neutral-500/15 text-neutral-500 dark:text-neutral-300'
                  : online
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-red-500/15 text-red-600 dark:text-red-400'
              }`}
            >
              {checkingConn ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : online ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              {checkingConn ? 'Checking' : online ? 'Online' : 'Offline'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void checkForUpdates()}
              disabled={updateState === 'checking' || updateState === 'downloading'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#d9a45b] sf-accent-bg px-3.5 text-[12px] font-semibold text-[#111318] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${updateState === 'checking' ? 'animate-spin' : ''}`} />
              Check for Updates
            </button>
            {updateState === 'available' && (
              <button
                type="button"
                onClick={() => void downloadUpdate()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-[12px] font-semibold text-[#0b0f14]"
              >
                <Download className="h-3.5 w-3.5" />
                Download v{latestTag}
              </button>
            )}
            {updateState === 'ready' && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FFFC00] px-3.5 text-[12px] font-bold text-[#111318]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Refresh App
              </button>
            )}
            <a
              href={releaseHtmlUrl || `${GITHUB_REPO_URL}/releases/latest`}
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center rounded-lg border border-neutral-300 dark:border-white/15 px-3 text-[12px] font-medium hover:bg-neutral-100 dark:hover:bg-white/10"
            >
              Open Releases
            </a>
          </div>

          {updateState === 'downloading' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                <span>Downloading update…</span>
                <span>{downloadProgress}% · {downloadBytes}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-white/10">
                <div
                  className="h-full bg-[#00E676] transition-all"
                  style={{ width: `${downloadProgress}%` }}
                />
              </div>
            </div>
          )}

          {updateMessage && (
            <div className="min-w-0 rounded-lg bg-neutral-100 dark:bg-white/5 px-3 py-2 text-[11.5px] text-neutral-700 dark:text-neutral-300 break-words">
              {updateMessage}
            </div>
          )}
          {releaseNotes && (
            <pre className="min-w-0 w-full max-w-full overflow-hidden whitespace-pre-wrap break-words rounded-lg border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-black/25 p-2.5 text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-300 font-sans">
              {releaseNotes}
            </pre>
          )}
          {releaseAssets.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                Platform builds in latest release
              </div>
              <div className="flex flex-wrap gap-1.5">
                {releaseAssets
                  .filter((a) => /\.(apk|exe|dmg|ipa|zip)$/i.test(a.name))
                  .slice(0, 6)
                  .map((asset) => {
                    const label = formatReleaseAssetLabel(asset.name);
                    return (
                      <button
                        key={asset.name}
                        type="button"
                        onClick={() => void downloadUpdate(asset.url, asset.name)}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 dark:border-white/15 px-2.5 py-1 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-white/10 max-w-full truncate"
                      >
                        <Download className="h-3 w-3 shrink-0" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </section>

        {/* Theme, Accent Color & Glass Surface */}
        <section className="sf-panel rounded-2xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#151822] p-4 space-y-4">
          <h2 className="text-[14px] font-semibold flex items-center gap-2">
            <Palette className="h-4 w-4 sf-accent-text" />
            Theme, Accent &amp; Glass Effect
          </h2>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setAccentPickerOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 dark:border-white/15 px-3 py-1.5 text-[12px] font-medium hover:bg-neutral-50 dark:hover:bg-white/5"
            >
              <span>Custom color</span>
              <span
                className="h-5 w-6 rounded border border-black/15 dark:border-white/20"
                style={{ backgroundColor: prefs.accentColor }}
              />
            </button>
            {QUICK_ACCENTS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Set accent ${hex}`}
                onClick={() => onUpdatePrefs({ accentColor: hex })}
                style={{ backgroundColor: hex }}
                className={`h-7 w-7 rounded-full border-2 transition ${
                  prefs.accentColor.toLowerCase() === hex.toLowerCase()
                    ? 'scale-110 border-white ring-2 ring-[#111318] dark:ring-white/60'
                    : 'border-black/15'
                }`}
              />
            ))}
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2">
            {([
              { id: 'solid', label: 'Solid', desc: 'Crisp studio panels' },
              { id: 'frosted', label: 'Frosted Glass', desc: 'Soft blurred backdrop' },
              { id: 'liquid', label: 'Liquid Glass', desc: 'Glossy translucent depth' },
            ] as Array<{ id: GlassStyle; label: string; desc: string }>).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-glass-option={opt.id}
                onClick={() => onUpdatePrefs({ glassStyle: opt.id })}
                className={`flex flex-col justify-start rounded-xl border p-2.5 sm:p-3 text-left transition min-h-[72px] ${
                  prefs.glassStyle === opt.id
                    ? 'sf-accent-border bg-amber-500/10 dark:bg-white/10 ring-1 ring-[var(--sf-accent)]'
                    : 'border-neutral-200 dark:border-white/10 hover:bg-neutral-50 dark:hover:bg-white/5'
                }`}
              >
                <div className="text-[12px] sm:text-[12.5px] font-semibold leading-tight">{opt.label}</div>
                <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400 mt-1 leading-snug">{opt.desc}</div>
              </button>
            ))}
          </div>
        </section>

        {/* 7 Switchable App Icons */}
        <section className="sf-panel rounded-2xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#151822] p-4 space-y-3">
          <div>
            <h2 className="text-[14px] font-semibold">App Icon Designs (7)</h2>
            <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400">
              Updates the live TopBar mark, Projects drawer, and browser tab favicon immediately.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {APP_ICON_PRESETS.map((preset) => {
              const active = prefs.iconPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-icon-preset={preset.id}
                  onClick={() => onUpdatePrefs({ iconPresetId: preset.id })}
                  className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition ${
                    active
                      ? 'sf-accent-border bg-amber-500/10 dark:bg-white/10 ring-1 ring-[var(--sf-accent)]'
                      : 'border-neutral-200 dark:border-white/10 hover:bg-neutral-50 dark:hover:bg-white/5'
                  }`}
                >
                  <SwindleForgeLogo presetId={preset.id} size={46} />
                  <div className="text-[11.5px] font-semibold leading-tight">{preset.label}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Drag-Reorder Tool Tabs */}
        <section className="sf-panel rounded-2xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#151822] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold flex items-center gap-2">
                <Layers className="h-4 w-4 sf-accent-text" />
                Tool Tab Order
              </h2>
              <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400">
                Drag any tab row (or drag directly on the Studio tool bar) to arrange your workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdatePrefs({ toolTabOrder: [...DEFAULT_TOOL_TAB_ORDER] })}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-300 dark:border-white/15 px-2.5 text-[11.5px] font-medium hover:bg-neutral-100 dark:hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {prefs.toolTabOrder.map((tabId, idx) => (
              <div
                key={tabId}
                draggable
                onDragStart={() => setDragTabIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropTab(idx)}
                onDragEnd={() => setDragTabIdx(null)}
                className={`flex items-center justify-between gap-2 rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] px-3 py-2.5 cursor-grab active:cursor-grabbing ${
                  dragTabIdx === idx ? 'opacity-50' : ''
                }`}
              >
                <div className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 text-neutral-400" />
                  <span className="text-[12.5px] font-medium">{TOOL_TAB_LABELS[tabId]}</span>
                </div>
                <span className="text-[10.5px] font-mono text-neutral-400">#{idx + 1}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Display & Screen Awake + Storage/Cache */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <section className="sf-panel rounded-2xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#151822] p-4 space-y-3">
            <h2 className="text-[14px] font-semibold flex items-center gap-2">
              <Sun className="h-4 w-4 sf-accent-text" />
              Screen &amp; 3D Gizmo
            </h2>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 dark:border-white/10 p-3 cursor-pointer">
              <div>
                <div className="text-[12.5px] font-medium">Keep Screen Awake</div>
                <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400">Prevents screen dim while writing or drawing</div>
              </div>
              <input
                type="checkbox"
                checked={prefs.keepScreenAwake}
                onChange={(e) => onUpdatePrefs({ keepScreenAwake: e.target.checked })}
                className="h-4 w-4 accent-[#d9a45b]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 dark:border-white/10 p-3 cursor-pointer">
              <div>
                <div className="text-[12.5px] font-medium">Show 3D XYZ Gizmo</div>
                <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400">Blender-style orbit gizmo on 3D shapes</div>
              </div>
              <input
                type="checkbox"
                checked={prefs.showGizmo}
                onChange={(e) => onUpdatePrefs({ showGizmo: e.target.checked })}
                className="h-4 w-4 accent-[#d9a45b]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 dark:border-white/10 p-3 cursor-pointer">
              <div>
                <div className="text-[12.5px] font-medium">Show 3D Bounding Box</div>
                <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400">Display rectangular outline around selected 3D shapes</div>
              </div>
              <input
                type="checkbox"
                data-3d-bbox-toggle=""
                checked={Boolean(prefs.show3DBoundingBox)}
                onChange={(e) => onUpdatePrefs({ show3DBoundingBox: e.target.checked })}
                className="h-4 w-4 accent-[#d9a45b]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 dark:border-white/10 p-3 cursor-pointer">
              <div>
                <div className="text-[12.5px] font-medium">Skip Accessibility Checks</div>
                <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400">Hide contrast, font size &amp; alt text notes without affecting exports</div>
              </div>
              <input
                type="checkbox"
                data-skip-accessibility-toggle=""
                checked={prefs.skipAccessibilityChecks}
                onChange={(e) => onUpdatePrefs({ skipAccessibilityChecks: e.target.checked })}
                className="h-4 w-4 accent-[#d9a45b]"
              />
            </label>
          </section>

          <section className="sf-panel rounded-2xl border border-neutral-200 dark:border-white/10 bg-white dark:bg-[#151822] p-4 space-y-3">
            <h2 className="text-[14px] font-semibold flex items-center gap-2">
              <HardDrive className="h-4 w-4 sf-accent-text" />
              Storage &amp; Cache
            </h2>
            <div className="space-y-1.5 text-[12px]">
              <div className="flex justify-between">
                <span className="text-neutral-500 dark:text-neutral-400">App storage used</span>
                <span className="font-mono font-medium">{formatBytes(storageInfo.usage)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500 dark:text-neutral-400">Available device quota</span>
                <span className="font-mono font-medium">{formatBytes(Math.max(0, storageInfo.quota - storageInfo.usage))}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500 dark:text-neutral-400">Cached bundles</span>
                <span className="font-mono font-medium">{storageInfo.cacheCount}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleClearCache()}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-[12px] font-semibold text-rose-500 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete cache files (keeps books)
            </button>
            {cacheNotice && (
              <div className="text-[11px] font-medium text-emerald-500">{cacheNotice}</div>
            )}
          </section>
        </div>
      </div>
      <ProColorWheelModal
        open={accentPickerOpen}
        label="App Accent Color"
        value={prefs.accentColor}
        onApply={(hex) => onUpdatePrefs({ accentColor: hex })}
        onClose={() => setAccentPickerOpen(false)}
      />
    </div>
  );
}
