import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export interface NativeSaveResult {
  mode: 'share' | 'documents' | 'download';
  location?: string;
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
    // Fall back to standard HTML file input if native plugin throws unexpectedly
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

/**
 * Save/export a generated file reliably on both desktop/mobile browsers and inside
 * the Capacitor Android APK (where <a download="blob:..."> is silently ignored).
 * On Android, saves a copy to Documents/Swindle/ and opens the native Share /
 * Save-to-Files sheet so the user can choose any folder or app.
 */
export async function saveExportBlob(
  filename: string,
  blob: Blob,
  mimeType: string,
): Promise<NativeSaveResult> {
  if (hasNativeFileExport()) {
    const base64 = await blobToBase64(blob);
    let shareUri: string | null = null;
    let savedLocation: string | undefined;

    // 1. Save a persistent copy under Documents/Swindle/<filename>
    try {
      const docPath = `Swindle/${filename}`;
      await Filesystem.writeFile({
        path: docPath,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      savedLocation = `Documents/${docPath}`;
    } catch {
      // Scoped storage may restrict Documents on some devices; fall through to cache + share
    }

    // 2. Write to Cache directory so FileProvider can share it to Files/Drive/Reader apps
    try {
      const cacheRes = await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      shareUri = cacheRes.uri;
    } catch {
      if (savedLocation) {
        try {
          const uriRes = await Filesystem.getUri({
            path: `Swindle/${filename}`,
            directory: Directory.Documents,
          });
          shareUri = uriRes.uri;
        } catch {
          // ignore
        }
      }
    }

    if (Capacitor.isPluginAvailable('Share') && shareUri) {
      try {
        await Share.share({
          title: filename,
          files: [shareUri],
          dialogTitle: `Save or share ${filename}`,
        });
        return { mode: 'share', location: savedLocation };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err || '');
        if (/cancel|dismiss/i.test(msg) && savedLocation) {
          return { mode: 'documents', location: savedLocation };
        }
        if (savedLocation) {
          return { mode: 'documents', location: savedLocation };
        }
        throw new Error('Could not open the Save / Share sheet on this device.');
      }
    }

    if (savedLocation) {
      return { mode: 'documents', location: savedLocation };
    }
    throw new Error('Could not write the file to device storage.');
  }

  // Standard web browser download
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
