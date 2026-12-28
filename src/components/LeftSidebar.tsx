import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  Folder,
  FolderOpen,
  GripVertical,
  HardDrive,
  Heading1,
  ImagePlus,
  Layers,
  Link2,
  Lock,
  PenTool,
  Plus,
  RefreshCw,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  createId,
  type BookDocument,
  type Layer,
  type ShapeKind,
  type StarterAsset,
  type StoryBible,
  type StoryBibleCategory,
  type StoryBibleEntry,
  type UploadedFont,
} from '../core/model';
import { resolveProjectFileName } from '../core/projectFolder';
import { SHAPE_OPTIONS, SYMBOL_ARROWS, SYMBOL_MARKS } from '../core/shapes';
import {
  normalizeStoryBible,
  STORY_BIBLE_CATEGORIES,
} from '../core/storyBible';
import { PAGE_SIZE_PRESETS, STARTER_ASSETS } from '../core/templates';
import { checkAccessibility } from '../core/validation';
import { LayerContent } from './LayerContent';

export type LeftTab = 'create' | 'layers' | 'pages' | 'assets' | 'bible' | 'book';

interface LeftSidebarProps {
  activeTab: LeftTab;
  mobileOpen: boolean;
  compactLandscape?: boolean;
  toolTabOrder?: LeftTab[];
  onReorderToolTabs?: (nextOrder: LeftTab[]) => void;
  onTabChange: (tab: LeftTab) => void;
  onCloseMobile: () => void;
  book: BookDocument;
  pageIndex: number;
  selectedId: string | null;
  uploadedAssets: StarterAsset[];
  uploadedFonts: UploadedFont[];
  onAddText: (variant: 'heading' | 'body') => void;
  onAddShape: (kind: ShapeKind, is3D?: boolean) => void;
  onAddSymbol?: (symbol: string) => void;
  onAddPanel: () => void;
  onStartDraw: () => void;
  onTriggerImageUpload: () => void;
  onTriggerSvgUpload: () => void;
  onTriggerFontUpload: () => void;
  onInsertAsset: (asset: StarterAsset) => void;
  onDeleteUploadedAsset?: (id: string) => void;
  onSelectLayer: (id: string) => void;
  onUpdateLayer?: (id: string, patch: Partial<Layer>, recordUndo?: boolean) => void;
  onInspectLayer?: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onReorderLayer: (id: string, dir: 'up' | 'down') => void;
  onMoveLayerToIndex?: (id: string, toActualIdx: number) => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onReplaceLayer?: (id: string) => void;
  onBulkDeleteLayers?: (ids: string[]) => void;
  onBulkToggleLockLayers?: (ids: string[]) => void;
  onGroupLayers?: (ids: string[]) => void;
  onUngroupLayer?: (groupId: string) => void;
  onToggleGroupCollapsed?: (groupId: string) => void;
  onSelectPage: (index: number) => void;
  onAddPage: () => void;
  onDuplicatePage: (index: number) => void;
  onMovePage: (index: number, dir: 'up' | 'down') => void;
  onMovePageToIndex?: (fromIdx: number, toIdx: number) => void;
  onDeletePage: (index: number) => void;
  onUpdateBookMeta: (patch: Partial<BookDocument['meta']>) => void;
  onUpdateBookTitle: (title: string) => void;
  onUpdatePageSize: (width: number, height: number) => void;
  onUpdateStoryBible?: (bible: StoryBible) => void;
  onOpenDeviceFileDialog?: () => void;
  activeFolderLabel?: string | null;
  webFolderNeedsReconnect?: boolean;
  onReconnectWebFolder?: () => void;
  onJumpToIssue: (pageIndex: number, layerId?: string) => void;
  onSaveAsTemplate: () => void;
  onOpenProjectImport: () => void;
  skipAccessibilityChecks?: boolean;
  ignoredAccessibilityIds?: string[];
  onToggleSkipAccessibility?: () => void;
  onIgnoreAccessibilityIssue?: (issueId: string) => void;
  onResetIgnoredAccessibility?: () => void;
}

const SidebarPagePreview = memo(function SidebarPagePreview({
  page,
  aspect,
}: {
  page: BookDocument['pages'][number];
  aspect: number;
}) {
  return (
    <div
      style={{
        width: '38px',
        height: `${Math.min(54, Math.round(38 / aspect))}px`,
        background: page.background,
      }}
      className="relative shrink-0 overflow-hidden rounded-[2px] ring-1 ring-black/15"
    >
      {page.layers.map((l) => {
        if (l.visible === false) return null;
        const clip = l.type === 'image' || l.type === 'panel';
        return (
          <div
            key={l.id}
            style={{
              left: `${l.x}%`,
              top: `${l.y}%`,
              width: `${l.w}%`,
              height: `${l.h}%`,
            }}
            className={`absolute ${clip ? 'overflow-hidden' : 'overflow-visible'}`}
          >
            <LayerContent layer={l} scale={38 / 620} />
          </div>
        );
      })}
    </div>
  );
});

const RAIL_ITEMS: Array<{ id: LeftTab; label: string; icon: typeof Layers }> = [
  { id: 'create', label: 'Create', icon: Plus },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'pages', label: 'Pages', icon: FilePlus2 },
  { id: 'assets', label: 'Assets', icon: ImagePlus },
  { id: 'bible', label: 'Bible', icon: BookMarked },
  { id: 'book', label: 'Book', icon: BookOpen },
];

export const LeftSidebar = memo(function LeftSidebar({
  activeTab,
  mobileOpen,
  compactLandscape = false,
  toolTabOrder,
  onReorderToolTabs,
  onTabChange,
  onCloseMobile,
  book,
  pageIndex,
  selectedId,
  uploadedAssets,
  uploadedFonts,
  onAddText,
  onAddShape,
  onAddSymbol,
  onAddPanel,
  onStartDraw,
  onTriggerImageUpload,
  onTriggerSvgUpload,
  onTriggerFontUpload,
  onInsertAsset,
  onDeleteUploadedAsset,
  onSelectLayer,
  onUpdateLayer,
  onInspectLayer,
  onToggleVisible,
  onToggleLock,
  onReorderLayer,
  onMoveLayerToIndex,
  onDuplicateLayer,
  onDeleteLayer,
  onReplaceLayer,
  onBulkDeleteLayers,
  onBulkToggleLockLayers,
  onGroupLayers,
  onUngroupLayer,
  onToggleGroupCollapsed,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onMovePage,
  onMovePageToIndex,
  onDeletePage,
  onUpdateBookMeta,
  onUpdateBookTitle,
  onUpdatePageSize,
  onUpdateStoryBible,
  onOpenDeviceFileDialog,
  activeFolderLabel,
  webFolderNeedsReconnect,
  onReconnectWebFolder,
  onJumpToIssue,
  onSaveAsTemplate,
  onOpenProjectImport,
  skipAccessibilityChecks: propsSkipA11y = false,
  ignoredAccessibilityIds: propsIgnoredA11y = [],
  onToggleSkipAccessibility,
  onIgnoreAccessibilityIssue,
  onResetIgnoredAccessibility,
}: LeftSidebarProps) {
  const [confirmDeletePage, setConfirmDeletePage] = useState<number | null>(null);
  const [pageJumpDraft, setPageJumpDraft] = useState('');
  const [bibleCat, setBibleCat] = useState<StoryBibleCategory>('characters');
  const [newEntryName, setNewEntryName] = useState('');
  const [newEntrySynopsis, setNewEntrySynopsis] = useState('');
  const [bibleSearch, setBibleSearch] = useState('');

  // Hold-and-drag state for Layer Z-order reordering
  const [dragLayerId, setDragLayerId] = useState<string | null>(null);
  const [dragOverRevIdx, setDragOverRevIdx] = useState<number | null>(null);
  const layerListRef = useRef<HTMLUListElement | null>(null);
  const layerDragTimerRef = useRef<number | null>(null);
  const layerDragStartYRef = useRef<number>(0);

  // Hold-and-drag state for Page reordering
  const [dragPageIdx, setDragPageIdx] = useState<number | null>(null);
  const [dragOverPageIdx, setDragOverPageIdx] = useState<number | null>(null);
  const [dragRailTabIdx, setDragRailTabIdx] = useState<number | null>(null);
  const pageListRef = useRef<HTMLDivElement | null>(null);

  // Layers tab overhaul: inline double-click properties, long-press menu, multi-select
  const [expandedLayerId, setExpandedLayerId] = useState<string | null>(null);
  const [layerRowMenuId, setLayerRowMenuId] = useState<string | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  const layerRowHoldTimerRef = useRef<number | null>(null);
  const autoScrollDuringDrag = (el: HTMLElement | null, clientY: number) => {
    let scroller: HTMLElement | null = el?.parentElement || null;
    while (scroller && scroller.scrollHeight <= scroller.clientHeight) {
      scroller = scroller.parentElement;
    }
    if (!scroller) return;
    const rect = scroller.getBoundingClientRect();
    const edge = 48;
    if (clientY < rect.top + edge) scroller.scrollTop -= 12;
    else if (clientY > rect.bottom - edge) scroller.scrollTop += 12;
  };

  const orderedRailItems = useMemo(() => {
    if (!toolTabOrder || toolTabOrder.length === 0) return RAIL_ITEMS;
    const byId = new Map(RAIL_ITEMS.map((item) => [item.id, item]));
    const out: typeof RAIL_ITEMS = [];
    for (const id of toolTabOrder) {
      const found = byId.get(id);
      if (found && !out.includes(found)) out.push(found);
    }
    for (const item of RAIL_ITEMS) {
      if (!out.includes(item)) out.push(item);
    }
    return out;
  }, [toolTabOrder]);

  // Hold-tap delete state for Your uploads (Assets tab)
  const [armedDeleteAssetId, setArmedDeleteAssetId] = useState<string | null>(null);
  const uploadHoldTimerRef = useRef<number | null>(null);
  const uploadHoldStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressAssetClickRef = useRef<string | null>(null);

  useEffect(() => {
    setArmedDeleteAssetId(null);
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (layerDragTimerRef.current !== null) {
        window.clearTimeout(layerDragTimerRef.current);
      }
      if (uploadHoldTimerRef.current !== null) {
        window.clearTimeout(uploadHoldTimerRef.current);
      }
    };
  }, []);

  const page = book.pages[pageIndex] || book.pages[0];
  const reversedLayers = useMemo(() => [...page.layers].reverse(), [page.layers]);
  const rawIssues = useMemo(
    () => (activeTab === 'book' && !propsSkipA11y ? checkAccessibility(book) : []),
    [activeTab, book, propsSkipA11y],
  );
  const issues = useMemo(
    () => rawIssues.filter((issue) => !propsIgnoredA11y.includes(issue.id)),
    [rawIssues, propsIgnoredA11y],
  );
  const ignoredCount = Math.max(0, rawIssues.length - issues.length);
  const aspect = (book.pageSize?.width || 8.5) / (book.pageSize?.height || 11);

  // Windowed pagination slice for 13,000+ page scalability (renders at most 51 thumbnails)
  const WINDOW_RADIUS = 25;
  const totalPages = book.pages.length;
  const pageStart = totalPages > 52 ? Math.max(0, pageIndex - WINDOW_RADIUS) : 0;
  const pageEnd =
    totalPages > 52 ? Math.min(totalPages, pageStart + WINDOW_RADIUS * 2 + 1) : totalPages;
  const visiblePages = book.pages.slice(pageStart, pageEnd);

  const storyBible = useMemo(() => normalizeStoryBible(book.storyBible), [book.storyBible]);
  const activeBibleMeta =
    STORY_BIBLE_CATEGORIES.find((c) => c.id === bibleCat) || STORY_BIBLE_CATEGORIES[0];
  const bibleEntries = (storyBible[bibleCat] || []).filter((entry) => {
    const q = bibleSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.name.toLowerCase().includes(q) || entry.synopsis.toLowerCase().includes(q)
    );
  });

  const handleAddBibleEntry = () => {
    const name = newEntryName.trim();
    if (!name || !onUpdateStoryBible) return;
    const entry: StoryBibleEntry = {
      id: createId(),
      category: bibleCat,
      name,
      synopsis: newEntrySynopsis.trim(),
    };
    const nextBible: StoryBible = {
      ...storyBible,
      [bibleCat]: [entry, ...(storyBible[bibleCat] || [])],
    };
    onUpdateStoryBible(nextBible);
    setNewEntryName('');
    setNewEntrySynopsis('');
  };

  const handleUpdateBibleEntry = (id: string, patch: Partial<StoryBibleEntry>) => {
    if (!onUpdateStoryBible) return;
    const nextBible: StoryBible = {
      ...storyBible,
      [bibleCat]: (storyBible[bibleCat] || []).map((e) =>
        e.id === id ? { ...e, ...patch } : e,
      ),
    };
    onUpdateStoryBible(nextBible);
  };

  const handleDeleteBibleEntry = (id: string) => {
    if (!onUpdateStoryBible) return;
    const nextBible: StoryBible = {
      ...storyBible,
      [bibleCat]: (storyBible[bibleCat] || []).filter((e) => e.id !== id),
    };
    onUpdateStoryBible(nextBible);
  };

  const handlePageJump = () => {
    const num = Number.parseInt(pageJumpDraft, 10);
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(1, Math.min(totalPages, num));
    onSelectPage(clamped - 1);
    setPageJumpDraft('');
  };

  return (
    <>
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className={`fixed inset-x-0 top-0 z-40 bg-black/20 lg:hidden ${
            compactLandscape ? 'bottom-12' : 'bottom-14'
          }`}
        />
      )}

      {/* Desktop Icon Rail (drag to reorder tool tabs directly) */}
      <nav
        aria-label="Studio tools"
        className="sf-panel hidden lg:flex w-[64px] shrink-0 flex-col items-center gap-1 border-r border-neutral-200/90 dark:border-white/[0.08] bg-white dark:bg-[#14171f] py-3"
      >
        {orderedRailItems.map(({ id, label, icon: Icon }, idx) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              draggable={Boolean(onReorderToolTabs)}
              onDragStart={() => setDragRailTabIdx(idx)}
              onDragOver={(e) => {
                if (onReorderToolTabs) e.preventDefault();
              }}
              onDrop={() => {
                if (!onReorderToolTabs || dragRailTabIdx === null || dragRailTabIdx === idx) {
                  setDragRailTabIdx(null);
                  return;
                }
                const next = orderedRailItems.map((it) => it.id);
                const [moved] = next.splice(dragRailTabIdx, 1);
                next.splice(idx, 0, moved);
                onReorderToolTabs(next);
                setDragRailTabIdx(null);
              }}
              onDragEnd={() => setDragRailTabIdx(null)}
              onClick={() => onTabChange(id)}
              title={`${label}${onReorderToolTabs ? ' (drag to reorder)' : ''}`}
              className={`flex w-12 flex-col items-center justify-center gap-1 rounded-lg py-2 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sf-accent)] ${
                dragRailTabIdx === idx
                  ? 'opacity-50'
                  : active
                    ? 'bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                    : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.05] hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Left Panel */}
      <aside
        aria-label="Tool drawer"
        className={`sf-panel fixed z-50 flex shrink-0 flex-col border-neutral-200/90 dark:border-white/[0.08] bg-white dark:bg-[#14171f] transition-transform duration-200 lg:static lg:inset-auto lg:z-auto lg:h-auto lg:max-h-none lg:w-[272px] lg:translate-x-0 lg:translate-y-0 lg:rounded-none lg:border-r lg:border-t-0 lg:shadow-none ${
          compactLandscape
            ? `inset-y-0 bottom-12 left-0 w-[300px] max-w-[76vw] border-r ${
                mobileOpen
                  ? 'translate-x-0 shadow-2xl'
                  : '-translate-x-full pointer-events-none lg:pointer-events-auto'
              }`
            : `inset-x-0 bottom-14 max-h-[50dvh] w-full rounded-t-2xl border-t ${
                mobileOpen
                  ? 'translate-y-0 shadow-2xl'
                  : 'translate-y-[120%] pointer-events-none lg:pointer-events-auto'
              }`
        }`}
      >
        {!compactLandscape && (
          <div aria-hidden="true" className="flex shrink-0 justify-center pt-1.5 pb-0.5 lg:hidden">
            <span className="h-1 w-9 rounded-full bg-neutral-300 dark:bg-white/20" />
          </div>
        )}
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-neutral-200/80 dark:border-white/[0.06] px-4 lg:h-11">
          <h2 className="text-xs font-semibold tracking-wide text-neutral-900 dark:text-neutral-100 capitalize">
            {activeTab === 'bible' ? 'Story Bible' : activeTab}
          </h2>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close panel"
            className="flex h-7 w-7 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/[0.08] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
          {/* CREATE TAB */}
          {activeTab === 'create' && (
            <>
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Typography
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onAddText('heading')}
                    className="flex flex-col items-start gap-1.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] p-3 text-left hover:border-[#d9a45b] transition-colors"
                  >
                    <Heading1 className="h-4 w-4 text-[#d9a45b]" />
                    <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                      Heading
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddText('body')}
                    className="flex flex-col items-start gap-1.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] p-3 text-left hover:border-[#d9a45b] transition-colors"
                  >
                    <Type className="h-4 w-4 text-[#d9a45b]" />
                    <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                      Body text
                    </span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Media &amp; drawing
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onTriggerImageUpload}
                    className="flex flex-col items-start gap-1.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] p-3 text-left hover:border-[#d9a45b] transition-colors"
                  >
                    <ImagePlus className="h-4 w-4 text-[#d9a45b]" />
                    <span className="text-xs font-medium leading-tight text-neutral-900 dark:text-neutral-100">
                      Upload image
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onStartDraw}
                    className="flex flex-col items-start gap-1.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] p-3 text-left hover:border-[#d9a45b] transition-colors"
                  >
                    <PenTool className="h-4 w-4 text-[#d9a45b]" />
                    <span className="text-xs font-medium leading-tight text-neutral-900 dark:text-neutral-100">
                      Freehand brush
                    </span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onTriggerSvgUpload}
                    className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] px-2.5 py-2.5 text-left text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#d9a45b] shrink-0" />
                    <span className="leading-tight whitespace-normal">Import SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={onAddPanel}
                    className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] px-2.5 py-2.5 text-left text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] transition-colors"
                  >
                    <Shapes className="h-3.5 w-3.5 text-[#d9a45b] shrink-0" />
                    <span className="leading-tight whitespace-normal">Comic panel</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Shapes &amp; 2.5D solids
                </h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {SHAPE_OPTIONS.map((item) => (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => onAddShape(item.kind, item.is3D)}
                      className="flex items-center gap-2 rounded-md border border-neutral-200/80 dark:border-white/[0.07] bg-neutral-50/50 dark:bg-white/[0.02] px-2.5 py-2 text-left text-[11px] font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] transition-colors"
                    >
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-[#d9a45b]/80 shrink-0" />
                      <span className="leading-tight whitespace-normal">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {onAddSymbol && (
                <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-4 space-y-2.5">
                  <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                    Symbols &amp; Arrows
                  </h3>
                  <div className="grid grid-cols-6 gap-1">
                    {SYMBOL_ARROWS.map((sym) => (
                      <button
                        key={`arrow-${sym}`}
                        type="button"
                        aria-label={`Insert symbol ${sym}`}
                        data-symbol-btn={sym}
                        onClick={() => onAddSymbol(sym)}
                        className="flex h-8 items-center justify-center rounded border border-neutral-200/80 dark:border-white/[0.08] bg-neutral-50/60 dark:bg-white/[0.03] text-sm font-semibold text-neutral-800 dark:text-neutral-100 hover:border-[#d9a45b] hover:bg-[#d9a45b]/15 transition-colors"
                      >
                        {sym}
                      </button>
                    ))}
                    {SYMBOL_MARKS.map((sym) => (
                      <button
                        key={`mark-${sym}`}
                        type="button"
                        aria-label={`Insert symbol ${sym}`}
                        data-symbol-btn={sym}
                        onClick={() => onAddSymbol(sym)}
                        className="flex h-8 items-center justify-center rounded border border-neutral-200/80 dark:border-white/[0.08] bg-neutral-50/60 dark:bg-white/[0.03] text-sm font-semibold text-neutral-800 dark:text-neutral-100 hover:border-[#d9a45b] hover:bg-[#d9a45b]/15 transition-colors"
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-4 space-y-1.5">
                <button
                  type="button"
                  onClick={onOpenProjectImport}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-neutral-200 dark:border-white/10 px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-[#d9a45b] transition-colors"
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>Open project (.sfz / .json)</span>
                </button>
                <p className="text-center text-[10px] leading-snug text-neutral-500 dark:text-neutral-400">
                  Restores a compressed .sfz archive or .json project backup.
                </p>
              </div>
            </>
          )}

          {/* LAYERS TAB (Double-click inline edit, Long-press menu, Multi-select, Collapsible Groups, Smooth Drag) */}
          {activeTab === 'layers' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 gap-1">
                <span>
                  Page {pageIndex + 1} · {page.layers.length}{' '}
                  {page.layers.length === 1 ? 'layer' : 'layers'}
                </span>
                <div className="flex items-center gap-2">
                  {page.layers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMultiSelectMode((v) => !v);
                        setMultiSelectedIds([]);
                      }}
                      className={`font-medium transition-colors ${
                        multiSelectMode
                          ? 'text-[#9a6b2b] dark:text-[#FFFC00]'
                          : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      {multiSelectMode ? 'Done' : 'Select'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAddText('body')}
                    className="font-medium text-[#9a6b2b] dark:text-[#e5b874] hover:underline"
                  >
                    + Add text
                  </button>
                </div>
              </div>

              {multiSelectMode && (
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#d9a45b]/50 bg-[#d9a45b]/10 p-1.5 text-[10px]">
                  <span className="font-semibold text-[#9a6b2b] dark:text-[#e5b874] px-1">
                    {multiSelectedIds.length} selected
                  </span>
                  <button
                    type="button"
                    disabled={multiSelectedIds.length < 2 || !onGroupLayers}
                    onClick={() => {
                      onGroupLayers?.(multiSelectedIds);
                      setMultiSelectedIds([]);
                      setMultiSelectMode(false);
                    }}
                    className="rounded bg-white/80 dark:bg-white/10 px-2 py-0.5 font-medium hover:bg-[#d9a45b]/25 disabled:opacity-40"
                  >
                    Group
                  </button>
                  <button
                    type="button"
                    disabled={multiSelectedIds.length === 0 || !onBulkToggleLockLayers}
                    onClick={() => {
                      onBulkToggleLockLayers?.(multiSelectedIds);
                    }}
                    className="rounded bg-white/80 dark:bg-white/10 px-2 py-0.5 font-medium hover:bg-[#d9a45b]/25 disabled:opacity-40"
                  >
                    Lock/Unlock
                  </button>
                  <button
                    type="button"
                    disabled={multiSelectedIds.length === 0 || !onBulkDeleteLayers}
                    onClick={() => {
                      onBulkDeleteLayers?.(multiSelectedIds);
                      setMultiSelectedIds([]);
                      setMultiSelectMode(false);
                    }}
                    className="rounded bg-red-500/15 px-2 py-0.5 font-medium text-red-600 dark:text-red-400 hover:bg-red-500/25 disabled:opacity-40"
                  >
                    Delete
                  </button>
                </div>
              )}

              {page.layers.length > 1 && !multiSelectMode && (
                <p className="text-[10px] text-neutral-400 dark:text-neutral-500">
                  Hold <span className="font-semibold">⋮⋮</span> to drag · Double-click row to edit · Long-press for menu.
                </p>
              )}

              {reversedLayers.length === 0 ? (
                <div className="rounded-lg border border-dashed border-neutral-300 dark:border-white/15 p-5 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  This page has no layers yet. Add text, artwork, or shapes from Create.
                </div>
              ) : (
                <ul ref={layerListRef} className="space-y-1">
                  {(() => {
                    const renderedGroupIds = new Set<string>();
                    const groupsMap = page.layerGroups || {};
                    const renderLayerRow = (layer: Layer, revIdx: number, indented = false) => {
                      const active = layer.id === selectedId;
                      const actualIdx = page.layers.length - 1 - revIdx;
                      const isDraggingThis = dragLayerId === layer.id;
                      const isDropTarget =
                        dragLayerId !== null && dragOverRevIdx === revIdx && !isDraggingThis;
                      const isChecked = multiSelectedIds.includes(layer.id);
                      const isInlineOpen = expandedLayerId === layer.id;
                      const isRowMenuOpen = layerRowMenuId === layer.id;

                      return (
                        <li
                          key={layer.id}
                          data-rev-idx={revIdx}
                          className={`rounded-md border transition-colors ${indented ? 'ml-4' : ''} ${
                            isDraggingThis
                              ? 'border-[#d9a45b] bg-[#d9a45b]/20 shadow-md'
                              : isDropTarget
                                ? 'border-t-2 border-t-[#d9a45b] border-transparent bg-[#d9a45b]/10'
                                : active
                                  ? 'border-[#d9a45b] bg-[#d9a45b]/10'
                                  : 'border-transparent hover:bg-neutral-100 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="flex items-center gap-1 px-1.5 py-1.5">
                            {multiSelectMode ? (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                aria-label={`Select ${layer.name}`}
                                onChange={(e) => {
                                  setMultiSelectedIds((prev) =>
                                    e.target.checked
                                      ? [...prev, layer.id]
                                      : prev.filter((id) => id !== layer.id),
                                  );
                                }}
                                className="h-3.5 w-3.5 accent-[#d9a45b] shrink-0"
                              />
                            ) : (
                              page.layers.length > 1 &&
                              onMoveLayerToIndex && (
                                <button
                                  type="button"
                                  aria-label={`Drag ${layer.name} to reorder`}
                                  title="Hold and drag to reorder layer"
                                  style={{ touchAction: 'none' }}
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    layerDragStartYRef.current = e.clientY;
                                    try {
                                      e.currentTarget.setPointerCapture(e.pointerId);
                                    } catch {
                                      // ignore
                                    }
                                    setDragLayerId(layer.id);
                                    setDragOverRevIdx(revIdx);
                                  }}
                                  onPointerMove={(e) => {
                                    if (dragLayerId !== layer.id || !layerListRef.current) return;
                                    autoScrollDuringDrag(layerListRef.current, e.clientY);
                                    const items = Array.from(
                                      layerListRef.current.querySelectorAll('[data-rev-idx]'),
                                    ) as HTMLElement[];
                                    let closestIdx = revIdx;
                                    let closestDist = Infinity;
                                    for (const el of items) {
                                      const r = el.getBoundingClientRect();
                                      const mid = r.top + r.height / 2;
                                      const d = Math.abs(e.clientY - mid);
                                      if (d < closestDist) {
                                        closestDist = d;
                                        closestIdx = Number(el.dataset.revIdx ?? revIdx);
                                      }
                                    }
                                    setDragOverRevIdx(closestIdx);
                                  }}
                                  onPointerUp={() => {
                                    if (dragLayerId === layer.id && dragOverRevIdx !== null) {
                                      const targetActualIdx = page.layers.length - 1 - dragOverRevIdx;
                                      if (targetActualIdx !== actualIdx) {
                                        onMoveLayerToIndex(layer.id, targetActualIdx);
                                      }
                                    }
                                    setDragLayerId(null);
                                    setDragOverRevIdx(null);
                                  }}
                                  onPointerCancel={() => {
                                    setDragLayerId(null);
                                    setDragOverRevIdx(null);
                                  }}
                                  className="cursor-grab active:cursor-grabbing p-1 text-neutral-400 hover:text-[#d9a45b]"
                                >
                                  <GripVertical className="h-3.5 w-3.5" />
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              onClick={() => onToggleVisible(layer.id)}
                              aria-label={layer.visible === false ? `Show ${layer.name}` : `Hide ${layer.name}`}
                              className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                            >
                              {layer.visible === false ? (
                                <EyeOff className="h-3.5 w-3.5 opacity-60" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (multiSelectMode) {
                                  setMultiSelectedIds((prev) =>
                                    prev.includes(layer.id)
                                      ? prev.filter((id) => id !== layer.id)
                                      : [...prev, layer.id],
                                  );
                                } else {
                                  onSelectLayer(layer.id);
                                }
                              }}
                              onDoubleClick={() => {
                                onSelectLayer(layer.id);
                                setExpandedLayerId((cur) => (cur === layer.id ? null : layer.id));
                              }}
                              onPointerDown={() => {
                                if (multiSelectMode) return;
                                if (layerRowHoldTimerRef.current !== null) {
                                  window.clearTimeout(layerRowHoldTimerRef.current);
                                }
                                layerRowHoldTimerRef.current = window.setTimeout(() => {
                                  layerRowHoldTimerRef.current = null;
                                  setLayerRowMenuId(layer.id);
                                }, 480);
                              }}
                              onPointerUp={() => {
                                if (layerRowHoldTimerRef.current !== null) {
                                  window.clearTimeout(layerRowHoldTimerRef.current);
                                  layerRowHoldTimerRef.current = null;
                                }
                              }}
                              onPointerLeave={() => {
                                if (layerRowHoldTimerRef.current !== null) {
                                  window.clearTimeout(layerRowHoldTimerRef.current);
                                  layerRowHoldTimerRef.current = null;
                                }
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setLayerRowMenuId(layer.id);
                              }}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex items-center gap-1 text-xs font-medium text-neutral-900 dark:text-neutral-100">
                                <span className="truncate">{layer.name}</span>
                                {layer.linkedChainId && (
                                  <Link2
                                    className="h-3 w-3 shrink-0 text-[#d9a45b]"
                                    aria-label="Linked text container"
                                  />
                                )}
                              </div>
                              <div className="text-[10px] text-neutral-500 dark:text-neutral-400 capitalize">
                                {layer.type}
                                {layer.linkedChainId ? ' · linked' : ''}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleLock(layer.id)}
                              aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                              className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                            >
                              {layer.locked ? (
                                <Lock className="h-3 w-3 text-[#d9a45b]" />
                              ) : (
                                <Unlock className="h-3 w-3 opacity-60" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={actualIdx >= page.layers.length - 1}
                              onClick={() => onReorderLayer(layer.id, 'up')}
                              aria-label={`Bring ${layer.name} forward`}
                              className="p-0.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white disabled:opacity-25"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={actualIdx <= 0}
                              onClick={() => onReorderLayer(layer.id, 'down')}
                              aria-label={`Send ${layer.name} backward`}
                              className="p-0.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white disabled:opacity-25"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                          </div>

                          {/* Long-press context popup menu */}
                          {isRowMenuOpen && (
                            <div
                              role="menu"
                              className="mx-1.5 mb-1.5 flex flex-wrap items-center gap-1 rounded-lg border border-[#d9a45b]/60 bg-white dark:bg-[#171b25] p-1 text-[10px] shadow-md"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMultiSelectMode(true);
                                  setMultiSelectedIds([layer.id]);
                                  setLayerRowMenuId(null);
                                }}
                                className="rounded px-2 py-1 font-medium hover:bg-[#d9a45b]/20"
                              >
                                Multi-select
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setLayerRowMenuId(null);
                                  onInspectLayer?.(layer.id);
                                }}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium hover:bg-[#d9a45b]/20"
                              >
                                <SlidersHorizontal className="h-3 w-3" />
                                Inspect
                              </button>
                              {onReplaceLayer && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setLayerRowMenuId(null);
                                    onReplaceLayer(layer.id);
                                  }}
                                  className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium hover:bg-[#d9a45b]/20"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  Replace
                                </button>
                              )}
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setLayerRowMenuId(null);
                                  onDeleteLayer(layer.id);
                                }}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-red-600 dark:text-red-400 hover:bg-red-500/15"
                              >
                                <Trash2 className="h-3 w-3" />
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setLayerRowMenuId(null)}
                                className="ml-auto p-1 opacity-60 hover:opacity-100"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          )}

                          {/* Double-click inline compact properties editor (stays in Layers tab!) */}
                          {isInlineOpen && onUpdateLayer && (
                            <div className="mx-1.5 mb-1.5 space-y-1.5 rounded-lg border border-neutral-200 dark:border-white/10 bg-neutral-50/80 dark:bg-white/[0.03] p-2 text-[10px]">
                              <div className="flex items-center gap-1.5">
                                <span className="text-neutral-500 w-10 shrink-0">Name</span>
                                <input
                                  type="text"
                                  value={layer.name}
                                  onChange={(e) => onUpdateLayer(layer.id, { name: e.target.value }, false)}
                                  className="min-w-0 flex-1 rounded border border-neutral-200 dark:border-white/15 bg-white dark:bg-[#11141c] px-1.5 py-0.5 text-[11px] focus:border-[#d9a45b] focus:outline-none"
                                />
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-neutral-500 w-10 shrink-0">Opacity</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={Math.round((layer.opacity ?? 1) * 100)}
                                  onChange={(e) =>
                                    onUpdateLayer(layer.id, { opacity: Number(e.target.value) / 100 }, false)
                                  }
                                  className="flex-1 accent-[#d9a45b]"
                                />
                                <span className="w-8 text-right font-mono tabular-nums">
                                  {Math.round((layer.opacity ?? 1) * 100)}%
                                </span>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    };

                    return reversedLayers.map((layer: Layer, revIdx) => {
                      const gid = layer.groupId;
                      if (!gid) return renderLayerRow(layer, revIdx, false);
                      if (renderedGroupIds.has(gid)) return null;
                      renderedGroupIds.add(gid);
                      const meta = groupsMap[gid] || { name: 'Group', collapsed: false };
                      const members = reversedLayers
                        .map((l, idx) => ({ l, idx }))
                        .filter((x) => x.l.groupId === gid);
                      return (
                        <div key={`grp-${gid}`} className="space-y-1">
                          <div className="flex items-center gap-1 rounded-md border border-neutral-200/80 dark:border-white/10 bg-neutral-100/70 dark:bg-white/[0.04] px-1.5 py-1 text-xs">
                            <button
                              type="button"
                              aria-label={meta.collapsed ? `Expand ${meta.name}` : `Collapse ${meta.name}`}
                              onClick={() => onToggleGroupCollapsed?.(gid)}
                              className="p-0.5 text-neutral-500 hover:text-[#d9a45b]"
                            >
                              {meta.collapsed ? (
                                <ChevronRight className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <Folder className="h-3.5 w-3.5 text-[#d9a45b] shrink-0" />
                            <span className="flex-1 truncate font-semibold text-neutral-800 dark:text-neutral-100">
                              {meta.name}
                            </span>
                            <span className="text-[10px] text-neutral-400 tabular-nums">
                              {members.length}
                            </span>
                            {onUngroupLayer && (
                              <button
                                type="button"
                                onClick={() => onUngroupLayer(gid)}
                                className="rounded px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 hover:text-[#d9a45b]"
                              >
                                Ungroup
                              </button>
                            )}
                          </div>
                          {!meta.collapsed && members.map(({ l, idx }) => renderLayerRow(l, idx, true))}
                        </div>
                      );
                    });
                  })()}
                </ul>
              )}

              {selectedId && !multiSelectMode && (
                <div className="flex items-center gap-2 border-t border-neutral-200/80 dark:border-white/[0.06] pt-3">
                  <button
                    type="button"
                    onClick={() => onDuplicateLayer(selectedId)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-neutral-200 dark:border-white/10 py-1.5 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b]"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLayer(selectedId)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-red-200 dark:border-red-500/30 py-1.5 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* PAGES TAB (Windowed for 13,000+ page scalability) */}
          {activeTab === 'pages' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={onAddPage}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#d9a45b] py-2 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add blank page</span>
              </button>

              {totalPages > 52 && (
                <div className="rounded-lg border border-neutral-200 dark:border-white/10 bg-neutral-50/70 dark:bg-white/[0.03] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[10px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                    <span>Showing pages {pageStart + 1}–{pageEnd}</span>
                    <span className="font-mono font-semibold text-[#9a6b2b] dark:text-[#e5b874]">
                      {totalPages.toLocaleString()} total
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      placeholder={`Jump (1-${totalPages})`}
                      value={pageJumpDraft}
                      onChange={(e) => setPageJumpDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handlePageJump();
                      }}
                      aria-label="Jump to page number"
                      className="min-w-0 flex-1 rounded border border-neutral-200 dark:border-white/12 bg-white dark:bg-[#11141c] px-2 py-1 font-mono text-xs tabular-nums focus:border-[#d9a45b] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handlePageJump}
                      className="rounded bg-[#d9a45b] px-2.5 py-1 text-[11px] font-semibold text-[#111318] hover:bg-[#e5b46e]"
                    >
                      Go
                    </button>
                  </div>
                </div>
              )}

              {totalPages > 1 && onMovePageToIndex && (
                <p className="text-[10px] text-neutral-400 dark:text-neutral-500">
                  Hold <span className="font-semibold">⋮⋮</span> to drag pages or use ↑ / ↓ arrows.
                </p>
              )}

              <div ref={pageListRef} className="space-y-2">
                {visiblePages.map((p, offset) => {
                  const idx = pageStart + offset;
                  const active = idx === pageIndex;
                  const isDraggingThis = dragPageIdx === idx;
                  const isDropTarget =
                    dragPageIdx !== null && dragOverPageIdx === idx && !isDraggingThis;

                  return (
                    <div
                      key={p.id}
                      data-page-idx={idx}
                      className={`rounded-lg border p-2 transition-colors ${
                        isDraggingThis
                          ? 'border-[#d9a45b] bg-[#d9a45b]/20 shadow-md'
                          : isDropTarget
                            ? 'border-t-2 border-t-[#d9a45b] border-neutral-200 dark:border-white/15 bg-[#d9a45b]/10'
                            : active
                              ? 'border-[#d9a45b] bg-[#d9a45b]/10'
                              : 'border-neutral-200 dark:border-white/[0.08] hover:border-neutral-300 dark:hover:border-white/20'
                      }`}
                    >
                      <div className="flex w-full items-center gap-1.5">
                        {totalPages > 1 && onMovePageToIndex && (
                          <button
                            type="button"
                            aria-label={`Drag page ${idx + 1} to reorder`}
                            title="Hold and drag to reorder page"
                            style={{ touchAction: 'none' }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              try {
                                e.currentTarget.setPointerCapture(e.pointerId);
                              } catch {
                                // ignore
                              }
                              setDragPageIdx(idx);
                              setDragOverPageIdx(idx);
                            }}
                            onPointerMove={(e) => {
                              if (dragPageIdx !== idx || !pageListRef.current) return;
                              autoScrollDuringDrag(pageListRef.current, e.clientY);
                              const items = Array.from(
                                pageListRef.current.querySelectorAll('[data-page-idx]'),
                              ) as HTMLElement[];
                              let closestIdx = idx;
                              let closestDist = Infinity;
                              for (const el of items) {
                                const r = el.getBoundingClientRect();
                                const mid = r.top + r.height / 2;
                                const d = Math.abs(e.clientY - mid);
                                if (d < closestDist) {
                                  closestDist = d;
                                  closestIdx = Number(el.dataset.pageIdx ?? idx);
                                }
                              }
                              setDragOverPageIdx(closestIdx);
                            }}
                            onPointerUp={() => {
                              if (
                                dragPageIdx === idx &&
                                dragOverPageIdx !== null &&
                                dragOverPageIdx !== idx
                              ) {
                                onMovePageToIndex(idx, dragOverPageIdx);
                              }
                              setDragPageIdx(null);
                              setDragOverPageIdx(null);
                            }}
                            onPointerCancel={() => {
                              setDragPageIdx(null);
                              setDragOverPageIdx(null);
                            }}
                            className="cursor-grab active:cursor-grabbing p-1 text-neutral-400 hover:text-[#d9a45b] shrink-0"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectPage(idx)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <SidebarPagePreview page={p} aspect={aspect} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-neutral-900 dark:text-neutral-100">
                              {idx + 1}. {p.name}
                            </div>
                            <div className="text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                              {p.layers.length} {p.layers.length === 1 ? 'layer' : 'layers'}
                            </div>
                          </div>
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-end gap-1 border-t border-neutral-200/70 dark:border-white/[0.06] pt-1.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMovePage(idx, 'up')}
                          aria-label={`Move page ${idx + 1} earlier`}
                          className="rounded p-1 text-neutral-500 hover:bg-neutral-200/60 dark:hover:bg-white/10 disabled:opacity-25"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === totalPages - 1}
                          onClick={() => onMovePage(idx, 'down')}
                          aria-label={`Move page ${idx + 1} later`}
                          className="rounded p-1 text-neutral-500 hover:bg-neutral-200/60 dark:hover:bg-white/10 disabled:opacity-25"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicatePage(idx)}
                          aria-label={`Duplicate page ${idx + 1}`}
                          className="rounded p-1 text-neutral-500 hover:bg-neutral-200/60 dark:hover:bg-white/10"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        {totalPages > 1 &&
                          (confirmDeletePage === idx ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeletePage(idx);
                                setConfirmDeletePage(null);
                              }}
                              className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePage(idx)}
                              aria-label={`Delete page ${idx + 1}`}
                              className="rounded p-1 text-neutral-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3 space-y-2">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Page size preset
                </h3>
                <select
                  aria-label="Page size preset"
                  value={`${book.pageSize?.width || 8.5}x${book.pageSize?.height || 11}`}
                  onChange={(e) => {
                    const preset = PAGE_SIZE_PRESETS.find(
                      (p) => `${p.size.width}x${p.size.height}` === e.target.value,
                    );
                    if (preset) onUpdatePageSize(preset.size.width, preset.size.height);
                  }}
                  className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-2 text-xs text-neutral-900 dark:text-neutral-100 focus:border-[#d9a45b] focus:outline-none"
                >
                  {PAGE_SIZE_PRESETS.map((p) => (
                    <option key={p.id} value={`${p.size.width}x${p.size.height}`}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* ASSETS TAB */}
          {activeTab === 'assets' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={onTriggerImageUpload}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-neutral-300 dark:border-white/20 py-3 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b] hover:text-[#d9a45b] transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload your artwork</span>
              </button>

              {uploadedAssets.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                      Your uploads
                    </h3>
                    {onDeleteUploadedAsset && (
                      <span className="text-[10px] text-neutral-400 dark:text-neutral-500">
                        Hold to delete
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {uploadedAssets.map((asset) => {
                      const isArmed = armedDeleteAssetId === asset.id;
                      return (
                        <div
                          key={asset.id}
                          className={`relative overflow-hidden rounded-lg border transition-colors ${
                            isArmed
                              ? 'border-red-500 ring-2 ring-red-500/40'
                              : 'border-neutral-200 dark:border-white/[0.08] hover:border-[#d9a45b]'
                          }`}
                        >
                          <button
                            type="button"
                            onPointerDown={(e) => {
                              if (!onDeleteUploadedAsset) return;
                              if (uploadHoldTimerRef.current !== null) {
                                window.clearTimeout(uploadHoldTimerRef.current);
                              }
                              uploadHoldStartRef.current = { x: e.clientX, y: e.clientY };
                              uploadHoldTimerRef.current = window.setTimeout(() => {
                                uploadHoldTimerRef.current = null;
                                suppressAssetClickRef.current = asset.id;
                                setArmedDeleteAssetId(asset.id);
                                try {
                                  navigator.vibrate?.(16);
                                } catch {
                                  // ignore
                                }
                              }, 420);
                            }}
                            onPointerMove={(e) => {
                              if (!uploadHoldTimerRef.current || !uploadHoldStartRef.current) return;
                              if (
                                Math.hypot(
                                  e.clientX - uploadHoldStartRef.current.x,
                                  e.clientY - uploadHoldStartRef.current.y,
                                ) > 8
                              ) {
                                window.clearTimeout(uploadHoldTimerRef.current);
                                uploadHoldTimerRef.current = null;
                              }
                            }}
                            onPointerUp={() => {
                              if (uploadHoldTimerRef.current !== null) {
                                window.clearTimeout(uploadHoldTimerRef.current);
                                uploadHoldTimerRef.current = null;
                              }
                            }}
                            onPointerCancel={() => {
                              if (uploadHoldTimerRef.current !== null) {
                                window.clearTimeout(uploadHoldTimerRef.current);
                                uploadHoldTimerRef.current = null;
                              }
                            }}
                            onContextMenu={(e) => {
                              if (!onDeleteUploadedAsset) return;
                              e.preventDefault();
                              setArmedDeleteAssetId(asset.id);
                            }}
                            onClick={() => {
                              if (suppressAssetClickRef.current === asset.id) {
                                suppressAssetClickRef.current = null;
                                return;
                              }
                              if (isArmed) return;
                              setArmedDeleteAssetId(null);
                              onInsertAsset(asset);
                            }}
                            className="group w-full text-left"
                          >
                            <div className="aspect-[4/3] overflow-hidden bg-neutral-200 dark:bg-neutral-800">
                              <img
                                src={asset.src}
                                alt={asset.alt}
                                referrerPolicy="no-referrer"
                                draggable={false}
                                className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200 select-none"
                              />
                            </div>
                            <div className="truncate px-2 py-1 text-[10px] font-medium text-neutral-800 dark:text-neutral-200">
                              {asset.title}
                            </div>
                          </button>

                          {isArmed && onDeleteUploadedAsset && (
                            <div
                              role="region"
                              aria-label={`Delete ${asset.title}`}
                              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-black/78 p-2 backdrop-blur-[1px]"
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setArmedDeleteAssetId(null);
                                  onDeleteUploadedAsset(asset.id);
                                }}
                                className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow hover:bg-red-500"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setArmedDeleteAssetId(null);
                                }}
                                className="rounded px-2 py-0.5 text-[10px] font-medium text-neutral-200 hover:bg-white/15"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Studio illustrations
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {STARTER_ASSETS.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => onInsertAsset(asset)}
                      className="group overflow-hidden rounded-lg border border-neutral-200 dark:border-white/[0.08] text-left hover:border-[#d9a45b] transition-colors"
                    >
                      <div className="aspect-[3/4] overflow-hidden bg-neutral-200 dark:bg-neutral-800">
                        <img
                          src={asset.src}
                          alt={asset.alt}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      </div>
                      <div className="px-2 py-1.5">
                        <div className="truncate text-[11px] font-medium text-neutral-900 dark:text-neutral-100">
                          {asset.title}
                        </div>
                        <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                          {asset.category}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3 space-y-2">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Custom fonts
                </h3>
                <button
                  type="button"
                  onClick={onTriggerFontUpload}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-neutral-200 dark:border-white/10 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-[#d9a45b]"
                >
                  <Type className="h-3.5 w-3.5" />
                  <span>Import font (.ttf, .otf, .woff2)</span>
                </button>
                {uploadedFonts.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {uploadedFonts.map((f) => (
                      <li key={f.family} className="truncate">
                        {f.name}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* STORY BIBLE TAB (@/ch, @/lo, @/pr, @/ex, @/ev, @/th) */}
          {activeTab === 'bible' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-[#d9a45b]/35 bg-[#d9a45b]/10 px-2.5 py-2 text-[11px] leading-snug text-neutral-700 dark:text-neutral-200">
                Type <span className="font-mono font-semibold text-[#9a6b2b] dark:text-[#e5b874]">{activeBibleMeta.shortcut}</span> while editing page text to insert any {activeBibleMeta.singular.toLowerCase()} in bold.
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {STORY_BIBLE_CATEGORIES.map((cat) => {
                  const active = cat.id === bibleCat;
                  const count = (storyBible[cat.id] || []).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setBibleCat(cat.id)}
                      className={`flex items-center justify-between gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#d9a45b] bg-[#d9a45b]/15 text-[#9a6b2b] dark:text-[#e5b874]'
                          : 'border-neutral-200 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b]'
                      }`}
                    >
                      <span className="truncate">{cat.label}</span>
                      <span className="shrink-0 whitespace-nowrap font-mono text-[9.5px] opacity-75">
                        {count}·{cat.shortcut}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Add new Story Bible entry */}
              <div className="rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] p-2.5 space-y-2">
                <input
                  type="text"
                  value={newEntryName}
                  onChange={(e) => setNewEntryName(e.target.value)}
                  placeholder={`New ${activeBibleMeta.singular} (${activeBibleMeta.namePlaceholder})`}
                  aria-label={`New ${activeBibleMeta.singular} name`}
                  className="w-full rounded border border-neutral-200 dark:border-white/12 bg-white dark:bg-[#11141c] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={newEntrySynopsis}
                  onChange={(e) => setNewEntrySynopsis(e.target.value)}
                  placeholder={activeBibleMeta.synopsisPlaceholder}
                  aria-label={`New ${activeBibleMeta.singular} synopsis`}
                  className="w-full resize-none rounded border border-neutral-200 dark:border-white/12 bg-white dark:bg-[#11141c] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!newEntryName.trim()}
                  onClick={handleAddBibleEntry}
                  className="flex w-full items-center justify-center gap-1 rounded bg-[#d9a45b] py-1.5 text-xs font-semibold text-[#111318] hover:bg-[#e5b46e] disabled:opacity-45 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add {activeBibleMeta.singular}</span>
                </button>
              </div>

              <input
                type="search"
                value={bibleSearch}
                onChange={(e) => setBibleSearch(e.target.value)}
                aria-label={`Search ${activeBibleMeta.label}`}
                placeholder={`Search ${activeBibleMeta.label.toLowerCase()}…`}
                className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[var(--sf-accent)] focus:outline-none"
              />

              {bibleEntries.length === 0 ? (
                <div className="rounded-lg border border-dashed border-neutral-300 dark:border-white/15 p-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  No {activeBibleMeta.label.toLowerCase()} added yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {bibleEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={entry.name}
                          onChange={(e) =>
                            handleUpdateBibleEntry(entry.id, { name: e.target.value })
                          }
                          aria-label={`${activeBibleMeta.singular} name`}
                          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100 focus:border-[#d9a45b] focus:bg-neutral-50 dark:focus:bg-[#11141c] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteBibleEntry(entry.id)}
                          aria-label={`Delete ${entry.name}`}
                          className="rounded p-1 text-neutral-400 hover:bg-red-500/10 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={entry.synopsis}
                        placeholder="Short synopsis or notes…"
                        onChange={(e) =>
                          handleUpdateBibleEntry(entry.id, { synopsis: e.target.value })
                        }
                        className="w-full resize-none rounded border border-transparent bg-neutral-50/70 dark:bg-white/[0.03] px-1.5 py-1 text-[11px] leading-snug text-neutral-600 dark:text-neutral-300 focus:border-[#d9a45b] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* BOOK & ACCESSIBILITY TAB */}
          {activeTab === 'book' && (
            <div className="space-y-4">
              {onOpenDeviceFileDialog && (
                <div className="rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="shrink-0 font-semibold text-neutral-700 dark:text-neutral-200">
                      Project folder
                    </span>
                    <span className="truncate font-mono text-[10px] text-[#9a6b2b] dark:text-[#e5b874]">
                      {activeFolderLabel || book.linkedFolderLabel || 'App storage'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-neutral-500 dark:text-neutral-400">
                    <span className="shrink-0">Backup file</span>
                    <span className="truncate font-mono text-neutral-700 dark:text-neutral-300">
                      {book.linkedFileName || resolveProjectFileName(book.title)}
                    </span>
                  </div>
                  {webFolderNeedsReconnect && onReconnectWebFolder && (
                    <button
                      type="button"
                      onClick={onReconnectWebFolder}
                      className="flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/10 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Reconnect folder access</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenDeviceFileDialog}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#d9a45b]/60 bg-[#d9a45b]/12 py-1.5 text-xs font-medium text-[#9a6b2b] dark:text-[#e5b874] hover:bg-[#d9a45b]/20 transition-colors"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>{activeFolderLabel || book.linkedFolderLabel ? 'Change / open project folder…' : 'Set project folder & file…'}</span>
                  </button>
                </div>
              )}

              <div className="space-y-2.5">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Book metadata
                </h3>
                <label className="block space-y-1">
                  <span className="text-[11px] text-neutral-600 dark:text-neutral-400">Title</span>
                  <input
                    type="text"
                    value={book.title}
                    onChange={(e) => onUpdateBookTitle(e.target.value)}
                    className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-neutral-600 dark:text-neutral-400">Author</span>
                  <input
                    type="text"
                    value={book.meta?.author || ''}
                    placeholder="Your name"
                    onChange={(e) => onUpdateBookMeta({ author: e.target.value })}
                    className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    Language code
                  </span>
                  <input
                    type="text"
                    value={book.meta?.language || ''}
                    placeholder="en"
                    onChange={(e) => onUpdateBookMeta({ language: e.target.value })}
                    className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 font-mono text-xs focus:border-[#d9a45b] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    Description
                  </span>
                  <textarea
                    rows={3}
                    value={book.meta?.description || ''}
                    onChange={(e) => onUpdateBookMeta({ description: e.target.value })}
                    className="w-full resize-none rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-neutral-600 dark:text-neutral-400">
                    Rights / copyright
                  </span>
                  <input
                    type="text"
                    value={book.meta?.rights || ''}
                    placeholder="© 2026 Author Name"
                    onChange={(e) => onUpdateBookMeta({ rights: e.target.value })}
                    className="w-full rounded-md border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.04] px-2.5 py-1.5 text-xs focus:border-[#d9a45b] focus:outline-none"
                  />
                </label>
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3">
                <button
                  type="button"
                  onClick={onSaveAsTemplate}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#d9a45b]/50 bg-[#d9a45b]/10 py-2 text-xs font-medium text-[#9a6b2b] dark:text-[#e5b874] hover:bg-[#d9a45b]/20 transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Save as reusable template</span>
                </button>
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                    Accessibility check
                  </h3>
                  <div className="flex items-center gap-2">
                    {!propsSkipA11y && (
                      <span className="font-mono text-[10px] tabular-nums text-neutral-500">
                        {issues.length} {issues.length === 1 ? 'note' : 'notes'}
                      </span>
                    )}
                    {onToggleSkipAccessibility && (
                      <button
                        type="button"
                        data-skip-a11y-btn=""
                        onClick={onToggleSkipAccessibility}
                        className="rounded border border-neutral-300 dark:border-white/15 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:text-neutral-300 hover:border-[#d9a45b] hover:text-[#9a6b2b] dark:hover:text-[#e5b874]"
                      >
                        {propsSkipA11y ? 'Enable checks' : 'Skip checks'}
                      </button>
                    )}
                  </div>
                </div>
                {propsSkipA11y ? (
                  <div className="flex items-start gap-2 rounded-lg bg-neutral-100 dark:bg-white/[0.05] p-3 text-xs text-neutral-600 dark:text-neutral-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
                    <span>Accessibility checks are skipped. Contrast and style notes will never block saving or exporting.</span>
                  </div>
                ) : issues.length === 0 ? (
                  <div className="space-y-1.5">
                    <div className="flex items-start gap-2 rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>All active checks look ready for export.</span>
                    </div>
                    {ignoredCount > 0 && onResetIgnoredAccessibility && (
                      <button
                        type="button"
                        onClick={onResetIgnoredAccessibility}
                        className="text-[10px] font-medium text-neutral-500 hover:text-[#d9a45b] hover:underline"
                      >
                        Restore {ignoredCount} ignored {ignoredCount === 1 ? 'note' : 'notes'}
                      </button>
                    )}
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {issues.map((issue) => (
                      <li
                        key={issue.id}
                        className="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] p-2.5 text-[11px] text-neutral-800 dark:text-neutral-200"
                      >
                        <div className="flex items-start gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                          <span>{issue.message}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-3">
                          {issue.pageIndex !== undefined && (
                            <button
                              type="button"
                              onClick={() => onJumpToIssue(issue.pageIndex!, issue.layerId)}
                              className="text-[10px] font-semibold text-[#9a6b2b] dark:text-[#e5b874] hover:underline"
                            >
                              Jump to layer →
                            </button>
                          )}
                          {onIgnoreAccessibilityIssue && (
                            <button
                              type="button"
                              onClick={() => onIgnoreAccessibilityIssue(issue.id)}
                              className="text-[10px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 hover:underline"
                            >
                              Ignore
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                    {ignoredCount > 0 && onResetIgnoredAccessibility && (
                      <li>
                        <button
                          type="button"
                          onClick={onResetIgnoredAccessibility}
                          className="text-[10px] font-medium text-neutral-500 hover:text-[#d9a45b] hover:underline"
                        >
                          Restore {ignoredCount} ignored {ignoredCount === 1 ? 'note' : 'notes'}
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-3 space-y-1.5">
                <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  GitHub links
                </h3>
                <a
                  href="https://prezzy636.github.io/Swindle/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-md border border-neutral-200 dark:border-white/10 px-2.5 py-2 text-xs text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b] hover:text-[#9a6b2b] dark:hover:text-[#e5b874] transition-colors"
                >
                  <span>GitHub Pages site</span>
                  <span aria-hidden="true">↗</span>
                </a>
                <a
                  href="https://github.com/prezzy636/Swindle"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-md border border-neutral-200 dark:border-white/10 px-2.5 py-2 text-xs text-neutral-700 dark:text-neutral-200 hover:border-[#d9a45b] hover:text-[#9a6b2b] dark:hover:text-[#e5b874] transition-colors"
                >
                  <span>Source repository</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
});
