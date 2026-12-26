import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { BookDocument } from './model';
import { buildCompressedProjectBlob, readCompressedProjectArchive } from './mediaStore';
import {
  blobToBase64,
  isNativePlatform,
  registerActiveFolderWriter,
  type NativeSaveResult,
} from './nativeBridge';
import {
  clearPersistedFolderConfig,
  formatDeviceLocationLabel,
  loadPersistedFolderConfig,
  normalizeFolderPath,
  resolveDefaultNativeFolder,
  resolveProjectFileName,
  savePersistedFolderConfig,
  type DeviceRootLocation,
  type PersistedProjectFolderConfig,
} from './projectFolder';
import { idbGet, idbSet } from './storage';
import { normalizeBookDocument } from './validation';

export type { DeviceRootLocation };
export {
  formatDeviceLocationLabel,
  resolveProjectFileName,
  sanitizeFileSlug,
} from './projectFolder';

export interface BoundDeviceTarget {
  kind: 'web-dir-handle' | 'web-file-handle' | 'capacitor' | 'folder-label';
  fileName: string;
  folderPath: string;
  directory?: DeviceRootLocation;
  autoCreated?: boolean;
}

interface WebPermissionCapableHandle {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

interface WebFileSystemFileHandle extends WebPermissionCapableHandle {
  kind?: 'file';
  name: string;
  createWritable: () => Promise<{
    write: (data: Blob | string) => Promise<void>;
    close: () => Promise<void>;
  }>;
  getFile: () => Promise<File>;
}

interface WebFileSystemDirectoryHandle extends WebPermissionCapableHandle {
  kind?: 'directory';
  name: string;
  getDirectoryHandle: (
    name: string,
    opts?: { create?: boolean },
  ) => Promise<WebFileSystemDirectoryHandle>;
  getFileHandle: (
    name: string,
    opts?: { create?: boolean },
  ) => Promise<WebFileSystemFileHandle>;
  removeEntry?: (name: string) => Promise<void>;
  values?: () => AsyncIterable<WebFileSystemDirectoryHandle | WebFileSystemFileHandle>;
}

const WEB_DIR_HANDLE_IDB_KEY = 'storyforge-device-dir-handle-v1';

let activeWebDirHandle: WebFileSystemDirectoryHandle | null = null;
let activeWebSubfolder = '';
let activeWebFileHandle: WebFileSystemFileHandle | null = null;
let activeCapTarget: BoundDeviceTarget | null = null;
let activeFolderLabelTarget: BoundDeviceTarget | null = null;

function toCapDirectory(loc: DeviceRootLocation | undefined): Directory {
  if (loc === 'external') return Directory.ExternalStorage;
  if (loc === 'data') return Directory.Data;
  return Directory.Documents;
}

async function resolveTargetWebSubdir(
  rootDir: WebFileSystemDirectoryHandle,
  subfolderPath: string,
  create: boolean,
): Promise<WebFileSystemDirectoryHandle> {
  let dir = rootDir;
  const segments = normalizeFolderPath(subfolderPath, '')
    .split('/')
    .filter((s) => Boolean(s) && s !== rootDir.name);
  for (const seg of segments) {
    dir = await dir.getDirectoryHandle(seg, { create });
  }
  return dir;
}

async function checkWebPermission(
  handle: WebPermissionCapableHandle | null,
  requestIfPrompt: boolean,
): Promise<boolean> {
  if (!handle) return false;
  try {
    if (typeof handle.queryPermission === 'function') {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return true;
      if (state === 'prompt' && requestIfPrompt && typeof handle.requestPermission === 'function') {
        const next = await handle.requestPermission({ mode: 'readwrite' });
        return next === 'granted';
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getActiveDeviceTarget(): BoundDeviceTarget | null {
  const cfg = loadPersistedFolderConfig();
  if (activeWebDirHandle) {
    return {
      kind: 'web-dir-handle',
      fileName: cfg?.fileName || 'Untitled_Storybook.storyforge.sfz',
      folderPath: activeWebSubfolder
        ? `${activeWebDirHandle.name}/${activeWebSubfolder}`
        : activeWebDirHandle.name,
      directory: 'documents',
    };
  }
  if (activeWebFileHandle) {
    return {
      kind: 'web-file-handle',
      fileName: activeWebFileHandle.name,
      folderPath: cfg?.folderPath || 'Selected folder',
      directory: 'documents',
    };
  }
  if (activeCapTarget) return activeCapTarget;
  if (activeFolderLabelTarget) return activeFolderLabelTarget;
  if (cfg) {
    return {
      kind: cfg.kind,
      fileName: cfg.fileName,
      folderPath: cfg.folderPath,
      directory: cfg.directory,
      autoCreated: cfg.autoCreated,
    };
  }
  return null;
}

export function getActiveFolderDisplayLabel(book?: BookDocument): string | null {
  const target = getActiveDeviceTarget();
  if (target) {
    if (target.kind === 'capacitor') {
      return formatDeviceLocationLabel(target.directory, target.folderPath);
    }
    return target.folderPath;
  }
  if (book?.linkedFolderLabel) {
    return book.linkedDirectory
      ? formatDeviceLocationLabel(book.linkedDirectory, book.linkedFolderLabel)
      : book.linkedFolderLabel;
  }
  return null;
}

export function clearActiveDeviceTarget(): void {
  activeWebDirHandle = null;
  activeWebSubfolder = '';
  activeWebFileHandle = null;
  activeCapTarget = null;
  activeFolderLabelTarget = null;
  clearPersistedFolderConfig();
  void idbSet(WEB_DIR_HANDLE_IDB_KEY, null);
}

export function hasBrowserDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return typeof w.showDirectoryPicker === 'function' || typeof w.showSaveFilePicker === 'function';
}

export async function needsWebDirectoryReconnect(): Promise<boolean> {
  if (isNativePlatform() || !activeWebDirHandle) return false;
  try {
    if (typeof activeWebDirHandle.queryPermission === 'function') {
      const state = await activeWebDirHandle.queryPermission({ mode: 'readwrite' });
      return state !== 'granted';
    }
  } catch {
    return false;
  }
  return false;
}

export async function reconnectWebDirectoryPermission(): Promise<boolean> {
  if (!activeWebDirHandle) return false;
  return checkWebPermission(activeWebDirHandle, true);
}

/**
 * Restore the persisted folder binding on app launch / reopen (after close or device shutdown).
 * On Android APK with no prior binding, provisions a real default project folder under Documents/Swindle/<Title>.
 */
export async function restorePersistedDeviceTarget(
  bookHint?: BookDocument,
): Promise<BoundDeviceTarget | null> {
  const savedCfg = loadPersistedFolderConfig();

  // Restore Web DirectoryHandle from IndexedDB if running in Chromium
  if (!isNativePlatform() && typeof indexedDB !== 'undefined') {
    try {
      const storedHandle = await idbGet<WebFileSystemDirectoryHandle | null>(WEB_DIR_HANDLE_IDB_KEY);
      if (storedHandle && typeof storedHandle.getFileHandle === 'function') {
        activeWebDirHandle = storedHandle;
        const savedSub = savedCfg?.folderPath || '';
        const prefix = `${storedHandle.name}/`;
        activeWebSubfolder = savedSub.startsWith(prefix)
          ? savedSub.slice(prefix.length)
          : savedSub === storedHandle.name
            ? ''
            : '';
      }
    } catch {
      // ignore IndexedDB handle restore errors
    }
  }

  if (savedCfg) {
    const fileName = bookHint?.title
      ? resolveProjectFileName(bookHint.title)
      : savedCfg.fileName;

    if (isNativePlatform() && Capacitor.isPluginAvailable('Filesystem')) {
      activeCapTarget = {
        kind: 'capacitor',
        folderPath: savedCfg.folderPath,
        fileName,
        directory: savedCfg.directory,
        autoCreated: savedCfg.autoCreated,
      };
      return activeCapTarget;
    }

    if (activeWebDirHandle) {
      return {
        kind: 'web-dir-handle',
        folderPath: savedCfg.folderPath,
        fileName,
        directory: savedCfg.directory,
      };
    }

    activeFolderLabelTarget = {
      kind: 'folder-label',
      folderPath: savedCfg.folderPath,
      fileName,
      directory: savedCfg.directory,
    };
    return activeFolderLabelTarget;
  }

  // Fallback to book's embedded link fields if localStorage was wiped
  if (bookHint?.linkedFolderLabel) {
    const folderPath = normalizeFolderPath(bookHint.linkedFolderLabel, 'Swindle');
    const fileName = resolveProjectFileName(bookHint.title);
    const directory: DeviceRootLocation = bookHint.linkedDirectory || 'documents';
    const cfg: PersistedProjectFolderConfig = {
      kind: isNativePlatform() ? 'capacitor' : 'folder-label',
      folderPath,
      fileName,
      directory,
      projectTitle: bookHint.title || 'Untitled Storybook',
      updatedAt: bookHint.updatedAt || Date.now(),
    };
    savePersistedFolderConfig(cfg);
    if (isNativePlatform()) {
      activeCapTarget = {
        kind: 'capacitor',
        folderPath,
        fileName,
        directory,
      };
      return activeCapTarget;
    }
    activeFolderLabelTarget = {
      kind: 'folder-label',
      folderPath,
      fileName,
      directory,
    };
    return activeFolderLabelTarget;
  }

  // On Android APK, automatically bind a real folder so exports & saves always have a physical project folder
  if (isNativePlatform() && Capacitor.isPluginAvailable('Filesystem')) {
    const title = bookHint?.title || 'Untitled Storybook';
    const folderPath = resolveDefaultNativeFolder(title);
    const fileName = resolveProjectFileName(title);
    try {
      await Filesystem.mkdir({
        path: folderPath,
        directory: Directory.Documents,
        recursive: true,
      });
    } catch {
      // ignore if already exists
    }
    const cfg: PersistedProjectFolderConfig = {
      kind: 'capacitor',
      folderPath,
      fileName,
      directory: 'documents',
      projectTitle: title,
      updatedAt: bookHint?.updatedAt || Date.now(),
      autoCreated: true,
    };
    savePersistedFolderConfig(cfg);
    activeCapTarget = {
      kind: 'capacitor',
      folderPath,
      fileName,
      directory: 'documents',
      autoCreated: true,
    };
    return activeCapTarget;
  }

  return null;
}

/**
 * Write any arbitrary file (exported PDF, EPUB, image, text, or saved .sfz backup)
 * directly into the currently active project folder on the device.
 */
export async function writeNamedBlobToActiveFolder(
  filename: string,
  blob: Blob,
  options?: {
    requestWebPermission?: boolean;
    bookTitleHint?: string;
    deletePreviousFile?: string;
  },
): Promise<NativeSaveResult | null> {
  // 1. Bound Web FileSystemDirectoryHandle (Chrome / Desktop)
  if (activeWebDirHandle) {
    const allowed = await checkWebPermission(
      activeWebDirHandle,
      Boolean(options?.requestWebPermission),
    );
    if (allowed) {
      try {
        const targetDir = activeWebSubfolder
          ? await resolveTargetWebSubdir(activeWebDirHandle, activeWebSubfolder, true)
          : activeWebDirHandle;
        const fileHandle = await targetDir.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();

        if (
          options?.deletePreviousFile &&
          options.deletePreviousFile !== filename &&
          typeof targetDir.removeEntry === 'function'
        ) {
          try {
            await targetDir.removeEntry(options.deletePreviousFile);
          } catch {
            // Non-fatal if old renamed file does not exist
          }
        }

        const folderLabel = activeWebSubfolder
          ? `${activeWebDirHandle.name}/${activeWebSubfolder}`
          : activeWebDirHandle.name;
        return {
          mode: 'directory',
          location: `${folderLabel}/${filename}`,
        };
      } catch {
        // Fall through if directory permission was revoked
      }
    }
  }

  // 2. Native Android Capacitor Filesystem (direct folder write)
  if (isNativePlatform() && Capacitor.isPluginAvailable('Filesystem')) {
    const target =
      activeCapTarget ||
      (await restorePersistedDeviceTarget(
        options?.bookTitleHint
          ? ({ title: options.bookTitleHint } as BookDocument)
          : undefined,
      ));
    if (target) {
      const dirLoc: DeviceRootLocation = target.directory || 'documents';
      const folderPath = normalizeFolderPath(target.folderPath || 'Swindle', 'Swindle');
      const fullPath = `${folderPath}/${filename}`;
      try {
        try {
          await Filesystem.mkdir({
            path: folderPath,
            directory: toCapDirectory(dirLoc),
            recursive: true,
          });
        } catch {
          // Folder may already exist
        }
        const base64 = await blobToBase64(blob);
        await Filesystem.writeFile({
          path: fullPath,
          data: base64,
          directory: toCapDirectory(dirLoc),
          recursive: true,
        });

        if (options?.deletePreviousFile && options.deletePreviousFile !== filename) {
          try {
            await Filesystem.deleteFile({
              path: `${folderPath}/${options.deletePreviousFile}`,
              directory: toCapDirectory(dirLoc),
            });
          } catch {
            // Non-fatal if old renamed file does not exist
          }
        }

        return {
          mode: 'documents',
          location: formatDeviceLocationLabel(dirLoc, folderPath, filename),
        };
      } catch {
        return null;
      }
    }
  }

  return null;
}

// Register active folder writer so ALL exports in nativeBridge/export.ts save into the active folder automatically
registerActiveFolderWriter(async (filename, blob) => {
  return writeNamedBlobToActiveFolder(filename, blob, { requestWebPermission: true });
});

/** List existing subfolders inside a Capacitor root (Documents, External/SD, or App Data). */
export async function listDeviceSubfolders(
  root: DeviceRootLocation = 'documents',
): Promise<string[]> {
  if (!isNativePlatform() || !Capacitor.isPluginAvailable('Filesystem')) {
    return ['Swindle'];
  }
  try {
    await Filesystem.requestPermissions();
  } catch {
    // Scoped storage on Android 11+ may not need legacy write permission for Documents
  }
  try {
    const res = await Filesystem.readdir({
      path: '',
      directory: toCapDirectory(root),
    });
    const dirs = res.files
      .filter((f) => f.type === 'directory')
      .map((f) => f.name)
      .sort((a, b) => a.localeCompare(b));
    return dirs.includes('Swindle') ? dirs : ['Swindle', ...dirs];
  } catch {
    return ['Swindle'];
  }
}

/** Create a subfolder inside Android Documents/External storage (or confirm path on Web). */
export async function createDeviceFolder(
  folderName: string,
  root: DeviceRootLocation = 'documents',
): Promise<{ path: string; created: boolean }> {
  const cleanFolder = normalizeFolderPath(folderName, 'Swindle');
  if (isNativePlatform() && Capacitor.isPluginAvailable('Filesystem')) {
    try {
      await Filesystem.mkdir({
        path: cleanFolder,
        directory: toCapDirectory(root),
        recursive: true,
      });
      return { path: cleanFolder, created: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (/exist/i.test(msg)) return { path: cleanFolder, created: true };
      throw new Error(`Could not create folder "${cleanFolder}" in ${root}.`);
    }
  }
  return { path: cleanFolder, created: false };
}

/**
 * Create a real `.storyforge.sfz` compressed book file in a user-chosen device folder
 * (via Android Capacitor Filesystem or Chrome/Desktop File System Access API) and bind
 * that folder for BOTH saves and all subsequent exports.
 */
export async function createAndBindRealBookFile(
  book: BookDocument,
  options: {
    fileName?: string;
    folderPath?: string;
    directory?: DeviceRootLocation;
    useBrowserFolderPicker?: boolean;
  },
): Promise<{ target: BoundDeviceTarget; locationLabel: string }> {
  const canonicalName = resolveProjectFileName(book.title);
  const rawName = (options.fileName || canonicalName).trim();
  const finalName = rawName.endsWith('.sfz') || rawName.endsWith('.json')
    ? rawName
    : canonicalName;

  const stampedBook: BookDocument = {
    ...book,
    updatedAt: book.updatedAt || Date.now(),
  };
  const { blob } = await buildCompressedProjectBlob(stampedBook);

  // 1. Native Android (Capacitor APK) — real folder & file inside Documents / ExternalStorage / Data
  if (isNativePlatform() && Capacitor.isPluginAvailable('Filesystem')) {
    const dirLoc = options.directory || 'documents';
    const folder = normalizeFolderPath(
      options.folderPath || resolveDefaultNativeFolder(book.title),
      'Swindle',
    );
    const fullPath = `${folder}/${finalName}`;
    try {
      await Filesystem.mkdir({
        path: folder,
        directory: toCapDirectory(dirLoc),
        recursive: true,
      });
    } catch {
      // Folder may already exist
    }
    const base64 = await blobToBase64(blob);
    await Filesystem.writeFile({
      path: fullPath,
      data: base64,
      directory: toCapDirectory(dirLoc),
      recursive: true,
    });
    const target: BoundDeviceTarget = {
      kind: 'capacitor',
      fileName: finalName,
      folderPath: folder,
      directory: dirLoc,
      autoCreated: false,
    };
    activeCapTarget = target;
    activeWebDirHandle = null;
    activeWebSubfolder = '';
    activeWebFileHandle = null;
    savePersistedFolderConfig({
      kind: 'capacitor',
      folderPath: folder,
      fileName: finalName,
      directory: dirLoc,
      projectTitle: book.title || 'Untitled Storybook',
      updatedAt: stampedBook.updatedAt || Date.now(),
      autoCreated: false,
    });
    return { target, locationLabel: formatDeviceLocationLabel(dirLoc, folder, finalName) };
  }

  // 2. Desktop / Chrome File System Access API (persisted DirectoryHandle in IndexedDB!)
  if (typeof window !== 'undefined') {
    const w = window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<WebFileSystemDirectoryHandle>;
      showSaveFilePicker?: (opts?: unknown) => Promise<WebFileSystemFileHandle>;
    };
    try {
      if (options.useBrowserFolderPicker && typeof w.showDirectoryPicker === 'function') {
        const dirHandle = await w.showDirectoryPicker({ mode: 'readwrite' });
        const cleanSub = normalizeFolderPath(options.folderPath || '', '');
        const targetDir = cleanSub
          ? await resolveTargetWebSubdir(dirHandle, cleanSub, true)
          : dirHandle;
        const fileHandle = await targetDir.getFileHandle(finalName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();

        activeWebDirHandle = dirHandle;
        activeWebSubfolder = cleanSub && cleanSub !== dirHandle.name ? cleanSub : '';
        activeWebFileHandle = null;
        activeCapTarget = null;
        activeFolderLabelTarget = null;
        await idbSet(WEB_DIR_HANDLE_IDB_KEY, dirHandle);

        const folderLabel = activeWebSubfolder
          ? `${dirHandle.name}/${activeWebSubfolder}`
          : dirHandle.name;
        const target: BoundDeviceTarget = {
          kind: 'web-dir-handle',
          fileName: finalName,
          folderPath: folderLabel,
          directory: 'documents',
        };
        savePersistedFolderConfig({
          kind: 'web-dir-handle',
          folderPath: folderLabel,
          fileName: finalName,
          directory: 'documents',
          projectTitle: book.title || 'Untitled Storybook',
          updatedAt: stampedBook.updatedAt || Date.now(),
        });
        return { target, locationLabel: `${folderLabel}/${finalName}` };
      }

      if (typeof w.showSaveFilePicker === 'function') {
        const fileHandle = await w.showSaveFilePicker({
          suggestedName: finalName,
          types: [
            {
              description: 'StoryForge Compressed Book (.storyforge.sfz)',
              accept: { 'application/zip': ['.sfz'] },
            },
          ],
        });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        activeWebFileHandle = fileHandle;
        activeWebDirHandle = null;
        activeCapTarget = null;
        const folderLabel = normalizeFolderPath(options.folderPath || 'Swindle', 'Swindle');
        const resolvedName = fileHandle.name || finalName;
        const target: BoundDeviceTarget = {
          kind: 'web-file-handle',
          fileName: resolvedName,
          folderPath: folderLabel,
          directory: 'documents',
        };
        savePersistedFolderConfig({
          kind: 'web-file-handle',
          folderPath: folderLabel,
          fileName: resolvedName,
          directory: 'documents',
          projectTitle: book.title || 'Untitled Storybook',
          updatedAt: stampedBook.updatedAt || Date.now(),
        });
        return { target, locationLabel: resolvedName };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (/abort|cancel/i.test(msg)) {
        throw new Error('Folder / file selection was cancelled.');
      }
      // Fall through if iframe blocks File System Access
    }
  }

  // 3. Browser iframe fallback download + persist folder label config
  const folderLabel = normalizeFolderPath(
    options.folderPath || resolveDefaultNativeFolder(book.title),
    'Swindle',
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = finalName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);

  const fallbackTarget: BoundDeviceTarget = {
    kind: 'folder-label',
    fileName: finalName,
    folderPath: folderLabel,
    directory: options.directory || 'documents',
  };
  activeFolderLabelTarget = fallbackTarget;
  savePersistedFolderConfig({
    kind: 'folder-label',
    folderPath: folderLabel,
    fileName: finalName,
    directory: options.directory || 'documents',
    projectTitle: book.title || 'Untitled Storybook',
    updatedAt: stampedBook.updatedAt || Date.now(),
  });
  return { target: fallbackTarget, locationLabel: `${folderLabel}/${finalName}` };
}

/**
 * Sync the current project backup (named after the edited studio title) directly
 * into the active device folder on auto-save or manual Save button click.
 */
export async function syncToBoundDeviceFile(
  book: BookDocument,
  options?: { isManualSave?: boolean },
): Promise<string | null> {
  const prevCfg = loadPersistedFolderConfig();
  const nextFileName = resolveProjectFileName(book.title);
  const previousFileName =
    prevCfg?.fileName && prevCfg.fileName !== nextFileName ? prevCfg.fileName : undefined;

  // Keep persisted config title/filename synced even when waiting for next native write
  if (prevCfg) {
    let nextFolderPath = prevCfg.folderPath;
    // If folder was auto-created specifically for the previous title, keep/use clean name unless custom
    if (prevCfg.autoCreated) {
      nextFolderPath = resolveDefaultNativeFolder(book.title);
    }
    savePersistedFolderConfig({
      ...prevCfg,
      folderPath: nextFolderPath,
      fileName: nextFileName,
      projectTitle: book.title || 'Untitled Storybook',
      updatedAt: book.updatedAt || Date.now(),
    });
    if (activeCapTarget) {
      activeCapTarget = {
        ...activeCapTarget,
        folderPath: nextFolderPath,
        fileName: nextFileName,
      };
    }
    if (activeFolderLabelTarget) {
      activeFolderLabelTarget = {
        ...activeFolderLabelTarget,
        folderPath: nextFolderPath,
        fileName: nextFileName,
      };
    }
  }

  // Write via active Web DirectoryHandle or Capacitor project folder
  if (activeWebDirHandle || activeCapTarget || isNativePlatform()) {
    const { blob } = await buildCompressedProjectBlob(book);
    const saved = await writeNamedBlobToActiveFolder(nextFileName, blob, {
      requestWebPermission: Boolean(options?.isManualSave),
      bookTitleHint: book.title,
      deletePreviousFile: prevCfg?.autoCreated ? undefined : previousFileName,
    });
    if (saved?.location) {
      return saved.location;
    }
  }

  // Single-file picker fallback (Web)
  if (activeWebFileHandle) {
    try {
      const allowed = await checkWebPermission(
        activeWebFileHandle,
        Boolean(options?.isManualSave),
      );
      if (!allowed) return null;
      const { blob } = await buildCompressedProjectBlob(book);
      const writable = await activeWebFileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return activeWebFileHandle.name;
    } catch {
      return null;
    }
  }

  return null;
}

/** Read either a compressed `.sfz` archive or `.json` backup from a File/Blob. */
export async function parseImportedBookFile(file: File): Promise<BookDocument> {
  const lower = (file.name || '').toLowerCase();
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isZipMagic = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (lower.endsWith('.sfz') || isZipMagic) {
    return readCompressedProjectArchive(buffer);
  }
  const text = new TextDecoder('utf-8').decode(bytes);
  const parsed = JSON.parse(text) as { book?: BookDocument } | BookDocument;
  return ((parsed as { book?: BookDocument }).book || parsed) as BookDocument;
}

/** List saved `.sfz`/`.json` project files inside the specified or active device folder. */
export async function listSavedBookFiles(
  folderPath?: string,
  directory: DeviceRootLocation = 'documents',
): Promise<string[]> {
  const active = getActiveDeviceTarget();
  const targetFolder = folderPath
    ? normalizeFolderPath(folderPath, 'Swindle')
    : active?.folderPath || 'Swindle';

  if (activeWebDirHandle) {
    const allowed = await checkWebPermission(activeWebDirHandle, false);
    if (allowed) {
      try {
        const dir = activeWebSubfolder
          ? await resolveTargetWebSubdir(activeWebDirHandle, activeWebSubfolder, false)
          : activeWebDirHandle;
        if (typeof dir.values === 'function') {
          const names: string[] = [];
          for await (const entry of dir.values()) {
            if (entry.kind === 'file' && /\.(sfz|json|storyforge)$/i.test(entry.name)) {
              names.push(entry.name);
            }
          }
          return names.sort((a, b) => a.localeCompare(b));
        }
      } catch {
        return [];
      }
    }
  }

  if (!isNativePlatform() || !Capacitor.isPluginAvailable('Filesystem')) return [];
  try {
    const res = await Filesystem.readdir({
      path: targetFolder,
      directory: toCapDirectory(directory),
    });
    return res.files
      .filter((f) => f.type === 'file' && /\.(sfz|json|storyforge)$/i.test(f.name))
      .map((f) => f.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export async function openCapacitorBookFile(
  fileName: string,
  folderPath = 'Swindle',
  directory: DeviceRootLocation = 'documents',
): Promise<BookDocument> {
  const cleanFolder = normalizeFolderPath(folderPath, 'Swindle');
  const fullPath = cleanFolder ? `${cleanFolder}/${fileName}` : fileName;

  if (activeWebDirHandle) {
    const allowed = await checkWebPermission(activeWebDirHandle, true);
    if (allowed) {
      const dir = activeWebSubfolder
        ? await resolveTargetWebSubdir(activeWebDirHandle, activeWebSubfolder, false)
        : activeWebDirHandle;
      const fh = await dir.getFileHandle(fileName, { create: false });
      const file = await fh.getFile();
      const parsed = await parseImportedBookFile(file);
      const norm = normalizeBookDocument(parsed) || parsed;
      savePersistedFolderConfig({
        kind: 'web-dir-handle',
        folderPath: activeWebSubfolder
          ? `${activeWebDirHandle.name}/${activeWebSubfolder}`
          : activeWebDirHandle.name,
        fileName,
        directory: 'documents',
        projectTitle: norm.title,
        updatedAt: norm.updatedAt || Date.now(),
      });
      return norm;
    }
  }

  let parsedBook: BookDocument;
  if (fileName.toLowerCase().endsWith('.json')) {
    const res = await Filesystem.readFile({
      path: fullPath,
      directory: toCapDirectory(directory),
      encoding: Encoding.UTF8,
    });
    const parsed = JSON.parse(String(res.data)) as { book?: BookDocument } | BookDocument;
    parsedBook = ((parsed as { book?: BookDocument }).book || parsed) as BookDocument;
  } else {
    const res = await Filesystem.readFile({
      path: fullPath,
      directory: toCapDirectory(directory),
    });
    const b64 = String(res.data);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    parsedBook = await readCompressedProjectArchive(bytes.buffer);
  }

  const normalized = normalizeBookDocument(parsedBook) || parsedBook;
  activeCapTarget = { kind: 'capacitor', fileName, folderPath: cleanFolder, directory };
  savePersistedFolderConfig({
    kind: 'capacitor',
    folderPath: cleanFolder,
    fileName,
    directory,
    projectTitle: normalized.title || 'Untitled Storybook',
    updatedAt: normalized.updatedAt || Date.now(),
  });
  return {
    ...normalized,
    linkedFileName: fileName,
    linkedFolderLabel: cleanFolder,
    linkedDirectory: directory,
  };
}

/**
 * Automatically read the saved `.sfz`/`.json` project file from the active device folder
 * on app startup so the user continues seamlessly after closing the app or device shutdown.
 */
export async function loadLatestBookFromActiveFolder(): Promise<{
  book: BookDocument;
  fileName: string;
  locationLabel: string;
} | null> {
  const target = getActiveDeviceTarget();
  if (!target) return null;

  // Web Chromium: only auto-read silently if readwrite permission is already granted
  if (activeWebDirHandle) {
    const allowed = await checkWebPermission(activeWebDirHandle, false);
    if (!allowed) return null;
    try {
      const dir = activeWebSubfolder
        ? await resolveTargetWebSubdir(activeWebDirHandle, activeWebSubfolder, false)
        : activeWebDirHandle;
      let candidateName = target.fileName;
      try {
        await dir.getFileHandle(candidateName, { create: false });
      } catch {
        const files = await listSavedBookFiles(target.folderPath, target.directory);
        if (files.length === 0) return null;
        candidateName = files[0];
      }
      const fh = await dir.getFileHandle(candidateName, { create: false });
      const file = await fh.getFile();
      const rawBook = await parseImportedBookFile(file);
      const book = normalizeBookDocument(rawBook);
      if (!book) return null;
      return {
        book: {
          ...book,
          linkedFileName: candidateName,
          linkedFolderLabel: target.folderPath,
          linkedDirectory: target.directory,
        },
        fileName: candidateName,
        locationLabel: `${target.folderPath}/${candidateName}`,
      };
    } catch {
      return null;
    }
  }

  // Capacitor Android APK
  if (isNativePlatform() && Capacitor.isPluginAvailable('Filesystem')) {
    const dirLoc = target.directory || 'documents';
    const folder = normalizeFolderPath(target.folderPath || 'Swindle', 'Swindle');
    try {
      const files = await listSavedBookFiles(folder, dirLoc);
      if (files.length === 0) return null;
      const preferredName = files.includes(target.fileName)
        ? target.fileName
        : files.find((f) => f.endsWith('.storyforge.sfz')) || files[0];
      const book = await openCapacitorBookFile(preferredName, folder, dirLoc);
      return {
        book,
        fileName: preferredName,
        locationLabel: formatDeviceLocationLabel(dirLoc, folder, preferredName),
      };
    } catch {
      return null;
    }
  }

  return null;
}
