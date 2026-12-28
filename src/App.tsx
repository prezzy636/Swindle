import { memo, useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  FilePlus2,
  ImagePlus,
  Layers,
  Plus,
  SlidersHorizontal,
} from 'lucide-react';
import { CanvasStage, type BrushSettings } from './components/CanvasStage';
import { DeviceFileDialog } from './components/DeviceFileDialog';
import { ExportModal } from './components/ExportModal';
import { LayerContent } from './components/LayerContent';
import { LeftSidebar, type LeftTab } from './components/LeftSidebar';
import { PreviewView } from './components/PreviewView';
import { ProjectsDrawer } from './components/ProjectsDrawer';
import { RightInspector, type EyedropperTarget } from './components/RightInspector';
import { SettingsView } from './components/SettingsView';
import { StartupModals } from './components/StartupModals';
import { TemplatesView } from './components/TemplatesView';
import { TopBar, type WorkspaceMode } from './components/TopBar';
import {
  APP_ICON_PRESETS,
  buildAppIconSvgDataUrl,
  getStartupModalMode,
  hexToRgba,
  loadAppPreferences,
  markOnboardingCompleted,
  markWhatsNewSeen,
  saveAppPreferences,
  type AppPreferences,
  type StudioToolTabId,
} from './core/branding';
import {
  getActiveDeviceTarget,
  getActiveFolderDisplayLabel,
  loadLatestBookFromActiveFolder,
  needsWebDirectoryReconnect,
  parseImportedBookFile,
  reconnectWebDirectoryPermission,
  resolveProjectFileName,
  restorePersistedDeviceTarget,
  syncToBoundDeviceFile,
} from './core/deviceFiles';
import { selectNewestBookRecovery } from './core/projectFolder';
import { exportPageAsImage } from './core/export';
import {
  alignLayer,
  isLayerOutOfView,
  restoreLayerToSafeBounds,
  type AlignMode,
} from './core/geometry';
import {
  createEmptyHistory,
  pushHistorySnapshot,
  stepRedo,
  stepUndo,
  type HistoryState,
} from './core/history';
import {
  cloneValue,
  createId,
  type BookDocument,
  type BookPage,
  type CustomTemplate,
  type DrawingNode,
  type Layer,
  type ShapeKind,
  type StarterAsset,
  type StoryBible,
  type StoryBibleEntry,
  type UploadedFont,
} from './core/model';
import { pickImageViaNative } from './core/nativeBridge';
import { buildLayerVisualStyle } from './core/renderStyle';
import { splitTextAtBoundary } from './core/richText';
import { idbSet, loadWithMigration } from './core/storage';
import { applyStoryMention, normalizeStoryBible, type StoryMentionMatch } from './core/storyBible';
import { svgMarkupToDataUrl } from './core/svgSanitize';
import { createBlankBook, createStarterBook } from './core/templates';
import {
  isValidBook,
  normalizeBookDocument,
  normalizeCustomTemplates,
  normalizeStarterAssets,
  normalizeUploadedFonts,
  validateBook,
} from './core/validation';
import {
  computeCenteredVisibleTextBox,
  computeLayoutProfile,
  type LayoutPreference,
  type VisiblePageRect,
} from './core/viewport';
import { useViewportMetrics } from './hooks/useViewportMetrics';

const BOOK_STORAGE_KEY = 'storyforge-studio-book-v3';
const TEMPLATES_STORAGE_KEY = 'storyforge-custom-templates-v3';
const THEME_STORAGE_KEY = 'storyforge-theme-v3';
const LAYOUT_STORAGE_KEY = 'storyforge-layout-pref-v1';
const CUSTOM_FONTS_STORAGE_KEY = 'storyforge-custom-fonts-v1';
const UPLOADED_ASSETS_STORAGE_KEY = 'storyforge-uploaded-assets-v1';

function withSafeBoundsSnapshot(layer: Layer): Layer {
  if (layer.locked || layer.visible === false) return layer;
  if (!isLayerOutOfView(layer)) {
    return {
      ...layer,
      allowOutOfBounds: false,
      lastSafeBounds: {
        x: layer.x,
        y: layer.y,
        w: layer.w,
        h: layer.h,
        ...(layer.fontSize !== undefined ? { fontSize: layer.fontSize } : {}),
      },
    };
  }
  return layer;
}

function loadUploadedFonts(): UploadedFont[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FONTS_STORAGE_KEY);
    if (raw) {
      return normalizeUploadedFonts(JSON.parse(raw));
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function loadLayoutPreference(): LayoutPreference {
  try {
    const saved = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (saved === 'auto' || saved === 'portrait' || saved === 'landscape') return saved;
  } catch {
    // ignore
  }
  return 'auto';
}

function loadInitialBook(): BookDocument {
  try {
    const raw = localStorage.getItem(BOOK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const normalized = normalizeBookDocument(parsed?.book || parsed);
      if (normalized) return normalized;
    }
  } catch {
    // ignore storage errors and fall back to starter book
  }
  return createStarterBook();
}

function loadCustomTemplates(): CustomTemplate[] {
  try {
    const raw = localStorage.getItem(TEMPLATES_STORAGE_KEY);
    if (raw) {
      return normalizeCustomTemplates(JSON.parse(raw));
    }
  } catch {
    // ignore
  }
  return [];
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif|svg)$/i;

function inferImageMime(file: File): string {
  if (file.type && file.type.startsWith('image/')) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'bmp') return 'image/bmp';
  if (ext === 'avif') return 'image/avif';
  if (ext === 'heic') return 'image/heic';
  if (ext === 'heif') return 'image/heif';
  return 'image/jpeg';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('Could not read the selected file.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Could not decode this image format.'));
    img.onload = () => resolve(img);
    img.src = src;
  });
}

async function detachFileToBlob(file: File, fallbackMime?: string): Promise<Blob> {
  const mime = fallbackMime || file.type || 'application/octet-stream';
  try {
    const buffer = await file.arrayBuffer();
    if (buffer.byteLength > 0) {
      return new Blob([buffer], { type: mime });
    }
  } catch {
    // Fall back to direct File reference below
  }
  return file;
}

async function readFileAsTextResilient(file: File): Promise<string> {
  // Strategy 1: FileReader.readAsText started synchronously inside the change event turn
  // (Android WebView content:// URI grants can expire if we await before reading!).
  const viaFileReader = () =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error || new Error('FileReader could not read file.'));
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.readAsText(file, 'utf-8');
    });

  try {
    const txt = await viaFileReader();
    if (txt.trim().length > 0) return txt;
  } catch {
    // Fall through to alternative readers
  }

  try {
    const txt = await file.text();
    if (txt.trim().length > 0) return txt;
  } catch {
    // Fall through
  }

  try {
    const buf = await file.arrayBuffer();
    if (buf.byteLength > 0) {
      return new TextDecoder('utf-8').decode(buf);
    }
  } catch {
    // Fall through
  }

  try {
    const dataUrl = await blobToDataUrl(file);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx !== -1) {
      const b64 = dataUrl.slice(commaIdx + 1);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    }
  } catch {
    // Fall through
  }

  throw new Error(
    'Android blocked direct access to this SVG. Save the .svg file to your phone’s Downloads folder and pick it from Files → Downloads.',
  );
}

async function compressImageFile(file: File): Promise<string> {
  const looksLikeImage = file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name);
  if (!looksLikeImage) {
    throw new Error('Please choose a PNG, JPEG, or WebP image file.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image exceeds 20 MB. Please choose a smaller file.');
  }

  const mime = inferImageMime(file);

  if (mime === 'image/svg+xml') {
    const svgText = await readFileAsTextResilient(file);
    return svgMarkupToDataUrl(svgText);
  }

  const blob = await detachFileToBlob(file, mime);

  let objectUrl: string | null = null;
  let dataUrlFallback: string | null = null;

  try {
    let img: HTMLImageElement;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        objectUrl = URL.createObjectURL(blob);
        img = await loadImageElement(objectUrl);
      } catch {
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
        dataUrlFallback = await blobToDataUrl(blob);
        img = await loadImageElement(dataUrlFallback);
      }
    } else {
      dataUrlFallback = await blobToDataUrl(blob);
      img = await loadImageElement(dataUrlFallback);
    }

    const maxSide = 1800;
    if (blob.size <= 900_000 && Math.max(img.naturalWidth, img.naturalHeight) <= maxSide) {
      return dataUrlFallback ?? (await blobToDataUrl(blob));
    }

    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return dataUrlFallback ?? (await blobToDataUrl(blob));
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const compressed = canvas.toDataURL('image/webp', 0.88);
    if (compressed.startsWith('data:image/webp')) {
      return compressed;
    }
    return dataUrlFallback ?? (await blobToDataUrl(blob));
  } catch (err) {
    if (err instanceof Error && /Could not decode/i.test(err.message)) {
      throw new Error('Could not open this image format. Try PNG, JPEG, or WebP.');
    }
    throw new Error('Could not read the selected image.');
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

const PrintPageItem = memo(function PrintPageItem({
  page,
  widthIn,
  heightIn,
  scale,
}: {
  page: BookPage;
  widthIn: number;
  heightIn: number;
  scale: number;
}) {
  return (
    <section
      className="storyforge-print-page"
      style={{
        width: `${widthIn}in`,
        height: `${heightIn}in`,
        background: page.background || '#fffdf8',
      }}
    >
      {page.layers.map((l) => {
        if (l.visible === false) return null;
        const clip = l.type === 'image' || l.type === 'panel';
        return (
          <div
            key={l.id}
            style={{
              position: 'absolute',
              left: `${l.x}%`,
              top: `${l.y}%`,
              width: `${l.w}%`,
              height: `${l.h}%`,
              overflow: clip ? 'hidden' : 'visible',
              ...buildLayerVisualStyle(l, scale),
            }}
            data-print-size={`${widthIn}x${heightIn}`}
          >
            <LayerContent layer={l} scale={scale} />
          </div>
        );
      })}
    </section>
  );
});

const PrintRoot = memo(function PrintRoot({ book }: { book: BookDocument }) {
  const printW = book.pageSize?.width || 8.5;
  const printH = book.pageSize?.height || 11;
  const scale = (printW * 96) / 620;
  return (
    <div id="storyforge-print-root">
      {book.pages.map((p) => (
        <PrintPageItem
          key={p.id}
          page={p}
          widthIn={printW}
          heightIn={printH}
          scale={scale}
        />
      ))}
    </div>
  );
});

export default function App() {
  const [book, setBook] = useState<BookDocument>(loadInitialBook);
  const [hydrated, setHydrated] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [historyState, setHistoryState] = useState<HistoryState>(createEmptyHistory);
  const [mode, setMode] = useState<WorkspaceMode>('studio');
  const [leftTab, setLeftTab] = useState<LeftTab>('create');
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [showGuides, setShowGuides] = useState(true);
  const [gridSnap, setGridSnap] = useState(false);
  const [showStrip, setShowStrip] = useState(true);
  const [drawMode, setDrawMode] = useState(false);
  const [brush, setBrush] = useState<BrushSettings>({
    color: '#d9a45b',
    width: 4,
    style: 'ink',
    eraser: false,
    knife: false,
  });
  const [chainScopeChoice, setChainScopeChoice] = useState<
    Record<string, 'this' | 'all' | string[]>
  >({});
  const [pendingScopePrompt, setPendingScopePrompt] = useState<{
    chainId: string;
    layerName: string;
    sourcePageId: string;
    sharedPatch: Partial<Layer>;
    pages: Array<{ id: string; index: number; name: string }>;
  } | null>(null);
  const [scopeSelectedPages, setScopeSelectedPages] = useState<string[]>([]);
  const [eyedropperTarget, setEyedropperTarget] = useState<EyedropperTarget>(null);
  const [deviceFileDialog, setDeviceFileDialog] = useState<{
    mode: 'create-blank' | 'link-existing';
    blankSeed?: BookDocument;
  } | null>(null);
  const [pendingCaretPos, setPendingCaretPos] = useState<number | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [isRenderingExport, setIsRenderingExport] = useState(false);
  const [activeFolderLabel, setActiveFolderLabel] = useState<string | null>(() =>
    getActiveFolderDisplayLabel(),
  );
  const [webFolderNeedsReconnect, setWebFolderNeedsReconnect] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [savedLabel, setSavedLabel] = useState('Saved on this device');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [overflowPrompt, setOverflowPrompt] = useState<{
    layerId: string;
    text: string;
    visibleFraction: number;
    minCapacity: number;
  } | null>(null);
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>(loadCustomTemplates);
  const [uploadedAssets, setUploadedAssets] = useState<StarterAsset[]>([]);
  const [uploadedFonts, setUploadedFonts] = useState<UploadedFont[]>(loadUploadedFonts);
  const [layoutPreference, setLayoutPreference] = useState<LayoutPreference>(loadLayoutPreference);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<AppPreferences>(loadAppPreferences);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [startupModalMode, setStartupModalMode] = useState<'onboarding' | 'whats-new' | 'none'>(() =>
    getStartupModalMode(),
  );
  const [blankGuardOpen, setBlankGuardOpen] = useState(false);
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved !== 'light';
    } catch {
      return true;
    }
  });

  const viewportMetrics = useViewportMetrics();
  const layoutProfile = computeLayoutProfile({
    width: viewportMetrics.width,
    height: viewportMetrics.height,
    fullHeight: viewportMetrics.fullHeight,
    preference: layoutPreference,
  });

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const visibleRectGetterRef = useRef<(() => VisiblePageRect | null) | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageTargetRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const saveResetTimerRef = useRef<number | null>(null);

  const page: BookPage = book.pages[pageIndex] || book.pages[0];
  const selectedLayer: Layer | null = page.layers.find((l) => l.id === selectedId) || null;

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (saveResetTimerRef.current) window.clearTimeout(saveResetTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Sync dark mode class onto <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  // Apply accent color, glass style, and dynamic favicon from AppPreferences
  useEffect(() => {
    saveAppPreferences(prefs);
    const root = document.documentElement;
    root.style.setProperty('--sf-accent', prefs.accentColor);
    root.style.setProperty('--sf-accent-soft', hexToRgba(prefs.accentColor, 0.16));
    root.style.setProperty('--sf-accent-border', hexToRgba(prefs.accentColor, 0.55));
    root.dataset.sfGlass = prefs.glassStyle;

    const preset = APP_ICON_PRESETS.find((p) => p.id === prefs.iconPresetId) || APP_ICON_PRESETS[0];
    const favicon = document.getElementById('sf-favicon') as HTMLLinkElement | null;
    if (favicon) {
      favicon.href = buildAppIconSvgDataUrl(preset);
    }
  }, [prefs]);

  // Keep Screen Awake (Wake Lock API) when enabled in Settings
  useEffect(() => {
    if (!prefs.keepScreenAwake) return;
    let wakeLock: { release: () => Promise<void> } | null = null;
    let active = true;
    const requestLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock && document.visibilityState === 'visible') {
          const lock = await nav.wakeLock.request('screen');
          if (!active) {
            void lock.release();
          } else {
            wakeLock = lock;
          }
        }
      } catch {
        // unsupported or denied in restricted WebView
      }
    };
    void requestLock();
    const onVis = () => {
      if (document.visibilityState === 'visible') void requestLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      void wakeLock?.release();
    };
  }, [prefs.keepScreenAwake]);

  const handleUpdatePrefs = useCallback((patch: Partial<AppPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleClearCache = useCallback(async () => {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
    notify('Temporary cache cleared. Your saved books are untouched.');
  }, [notify]);

  // Re-register saved custom fonts
  useEffect(() => {
    let active = true;
    const registerSaved = async () => {
      for (const font of uploadedFonts) {
        const exists = Array.from(document.fonts).some((f) => f.family === font.family);
        if (exists) continue;
        try {
          const face = new FontFace(font.family, `url(${font.dataUrl})`);
          await face.load();
          if (active) document.fonts.add(face);
        } catch {
          // ignore malformed saved font
        }
      }
    };
    void registerSaved();
    return () => {
      active = false;
    };
  }, [uploadedFonts]);

  // Persist user layout mode preference
  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, layoutPreference);
    } catch {
      // ignore
    }
  }, [layoutPreference]);

  // Auto-hide page thumbnail strip when entering compact phone-landscape
  useEffect(() => {
    if (layoutProfile.isCompactLandscape) {
      setShowStrip(false);
    }
  }, [layoutProfile.isCompactLandscape]);

  // Hydrate heavy state from IndexedDB + restore & recover from device project folder
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      try {
        const storedBook = await loadWithMigration<
          { version?: number; book?: BookDocument } | BookDocument
        >(BOOK_STORAGE_KEY, (val): val is { version?: number; book?: BookDocument } | BookDocument => {
          return normalizeBookDocument(val) !== null;
        });
        const normalizedIdb = storedBook ? normalizeBookDocument(storedBook) : null;

        await restorePersistedDeviceTarget(normalizedIdb || undefined);
        const diskRecovery = await loadLatestBookFromActiveFolder();
        const recovery = selectNewestBookRecovery(normalizedIdb, diskRecovery?.book);

        if (!cancelled && recovery.book) {
          setBook(recovery.book);
          setPageIndex((cur) => Math.min(cur, Math.max(0, recovery.book!.pages.length - 1)));
          if (recovery.source === 'disk' && diskRecovery) {
            void idbSet(BOOK_STORAGE_KEY, { version: 3, book: recovery.book });
            setSavedLabel(`Resumed from ${diskRecovery.locationLabel}`);
            setToast(`Resumed "${recovery.book.title || 'Project'}" from saved folder.`);
          } else {
            const folderLabel = getActiveFolderDisplayLabel(recovery.book);
            if (folderLabel) setSavedLabel(`Linked to ${folderLabel}`);
          }
          setActiveFolderLabel(getActiveFolderDisplayLabel(recovery.book));
        } else if (!cancelled) {
          setActiveFolderLabel(getActiveFolderDisplayLabel());
        }

        const reconnectNeeded = await needsWebDirectoryReconnect();
        if (!cancelled) {
          setWebFolderNeedsReconnect(reconnectNeeded);
        }

        const storedTemplates = await loadWithMigration<CustomTemplate[]>(
          TEMPLATES_STORAGE_KEY,
          (val): val is CustomTemplate[] => Array.isArray(val),
        );
        if (!cancelled && storedTemplates) setCustomTemplates(normalizeCustomTemplates(storedTemplates));

        const storedFonts = await loadWithMigration<UploadedFont[]>(
          CUSTOM_FONTS_STORAGE_KEY,
          (val): val is UploadedFont[] => Array.isArray(val),
        );
        if (!cancelled && storedFonts) setUploadedFonts(normalizeUploadedFonts(storedFonts));

        const storedAssets = await loadWithMigration<StarterAsset[]>(
          UPLOADED_ASSETS_STORAGE_KEY,
          (val): val is StarterAsset[] => Array.isArray(val),
        );
        if (!cancelled && storedAssets) setUploadedAssets(normalizeStarterAssets(storedAssets));
      } finally {
        if (!cancelled) setHydrated(true);
      }
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const latestBookRef = useRef(book);
  latestBookRef.current = book;
  const hydratedRef = useRef(hydrated);
  hydratedRef.current = hydrated;

  const flushBookSave = useCallback(
    async (showFeedback = false) => {
      if (!hydratedRef.current) return;
      if (showFeedback) {
        setSaveState('saving');
        // Snapshot in-bounds safe coordinates across active page on manual save
        setBook((prev) => ({
          ...prev,
          updatedAt: Date.now(),
          pages: prev.pages.map((p, idx) =>
            idx === pageIndex
              ? { ...p, layers: p.layers.map((l) => withSafeBoundsSnapshot(l)) }
              : p,
          ),
        }));
      }

      const currentBook = latestBookRef.current;
      const target = getActiveDeviceTarget();
      const stampedBook: BookDocument = {
        ...currentBook,
        updatedAt: Date.now(),
        ...(target
          ? {
              linkedFileName: resolveProjectFileName(currentBook.title),
              linkedFolderLabel: target.folderPath,
              linkedDirectory: target.directory,
            }
          : {}),
      };

      const res = await idbSet(BOOK_STORAGE_KEY, { version: 3, book: stampedBook });
      if (res.ok) {
        const syncedFile = await syncToBoundDeviceFile(stampedBook, {
          isManualSave: showFeedback,
        });
        const folderDisplay = getActiveFolderDisplayLabel(stampedBook);
        setActiveFolderLabel(folderDisplay);
        if (syncedFile) setWebFolderNeedsReconnect(false);
        const timeLabel = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        setSavedLabel(
          syncedFile ? `Saved to ${syncedFile} (${timeLabel})` : `Saved at ${timeLabel}`,
        );
        setStorageWarning(null);
        setSaveState('saved');
        if (saveResetTimerRef.current) window.clearTimeout(saveResetTimerRef.current);
        saveResetTimerRef.current = window.setTimeout(() => {
          setSaveState((cur) => (cur === 'saved' ? 'idle' : cur));
        }, 2400);
        if (showFeedback) {
          notify(
            syncedFile
              ? `Saved "${stampedBook.title || 'Book'}" backup to ${syncedFile}.`
              : `Saved "${stampedBook.title || 'Book'}" on this device.`,
          );
        }
      } else {
        setSaveState('error');
        setSavedLabel('Save failed — export backup');
        setStorageWarning(
          'Could not save your latest changes to device storage. Export a compressed .sfz backup or PDF right away.',
        );
        if (showFeedback) {
          notify('Save failed — export a compressed .sfz backup right away.');
        }
      }
    },
    [notify, pageIndex],
  );

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void flushBookSave();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [book, hydrated, flushBookSave]);

  useEffect(() => {
    const onHide = () => {
      void flushBookSave();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flushBookSave]);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void idbSet(UPLOADED_ASSETS_STORAGE_KEY, uploadedAssets);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [uploadedAssets, hydrated]);

  const pushHistory = useCallback(
    (coalesceKey?: string) => {
      setHistoryState((prev) => pushHistorySnapshot(prev, book, { coalesceKey }));
    },
    [book],
  );

  const handleUndo = useCallback(() => {
    const result = stepUndo(historyState, book);
    if (!result) return;
    setHistoryState(result.state);
    setBook(result.book);
    setPageIndex((i) => Math.min(i, Math.max(0, result.book.pages.length - 1)));
    setSelectedId(null);
    setEditingTextId(null);
  }, [book, historyState]);

  const handleRedo = useCallback(() => {
    const result = stepRedo(historyState, book);
    if (!result) return;
    setHistoryState(result.state);
    setBook(result.book);
    setPageIndex((i) => Math.min(i, Math.max(0, result.book.pages.length - 1)));
    setSelectedId(null);
    setEditingTextId(null);
  }, [book, historyState]);

  const mutatePage = useCallback(
    (updater: (p: BookPage) => BookPage, recordUndo = true, coalesceKey?: string) => {
      if (recordUndo) pushHistory(coalesceKey);
      setBook((prev) => ({
        ...prev,
        pages: prev.pages.map((p, i) => (i === pageIndex ? updater(p) : p)),
      }));
    },
    [pageIndex, pushHistory],
  );

  const handleUpdateLayer = useCallback(
    (id: string, patch: Partial<Layer>, recordUndo = true) => {
      const keys = Object.keys(patch).sort().join(',');
      const coalesceKey =
        recordUndo &&
        keys !== '' &&
        keys.split(',').every((k) =>
          [
            'text',
            'textSpans',
            'x',
            'y',
            'w',
            'h',
            'rotate',
            'skewX',
            'skewY',
            'opacity',
            'blur',
            'radius',
            'fontSize',
            'lineHeight',
            'letterSpacing',
            'strokeWidth',
            'fill',
            'stroke',
          ].includes(k),
        )
          ? `layer:${id}:${keys}`
          : undefined;
      const geoTouched =
        'x' in patch ||
        'y' in patch ||
        'w' in patch ||
        'h' in patch ||
        'fontSize' in patch ||
        'nodes' in patch;

      const LINKABLE_STYLE_KEYS = [
        'fill',
        'fontFamily',
        'fontSize',
        'bold',
        'italic',
        'lineHeight',
        'letterSpacing',
        'wordSpacing',
        'textBadgeStyle',
        'textBg',
        'textBgOffsetX',
        'textBgOffsetY',
        'textBgPadX',
        'textBgPadY',
        'textBgRadius',
        'textBorder',
        'textBorderWidth',
        'textStroke',
        'textStrokeWidth',
        'textShadowMode',
        'textShadowColor',
      ] as const;

      const sharedPatch: Partial<Layer> = {};
      for (const k of LINKABLE_STYLE_KEYS) {
        if (k in patch) {
          (sharedPatch as Record<string, unknown>)[k] = (patch as Record<string, unknown>)[k];
        }
      }
      const hasSharedStylePatch = Object.keys(sharedPatch).length > 0;

      if (hasSharedStylePatch) {
        const activePage = book.pages[pageIndex];
        const sourceLayer = activePage?.layers.find((l) => l.id === id);
        const chainId = sourceLayer?.linkedChainId;
        const linkedPages = chainId
          ? book.pages
              .map((p, idx) => ({ id: p.id, index: idx, name: p.name, p }))
              .filter(({ p }) => p.layers.some((l) => l.linkedChainId === chainId))
          : [];
        const savedScope = chainId ? chainScopeChoice[chainId] : undefined;

        if (chainId && linkedPages.length > 1 && !savedScope) {
          setPendingScopePrompt({
            chainId,
            layerName: sourceLayer?.name || 'Linked text',
            sourcePageId: activePage?.id || '',
            sharedPatch,
            pages: linkedPages.map(({ id: pid, index, name }) => ({ id: pid, index, name })),
          });
          setScopeSelectedPages(linkedPages.map((lp) => lp.id));
        }

        const effectiveScope = savedScope ?? 'this';
        if (recordUndo) pushHistory(coalesceKey);
        setBook((prev) => ({
          ...prev,
          pages: prev.pages.map((p, i) => {
            const isActive = i === pageIndex;
            const shouldPropagate =
              Boolean(chainId) &&
              (effectiveScope === 'all' ||
                (Array.isArray(effectiveScope) && effectiveScope.includes(p.id)));
            const hasChainMember = chainId ? p.layers.some((l) => l.linkedChainId === chainId) : false;
            if (!isActive && !(shouldPropagate && hasChainMember)) return p;
            return {
              ...p,
              layers: p.layers.map((l) => {
                if (isActive && l.id === id) {
                  const merged = { ...l, ...patch };
                  if (geoTouched && patch.allowOutOfBounds === undefined) {
                    return withSafeBoundsSnapshot(merged);
                  }
                  return merged;
                }
                if (shouldPropagate && chainId && l.linkedChainId === chainId && l.type === 'text') {
                  return { ...l, ...sharedPatch };
                }
                return l;
              }),
            };
          }),
        }));
        return;
      }

      mutatePage(
        (p) => ({
          ...p,
          layers: p.layers.map((l) => {
            if (l.id !== id) return l;
            const merged = { ...l, ...patch };
            if (geoTouched && patch.allowOutOfBounds === undefined) {
              return withSafeBoundsSnapshot(merged);
            }
            return merged;
          }),
        }),
        recordUndo,
        coalesceKey,
      );
    },
    [book.pages, chainScopeChoice, mutatePage, pageIndex, pushHistory],
  );

  const handleAddLayer = useCallback(
    (layer: Layer) => {
      const snapshotted = withSafeBoundsSnapshot(layer);
      mutatePage((p) => ({ ...p, layers: [...p.layers, snapshotted] }), true);
      setSelectedId(snapshotted.id);
      setDrawMode(false);
    },
    [mutatePage],
  );

  const makeTextLayer = (
    variant: 'heading' | 'body',
    coords?: { x: number; y: number },
    visibleRect?: VisiblePageRect | null,
  ): Layer => {
    const isDarkBg = ['#141c28', '#131d2d', '#1b2333', '#17202c', '#23201e'].includes(
      (page.background || '#fffdf8').toLowerCase(),
    );
    const box = computeCenteredVisibleTextBox({
      variant,
      visibleRect,
      anchor: coords ? { xPct: coords.x, yPct: coords.y } : null,
    });
    if (variant === 'heading') {
      return {
        id: createId(),
        type: 'text',
        name: `Heading ${page.layers.length + 1}`,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        text: 'Chapter Heading',
        isPlaceholder: true,
        fontFamily: '"Fraunces", Georgia, serif',
        fontSize: 38,
        lineHeight: 1.12,
        bold: true,
        align: 'center',
        fill: isDarkBg ? '#f7f1e6' : '#1d2028',
        opacity: 1,
        visible: true,
      };
    }
    return {
      id: createId(),
      type: 'text',
      name: `Text ${page.layers.length + 1}`,
      x: box.x,
      y: box.y,
      w: box.w,
      h: box.h,
      text: 'Double-click to edit your story text right on the page.',
      isPlaceholder: true,
      fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      fontSize: 18,
      lineHeight: 1.55,
      align: 'left',
      fill: isDarkBg ? '#ece6da' : '#2a2d34',
      opacity: 1,
      visible: true,
    };
  };

  const handleAddText = (variant: 'heading' | 'body') => {
    const visibleRect = visibleRectGetterRef.current?.() ?? null;
    const layer = makeTextLayer(variant, undefined, visibleRect);
    handleAddLayer(layer);
    setMobileLeftOpen(false);
  };

  const handleAddSymbol = (symbol: string) => {
    const isDarkBg = ['#141c28', '#131d2d', '#1b2333', '#17202c', '#23201e'].includes(
      (page.background || '#fffdf8').toLowerCase(),
    );
    const layer: Layer = {
      id: createId(),
      type: 'text',
      isSymbol: true,
      name: `Symbol ${symbol}`,
      x: 42,
      y: 42,
      w: 16,
      h: 12,
      text: symbol,
      fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      fontSize: 48,
      lineHeight: 1,
      align: 'center',
      fill: isDarkBg ? '#f7f1e6' : '#1d2028',
      opacity: 1,
      visible: true,
    };
    handleAddLayer(layer);
    setMobileLeftOpen(false);
  };

  const handleInsertTextAt = (
    variant: 'heading' | 'body',
    xPct: number,
    yPct: number,
    visibleRect?: VisiblePageRect | null,
  ) => {
    const rect = visibleRect ?? visibleRectGetterRef.current?.() ?? null;
    const layer = makeTextLayer(variant, { x: xPct, y: yPct }, rect);
    handleAddLayer(layer);
    // Keep newly inserted text cleanly selected & centered instead of slamming open the mobile keyboard
    setMobileLeftOpen(false);
  };

  const handleEditingTextIdChange = useCallback(
    (nextId: string | null) => {
      if (editingTextId && nextId === null) {
        const edited = page.layers.find((l) => l.id === editingTextId && l.type === 'text');
        if (edited && !(edited.text || '').trim()) {
          mutatePage(
            (p) => ({ ...p, layers: p.layers.filter((l) => l.id !== edited.id) }),
            true,
          );
          setSelectedId((cur) => (cur === edited.id ? null : cur));
          notify('Removed empty text box.');
        }
      }
      setEditingTextId(nextId);
    },
    [editingTextId, page.layers, mutatePage, notify],
  );

  const handleAddShape = (kind: ShapeKind, is3D?: boolean) => {
    handleAddLayer({
      id: createId(),
      type: is3D ? '3d' : 'shape',
      name: kind[0].toUpperCase() + kind.slice(1),
      shape: kind,
      x: 32,
      y: 34,
      w: 36,
      h: 26,
      fill: '#d9a45b',
      stroke: 'none',
      strokeWidth: 0,
      radius: kind === 'rect' ? 4 : 0,
      opacity: 1,
      visible: true,
    });
    setMobileLeftOpen(false);
  };

  const handleAddPanel = () => {
    handleAddLayer({
      id: createId(),
      type: 'panel',
      name: `Panel ${page.layers.length + 1}`,
      x: 10,
      y: 12,
      w: 80,
      h: 36,
      fill: '#e9e1d5',
      stroke: '#2c2722',
      strokeWidth: 2,
      radius: 2,
      opacity: 1,
      visible: true,
    });
    setMobileLeftOpen(false);
  };

  const handleInsertAsset = (asset: StarterAsset) => {
    handleAddLayer({
      id: createId(),
      type: 'image',
      name: asset.title,
      x: 15,
      y: 18,
      w: 70,
      h: 52,
      src: asset.src,
      fit: 'cover',
      alt: asset.alt,
      radius: 2,
      opacity: 1,
      visible: true,
    });
    setMobileLeftOpen(false);
    notify(`Added "${asset.title}" to Page ${pageIndex + 1}.`);
  };

  const handleDuplicateLayer = useCallback(
    (id: string) => {
      const target = page.layers.find((l) => l.id === id);
      if (!target) return;
      const copy = withSafeBoundsSnapshot({
        ...cloneValue(target),
        id: createId(),
        name: `${target.name} copy`,
        x: Math.min(92, target.x + 3),
        y: Math.min(92, target.y + 3),
      });
      mutatePage((p) => ({ ...p, layers: [...p.layers, copy] }), true);
      setSelectedId(copy.id);
    },
    [page.layers, mutatePage],
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      mutatePage((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== id) }), true);
      setSelectedId((cur) => (cur === id ? null : cur));
      setEditingTextId((cur) => (cur === id ? null : cur));
    },
    [mutatePage],
  );

  const handleReorderLayer = (id: string, dir: 'up' | 'down') => {
    mutatePage((p) => {
      const arr = [...p.layers];
      const idx = arr.findIndex((l) => l.id === id);
      const next = dir === 'up' ? idx + 1 : idx - 1;
      if (idx === -1 || next < 0 || next >= arr.length) return p;
      [arr[idx], arr[next]] = [arr[next], arr[idx]];
      return { ...p, layers: arr };
    }, true);
  };

  const handleMoveLayerToIndex = (id: string, toActualIdx: number) => {
    mutatePage((p) => {
      const arr = [...p.layers];
      const fromIdx = arr.findIndex((l) => l.id === id);
      const clampedTo = Math.max(0, Math.min(arr.length - 1, toActualIdx));
      if (fromIdx === -1 || fromIdx === clampedTo) return p;
      const [item] = arr.splice(fromIdx, 1);
      arr.splice(clampedTo, 0, item);
      return { ...p, layers: arr };
    }, true);
  };

  const handleReorderLayerOrder = (id: string, orderMode: 'front' | 'back' | 'up' | 'down') => {
    if (orderMode === 'up' || orderMode === 'down') {
      handleReorderLayer(id, orderMode);
      return;
    }
    handleMoveLayerToIndex(id, orderMode === 'front' ? page.layers.length - 1 : 0);
  };

  const handleAlignLayer = (id: string, align: AlignMode) => {
    const target = page.layers.find((l) => l.id === id);
    if (!target) return;
    const next = alignLayer(
      target,
      align,
      align === 'left' || align === 'right' || align === 'top' || align === 'bottom' ? 7 : 0,
    );
    handleUpdateLayer(id, { x: next.x, y: next.y }, true);
  };

  const handlePickEyedropperColor = (hex: string) => {
    const target = eyedropperTarget;
    setEyedropperTarget(null);
    if (!target) return;
    if (target === 'page-bg') {
      mutatePage((p) => ({ ...p, background: hex }), true);
      notify(`Page background set to ${hex}.`);
      return;
    }
    if (!selectedLayer) return;
    if (target === 'text' || target === 'layer-fill') {
      handleUpdateLayer(selectedLayer.id, { fill: hex }, true);
      notify(`Sampled ${hex}.`);
    } else if (target === 'layer-stroke') {
      handleUpdateLayer(
        selectedLayer.id,
        {
          stroke: hex,
          strokeWidth:
            selectedLayer.strokeWidth && selectedLayer.strokeWidth > 0
              ? selectedLayer.strokeWidth
              : 2,
        },
        true,
      );
      notify(`Stroke color set to ${hex}.`);
    }
  };

  const handleInsertStoryMention = (
    layerId: string,
    match: StoryMentionMatch,
    entry: StoryBibleEntry,
  ) => {
    const target = page.layers.find((l) => l.id === layerId && l.type === 'text');
    if (!target) return;
    const applied = applyStoryMention(
      target.text || '',
      target.textSpans,
      match.triggerStart,
      match.triggerEnd,
      entry.name,
    );
    setPendingCaretPos(applied.caretPos);
    handleUpdateLayer(
      layerId,
      { text: applied.nextText, textSpans: applied.nextSpans },
      true,
    );
    window.setTimeout(() => setPendingCaretPos(null), 120);
  };

  const handleQuickAddBibleEntry = (
    layerId: string,
    match: StoryMentionMatch,
    rawName: string,
    rawSynopsis?: string,
  ) => {
    const name = rawName.trim();
    if (!name) return;
    const synopsis = (rawSynopsis || '').trim();
    const entry: StoryBibleEntry = {
      id: createId(),
      category: match.category,
      name,
      synopsis,
    };
    setBook((prev) => {
      const current = normalizeStoryBible(prev.storyBible);
      const list = current[match.category] || [];
      return {
        ...prev,
        storyBible: {
          ...current,
          [match.category]: [entry, ...list],
        },
      };
    });
    handleInsertStoryMention(layerId, match, entry);
    notify(`Saved "${name}" to Story Bible (${match.category}).`);
  };

  const handleReplaceDrawingFragments = useCallback(
    (
      layerId: string,
      fragments: Array<{
        x: number;
        y: number;
        w: number;
        h: number;
        path: string;
        nodes: DrawingNode[];
      }>,
    ) => {
      mutatePage((p) => {
        const idx = p.layers.findIndex((l) => l.id === layerId);
        if (idx === -1) return p;
        const original = p.layers[idx];
        const nextLayers = [...p.layers];
        if (fragments.length === 0) {
          nextLayers.splice(idx, 1);
        } else {
          const replacements: Layer[] = fragments.map((frag, fragIdx) => ({
            ...cloneValue(original),
            id: fragIdx === 0 ? original.id : createId(),
            name: fragIdx === 0 ? original.name : `${original.name} part`,
            x: frag.x,
            y: frag.y,
            w: frag.w,
            h: frag.h,
            path: frag.path,
            nodes: frag.nodes,
          }));
          nextLayers.splice(idx, 1, ...replacements);
        }
        return { ...p, layers: nextLayers };
      }, true);
      if (fragments.length === 0) {
        setSelectedId((cur) => (cur === layerId ? null : cur));
      }
    },
    [mutatePage],
  );

  const handleEraseDrawingMask = useCallback(
    (layerId: string, erasePaths: Array<{ d: string; width: number }>) => {
      mutatePage(
        (p) => ({
          ...p,
          layers: p.layers.map((l) => (l.id === layerId ? { ...l, erasePaths } : l)),
        }),
        false,
      );
    },
    [mutatePage],
  );

  const handleBulkDeleteLayers = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      mutatePage(
        (p) => ({ ...p, layers: p.layers.filter((l) => !idSet.has(l.id)) }),
        true,
      );
      setSelectedId((cur) => (cur && idSet.has(cur) ? null : cur));
      notify(`Deleted ${ids.length} ${ids.length === 1 ? 'layer' : 'layers'}.`);
    },
    [mutatePage, notify],
  );

  const handleBulkToggleLockLayers = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      mutatePage((p) => {
        const targets = p.layers.filter((l) => idSet.has(l.id));
        const allLocked = targets.length > 0 && targets.every((l) => l.locked);
        return {
          ...p,
          layers: p.layers.map((l) => (idSet.has(l.id) ? { ...l, locked: !allLocked } : l)),
        };
      }, true);
    },
    [mutatePage],
  );

  const handleGroupLayers = useCallback(
    (ids: string[]) => {
      if (ids.length < 2) return;
      const idSet = new Set(ids);
      const groupId = createId();
      mutatePage((p) => {
        const groups = { ...(p.layerGroups || {}) };
        const count = Object.keys(groups).length + 1;
        groups[groupId] = { name: `Group ${count}`, collapsed: false };
        return {
          ...p,
          layerGroups: groups,
          layers: p.layers.map((l) => (idSet.has(l.id) ? { ...l, groupId } : l)),
        };
      }, true);
      notify(`Grouped ${ids.length} layers.`);
    },
    [mutatePage, notify],
  );

  const handleUngroupLayer = useCallback(
    (groupId: string) => {
      mutatePage((p) => {
        const groups = { ...(p.layerGroups || {}) };
        delete groups[groupId];
        return {
          ...p,
          layerGroups: groups,
          layers: p.layers.map((l) => (l.groupId === groupId ? { ...l, groupId: undefined } : l)),
        };
      }, true);
      notify('Ungrouped layers.');
    },
    [mutatePage, notify],
  );

  const handleToggleGroupCollapsed = useCallback(
    (groupId: string) => {
      mutatePage((p) => {
        const groups = { ...(p.layerGroups || {}) };
        const cur = groups[groupId] || { name: 'Group', collapsed: false };
        groups[groupId] = { ...cur, collapsed: !cur.collapsed };
        return { ...p, layerGroups: groups };
      }, false);
    },
    [mutatePage],
  );


  const handleTripleTapLinkedText = useCallback(
    (layerId: string) => {
      const target = page.layers.find((l) => l.id === layerId && l.type === 'text');
      const chainId = target?.linkedChainId;
      if (!target || !chainId) return;
      const linkedPages = book.pages
        .map((p, idx) => ({ id: p.id, index: idx, name: p.name, p }))
        .filter(({ p }) => p.layers.some((l) => l.linkedChainId === chainId));
      if (linkedPages.length <= 1) return;
      setChainScopeChoice((prev) => {
        const next = { ...prev };
        delete next[chainId];
        return next;
      });
      setScopeSelectedPages(linkedPages.map((lp) => lp.id));
      setPendingScopePrompt({
        chainId,
        layerName: target.name,
        sourcePageId: page.id,
        sharedPatch: {},
        pages: linkedPages.map(({ id: pid, index, name }) => ({ id: pid, index, name })),
      });
    },
    [book.pages, page.id, page.layers],
  );

  const handleAddPage = () => {
    pushHistory();
    const newPage: BookPage = {
      id: createId(),
      name: `Page ${book.pages.length + 1}`,
      background: '#fffdf8',
      layers: [],
    };
    setBook((prev) => ({ ...prev, pages: [...prev.pages, newPage] }));
    setPageIndex(book.pages.length);
    setSelectedId(null);
    notify(`Added Page ${book.pages.length + 1}.`);
  };

  const handleDuplicatePage = (idx: number) => {
    pushHistory();
    const source = book.pages[idx];
    const copy: BookPage = {
      ...cloneValue(source),
      id: createId(),
      name: `${source.name} copy`,
      layers: source.layers.map((l) => ({ ...cloneValue(l), id: createId() })),
    };
    setBook((prev) => {
      const pages = [...prev.pages];
      pages.splice(idx + 1, 0, copy);
      return { ...prev, pages };
    });
    setPageIndex(idx + 1);
    setSelectedId(null);
  };

  const handleMovePageToIndex = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx) return;
      pushHistory();
      setBook((prev) => {
        const clampedFrom = Math.max(0, Math.min(prev.pages.length - 1, fromIdx));
        const clampedTo = Math.max(0, Math.min(prev.pages.length - 1, toIdx));
        if (clampedFrom === clampedTo) return prev;
        const pages = [...prev.pages];
        const [moved] = pages.splice(clampedFrom, 1);
        pages.splice(clampedTo, 0, moved);
        return { ...prev, pages };
      });
      setPageIndex((cur) => {
        if (cur === fromIdx) return toIdx;
        if (fromIdx < cur && toIdx >= cur) return cur - 1;
        if (fromIdx > cur && toIdx <= cur) return cur + 1;
        return cur;
      });
      setSelectedId(null);
    },
    [pushHistory],
  );

  const handleMovePage = (idx: number, dir: 'up' | 'down') => {
    const target = dir === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= book.pages.length) return;
    handleMovePageToIndex(idx, target);
  };

  const handleDeleteUploadedAsset = useCallback(
    (id: string) => {
      setUploadedAssets((prev) => prev.filter((a) => a.id !== id));
      notify('Removed upload from library.');
    },
    [notify],
  );

  const handleDeletePage = (idx: number) => {
    if (book.pages.length <= 1) return;
    pushHistory();
    setBook((prev) => ({
      ...prev,
      pages: prev.pages.filter((_, i) => i !== idx),
    }));
    setPageIndex((cur) => Math.max(0, cur >= idx ? cur - 1 : cur));
    setSelectedId(null);
    notify('Page deleted.');
  };

  const handleSaveAsTemplate = async (name: string) => {
    const tpl: CustomTemplate = {
      id: createId(),
      name,
      category: 'Custom',
      savedAt: new Date().toISOString(),
      book: cloneValue(book),
    };
    const next = [tpl, ...customTemplates];
    setCustomTemplates(next);
    const saved = await idbSet(TEMPLATES_STORAGE_KEY, next);
    if (saved.ok) {
      notify(`Saved template "${name}".`);
    } else {
      notify('Could not save template — device storage may be full.');
    }
  };

  const handleDeleteCustomTemplate = async (id: string) => {
    const next = customTemplates.filter((t) => t.id !== id);
    setCustomTemplates(next);
    await idbSet(TEMPLATES_STORAGE_KEY, next);
    notify('Template removed.');
  };

  const commitImageDataUrl = (dataUrl: string, cleanName: string) => {
    if (replaceImageTargetRef.current) {
      handleUpdateLayer(replaceImageTargetRef.current, { src: dataUrl, name: cleanName }, true);
      replaceImageTargetRef.current = null;
      notify(`Replaced image with "${cleanName}".`);
    } else {
      setUploadedAssets((prev) => [
        { id: createId(), title: cleanName, category: 'Upload', src: dataUrl, alt: '' },
        ...prev,
      ]);
      handleAddLayer({
        id: createId(),
        type: 'image',
        name: cleanName,
        x: 15,
        y: 16,
        w: 70,
        h: 52,
        src: dataUrl,
        fit: 'contain',
        alt: '',
        opacity: 1,
        visible: true,
      });
      setMobileLeftOpen(false);
      notify(`Uploaded "${cleanName}". Remember to add alt text in the Inspector.`);
    }
  };

  const triggerImagePicker = async (replaceLayerId: string | null) => {
    replaceImageTargetRef.current = replaceLayerId;
    const nativePick = await pickImageViaNative();
    if (nativePick === 'cancelled') {
      replaceImageTargetRef.current = null;
      return;
    }
    if (nativePick) {
      const cleanName = nativePick.name.replace(/\.[^.]+$/, '') || 'Photo';
      commitImageDataUrl(nativePick.dataUrl, cleanName);
      return;
    }
    imageInputRef.current?.click();
  };

  const handleReplaceLayer = (id: string) => {
    const target = page.layers.find((l) => l.id === id);
    if (!target) return;
    if (target.type === 'image') {
      void triggerImagePicker(id);
    } else {
      setSelectedId(id);
      setLeftTab('create');
      notify(`Select a new item from Create to replace "${target.name}".`);
    }
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) {
      input.value = '';
      return;
    }
    try {
      const dataUrl = await compressImageFile(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded image';
      commitImageDataUrl(dataUrl, cleanName);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      input.value = '';
    }
  };

  const handleSvgFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) {
      input.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      input.value = '';
      notify('SVG file exceeds 10 MB. Please choose a smaller vector file.');
      return;
    }
    try {
      // Kick off resilient read immediately before clearing input or yielding
      const rawSvg = await readFileAsTextResilient(file);
      if (!/<svg[\s>]/i.test(rawSvg)) {
        throw new Error('That file does not contain valid SVG vector artwork (<svg> tag missing).');
      }
      const dataUrl = svgMarkupToDataUrl(rawSvg);
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Vector artwork';
      commitImageDataUrl(dataUrl, cleanName);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not read this SVG vector file.');
    } finally {
      input.value = '';
    }
  };

  const handleProjectImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) {
      input.value = '';
      return;
    }
    const lowerName = (file.name || '').toLowerCase();
    if (/\.(pdf|epub)$/.test(lowerName)) {
      input.value = '';
      notify(
        'PDF and EPUB exports cannot be reopened for editing. Choose a saved .sfz or .json backup.',
      );
      return;
    }
    if (/\.(svg|png|jpe?g|webp|gif)$/.test(lowerName)) {
      input.value = '';
      notify('That is an image file. Use Upload image or Import SVG to add it to your page.');
      return;
    }
    if (/\.(txt|md|rtf|html?)$/.test(lowerName)) {
      input.value = '';
      notify('Exported text files cannot be reopened as a project. Choose a .sfz or .json backup.');
      return;
    }
    try {
      const rawCandidate = await parseImportedBookFile(file);
      const issues = validateBook(rawCandidate);
      if (issues.some((i) => i.severity === 'error')) {
        notify(`Invalid project: ${issues[0].message}`);
        return;
      }
      const candidate = normalizeBookDocument(rawCandidate);
      if (!candidate || !isValidBook(candidate)) {
        notify('Invalid project format.');
        return;
      }
      pushHistory();
      setBook(candidate);
      setPageIndex(0);
      setSelectedId(null);
      setMode('studio');
      notify(`Opened "${candidate.title || 'Project'}".`);
    } catch {
      notify('Could not read this file. Please choose a valid SwindleForge .sfz or .json backup.');
    } finally {
      input.value = '';
    }
  };

  const handleFontUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) {
      input.value = '';
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      input.value = '';
      notify('Font file exceeds 2.5 MB. Please choose a smaller .ttf, .otf, or .woff2 file.');
      return;
    }
    try {
      const blob = await detachFileToBlob(file, file.type || 'font/ttf');
      const dataUrl = await blobToDataUrl(blob);
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Custom Font';
      const family = `SF_${cleanName.replace(/[^a-z0-9]/gi, '_')}_${Date.now().toString(36).slice(-4)}`;
      const face = new FontFace(family, `url(${dataUrl})`);
      await face.load();
      document.fonts.add(face);
      const nextFont: UploadedFont = { name: cleanName, family, dataUrl };
      setUploadedFonts((prev) => {
        const next = [...prev.filter((f) => f.name !== cleanName), nextFont];
        void idbSet(CUSTOM_FONTS_STORAGE_KEY, next);
        return next;
      });
      if (selectedLayer?.type === 'text') {
        handleUpdateLayer(selectedLayer.id, { fontFamily: `"${family}", serif` }, true);
        notify(`Imported and applied font "${cleanName}".`);
      } else {
        notify(`Imported font "${cleanName}". Select any text layer to use it.`);
      }
    } catch {
      notify('Could not load this font file. Try a valid .ttf, .otf, .woff, or .woff2 file.');
    } finally {
      input.value = '';
    }
  };

  // Global keyboard shortcuts inside Studio mode
  useEffect(() => {
    if (mode !== 'studio') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (inInput || editingTextId !== null) {
        if (e.key === 'Escape' && editingTextId !== null) {
          setEditingTextId(null);
        }
        return;
      }

      if (e.key === 'Escape') {
        setEyedropperTarget(null);
        setDrawMode(false);
        setSelectedId(null);
        setExportOpen(false);
        return;
      }

      if (!selectedId) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateLayer(selectedId);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteLayer(selectedId);
        return;
      }
      const step = e.shiftKey ? 5 : 1;
      const layerObj = page.layers.find((l) => l.id === selectedId);
      if (!layerObj || layerObj.locked) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleUpdateLayer(selectedId, { x: Math.max(-40, layerObj.x - step) }, true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleUpdateLayer(selectedId, { x: Math.min(100, layerObj.x + step) }, true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleUpdateLayer(selectedId, { y: Math.max(-40, layerObj.y - step) }, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleUpdateLayer(selectedId, { y: Math.min(100, layerObj.y + step) }, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    selectedId,
    editingTextId,
    page.layers,
    handleUndo,
    handleRedo,
    handleDuplicateLayer,
    handleDeleteLayer,
    handleUpdateLayer,
  ]);

  const deferredBook = useDeferredValue(book);

  const hideMobileNav = layoutProfile.isKeyboardOpen || editingTextId !== null;
  const isFocusTextEditing =
    mode === 'studio' &&
    editingTextId !== null &&
    (layoutProfile.isCompactPortrait ||
      layoutProfile.isCompactLandscape ||
      layoutProfile.isKeyboardOpen ||
      viewportMetrics.height <= 560);
  const rootStyle: React.CSSProperties = {
    height: layoutProfile.isKeyboardOpen ? `${viewportMetrics.height}px` : '100dvh',
    transform:
      layoutProfile.isKeyboardOpen && viewportMetrics.offsetTop > 0
        ? `translateY(${viewportMetrics.offsetTop}px)`
        : undefined,
  };

  const handleBookTitleChange = useCallback((nextTitle: string) => {
    const activeTarget = getActiveDeviceTarget();
    setBook((prev) => ({
      ...prev,
      title: nextTitle,
      updatedAt: Date.now(),
      ...(activeTarget || prev.linkedFolderLabel
        ? { linkedFileName: resolveProjectFileName(nextTitle) }
        : {}),
    }));
  }, []);

  const handleSaveButtonClick = useCallback(() => {
    if (isRenderingExport) {
      notify('Export is currently rendering — Save will run right after it finishes.');
      return;
    }
    void flushBookSave(true);
  }, [flushBookSave, isRenderingExport, notify]);

  const handleReconnectFolder = useCallback(() => {
    void reconnectWebDirectoryPermission().then((granted) => {
      if (granted) {
        setWebFolderNeedsReconnect(false);
        void flushBookSave(true);
      } else {
        notify('Folder permission was not granted.');
      }
    });
  }, [flushBookSave, notify]);

  return (
    <div
      style={rootStyle}
      className="flex flex-col overflow-hidden bg-[#f4f2ee] text-[#17191f] dark:bg-[#0f1116] dark:text-[#f2f0ec]"
    >
      {!isFocusTextEditing && (
        <TopBar
          title={book.title}
          onTitleChange={handleBookTitleChange}
          mode={mode}
          onModeChange={(nextMode) => {
            setMode(nextMode);
            setDrawMode(false);
            setEyedropperTarget(null);
            setEditingTextId(null);
          }}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
          onOpenExport={() => setExportOpen(true)}
          onSaveNow={handleSaveButtonClick}
          onOpenProjectsDrawer={() => setDrawerOpen(true)}
          iconPresetId={prefs.iconPresetId}
          saveState={saveState}
          savedLabel={savedLabel}
          compact={layoutProfile.chromeCompact}
        />
      )}

      {mode === 'studio' && (
        <main className="flex min-h-0 flex-1 overflow-hidden">
          <LeftSidebar
            activeTab={leftTab}
            mobileOpen={mobileLeftOpen}
            compactLandscape={layoutProfile.isCompactLandscape}
            toolTabOrder={prefs.toolTabOrder}
            onReorderToolTabs={(nextOrder) => handleUpdatePrefs({ toolTabOrder: nextOrder })}
            onTabChange={setLeftTab}
            onCloseMobile={() => setMobileLeftOpen(false)}
            book={book}
            pageIndex={pageIndex}
            selectedId={selectedId}
            uploadedAssets={uploadedAssets}
            uploadedFonts={uploadedFonts}
            onAddText={handleAddText}
            onAddShape={handleAddShape}
            onAddSymbol={handleAddSymbol}
            onAddPanel={handleAddPanel}
            onStartDraw={() => {
              setDrawMode(true);
              setEyedropperTarget(null);
              setSelectedId(null);
              setMobileLeftOpen(false);
              notify('Drawing mode active — drag across the page to draw.');
            }}
            onTriggerImageUpload={() => {
              void triggerImagePicker(null);
            }}
            onTriggerSvgUpload={() => {
              replaceImageTargetRef.current = null;
              svgInputRef.current?.click();
            }}
            onTriggerFontUpload={() => fontInputRef.current?.click()}
            onInsertAsset={handleInsertAsset}
            onDeleteUploadedAsset={handleDeleteUploadedAsset}
            onSelectLayer={(id) => {
              setSelectedId(id);
              setMobileLeftOpen(false);
            }}
            onUpdateLayer={handleUpdateLayer}
            onInspectLayer={(id) => {
              setSelectedId(id);
              setMobileRightOpen(true);
            }}
            onToggleVisible={(id) => {
              const target = page.layers.find((l) => l.id === id);
              if (target) handleUpdateLayer(id, { visible: target.visible === false ? true : false });
            }}
            onToggleLock={(id) => {
              const target = page.layers.find((l) => l.id === id);
              if (target) handleUpdateLayer(id, { locked: !target.locked });
            }}
            onReorderLayer={handleReorderLayer}
            onMoveLayerToIndex={handleMoveLayerToIndex}
            onDuplicateLayer={handleDuplicateLayer}
            onDeleteLayer={handleDeleteLayer}
            onReplaceLayer={handleReplaceLayer}
            onBulkDeleteLayers={handleBulkDeleteLayers}
            onBulkToggleLockLayers={handleBulkToggleLockLayers}
            onGroupLayers={handleGroupLayers}
            onUngroupLayer={handleUngroupLayer}
            onToggleGroupCollapsed={handleToggleGroupCollapsed}
            onSelectPage={(idx) => {
              setPageIndex(idx);
              setSelectedId(null);
            }}
            onAddPage={handleAddPage}
            onDuplicatePage={handleDuplicatePage}
            onMovePage={handleMovePage}
            onMovePageToIndex={handleMovePageToIndex}
            onDeletePage={handleDeletePage}
            onUpdateBookMeta={(patch) =>
              setBook((prev) => ({ ...prev, meta: { ...prev.meta, ...patch } }))
            }
            onUpdateBookTitle={handleBookTitleChange}
            onUpdatePageSize={(width, height) => {
              pushHistory();
              setBook((prev) => ({ ...prev, pageSize: { width, height, unit: 'in' } }));
            }}
            onUpdateStoryBible={(nextBible: StoryBible) => {
              setBook((prev) => ({ ...prev, storyBible: normalizeStoryBible(nextBible) }));
            }}
            onOpenDeviceFileDialog={() => {
              setMobileLeftOpen(false);
              setDeviceFileDialog({ mode: 'link-existing' });
            }}
            activeFolderLabel={activeFolderLabel}
            webFolderNeedsReconnect={webFolderNeedsReconnect}
            onReconnectWebFolder={handleReconnectFolder}
            onJumpToIssue={(idx, lId) => {
              setPageIndex(idx);
              if (lId) {
                setSelectedId(lId);
                setMobileLeftOpen(false);
              }
            }}
            onSaveAsTemplate={() => {
              setMode('templates');
              setMobileLeftOpen(false);
            }}
            onOpenProjectImport={() => projectInputRef.current?.click()}
            skipAccessibilityChecks={prefs.skipAccessibilityChecks}
            ignoredAccessibilityIds={prefs.ignoredAccessibilityIds}
            onToggleSkipAccessibility={() =>
              handleUpdatePrefs({ skipAccessibilityChecks: !prefs.skipAccessibilityChecks })
            }
            onIgnoreAccessibilityIssue={(issueId) =>
              handleUpdatePrefs({
                ignoredAccessibilityIds: prefs.ignoredAccessibilityIds.includes(issueId)
                  ? prefs.ignoredAccessibilityIds
                  : [...prefs.ignoredAccessibilityIds, issueId],
              })
            }
            onResetIgnoredAccessibility={() => handleUpdatePrefs({ ignoredAccessibilityIds: [] })}
          />

          <CanvasStage
            book={book}
            pageIndex={pageIndex}
            selectedId={selectedId}
            zoom={zoom}
            showGuides={showGuides}
            gridSnap={gridSnap}
            drawMode={drawMode}
            brush={brush}
            showStrip={showStrip}
            layoutPreference={layoutPreference}
            layoutProfile={layoutProfile}
            editingTextId={editingTextId}
            focusTextEditing={isFocusTextEditing}
            uploadedFonts={uploadedFonts}
            storyBible={book.storyBible}
            pendingCaretPos={pendingCaretPos}
            visibleRectGetterRef={visibleRectGetterRef}
            eyedropperTarget={eyedropperTarget}
            canUndo={historyState.past.length > 0}
            canRedo={historyState.future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onTriggerFontUpload={() => fontInputRef.current?.click()}
            onLayoutPreferenceChange={(pref) => {
              setLayoutPreference(pref);
              if (pref === 'landscape') {
                setShowStrip(false);
              }
            }}
            onEditingTextIdChange={handleEditingTextIdChange}
            onZoomChange={setZoom}
            onToggleGuides={() => setShowGuides((g) => !g)}
            onToggleGridSnap={() => setGridSnap((s) => !s)}
            onToggleStrip={() => setShowStrip((s) => !s)}
            onExitDrawMode={() => {
              setDrawMode(false);
              setBrush((b) => ({ ...b, eraser: false }));
              setToast((cur) => (cur && cur.startsWith('Drawing mode') ? null : cur));
            }}
            onBrushChange={setBrush}
            onSelectLayer={setSelectedId}
            onSelectPage={(idx) => {
              setPageIndex(idx);
              setSelectedId(null);
              setEditingTextId(null);
            }}
            onAddPage={handleAddPage}
            onDeletePage={handleDeletePage}
            onSavePage={(idx) => {
              const targetPage = book.pages[idx];
              if (!targetPage) return;
              void exportPageAsImage(targetPage, book, idx + 1, 'png', uploadedFonts)
                .then((res) => {
                  notify(
                    res.save.mode === 'documents' && res.save.location
                      ? `Saved ${res.filename} to ${res.save.location}.`
                      : res.save.mode === 'share'
                        ? `Choose where to save ${res.filename}.`
                        : `Saved ${res.filename}.`,
                  );
                })
                .catch((err) => notify(err instanceof Error ? err.message : 'Could not save page.'));
            }}
            onInspectPage={(idx) => {
              setPageIndex(idx);
              setSelectedId(null);
              setEditingTextId(null);
              setMobileLeftOpen(false);
              setMobileRightOpen(true);
            }}
            onDuplicateLayer={handleDuplicateLayer}
            onDeleteLayer={handleDeleteLayer}
            onInspectLayer={(layerId) => {
              setSelectedId(layerId);
              setEditingTextId(null);
              setMobileLeftOpen(false);
              setMobileRightOpen(true);
            }}
            onReorderLayerOrder={handleReorderLayerOrder}
            onApproveOutOfBounds={(id) => {
              handleUpdateLayer(id, { allowOutOfBounds: true }, true);
              notify('Layer extended past page — keeping full bleed.');
            }}
            onRestoreSafeBounds={(id) => {
              const target = page.layers.find((l) => l.id === id);
              if (!target) return;
              const restored = restoreLayerToSafeBounds(target);
              handleUpdateLayer(
                id,
                {
                  x: restored.x,
                  y: restored.y,
                  w: restored.w,
                  h: restored.h,
                  ...(restored.fontSize !== undefined ? { fontSize: restored.fontSize } : {}),
                  allowOutOfBounds: false,
                },
                true,
              );
              notify(`Restored "${target.name}" back to its saved position.`);
            }}
            onInsertTextAt={handleInsertTextAt}
            onInsertStoryMention={handleInsertStoryMention}
            onQuickAddBibleEntry={handleQuickAddBibleEntry}
            onPickEyedropperColor={handlePickEyedropperColor}
            onCancelEyedropper={() => setEyedropperTarget(null)}
            onTextOverflow={(layerId, text, visibleFraction, minCapacity) => {
              setOverflowPrompt((prev) =>
                prev && prev.layerId === layerId
                  ? prev
                  : { layerId, text, visibleFraction, minCapacity },
              );
            }}
            onBeginInteraction={pushHistory}
            onUpdateLayer={handleUpdateLayer}
            onReplaceDrawingFragments={handleReplaceDrawingFragments}
            onEraseDrawingMask={handleEraseDrawingMask}
            onMovePageToIndex={handleMovePageToIndex}
            show3DBoundingBox={prefs.show3DBoundingBox}
            onTripleTapLinkedText={handleTripleTapLinkedText}
            showGizmo={prefs.showGizmo}
            onToggleGizmo={() => handleUpdatePrefs({ showGizmo: !prefs.showGizmo })}
            onCommitDrawing={({ x, y, w, h, path, nodes }: {
              x: number;
              y: number;
              w: number;
              h: number;
              path: string;
              nodes: DrawingNode[];
            }) => {
              handleAddLayer({
                id: createId(),
                type: 'drawing',
                name: 'Brush stroke',
                x,
                y,
                w,
                h,
                path,
                nodes,
                brushStyle: brush.style,
                fill: brush.color,
                strokeWidth: brush.width,
                opacity: 1,
                visible: true,
              });
              setDrawMode(true);
            }}
            onSnapSelectedToPage={() => {
              const outOfView = page.layers.filter(
                (l) =>
                  l.visible !== false &&
                  !l.locked &&
                  !l.allowOutOfBounds &&
                  isLayerOutOfView(l),
              );
              const targets =
                selectedLayer &&
                !selectedLayer.locked &&
                (isLayerOutOfView(selectedLayer) || outOfView.length === 0)
                  ? [selectedLayer]
                  : outOfView;

              if (targets.length === 0) {
                notify('All layers are already inside the page.');
                return;
              }

              const targetIds = new Set(targets.map((t) => t.id));
              mutatePage(
                (p) => ({
                  ...p,
                  layers: p.layers.map((l) => {
                    if (!targetIds.has(l.id)) return l;
                    const restored = restoreLayerToSafeBounds(l);
                    const patch: Partial<Layer> = {
                      x: restored.x,
                      y: restored.y,
                      w: restored.w,
                      h: restored.h,
                      allowOutOfBounds: false,
                    };
                    if (restored.fontSize !== undefined) patch.fontSize = restored.fontSize;
                    return { ...l, ...patch };
                  }),
                }),
                true,
              );
              setSelectedId(targets[0].id);
              notify(
                targets.length === 1
                  ? `Restored "${targets[0].name}" back onto the canvas.`
                  : `Restored ${targets.length} layers back onto the canvas.`,
              );
            }}
          />

          <RightInspector
            mobileOpen={mobileRightOpen}
            compactLandscape={layoutProfile.isCompactLandscape}
            onCloseMobile={() => setMobileRightOpen(false)}
            book={book}
            page={page}
            selectedLayer={selectedLayer}
            uploadedFonts={uploadedFonts}
            eyedropperTarget={eyedropperTarget}
            onToggleEyedropper={(target) => {
              setEyedropperTarget((cur) => (cur === target ? null : target));
              setDrawMode(false);
              notify('Tap anywhere on the page to pick a color.');
            }}
            onUpdatePage={(patch) => mutatePage((p) => ({ ...p, ...patch }), true)}
            onUpdatePageSize={(width, height) => {
              pushHistory();
              setBook((prev) => ({ ...prev, pageSize: { width, height, unit: 'in' } }));
            }}
            onUpdateLayer={handleUpdateLayer}
            onAlignLayer={handleAlignLayer}
            onReorderLayer={handleReorderLayer}
            onDuplicateLayer={handleDuplicateLayer}
            onDeleteLayer={handleDeleteLayer}
            onReplaceImage={() => {
              if (!selectedLayer) return;
              void triggerImagePicker(selectedLayer.id);
            }}
            onTriggerFontUpload={() => fontInputRef.current?.click()}
            onQuickAddText={() => handleAddText('heading')}
            onQuickAddImage={() => {
              void triggerImagePicker(null);
            }}
            onClearPage={() => {
              mutatePage((p) => ({ ...p, layers: [] }), true);
              setSelectedId(null);
              notify('Cleared all layers from this page.');
            }}
            drawMode={drawMode}
            brush={brush}
            onActivateDrawingTool={(tool) => {
              setEyedropperTarget(null);
              setDrawMode(true);
              setBrush((prev) => ({
                ...prev,
                eraser: tool === 'erase',
                knife: tool === 'knife',
              }));
              notify(
                tool === 'erase'
                  ? 'Eraser active — rub over the drawing stroke to erase smoothly.'
                  : tool === 'knife'
                    ? 'Knife active — swipe across the drawing to split it into pieces.'
                    : 'Drawing brush active — drag on the page to draw.',
              );
            }}
          />
        </main>
      )}

      {mode === 'templates' && (
        <TemplatesView
          customTemplates={customTemplates}
          currentBookTitle={book.title}
          onStartBook={(nextBook) => {
            pushHistory();
            setBook(nextBook);
            setPageIndex(0);
            setSelectedId(null);
            setMode('studio');
            notify(`Opened "${nextBook.title}".`);
          }}
          onRequestBlankBook={() => {
            setBlankGuardOpen(true);
          }}
          onDeleteCustomTemplate={handleDeleteCustomTemplate}
          onSaveCurrentAsTemplate={handleSaveAsTemplate}
        />
      )}

      {mode === 'preview' && (
        <PreviewView
          book={book}
          initialPageIndex={pageIndex}
          onNotify={notify}
          onBackToStudio={() => setMode('studio')}
        />
      )}

      {mode === 'settings' && (
        <SettingsView
          prefs={prefs}
          onUpdatePrefs={handleUpdatePrefs}
          onOpenGuide={() => setStartupModalMode('onboarding')}
          onOpenWhatsNew={() => setStartupModalMode('whats-new')}
          onClearCache={handleClearCache}
        />
      )}

      {/* Mobile Bottom Navigation Bar (ALL Studio Tools + Customizable Order) */}
      {mode === 'studio' && !hideMobileNav && (
        <nav
          aria-label="Mobile studio controls"
          className={`sf-bottom-bar sf-panel relative z-[60] flex shrink-0 items-center justify-between gap-0.5 overflow-x-auto border-t border-neutral-200/90 dark:border-white/[0.08] bg-white dark:bg-[#14171f] px-1 lg:hidden ${
            layoutProfile.isCompactLandscape ? 'h-12' : 'h-14'
          }`}
        >
          {(() => {
            const tabMeta: Record<StudioToolTabId, { label: string; icon: typeof Plus }> = {
              create: { label: 'Create', icon: Plus },
              layers: { label: 'Layers', icon: Layers },
              pages: { label: 'Pages', icon: FilePlus2 },
              assets: { label: 'Assets', icon: ImagePlus },
              bible: { label: 'Bible', icon: BookMarked },
              book: { label: 'Book', icon: BookOpen },
            };
            return prefs.toolTabOrder.map((id) => {
              const { label, icon: Icon } = tabMeta[id];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setLeftTab(id);
                    setMobileRightOpen(false);
                    setMobileLeftOpen(true);
                  }}
                  className={`flex min-w-[46px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium whitespace-nowrap ${
                    mobileLeftOpen && leftTab === id
                      ? 'sf-accent-text text-[#d9a45b]'
                      : 'text-neutral-600 dark:text-neutral-400'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              );
            });
          })()}
          <button
            type="button"
            onClick={() => {
              setMobileLeftOpen(false);
              setMobileRightOpen(true);
            }}
            className={`flex min-w-[46px] flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium whitespace-nowrap ${
              mobileRightOpen ? 'sf-accent-text text-[#d9a45b]' : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Inspect</span>
          </button>
        </nav>
      )}

      <DeviceFileDialog
        open={Boolean(deviceFileDialog)}
        mode={deviceFileDialog?.mode || 'link-existing'}
        book={deviceFileDialog?.blankSeed || book}
        onClose={() => setDeviceFileDialog(null)}
        onCreatedOrLinked={(nextBook, locationLabel) => {
          pushHistory();
          setBook(nextBook);
          setActiveFolderLabel(getActiveFolderDisplayLabel(nextBook));
          setWebFolderNeedsReconnect(false);
          if (deviceFileDialog?.mode === 'create-blank') {
            setPageIndex(0);
            setSelectedId(null);
            setMode('studio');
          }
          setDeviceFileDialog(null);
          notify(`Project folder set: ${locationLabel}.`);
        }}
        onOpenedSavedProject={(openedBook, locationLabel) => {
          pushHistory();
          setBook(openedBook);
          setActiveFolderLabel(getActiveFolderDisplayLabel(openedBook));
          setWebFolderNeedsReconnect(false);
          setPageIndex(0);
          setSelectedId(null);
          setMode('studio');
          setDeviceFileDialog(null);
          notify(`Resumed "${openedBook.title || 'Project'}" from ${locationLabel}.`);
        }}
        onSkipCreateBlank={(title) => {
          pushHistory();
          const blank = createBlankBook(title, 'portrait');
          setBook(blank);
          setPageIndex(0);
          setSelectedId(null);
          setMode('studio');
          setDeviceFileDialog(null);
          notify(`Started "${blank.title}".`);
        }}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        book={book}
        pageIndex={pageIndex}
        uploadedFonts={uploadedFonts}
        activeFolderLabel={activeFolderLabel}
        onOpenDeviceFolder={() => setDeviceFileDialog({ mode: 'link-existing' })}
        onBusyChange={setIsRenderingExport}
        onPrint={() => window.print()}
        onTriggerImport={() => projectInputRef.current?.click()}
        onNotify={notify}
        skipAccessibilityChecks={prefs.skipAccessibilityChecks}
        onToggleSkipAccessibility={() =>
          handleUpdatePrefs({ skipAccessibilityChecks: !prefs.skipAccessibilityChecks })
        }
      />

      {/* Text overflow split / continue prompt */}
      {overflowPrompt && (() => {
        const targetLayer = page.layers.find((l) => l.id === overflowPrompt.layerId && l.type === 'text');
        if (!targetLayer) return null;
        const preferredSplit = Math.max(
          1,
          Math.min(
            overflowPrompt.text.length - 1,
            overflowPrompt.minCapacity > 0 && overflowPrompt.text.length > overflowPrompt.minCapacity
              ? overflowPrompt.minCapacity
              : Math.round(
                  overflowPrompt.text.length *
                    Math.max(0.25, Math.min(0.85, overflowPrompt.visibleFraction)),
                ),
          ),
        );
        const handleContinueOnNewPage = () => {
          const split = splitTextAtBoundary(overflowPrompt.text, targetLayer.textSpans, preferredSplit);
          if (!split.restText.trim()) {
            setOverflowPrompt(null);
            return;
          }
          pushHistory();
          const chainId = targetLayer.linkedChainId || createId();
          const newPageId = createId();
          const contWidth = Math.min(92, Math.max(targetLayer.w, 80));
          const contX = Math.max(4, Math.min(targetLayer.x, 100 - contWidth - 4));
          const contLayer: Layer = {
            ...cloneValue(targetLayer),
            id: createId(),
            linkedChainId: chainId,
            name: targetLayer.name,
            x: contX,
            y: 6,
            w: contWidth,
            h: 88,
            text: split.restText,
            textSpans: split.restSpans,
          };
          const newPage: BookPage = {
            id: newPageId,
            name: `Page ${book.pages.length + 1}`,
            background: page.background || '#fffdf8',
            layers: [contLayer],
          };
          setBook((prev) => {
            const nextPages = [...prev.pages];
            nextPages[pageIndex] = {
              ...nextPages[pageIndex],
              layers: nextPages[pageIndex].layers.map((l) =>
                l.id === targetLayer.id
                  ? { ...l, linkedChainId: chainId, text: split.firstText, textSpans: split.firstSpans }
                  : l,
              ),
            };
            nextPages.splice(pageIndex + 1, 0, newPage);
            return { ...prev, pages: nextPages };
          });
          setPageIndex(pageIndex + 1);
          setSelectedId(contLayer.id);
          setEditingTextId(contLayer.id);
          setOverflowPrompt(null);
          notify(`Continued "${targetLayer.name}" on a new linked page.`);
        };

        const handleSplitSamePage = () => {
          const split = splitTextAtBoundary(
            overflowPrompt.text,
            targetLayer.textSpans,
            Math.round(overflowPrompt.text.length * 0.5),
          );
          if (!split.restText.trim()) {
            setOverflowPrompt(null);
            return;
          }
          pushHistory();
          const chainId = targetLayer.linkedChainId || createId();
          const halfH = Math.max(20, Math.min(44, Math.round(targetLayer.h * 0.48)));
          const secondY = Math.min(96 - halfH, targetLayer.y + halfH + 3);
          const secondLayer: Layer = {
            ...cloneValue(targetLayer),
            id: createId(),
            linkedChainId: chainId,
            name: `${targetLayer.name} (part 2)`,
            x: targetLayer.x,
            y: secondY,
            w: targetLayer.w,
            h: halfH,
            text: split.restText,
            textSpans: split.restSpans,
          };
          mutatePage(
            (p) => ({
              ...p,
              layers: [
                ...p.layers.map((l) =>
                  l.id === targetLayer.id
                    ? { ...l, linkedChainId: chainId, h: halfH, text: split.firstText, textSpans: split.firstSpans }
                    : l,
                ),
                secondLayer,
              ],
            }),
            false,
          );
          setSelectedId(secondLayer.id);
          setEditingTextId(null);
          setOverflowPrompt(null);
          notify('Split text into two linked boxes on this page.');
        };

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Text longer than box"
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          >
            <div className="sf-panel w-full max-w-sm rounded-xl border border-[#d9a45b]/50 bg-white dark:bg-[#171b25] p-5 shadow-2xl space-y-3">
              <h3
                className="text-base font-semibold text-neutral-900 dark:text-[#f2f0ec]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Text is longer than this box
              </h3>
              <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                This box reached its page character limit (
                <span className="font-mono font-semibold">
                  {overflowPrompt.text.length.toLocaleString()} /{' '}
                  {overflowPrompt.minCapacity.toLocaleString()}
                </span>{' '}
                characters). Choose how to continue cleanly in your book:
              </p>
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleContinueOnNewPage}
                  className="w-full rounded-lg bg-[#d9a45b] px-3.5 py-2.5 text-left text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] transition-colors"
                >
                  Continue on a new blank page
                </button>
                <button
                  type="button"
                  onClick={handleSplitSamePage}
                  className="w-full rounded-lg border border-neutral-200 dark:border-white/15 px-3.5 py-2.5 text-left text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:border-[#d9a45b] transition-colors"
                >
                  Split into two boxes on this page
                </button>
                <button
                  type="button"
                  onClick={() => setOverflowPrompt(null)}
                  className="w-full rounded-lg px-3.5 py-2 text-center text-xs text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                >
                  Keep typing in this box
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Storage failure warning banner */}
      {storageWarning && (
        <div
          role="alert"
          className="fixed top-14 left-1/2 z-[65] flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-lg border border-amber-400/50 bg-amber-950/95 px-4 py-2 text-xs font-medium text-amber-100 shadow-xl"
        >
          <span>{storageWarning}</span>
          <button
            type="button"
            onClick={() => setStorageWarning(null)}
            className="underline hover:text-white shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Clean toast notification banner */}
      {toast && !exportOpen && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-5 left-1/2 z-[60] w-max max-w-[92vw] -translate-x-1/2 rounded-lg border border-neutral-200 dark:border-white/15 bg-neutral-900 px-4 py-2 text-center text-xs font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}

      {/* Hidden native file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*,.svg,image/svg+xml"
        onChange={handleImageFile}
        className="hidden"
      />
      <input
        ref={svgInputRef}
        type="file"
        accept=".svg,image/svg+xml,text/xml,application/xml,*/*"
        onChange={handleSvgFile}
        className="hidden"
      />
      <input
        ref={projectInputRef}
        type="file"
        accept=".sfz,.json,.storyforge,application/zip,application/json"
        onChange={handleProjectImport}
        className="hidden"
      />
      <input
        ref={fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        onChange={handleFontUpload}
        className="hidden"
      />

      {/* Projects & Folders Side Drawer (opened by tapping SwindleForge logo) */}
      <ProjectsDrawer
        open={drawerOpen}
        iconPresetId={prefs.iconPresetId}
        bookTitle={book.title}
        pageCount={book.pages.length}
        binding={
          activeFolderLabel
            ? {
                folderLabel: activeFolderLabel,
                activeFileName: resolveProjectFileName(book.title),
              }
            : null
        }
        customTemplates={customTemplates}
        onClose={() => setDrawerOpen(false)}
        onNewBlank={() => setBlankGuardOpen(true)}
        onOpenProjectFile={() => projectInputRef.current?.click()}
        onOpenFolderBrowser={() => setDeviceFileDialog({ mode: 'link-existing' })}
        onLoadTemplate={(tpl) => {
          pushHistory();
          const loaded = normalizeBookDocument(cloneValue(tpl.book));
          if (loaded) {
            setBook(loaded);
            setPageIndex(0);
            setSelectedId(null);
            setMode('studio');
            notify(`Opened "${loaded.title}".`);
          }
        }}
        onDeleteTemplate={(id) => {
          void handleDeleteCustomTemplate(id);
        }}
        onClearCache={() => {
          void handleClearCache();
        }}
      />

      {/* Blank Project Unsaved-Work Guard Modal */}
      {blankGuardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Save before starting a new blank project"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div className="sf-panel w-full max-w-sm rounded-2xl border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#171b25] p-5 shadow-2xl space-y-3 text-neutral-900 dark:text-[#f2f0ec]">
            <h3 className="text-base font-bold" style={{ fontFamily: 'var(--font-display)' }}>
              Save current project first?
            </h3>
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
              Before starting a new blank book file, save &ldquo;{book.title || 'Untitled Storybook'}&rdquo; to your device folder or discard it.
            </p>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setBlankGuardOpen(false);
                  void flushBookSave(true).then(() => {
                    setDeviceFileDialog({
                      mode: 'create-blank',
                      blankSeed: createBlankBook('Untitled Storybook', 'portrait'),
                    });
                  });
                }}
                className="w-full rounded-lg bg-[#d9a45b] sf-accent-bg px-3.5 py-2.5 text-left text-xs font-semibold text-[#111318] hover:opacity-90"
              >
                Save to device folder &amp; create new
              </button>
              <button
                type="button"
                onClick={() => {
                  setBlankGuardOpen(false);
                  setDeviceFileDialog({
                    mode: 'create-blank',
                    blankSeed: createBlankBook('Untitled Storybook', 'portrait'),
                  });
                }}
                className="w-full rounded-lg border border-red-300 dark:border-red-500/40 px-3.5 py-2.5 text-left text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10"
              >
                Discard current work &amp; create new
              </button>
              <button
                type="button"
                onClick={() => setBlankGuardOpen(false)}
                className="w-full rounded-lg px-3.5 py-2 text-center text-xs text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Linked Text Chain Scope Dialog (prompts once; triple-tap linked text to reopen) */}
      {pendingScopePrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Apply linked text edit"
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
        >
          <div className="sf-panel w-full max-w-sm rounded-xl border border-[#d9a45b]/50 bg-white dark:bg-[#171b25] p-5 shadow-2xl space-y-3">
            <h3
              className="text-base font-semibold text-neutral-900 dark:text-[#f2f0ec]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Apply style across linked pages?
            </h3>
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
              “{pendingScopePrompt.layerName}” spans {pendingScopePrompt.pages.length} linked pages.
              Choose once — triple-tap the text later to change this choice.
            </p>
            <div className="max-h-36 overflow-y-auto space-y-1 rounded-lg border border-neutral-200 dark:border-white/10 p-2 text-xs">
              {pendingScopePrompt.pages.map((pg) => {
                const checked = scopeSelectedPages.includes(pg.id);
                return (
                  <label key={pg.id} className="flex items-center gap-2 cursor-pointer py-0.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setScopeSelectedPages((prev) =>
                          e.target.checked
                            ? [...prev, pg.id]
                            : prev.filter((pid) => pid !== pg.id),
                        );
                      }}
                      className="h-3.5 w-3.5 accent-[#d9a45b]"
                    />
                    <span>
                      Page {pg.index + 1} · {pg.name}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="space-y-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const { chainId, sharedPatch } = pendingScopePrompt;
                  setChainScopeChoice((prev) => ({ ...prev, [chainId]: 'all' }));
                  if (Object.keys(sharedPatch).length > 0) {
                    setBook((prev) => ({
                      ...prev,
                      pages: prev.pages.map((p) => ({
                        ...p,
                        layers: p.layers.map((l) =>
                          l.linkedChainId === chainId && l.type === 'text'
                            ? { ...l, ...sharedPatch }
                            : l,
                        ),
                      })),
                    }));
                  }
                  setPendingScopePrompt(null);
                  notify('Applied style to all linked pages.');
                }}
                className="w-full rounded-lg bg-[#d9a45b] px-3.5 py-2 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e]"
              >
                All linked pages
              </button>
              <button
                type="button"
                disabled={scopeSelectedPages.length === 0}
                onClick={() => {
                  const { chainId, sharedPatch } = pendingScopePrompt;
                  const chosen = [...scopeSelectedPages];
                  setChainScopeChoice((prev) => ({ ...prev, [chainId]: chosen }));
                  if (Object.keys(sharedPatch).length > 0) {
                    setBook((prev) => ({
                      ...prev,
                      pages: prev.pages.map((p) =>
                        chosen.includes(p.id)
                          ? {
                              ...p,
                              layers: p.layers.map((l) =>
                                l.linkedChainId === chainId && l.type === 'text'
                                  ? { ...l, ...sharedPatch }
                                  : l,
                              ),
                            }
                          : p,
                      ),
                    }));
                  }
                  setPendingScopePrompt(null);
                  notify(`Applied style to ${chosen.length} selected pages.`);
                }}
                className="w-full rounded-lg border border-[#d9a45b]/60 px-3.5 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-[#d9a45b]/15 disabled:opacity-40"
              >
                Selected pages ({scopeSelectedPages.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  const { chainId } = pendingScopePrompt;
                  setChainScopeChoice((prev) => ({ ...prev, [chainId]: 'this' }));
                  setPendingScopePrompt(null);
                  notify('Future edits apply to this page only.');
                }}
                className="w-full rounded-lg border border-neutral-200 dark:border-white/15 px-3.5 py-2 text-xs text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]"
              >
                Just this page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* First-install App Guide vs Update What's New Carousel */}
      <StartupModals
        mode={startupModalMode}
        iconPresetId={prefs.iconPresetId}
        onDone={() => {
          if (startupModalMode === 'onboarding') {
            markOnboardingCompleted();
          } else if (startupModalMode === 'whats-new') {
            markWhatsNewSeen();
          }
          setStartupModalMode('none');
        }}
      />

      {/* Native Print / Save as PDF Container (deferred & per-page memoized) */}
      <PrintRoot book={deferredBook} />
    </div>
  );
}
