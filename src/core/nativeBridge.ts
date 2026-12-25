export interface NativeSaveResult {
  mode: 'share' | 'documents' | 'download';
  location?: string;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      Camera?: {
        getPhoto: (options: {
          quality?: number;
          allowEditing?: boolean;
          resultType: 'dataUrl' | 'base64' | 'uri';
          source: 'PHOTOS' | 'PROMPT' | 'CAMERA';
          width?: number;
          height?: number;
          correctOrientation?: boolean;
        }) => Promise<{ dataUrl?: string; base64String?: string; format?: string }>;
      };
      Filesystem?: {
        writeFile: (options: {
          path: string;
          data: string;
          directory: 'CACHE' | 'DOCUMENTS' | 'DATA' | 'EXTERNAL_STORAGE';
          recursive?: boolean;
        }) => Promise<{ uri: string }>;
        getUri: (options: {
          path: string;
          directory: 'CACHE' | 'DOCUMENTS' | 'DATA' | 'EXTERNAL_STORAGE';
        }) => Promise<{ uri: string }>;
      };
      Share?: {
        share: (options: {
          title?: string;
          text?: string;
          url?: string;
          files?: string[];
          dialogTitle?: string;
        }) => Promise<unknown>;
      };
    };
  };
}

function getCap(): CapacitorWindow['Capacitor'] | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as CapacitorWindow).Capacitor;
}

export function isNativePlatform(): boolean {
  try {
    const cap = getCap();
    if (!cap) return false;
    if (typeof cap.isNativePlatform === 'function') return Boolean(cap.isNativePlatform());
    return cap.getPlatform?.() === 'android' || cap.getPlatform?.() === 'ios';
  } catch {
    return false;
  }
}

export function hasNativeCameraPicker(): boolean {
  return isNativePlatform() && typeof getCap()?.Plugins?.Camera?.getPhoto === 'function';
}

export function hasNativeFileExport(): boolean {
  return isNativePlatform() && typeof getCap()?.Plugins?.Filesystem?.writeFile === 'function';
}

export async function pickImageViaNative(): Promise<{ dataUrl: string; name: string } | 'cancelled' | null> {
  const camera = getCap()?.Plugins?.Camera;
  if (!isNativePlatform() || !camera?.getPhoto) return null;

  try {
    const photo = await camera.getPhoto({
      source: 'PHOTOS',
      resultType: 'dataUrl',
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
  const cap = getCap();
  const fs = cap?.Plugins?.Filesystem;
  const share = cap?.Plugins?.Share;

  if (isNativePlatform() && fs?.writeFile) {
    const base64 = await blobToBase64(blob);
    let shareUri: string | null = null;
    let savedLocation: string | undefined;

    // 1. Save a persistent copy under Documents/Swindle/<filename>
    try {
      const docPath = `Swindle/${filename}`;
      await fs.writeFile({
        path: docPath,
        data: base64,
        directory: 'DOCUMENTS',
        recursive: true,
      });
      savedLocation = `Documents/${docPath}`;
    } catch {
      // Scoped storage may restrict Documents on some devices; fall through to cache + share
    }

    // 2. Write to Cache directory so FileProvider can share it to Files/Drive/Reader apps
    try {
      const cacheRes = await fs.writeFile({
        path: filename,
        data: base64,
        directory: 'CACHE',
        recursive: true,
      });
      shareUri = cacheRes.uri;
    } catch {
      if (fs.getUri && savedLocation) {
        try {
          const uriRes = await fs.getUri({ path: `Swindle/${filename}`, directory: 'DOCUMENTS' });
          shareUri = uriRes.uri;
        } catch {
          // ignore
        }
      }
    }

    if (share?.share && shareUri) {
      try {
        await share.share({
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
