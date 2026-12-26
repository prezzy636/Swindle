import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { BookDocument } from './model';
import { buildCompressedProjectBlob, readCompressedProjectArchive } from './mediaStore';
import { isNativePlatform } from './nativeBridge';

export type DeviceRootLocation = 'documents' | 'external' | 'data';

export interface BoundDeviceTarget {
  kind: 'web-file-handle' | 'capacitor';
  fileName: string;
  folderPath: string;
  directory?: DeviceRootLocation;
}

interface WebFileSystemFileHandle {
  name: string;
  createWritable: () => Promise<{
    write: (data: Blob | string) => Promise<void>;
    close: () => Promise<void>;
  }>;
  getFile: () => Promise<File>;
}

interface WebFileSystemDirectoryHandle {
  name: string;
  getDirectoryHandle: (
    name: string,
    opts?: { create?: boolean },
  ) => Promise<WebFileSystemDirectoryHandle>;
  getFileHandle: (
    name: string,
    opts?: { create?: boolean },
  ) => Promise<WebFileSystemFileHandle>;
}

let activeWebFileHandle: WebFileSystemFileHandle | null = null;
let activeCapTarget: BoundDeviceTarget | null = null;

export function getActiveDeviceTarget(): BoundDeviceTarget | null {
  if (activeWebFileHandle) {
    return {
      kind: 'web-file-handle',
      fileName: activeWebFileHandle.name,
      folderPath: 'Selected folder',
    };
  }
  return activeCapTarget;
}

export function clearActiveDeviceTarget(): void {
  activeWebFileHandle = null;
  activeCapTarget = null;
}

export function hasBrowserDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return typeof w.showDirectoryPicker === 'function' || typeof w.showSaveFilePicker === 'function';
}

export function sanitizeFileSlug(title: string): string {
  return (
    (title || 'Untitled_Storybook')
      .trim()
      .replace(/[^a-z0-9-_]+/gi, '_')
      .replace(/^_+|_+$/g, '') || 'Untitled_Storybook'
  );
}

function toCapDirectory(loc: DeviceRootLocation): Directory {
  if (loc === 'external') return Directory.ExternalStorage;
  if (loc === 'data') return Directory.Data;
  return Directory.Documents;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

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
  const cleanFolder = folderName.replace(/^\/+|\/+$/g, '').trim() || 'Swindle';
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
 * (via Android Capacitor Filesystem or Chrome/Desktop File System Access API) and bind it for saves.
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
  const baseName = sanitizeFileSlug(options.fileName || book.title);
  const finalName = baseName.endsWith('.sfz') || baseName.endsWith('.json')
    ? baseName
    : `${baseName}.storyforge.sfz`;

  const { blob } = await buildCompressedProjectBlob(book);

  // 1. Native Android (Capacitor APK) — real file inside Documents / ExternalStorage / Data
  if (isNativePlatform() && Capacitor.isPluginAvailable('Filesystem')) {
    const dirLoc = options.directory || 'documents';
    const folder = (options.folderPath || 'Swindle').replace(/^\/+|\/+$/g, '');
    const fullPath = folder ? `${folder}/${finalName}` : finalName;
    if (folder) {
      try {
        await Filesystem.mkdir({
          path: folder,
          directory: toCapDirectory(dirLoc),
          recursive: true,
        });
      } catch {
        // Folder may already exist
      }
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
    };
    activeCapTarget = target;
    activeWebFileHandle = null;
    const prefix = dirLoc === 'external' ? 'Storage' : dirLoc === 'data' ? 'AppStorage' : 'Documents';
    return { target, locationLabel: `${prefix}/${fullPath}` };
  }

  // 2. Desktop / Chrome File System Access API (real disk folder/file picker when permitted)
  if (typeof window !== 'undefined') {
    const w = window as unknown as {
      showDirectoryPicker?: () => Promise<WebFileSystemDirectoryHandle>;
      showSaveFilePicker?: (opts?: unknown) => Promise<WebFileSystemFileHandle>;
    };
    try {
      if (options.useBrowserFolderPicker && typeof w.showDirectoryPicker === 'function') {
        const dirHandle = await w.showDirectoryPicker();
        let targetDir = dirHandle;
        const folder = (options.folderPath || '').replace(/^\/+|\/+$/g, '').trim();
        if (folder) {
          for (const segment of folder.split('/').filter(Boolean)) {
            targetDir = await targetDir.getDirectoryHandle(segment, { create: true });
          }
        }
        const fileHandle = await targetDir.getFileHandle(finalName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        activeWebFileHandle = fileHandle;
        activeCapTarget = null;
        const target: BoundDeviceTarget = {
          kind: 'web-file-handle',
          fileName: finalName,
          folderPath: folder ? `${dirHandle.name}/${folder}` : dirHandle.name,
        };
        return { target, locationLabel: `${target.folderPath}/${finalName}` };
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
        activeCapTarget = null;
        const target: BoundDeviceTarget = {
          kind: 'web-file-handle',
          fileName: fileHandle.name || finalName,
          folderPath: 'Chosen device path',
        };
        return { target, locationLabel: fileHandle.name || finalName };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (/abort|cancel/i.test(msg)) {
        throw new Error('Folder / file selection was cancelled.');
      }
      // Fall through to standard file download if iframe blocks File System Access
    }
  }

  // 3. Browser iframe fallback download of compressed .sfz archive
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
    kind: 'capacitor',
    fileName: finalName,
    folderPath: options.folderPath || 'Downloads',
  };
  return { target: fallbackTarget, locationLabel: `Downloads/${finalName}` };
}

/** Sync current book to the linked device file (if one is active) without blocking IndexedDB save. */
export async function syncToBoundDeviceFile(book: BookDocument): Promise<string | null> {
  if (activeWebFileHandle) {
    try {
      const { blob } = await buildCompressedProjectBlob(book);
      const writable = await activeWebFileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return activeWebFileHandle.name;
    } catch {
      return null;
    }
  }
  if (activeCapTarget && isNativePlatform() && Capacitor.isPluginAvailable('Filesystem')) {
    try {
      const { blob } = await buildCompressedProjectBlob(book);
      const base64 = await blobToBase64(blob);
      const fullPath = activeCapTarget.folderPath
        ? `${activeCapTarget.folderPath}/${activeCapTarget.fileName}`
        : activeCapTarget.fileName;
      await Filesystem.writeFile({
        path: fullPath,
        data: base64,
        directory: toCapDirectory(activeCapTarget.directory || 'documents'),
        recursive: true,
      });
      return fullPath;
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

/** Optional helper to list saved `.sfz`/`.json` files inside a Capacitor folder. */
export async function listSavedBookFiles(
  folderPath = 'Swindle',
  directory: DeviceRootLocation = 'documents',
): Promise<string[]> {
  if (!isNativePlatform() || !Capacitor.isPluginAvailable('Filesystem')) return [];
  try {
    const res = await Filesystem.readdir({
      path: folderPath,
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
  const fullPath = folderPath ? `${folderPath}/${fileName}` : fileName;
  if (fileName.toLowerCase().endsWith('.json')) {
    const res = await Filesystem.readFile({
      path: fullPath,
      directory: toCapDirectory(directory),
      encoding: Encoding.UTF8,
    });
    const parsed = JSON.parse(String(res.data)) as { book?: BookDocument } | BookDocument;
    activeCapTarget = { kind: 'capacitor', fileName, folderPath, directory };
    return ((parsed as { book?: BookDocument }).book || parsed) as BookDocument;
  }
  const res = await Filesystem.readFile({
    path: fullPath,
    directory: toCapDirectory(directory),
  });
  const b64 = String(res.data);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const book = await readCompressedProjectArchive(bytes.buffer);
  activeCapTarget = { kind: 'capacitor', fileName, folderPath, directory };
  return book;
}
