import type { BookDocument } from './model';

export type DeviceRootLocation = 'documents' | 'external' | 'data';

export interface PersistedProjectFolderConfig {
  kind: 'web-dir-handle' | 'web-file-handle' | 'capacitor' | 'folder-label';
  folderPath: string;
  fileName: string;
  directory: DeviceRootLocation;
  projectTitle: string;
  updatedAt: number;
  autoCreated?: boolean;
}

const ACTIVE_FOLDER_STORAGE_KEY = 'storyforge-active-project-folder-v1';

export function sanitizeFileSlug(title: string): string {
  return (
    (title || 'Untitled_Storybook')
      .trim()
      .replace(/[^a-z0-9-_]+/gi, '_')
      .replace(/^_+|_+$/g, '') || 'Untitled_Storybook'
  );
}

/** Normalize a relative folder path into clean forward-slash segments without leading/trailing slashes. */
export function normalizeFolderPath(folderPath: string, fallback = 'Swindle'): string {
  const cleaned = String(folderPath || '')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim().replace(/\.\.+/g, '').replace(/[<>:"|?*]/g, '_'))
    .filter((seg) => seg && seg !== '.');
  return cleaned.length > 0 ? cleaned.join('/') : fallback;
}

/** Canonical compressed project filename synced to the current studio book title. */
export function resolveProjectFileName(title: string): string {
  return `${sanitizeFileSlug(title)}.storyforge.sfz`;
}

/** Default per-project folder inside Documents/Swindle on Android APK. */
export function resolveDefaultNativeFolder(title: string, baseFolder = 'Swindle'): string {
  const base = normalizeFolderPath(baseFolder, 'Swindle');
  const slug = sanitizeFileSlug(title);
  if (base === slug || base.endsWith(`/${slug}`)) return base;
  return `${base}/${slug}`;
}

export function formatDeviceLocationLabel(
  directory: DeviceRootLocation | undefined,
  folderPath: string,
  fileName?: string,
): string {
  const prefix =
    directory === 'external'
      ? 'Storage'
      : directory === 'data'
        ? 'AppStorage'
        : 'Documents';
  const cleanFolder = normalizeFolderPath(folderPath, 'Swindle');
  return fileName ? `${prefix}/${cleanFolder}/${fileName}` : `${prefix}/${cleanFolder}`;
}

export function loadPersistedFolderConfig(): PersistedProjectFolderConfig | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ACTIVE_FOLDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedProjectFolderConfig> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const folderPath = normalizeFolderPath(parsed.folderPath || 'Swindle');
    const projectTitle = typeof parsed.projectTitle === 'string' && parsed.projectTitle.trim()
      ? parsed.projectTitle
      : 'Untitled Storybook';
    const fileName =
      typeof parsed.fileName === 'string' && parsed.fileName.trim()
        ? parsed.fileName
        : resolveProjectFileName(projectTitle);
    const directory: DeviceRootLocation =
      parsed.directory === 'external' || parsed.directory === 'data' ? parsed.directory : 'documents';
    return {
      kind:
        parsed.kind === 'web-dir-handle' ||
        parsed.kind === 'web-file-handle' ||
        parsed.kind === 'capacitor' ||
        parsed.kind === 'folder-label'
          ? parsed.kind
          : 'folder-label',
      folderPath,
      fileName,
      directory,
      projectTitle,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      autoCreated: Boolean(parsed.autoCreated),
    };
  } catch {
    return null;
  }
}

export function savePersistedFolderConfig(config: PersistedProjectFolderConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_FOLDER_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function clearPersistedFolderConfig(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(ACTIVE_FOLDER_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Determine whether the on-disk saved project file from the project folder
 * should be preferred over IndexedDB on app launch / shutdown recovery.
 */
export function selectNewestBookRecovery(
  idbBook: BookDocument | null | undefined,
  diskBook: BookDocument | null | undefined,
): { book: BookDocument | null; source: 'disk' | 'idb' | 'none' } {
  if (!diskBook && !idbBook) return { book: null, source: 'none' };
  if (diskBook && !idbBook) return { book: diskBook, source: 'disk' };
  if (idbBook && !diskBook) return { book: idbBook, source: 'idb' };

  const idbTime = typeof idbBook!.updatedAt === 'number' ? idbBook!.updatedAt : 0;
  const diskTime = typeof diskBook!.updatedAt === 'number' ? diskBook!.updatedAt : 0;

  if (diskTime > idbTime) {
    return { book: diskBook!, source: 'disk' };
  }
  return { book: idbBook!, source: 'idb' };
}
