import JSZip from 'jszip';
import { cloneValue, type BookDocument } from './model';

/** Fast non-cryptographic 64-bit-ish hex digest for deterministic asset deduplication across 13k+ pages. */
export function hashStringContent(value: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export interface CompactBookArchivePayload {
  format: 'storyforge-sfz';
  version: 3;
  exportedAt: string;
  book: BookDocument;
  media: Record<string, string>;
}

/**
 * Deduplicate repeated image/SVG `src` strings across every page (critical when books grow to
 * hundreds or 13,000+ pages with repeated illustrations/backgrounds) without losing 1 pixel of quality.
 */
export function extractDeduplicatedBookPayload(book: BookDocument): {
  payload: CompactBookArchivePayload;
  uniqueAssets: number;
  totalReferences: number;
} {
  const cloned = cloneValue(book);
  const media: Record<string, string> = {};
  const srcToKey = new Map<string, string>();
  let totalReferences = 0;

  for (const page of cloned.pages) {
    for (const layer of page.layers) {
      if (layer.type === 'image' && typeof layer.src === 'string' && layer.src.length > 64) {
        totalReferences++;
        let ref = srcToKey.get(layer.src);
        if (!ref) {
          ref = `sfmedia://${hashStringContent(layer.src)}_${srcToKey.size + 1}`;
          srcToKey.set(layer.src, ref);
          media[ref] = layer.src;
        }
        layer.src = ref;
      }
    }
  }

  return {
    payload: {
      format: 'storyforge-sfz',
      version: 3,
      exportedAt: new Date().toISOString(),
      book: cloned,
      media,
    },
    uniqueAssets: srcToKey.size,
    totalReferences,
  };
}

export function hydrateDeduplicatedBookPayload(
  raw: CompactBookArchivePayload | { book?: BookDocument; media?: Record<string, string> },
): BookDocument {
  const media = raw.media || {};
  const book = cloneValue((raw.book || raw) as BookDocument);
  for (const page of book.pages || []) {
    for (const layer of page.layers || []) {
      if (typeof layer.src === 'string' && layer.src.startsWith('sfmedia://') && media[layer.src]) {
        layer.src = media[layer.src];
      }
    }
  }
  return book;
}

/**
 * Lossless DEFLATE level-9 compressed project container (.storyforge.sfz) that deduplicates
 * all images & SVGs across pages and shrinks large text/book payloads with zero quality loss.
 */
export async function buildCompressedProjectBlob(book: BookDocument): Promise<{
  blob: Blob;
  uniqueAssets: number;
  totalReferences: number;
}> {
  const { payload, uniqueAssets, totalReferences } = extractDeduplicatedBookPayload(book);
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({ format: 'storyforge-sfz', version: 3, exportedAt: payload.exportedAt }));
  zip.file('book.json', JSON.stringify(payload.book), {
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  zip.file('media.json', JSON.stringify(payload.media), {
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/zip',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  return { blob, uniqueAssets, totalReferences };
}

export async function readCompressedProjectArchive(buffer: ArrayBuffer): Promise<BookDocument> {
  const zip = await JSZip.loadAsync(buffer);
  const bookEntry = zip.file('book.json');
  if (!bookEntry) {
    throw new Error('Missing book.json inside StoryForge compressed archive.');
  }
  const bookJson = JSON.parse(await bookEntry.async('string')) as BookDocument;
  const mediaEntry = zip.file('media.json');
  const media = mediaEntry ? (JSON.parse(await mediaEntry.async('string')) as Record<string, string>) : {};
  return hydrateDeduplicatedBookPayload({ book: bookJson, media });
}
