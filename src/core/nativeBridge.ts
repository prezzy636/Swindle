import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  formatDeviceLocationLabel,
  loadPersistedFolderConfig,
  normalizeFolderPath,
  type DeviceRootLocation,
} from './projectFolder';

export interface NativeSaveResult {
  mode: 'share' | 'documents' | 'directory' | 'download';
  location?: string;
}

export type ActiveFolderWriter = (
  filename: string,
  blob: Blob,
  mimeType: string,
) => Promise<NativeSaveResult | null>;

let registeredFolderWriter: ActiveFolderWriter | null = null;

export function registerActiveFolderWriter(writer: ActiveFolderWriter | null): void {
  registeredFolderWriter = writer;
}

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function hasNativeCameraPicker(): boolean {
  return isNativePlatform() && Capacitor.isPluginAvailable('Camera');
}

export function hasNativeFileExport(): boolean {
  return isNativePlatform() && Capacitor.isPluginAvailable('Filesystem');
}

export async function pickImageViaNative(): Promise<{ dataUrl: string; name: string } | 'cancelled' | null> {
  if (!hasNativeCameraPicker()) return null;

  try {
    const photo = await Camera.getPhoto({
      source: CameraSource.Photos,
      resultType: CameraResultType.DataUrl,
      quality: 90,
      width: 1600,
      correctOrientation: true,
      allowEditing: false,
    });
    if (photo.dataUrl) {
      const ext = (photo.format || 'jpeg').toLowerCase().replace('jpeg', 'jpg');
      return { dataUrl: photo.dataUrl, name: `photo_${Date.now().toString(36)}.${ext}` };
    }
    if (photo.base64String) {
      const fmt = (photo.format || 'jpeg').toLowerCase();
      return {
        dataUrl: `data:image/${fmt};base64,${photo.base64String}`,
        name: `photo_${Date.now().toString(36)}.${fmt === 'jpeg' ? 'jpg' : fmt}`,
      };
    }
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    if (/cancel|dismiss|no image|user denied/i.test(msg)) {
      return 'cancelled';
    }
    return null;
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

function toCapDirectory(loc: DeviceRootLocation | undefined): Directory {
  if (loc === 'external') return Directory.ExternalStorage;
  if (loc === 'data') return Directory.Data;
  return Directory.Documents;
}

/**
 * Save/export any generated file directly into the active project folder on Android APK
 * (or bound File System Access folder on Web/Desktop), falling back cleanly to native
 * Share sheet or browser download.
 */
export async function saveExportBlob(
  filename: string,
  blob: Blob,
  mimeType: string,
): Promise<NativeSaveResult> {
  // 1. Try bound project folder writer (Web FileSystemDirectoryHandle OR active Capacitor folder)
  if (registeredFolderWriter) {
    try {
      const written = await registeredFolderWriter(filename, blob, mimeType);
      if (written) return written;
    } catch {
      // Fall through to native / download handlers below
    }
  }

  // 2. Native Android (Capacitor Filesystem): write directly into the persisted project folder
  if (hasNativeFileExport()) {
    const base64 = await blobToBase64(blob);
    const cfg = loadPersistedFolderConfig();
    const targetDirLoc: DeviceRootLocation = cfg?.directory || 'documents';
    const targetFolder = normalizeFolderPath(cfg?.folderPath || 'Swindle', 'Swindle');
    const targetPath = `${targetFolder}/${filename}`;

    try {
      try {
        await Filesystem.mkdir({
          path: targetFolder,
          directory: toCapDirectory(targetDirLoc),
          recursive: true,
        });
      } catch {
        // Directory may already exist
      }
      await Filesystem.writeFile({
        path: targetPath,
        data: base64,
        directory: toCapDirectory(targetDirLoc),
        recursive: true,
      });
      return {
        mode: 'documents',
        location: formatDeviceLocationLabel(targetDirLoc, targetFolder, filename),
      };
    } catch {
      // Try Documents/Swindle fallback if ExternalStorage is restricted on this Android build
      if (targetDirLoc !== 'documents') {
        try {
          const fallbackPath = `Swindle/${filename}`;
          await Filesystem.writeFile({
            path: fallbackPath,
            data: base64,
            directory: Directory.Documents,
            recursive: true,
          });
          return {
            mode: 'documents',
            location: `Documents/${fallbackPath}`,
          };
        } catch {
          // Fall through to cache + native Share sheet
        }
      }
    }

    // 3. Native Cache + Share fallback if direct scoped storage write was denied
    try {
      const cacheRes = await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      if (Capacitor.isPluginAvailable('Share') && cacheRes.uri) {
        await Share.share({
          title: filename,
          files: [cacheRes.uri],
          dialogTitle: `Save or share ${filename}`,
        });
        return { mode: 'share', location: filename };
      }
    } catch {
      // ignore
    }

    throw new Error('Could not write the exported file to device storage.');
  }

  // 4. Standard web browser download
  const typedBlob = blob.type ? blob : new Blob([blob], { type: mimeType });
  const url = URL.createObjectURL(typedBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { mode: 'download' };
}

/** Explicitly share the most recent export via the Android Share sheet if the user requests it. */
export async function shareExportBlob(filename: string, blob: Blob): Promise<boolean> {
  if (!hasNativeFileExport() || !Capacitor.isPluginAvailable('Share')) return false;
  try {
    const base64 = await blobToBase64(blob);
    const cacheRes = await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    if (!cacheRes.uri) return false;
    await Share.share({
      title: filename,
      files: [cacheRes.uri],
      dialogTitle: `Share ${filename}`,
    });
    return true;
  } catch {
    return false;
  }
}
