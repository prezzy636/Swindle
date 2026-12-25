import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  Heading1,
  ImagePlus,
  Layers,
  Lock,
  PenTool,
  Plus,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import type { BookDocument, Layer, ShapeKind, StarterAsset, UploadedFont } from '../core/model';
import { SHAPE_OPTIONS } from '../core/shapes';
import { PAGE_SIZE_PRESETS, STARTER_ASSETS } from '../core/templates';
import { checkAccessibility } from '../core/validation';
import { LayerContent } from './LayerContent';

export type LeftTab = 'create' | 'layers' | 'pages' | 'assets' | 'book';

interface LeftSidebarProps {
  activeTab: LeftTab;
  mobileOpen: boolean;
  compactLandscape?: boolean;
  onTabChange: (tab: LeftTab) => void;
  onCloseMobile: () => void;
  book: BookDocument;
  pageIndex: number;
  selectedId: string | null;
  uploadedAssets: StarterAsset[];
  uploadedFonts: UploadedFont[];
  onAddText: (variant: 'heading' | 'body') => void;
  onAddShape: (kind: ShapeKind, is3D?: boolean) => void;
  onAddPanel: () => void;
  onStartDraw: () => void;
  onTriggerImageUpload: () => void;
  onTriggerSvgUpload: () => void;
  onTriggerFontUpload: () => void;
  onInsertAsset: (asset: StarterAsset) => void;
  onSelectLayer: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onReorderLayer: (id: string, dir: 'up' | 'down') => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onSelectPage: (index: number) => void;
  onAddPage: () => void;
  onDuplicatePage: (index: number) => void;
  onMovePage: (index: number, dir: 'up' | 'down') => void;
  onDeletePage: (index: number) => void;
  onUpdateBookMeta: (patch: Partial<BookDocument['meta']>) => void;
  onUpdateBookTitle: (title: string) => void;
  onUpdatePageSize: (width: number, height: number) => void;
  onJumpToIssue: (pageIndex: number, layerId?: string) => void;
  onSaveAsTemplate: () => void;
  onOpenProjectImport: () => void;
}

const RAIL_ITEMS: Array<{ id: LeftTab; label: string; icon: typeof Layers }> = [
  { id: 'create', label: 'Create', icon: Plus },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'pages', label: 'Pages', icon: FilePlus2 },
  { id: 'assets', label: 'Assets', icon: ImagePlus },
  { id: 'book', label: 'Book', icon: BookOpen },
];

export function LeftSidebar({
  activeTab,
  mobileOpen,
  compactLandscape = false,
  onTabChange,
  onCloseMobile,
  book,
  pageIndex,
  selectedId,
  uploadedAssets,
  uploadedFonts,
  onAddText,
  onAddShape,
  onAddPanel,
  onStartDraw,
  onTriggerImageUpload,
  onTriggerSvgUpload,
  onTriggerFontUpload,
  onInsertAsset,
  onSelectLayer,
  onToggleVisible,
  onToggleLock,
  onReorderLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onMovePage,
  onDeletePage,
  onUpdateBookMeta,
  onUpdateBookTitle,
  onUpdatePageSize,
  onJumpToIssue,
  onSaveAsTemplate,
  onOpenProjectImport,
}: LeftSidebarProps) {
  const [confirmDeletePage, setConfirmDeletePage] = useState<number | null>(null);
  const page = book.pages[pageIndex] || book.pages[0];
  const reversedLayers = [...page.layers].reverse();
  const issues = checkAccessibility(book);
  const aspect = (book.pageSize.width || 8.5) / (book.pageSize.height || 11);

  return (
    <>
      {/* Mobile backdrop (kept light so the book page remains clearly visible) */}
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/20 lg:hidden"
        />
      )}

      {/* Desktop Icon Rail */}
      <nav
        aria-label="Studio tools"
        className="hidden lg:flex w-[64px] shrink-0 flex-col items-center gap-1 border-r border-neutral-200/90 dark:border-white/[0.08] bg-white dark:bg-[#14171f] py-3"
      >
        {RAIL_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`flex w-12 flex-col items-center justify-center gap-1 rounded-lg py-2 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9a45b] ${
                active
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

      {/* Main Left Panel (Compact bottom sheet on phone portrait, slim side sheet on compact landscape, static rail drawer on desktop) */}
      <aside
        aria-label="Tool drawer"
        className={`fixed z-50 flex shrink-0 flex-col border-neutral-200/90 dark:border-white/[0.08] bg-white dark:bg-[#14171f] transition-transform duration-200 lg:static lg:inset-auto lg:z-auto lg:h-auto lg:max-h-none lg:w-[258px] lg:translate-x-0 lg:translate-y-0 lg:rounded-none lg:border-r lg:border-t-0 lg:shadow-none ${
          compactLandscape
            ? `inset-y-0 bottom-11 left-0 w-[240px] max-w-[44vw] border-r ${
                mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full pointer-events-none lg:pointer-events-auto'
              }`
            : `inset-x-0 bottom-14 max-h-[44dvh] w-full rounded-t-2xl border-t ${
                mobileOpen ? 'translate-y-0 shadow-2xl' : 'translate-y-[120%] pointer-events-none lg:pointer-events-auto'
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
            {activeTab}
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
                    <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                      Upload image
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onStartDraw}
                    className="flex flex-col items-start gap-1.5 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] p-3 text-left hover:border-[#d9a45b] transition-colors"
                  >
                    <PenTool className="h-4 w-4 text-[#d9a45b]" />
                    <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                      Freehand brush
                    </span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onTriggerSvgUpload}
                    className="flex items-center gap-2 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] px-3 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#d9a45b] shrink-0" />
                    <span className="truncate">Import SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={onAddPanel}
                    className="flex items-center gap-2 rounded-lg border border-neutral-200 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] px-3 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] transition-colors"
                  >
                    <Shapes className="h-3.5 w-3.5 text-[#d9a45b] shrink-0" />
                    <span className="truncate">Comic panel</span>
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
                      className="flex items-center gap-2 rounded-md border border-neutral-200/80 dark:border-white/[0.07] bg-neutral-50/50 dark:bg-white/[0.02] px-2.5 py-2 text-[11px] font-medium text-neutral-800 dark:text-neutral-200 hover:border-[#d9a45b] transition-colors"
                    >
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-[#d9a45b]/80 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-neutral-200/80 dark:border-white/[0.06] pt-4 space-y-2">
                <button
                  type="button"
                  onClick={onOpenProjectImport}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-neutral-200 dark:border-white/10 px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:border-[#d9a45b] transition-colors"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Open project file</span>
                </button>
              </div>
            </>
          )}

          {/* LAYERS TAB */}
          {activeTab === 'layers' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                <span>
                  Page {pageIndex + 1} · {page.layers.length}{' '}
                  {page.layers.length === 1 ? 'layer' : 'layers'}
                </span>
                <button
                  type="button"
                  onClick={() => onAddText('body')}
                  className="font-medium text-[#9a6b2b] dark:text-[#e5b874] hover:underline"
                >
                  + Add text
                </button>
              </div>

              {reversedLayers.length === 0 ? (
                <div className="rounded-lg border border-dashed border-neutral-300 dark:border-white/15 p-5 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  This page has no layers yet. Add text, artwork, or shapes from Create.
                </div>
              ) : (
                <ul className="space-y-1">
                  {reversedLayers.map((layer: Layer, revIdx) => {
                    const active = layer.id === selectedId;
                    const actualIdx = page.layers.length - 1 - revIdx;
                    return (
                      <li
                        key={layer.id}
                        className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 transition-colors ${
                          active
                            ? 'border-[#d9a45b] bg-[#d9a45b]/10'
                            : 'border-transparent hover:bg-neutral-100 dark:hover:bg-white/[0.04]'
                        }`}
                      >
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
                          onClick={() => onSelectLayer(layer.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-medium text-neutral-900 dark:text-neutral-100">
                            {layer.name}
                          </div>
                          <div className="text-[10px] text-neutral-500 dark:text-neutral-400 capitalize">
                            {layer.type}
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
                      </li>
                    );
                  })}
                </ul>
              )}

              {selectedId && (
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

          {/* PAGES TAB */}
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

              <div className="space-y-2">
                {book.pages.map((p, idx) => {
                  const active = idx === pageIndex;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-lg border p-2 transition-colors ${
                        active
                          ? 'border-[#d9a45b] bg-[#d9a45b]/10'
                          : 'border-neutral-200 dark:border-white/[0.08] hover:border-neutral-300 dark:hover:border-white/20'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPage(idx)}
                        className="flex w-full items-center gap-3 text-left"
                      >
                        <div
                          style={{
                            width: '38px',
                            height: `${Math.min(54, Math.round(38 / aspect))}px`,
                            background: p.background,
                          }}
                          className="relative shrink-0 overflow-hidden rounded-[2px] ring-1 ring-black/15"
                        >
                          {p.layers.map((l) =>
                            l.visible === false ? null : (
                              <div
                                key={l.id}
                                style={{
                                  left: `${l.x}%`,
                                  top: `${l.y}%`,
                                  width: `${l.w}%`,
                                  height: `${l.h}%`,
                                }}
                                className="absolute overflow-hidden"
                              >
                                <LayerContent layer={l} scale={0.08} />
                              </div>
                            ),
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-neutral-900 dark:text-neutral-100">
                            {idx + 1}. {p.name}
                          </div>
                          <div className="text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                            {p.layers.length} {p.layers.length === 1 ? 'layer' : 'layers'}
                          </div>
                        </div>
                      </button>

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
                          disabled={idx === book.pages.length - 1}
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
                        {book.pages.length > 1 &&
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
                  value={`${book.pageSize.width}x${book.pageSize.height}`}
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
                  <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                    Your uploads
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {uploadedAssets.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => onInsertAsset(asset)}
                        className="group overflow-hidden rounded-lg border border-neutral-200 dark:border-white/[0.08] text-left hover:border-[#d9a45b] transition-colors"
                      >
                        <div className="aspect-[4/3] overflow-hidden bg-neutral-200 dark:bg-neutral-800">
                          <img
                            src={asset.src}
                            alt={asset.alt}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        </div>
                        <div className="truncate px-2 py-1 text-[10px] font-medium text-neutral-800 dark:text-neutral-200">
                          {asset.title}
                        </div>
                      </button>
                    ))}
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
                  <span>Import font (.ttf, .woff2)</span>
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

          {/* BOOK & ACCESSIBILITY TAB */}
          {activeTab === 'book' && (
            <div className="space-y-4">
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
                    value={book.meta.author || ''}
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
                    value={book.meta.language || ''}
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
                    value={book.meta.description || ''}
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
                    value={book.meta.rights || ''}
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
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                    Accessibility check
                  </h3>
                  <span className="font-mono text-[10px] tabular-nums text-neutral-500">
                    {issues.length} {issues.length === 1 ? 'note' : 'notes'}
                  </span>
                </div>
                {issues.length === 0 ? (
                  <div className="flex items-start gap-2 rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>All images, contrast ratios, and metadata look ready for EPUB export.</span>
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
                        {issue.pageIndex !== undefined && (
                          <button
                            type="button"
                            onClick={() => onJumpToIssue(issue.pageIndex!, issue.layerId)}
                            className="mt-1.5 text-[10px] font-semibold text-[#9a6b2b] dark:text-[#e5b874] hover:underline"
                          >
                            Jump to layer →
                          </button>
                        )}
                      </li>
                    ))}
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
}
