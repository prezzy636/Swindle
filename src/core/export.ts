import JSZip from 'jszip';
import { createId, type BookDocument, type BookPage, type Layer, type UploadedFont } from './model';
import { buildCompressedProjectBlob } from './mediaStore';
import { isNativePlatform, saveExportBlob, type NativeSaveResult } from './nativeBridge';
import {
  buildPdfFromJpegs,
  buildVectorPdf,
  dataUrlToBytes,
  extractPdfTextRuns,
  parseColorToRgb,
  type PdfEmbeddedImage,
  type PdfJpegPage,
  type PdfVectorPage,
} from './pdf';
import { computeObjectFitRect, computeScaledBlur } from './renderStyle';
import { buildStyledSegments, type StyledSegment } from './richText';
import { buildDrawingInnerSvg, buildShapeInnerSvg } from './shapes';

export type ImageExportFormat = 'png' | 'jpeg' | 'webp' | 'svg';
export type PdfExportMode = 'vector' | 'flattened';

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeSlug(title: string): string {
  return (title || 'storyforge-book').replace(/[^a-z0-9-_]+/gi, '_').replace(/^_|_$/g, '') || 'storyforge-book';
}

export async function downloadProjectJson(
  book: BookDocument,
): Promise<{ filename: string; save: NativeSaveResult }> {
  const payload = {
    format: 'storyforge',
    version: 2,
    exportedAt: new Date().toISOString(),
    book,
  };
  const filename = `${safeSlug(book.title)}.storyforge.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const save = await saveExportBlob(filename, blob, 'application/json');
  return { filename, save };
}

/** Export a lossless DEFLATE-compressed & media-deduplicated StoryForge archive (.storyforge.sfz). */
export async function exportBookAsSfz(
  book: BookDocument,
): Promise<{ filename: string; save: NativeSaveResult; assetCount: number; savedBytes: number }> {
  const { blob, uniqueAssets } = await buildCompressedProjectBlob(book);
  const filename = `${safeSlug(book.title)}.storyforge.sfz`;
  const save = await saveExportBlob(filename, blob, 'application/zip');
  return { filename, save, assetCount: uniqueAssets, savedBytes: blob.size };
}

export function normalizeImageExtension(rawSubtype: string): { ext: string; mime: string } {
  const lower = rawSubtype.toLowerCase().trim();
  if (lower === 'svg+xml' || lower === 'svg') return { ext: 'svg', mime: 'image/svg+xml' };
  if (lower === 'jpeg' || lower === 'jpg') return { ext: 'jpg', mime: 'image/jpeg' };
  if (lower === 'png') return { ext: 'png', mime: 'image/png' };
  if (lower === 'webp') return { ext: 'webp', mime: 'image/webp' };
  if (lower === 'gif') return { ext: 'gif', mime: 'image/gif' };
  if (lower === 'avif') return { ext: 'avif', mime: 'image/avif' };
  if (lower === 'bmp') return { ext: 'bmp', mime: 'image/bmp' };
  return { ext: lower.replace(/[^a-z0-9]/g, '') || 'png', mime: `image/${lower}` };
}

async function resolveImageBinary(src: string): Promise<{ data: Uint8Array; ext: string; mime: string } | null> {
  try {
    if (src.startsWith('data:image/')) {
      const base64Match = src.match(/^data:image\/([a-z0-9+.-]+);base64,(.+)$/i);
      if (base64Match) {
        const { ext, mime } = normalizeImageExtension(base64Match[1]);
        const binary = atob(base64Match[2]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return { data: bytes, ext, mime };
      }
      const utf8Match = src.match(/^data:image\/([a-z0-9+.-]+)(?:;charset=[^;,]+)?,(.+)$/i);
      if (utf8Match) {
        const { ext, mime } = normalizeImageExtension(utf8Match[1]);
        const decoded = decodeURIComponent(utf8Match[2]);
        return { data: new TextEncoder().encode(decoded), ext, mime };
      }
      return null;
    }
    const response = await fetch(src);
    if (!response.ok) return null;
    const blob = await response.blob();
    const subtype = (blob.type || 'image/jpeg').replace(/^image\//i, '');
    const { ext, mime } = normalizeImageExtension(subtype);
    const buffer = await blob.arrayBuffer();
    return { data: new Uint8Array(buffer), ext, mime };
  } catch {
    return null;
  }
}

function buildLayerCssTransform(layer: Layer): string {
  const parts: string[] = [];
  if (layer.rotate) parts.push(`rotate(${layer.rotate}deg)`);
  if (layer.skewX) parts.push(`skewX(${layer.skewX}deg)`);
  if (layer.skewY) parts.push(`skewY(${layer.skewY}deg)`);
  if (layer.flipX) parts.push('scaleX(-1)');
  if (layer.flipY) parts.push('scaleY(-1)');
  return parts.length > 0 ? `transform:${parts.join(' ')};transform-origin:center center;` : '';
}

function renderTextLayerInnerHtml(layer: Layer): string {
  const baseFill = layer.fill || '#1e2028';
  const baseBold = Boolean(layer.bold);
  const baseItalic = Boolean(layer.italic);
  const baseUnderline = Boolean(layer.underline);
  const baseFontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';
  const segments = buildStyledSegments(String(layer.text || ''), layer.textSpans, {
    fill: baseFill,
    bold: baseBold,
    italic: baseItalic,
    underline: baseUnderline,
    fontFamily: baseFontFamily,
  });
  return segments
    .map((seg) => {
      const hasDiff =
        seg.fill !== baseFill ||
        seg.bold !== baseBold ||
        seg.italic !== baseItalic ||
        seg.underline !== baseUnderline ||
        seg.fontFamily !== baseFontFamily;
      const safe = escapeXml(seg.text).replace(/\n/g, '<br/>');
      if (!hasDiff) return safe;
      const spanStyle = `color:${escapeXml(seg.fill)};font-family:${escapeXml(seg.fontFamily)};font-weight:${seg.bold ? 'bold' : 'normal'};font-style:${seg.italic ? 'italic' : 'normal'};text-decoration:${seg.underline ? 'underline' : 'none'};`;
      return `<span style="${spanStyle}">${safe}</span>`;
    })
    .join('');
}

/** Build a truthful percentage-positioned XHTML page for EPUB 3 (real selectable HTML text + vector shapes + images). */
export function buildEpubPageXhtml(
  page: BookPage,
  book: BookDocument,
  imageSrcMap: Record<string, string>,
): string {
  const pageW = Math.max(1, book.pageSize?.width || 8.5);
  const pageH = Math.max(1, book.pageSize?.height || 11);
  const layerHtml: string[] = [];

  for (const layer of page.layers) {
    if (layer.visible === false) continue;
    const opacity = layer.opacity ?? 1;
    const tx = buildLayerCssTransform(layer);
    const basePos = `position:absolute;left:${layer.x}%;top:${layer.y}%;width:${layer.w}%;height:${layer.h}%;opacity:${opacity};${tx}box-sizing:border-box;overflow:hidden;`;

    if (layer.type === 'text') {
      const baseFill = layer.fill || '#1e2028';
      const baseBold = Boolean(layer.bold);
      const baseItalic = Boolean(layer.italic);
      const baseUnderline = Boolean(layer.underline);
      const baseFontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';
      const fontCqw = (((layer.fontSize ?? 24) / 620) * 100).toFixed(3);
      const fallbackPx = Math.max(10, Math.round((layer.fontSize ?? 24) * 0.85));
      const letterCqw = (((layer.letterSpacing ?? 0) / 620) * 100).toFixed(4);
      const shadow = layer.shadow ? 'text-shadow:0 2px 10px rgba(0,0,0,0.4);' : '';
      const style = `${basePos}color:${escapeXml(baseFill)};font-family:${escapeXml(baseFontFamily)};font-size:${fallbackPx}px;font-size:${fontCqw}cqw;line-height:${layer.lineHeight ?? 1.3};letter-spacing:${letterCqw}cqw;text-align:${layer.align || 'left'};font-weight:${baseBold ? '700' : '400'};font-style:${baseItalic ? 'italic' : 'normal'};text-decoration:${baseUnderline ? 'underline' : 'none'};${shadow}white-space:pre-wrap;word-wrap:break-word;margin:0;`;
      layerHtml.push(`<div data-layer-type="text" style="${style}">${renderTextLayerInnerHtml(layer)}</div>`);
    } else if (layer.type === 'image' && imageSrcMap[layer.id]) {
      const alt = layer.decorative ? '' : escapeXml(layer.alt || layer.name || '');
      const role = layer.decorative ? ' role="presentation"' : '';
      const fit = layer.fit || 'cover';
      const radius = layer.radius ? `border-radius:${layer.radius}%;` : '';
      layerHtml.push(
        `<div data-layer-type="image" style="${basePos}${radius}"><img src="${escapeXml(imageSrcMap[layer.id])}" alt="${alt}"${role} style="display:block;width:100%;height:100%;object-fit:${fit};"/></div>`,
      );
    } else if (layer.type === 'shape' || layer.type === '3d') {
      const src = imageSrcMap[layer.id];
      if (src) {
        const alt = layer.decorative ? '' : escapeXml(layer.alt || layer.name || 'Vector shape');
        const role = layer.decorative ? ' role="presentation"' : '';
        layerHtml.push(
          `<div data-layer-type="shape" style="${basePos}"><img src="${escapeXml(src)}" alt="${alt}"${role} style="display:block;width:100%;height:100%;object-fit:fill;"/></div>`,
        );
      } else {
        layerHtml.push(
          `<div data-layer-type="shape" style="${basePos}"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" style="display:block;width:100%;height:100%;">${buildShapeInnerSvg(layer)}</svg></div>`,
        );
      }
    } else if (layer.type === 'drawing' && layer.path) {
      const src = imageSrcMap[layer.id];
      if (src) {
        const alt = layer.decorative ? '' : escapeXml(layer.alt || layer.name || 'Drawing');
        const role = layer.decorative ? ' role="presentation"' : '';
        layerHtml.push(
          `<div data-layer-type="drawing" style="${basePos}"><img src="${escapeXml(src)}" alt="${alt}"${role} style="display:block;width:100%;height:100%;object-fit:fill;"/></div>`,
        );
      } else {
        layerHtml.push(
          `<div data-layer-type="drawing" style="${basePos}"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" style="display:block;width:100%;height:100%;">${buildDrawingInnerSvg(layer)}</svg></div>`,
        );
      }
    } else if (layer.type === 'panel') {
      const bg = escapeXml(layer.fill || '#e9e1d5');
      const border =
        layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0
          ? `border:${Math.round(layer.strokeWidth ?? 1)}px solid ${escapeXml(layer.stroke)};`
          : '';
      const radius = layer.radius ? `border-radius:${layer.radius}%;` : '';
      layerHtml.push(
        `<div data-layer-type="panel" role="presentation" style="${basePos}background:${bg};${border}${radius}"></div>`,
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXml(book.meta?.language || 'en')}">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(page.name || 'Page')}</title>
  <style>
    html, body { margin: 0; padding: 0; background: #14171f; }
    .sf-wrap { display: flex; justify-content: center; padding: 12px; box-sizing: border-box; }
    .sf-page { position: relative; width: 100%; max-width: 720px; aspect-ratio: ${pageW} / ${pageH}; overflow: hidden; container-type: inline-size; background: ${escapeXml(page.background || '#fffdf8')}; box-shadow: 0 8px 32px rgba(0,0,0,0.35); }
  </style>
</head>
<body>
  <div class="sf-wrap">
    <section class="sf-page" aria-label="${escapeXml(page.name || 'Page')}">
      ${layerHtml.join('\n      ')}
    </section>
  </div>
</body>
</html>`;
}

/** Generate an accessible EPUB 3 archive locally with truthful positioned real XHTML text, images & vector artwork. */
export async function exportBookAsEpub(
  book: BookDocument,
): Promise<{ filename: string; imageCount: number; save: NativeSaveResult }> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip
    .folder('META-INF')
    ?.file(
      'container.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
    );

  const oebps = zip.folder('OEBPS')!;
  const imgFolder = oebps.folder('images')!;
  const manifest: string[] = [];
  const spine: string[] = [];
  const navItems: string[] = [];
  const dedupeRasterMap = new Map<string, string>();
  let imageCount = 0;

  for (let i = 0; i < book.pages.length; i++) {
    const page = book.pages[i];
    const imageSrcMap: Record<string, string> = {};

    for (const layer of page.layers) {
      if (layer.visible === false) continue;
      if (layer.type === 'image' && layer.src) {
        const existingHref = dedupeRasterMap.get(layer.src);
        if (existingHref) {
          imageSrcMap[layer.id] = existingHref;
          continue;
        }
        const resolved = await resolveImageBinary(layer.src);
        if (resolved) {
          const fname = `img_${imageCount + 1}.${resolved.ext}`;
          const href = `images/${fname}`;
          imgFolder.file(fname, resolved.data, { compression: 'DEFLATE', compressionOptions: { level: 9 } });
          manifest.push(
            `<item id="img_${imageCount + 1}" href="${href}" media-type="${resolved.mime}"/>`,
          );
          dedupeRasterMap.set(layer.src, href);
          imageSrcMap[layer.id] = href;
          imageCount++;
        }
      } else if (layer.type === 'shape' || layer.type === '3d') {
        const svgMarkup = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">${buildShapeInnerSvg(layer)}</svg>`;
        const fname = `vector_${i + 1}_${imageCount + 1}.svg`;
        imgFolder.file(fname, new TextEncoder().encode(svgMarkup), { compression: 'DEFLATE', compressionOptions: { level: 9 } });
        manifest.push(
          `<item id="img_${imageCount + 1}" href="images/${fname}" media-type="image/svg+xml"/>`,
        );
        imageSrcMap[layer.id] = `images/${fname}`;
        imageCount++;
      } else if (layer.type === 'drawing' && layer.path) {
        const svgMarkup = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">${buildDrawingInnerSvg(layer)}</svg>`;
        const fname = `drawing_${i + 1}_${imageCount + 1}.svg`;
        imgFolder.file(fname, new TextEncoder().encode(svgMarkup), { compression: 'DEFLATE', compressionOptions: { level: 9 } });
        manifest.push(
          `<item id="img_${imageCount + 1}" href="images/${fname}" media-type="image/svg+xml"/>`,
        );
        imageSrcMap[layer.id] = `images/${fname}`;
        imageCount++;
      }
    }

    const pageFile = `page_${i + 1}.xhtml`;
    const xhtml = buildEpubPageXhtml(page, book, imageSrcMap);
    oebps.file(pageFile, xhtml, { compression: 'DEFLATE', compressionOptions: { level: 9 } });
    manifest.push(`<item id="page_${i + 1}" href="${pageFile}" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="page_${i + 1}"/>`);
    navItems.push(`<li><a href="${pageFile}">${escapeXml(page.name || `Page ${i + 1}`)}</a></li>`);
  }

  oebps.file(
    'nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><meta charset="utf-8"/><title>Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>${navItems.join('')}</ol>
  </nav>
</body>
</html>`,
    { compression: 'DEFLATE', compressionOptions: { level: 9 } },
  );
  manifest.push('<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>');

  oebps.file(
    'content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:${createId()}-${createId()}</dc:identifier>
    <dc:title>${escapeXml(book.title || 'Untitled Book')}</dc:title>
    <dc:language>${escapeXml(book.meta?.language || 'en')}</dc:language>
    ${book.meta?.author ? `<dc:creator>${escapeXml(book.meta.author)}</dc:creator>` : ''}
    ${book.meta?.description ? `<dc:description>${escapeXml(book.meta.description)}</dc:description>` : ''}
    ${book.meta?.rights ? `<dc:rights>${escapeXml(book.meta.rights)}</dc:rights>` : ''}
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
  </metadata>
  <manifest>${manifest.join('\n    ')}</manifest>
  <spine>${spine.join('\n    ')}</spine>
</package>`,
    { compression: 'DEFLATE', compressionOptions: { level: 9 } },
  );

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  const filename = `${safeSlug(book.title)}.epub`;
  const save = await saveExportBlob(filename, blob, 'application/epub+zip');
  return { filename, imageCount, save };
}

function loadImage(src: string, timeoutMs = 6000): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Image load timed out'));
    }, timeoutMs);

    const finishOk = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(img);
    };
    const finishErr = (err: unknown) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      reject(err);
    };

    if (/^https?:/i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = finishOk;
    img.onerror = finishErr;
    img.src = src;
  });
}

function svgToDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
}

function canvasToBlobSafe(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fallbackToDataUrl = () => {
      if (settled) return;
      settled = true;
      try {
        const dataUrl = canvas.toDataURL(mime, quality);
        const bytes = dataUrlToBytes(dataUrl);
        resolve(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mime }));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Could not encode exported image.'));
      }
    };

    const timer = window.setTimeout(fallbackToDataUrl, 2500);
    if (typeof canvas.toBlob !== 'function') {
      window.clearTimeout(timer);
      fallbackToDataUrl();
      return;
    }
    try {
      canvas.toBlob(
        (blob) => {
          if (settled) return;
          window.clearTimeout(timer);
          if (blob) {
            settled = true;
            resolve(blob);
          } else {
            fallbackToDataUrl();
          }
        },
        mime,
        quality,
      );
    } catch {
      window.clearTimeout(timer);
      fallbackToDataUrl();
    }
  });
}

function waitForFontsSafe(timeoutMs = 900): Promise<void> {
  if (!document.fonts?.ready) return Promise.resolve();
  return Promise.race([
    document.fonts.ready.then(() => undefined).catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radiusPct: number,
): void {
  const r = Math.max(0, Math.min(Math.min(w, h) / 2, (radiusPct / 100) * Math.min(w, h)));
  ctx.beginPath();
  if (r <= 0.1) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function mapBlendMode(blend: Layer['blend']): GlobalCompositeOperation {
  switch (blend) {
    case 'multiply':
      return 'multiply';
    case 'screen':
      return 'screen';
    case 'overlay':
      return 'overlay';
    case 'darken':
      return 'darken';
    case 'lighten':
      return 'lighten';
    default:
      return 'source-over';
  }
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  px: number,
  py: number,
  pw: number,
  ph: number,
  scaleFactor: number,
): void {
  const fontSize = Math.max(2, (layer.fontSize ?? 24) * scaleFactor);
  const lineHeight = fontSize * (layer.lineHeight ?? 1.25);
  const fontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';
  const baseFill = layer.fill || '#1e2028';
  const baseBold = Boolean(layer.bold);
  const baseItalic = Boolean(layer.italic);
  const baseUnderline = Boolean(layer.underline);

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  if ('letterSpacing' in ctx && typeof layer.letterSpacing === 'number' && layer.letterSpacing !== 0) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
      `${(layer.letterSpacing * scaleFactor).toFixed(2)}px`;
  }

  if (layer.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 12 * scaleFactor;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2 * scaleFactor;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();

  const segments = buildStyledSegments(String(layer.text || ''), layer.textSpans, {
    fill: baseFill,
    bold: baseBold,
    italic: baseItalic,
    underline: baseUnderline,
    fontFamily,
  });

  interface StyledToken {
    text: string;
    fill: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    fontFamily: string;
    width: number;
    isNewline: boolean;
    isSpace: boolean;
  }

  const makeFont = (bold: boolean, italic: boolean, family: string) =>
    `${italic ? 'italic' : 'normal'} ${bold ? '700' : '400'} ${fontSize}px ${family}`;

  // Tokenize preserving whitespace and explicit newlines so styled runs wrap smoothly.
  const tokens: StyledToken[] = [];
  for (const seg of segments) {
    ctx.font = makeFont(seg.bold, seg.italic, seg.fontFamily);
    const parts = seg.text.split(/(\n|[ \t]+)/);
    for (const part of parts) {
      if (!part) continue;
      if (part === '\n') {
        tokens.push({
          text: '',
          fill: seg.fill,
          bold: seg.bold,
          italic: seg.italic,
          underline: seg.underline,
          fontFamily: seg.fontFamily,
          width: 0,
          isNewline: true,
          isSpace: false,
        });
        continue;
      }
      const isSpace = /^[ \t]+$/.test(part);
      tokens.push({
        text: part,
        fill: seg.fill,
        bold: seg.bold,
        italic: seg.italic,
        underline: seg.underline,
        fontFamily: seg.fontFamily,
        width: ctx.measureText(part).width,
        isNewline: false,
        isSpace,
      });
    }
  }

  // Group tokens into wrapped visual lines.
  const lines: StyledToken[][] = [[]];
  let lineWidth = 0;
  for (const tok of tokens) {
    if (tok.isNewline) {
      lines.push([]);
      lineWidth = 0;
      continue;
    }
    const currentLine = lines[lines.length - 1];
    if (tok.isSpace && currentLine.length === 0) continue;
    if (!tok.isSpace && currentLine.length > 0 && lineWidth + tok.width > pw) {
      while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
        currentLine.pop();
      }
      lines.push([tok]);
      lineWidth = tok.width;
    } else {
      currentLine.push(tok);
      lineWidth += tok.width;
    }
  }

  // Render each visual line with left/center/right alignment and per-token styling.
  let cursorY = py;
  const underlineOffset = Math.round(fontSize * 1.02);
  const underlineThickness = Math.max(1, fontSize * 0.065);

  for (const line of lines) {
    while (line.length > 0 && line[line.length - 1].isSpace) {
      line.pop();
    }
    const totalWidth = line.reduce((sum, t) => sum + t.width, 0);
    let cursorX =
      layer.align === 'center'
        ? px + (pw - totalWidth) / 2
        : layer.align === 'right'
          ? px + (pw - totalWidth)
          : px;

    for (const tok of line) {
      ctx.font = makeFont(tok.bold, tok.italic, tok.fontFamily);
      ctx.fillStyle = tok.fill;
      ctx.fillText(tok.text, cursorX, cursorY);
      if (tok.underline) {
        ctx.fillRect(cursorX, cursorY + underlineOffset, tok.width, underlineThickness);
      }
      cursorX += tok.width;
    }
    cursorY += lineHeight;
  }

  ctx.restore();
}

async function renderPageToCanvas(
  page: BookPage,
  book: BookDocument,
  width: number,
): Promise<HTMLCanvasElement> {
  const aspect = (book.pageSize?.height || 11) / (book.pageSize?.width || 8.5);
  const height = Math.max(1, Math.round(width * aspect));
  const scaleFactor = width / 620;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas rendering unavailable.');

  ctx.fillStyle = page.background || '#fffdf8';
  ctx.fillRect(0, 0, width, height);

  for (const layer of page.layers) {
    if (layer.visible === false) continue;
    const px = (layer.x / 100) * width;
    const py = (layer.y / 100) * height;
    const pw = (layer.w / 100) * width;
    const ph = (layer.h / 100) * height;
    const blurPx = computeScaledBlur(layer.blur, scaleFactor);

    ctx.save();
    ctx.globalAlpha = layer.opacity ?? 1;
    ctx.globalCompositeOperation = mapBlendMode(layer.blend);

    const cx = px + pw / 2;
    const cy = py + ph / 2;
    if (layer.rotate || layer.skewX || layer.skewY || layer.flipX || layer.flipY) {
      ctx.translate(cx, cy);
      if (layer.rotate) ctx.rotate((layer.rotate * Math.PI) / 180);
      if (layer.skewX || layer.skewY) {
        ctx.transform(
          1,
          Math.tan(((layer.skewY ?? 0) * Math.PI) / 180),
          Math.tan(((layer.skewX ?? 0) * Math.PI) / 180),
          1,
          0,
          0,
        );
      }
      if (layer.flipX || layer.flipY) {
        ctx.scale(layer.flipX ? -1 : 1, layer.flipY ? -1 : 1);
      }
      ctx.translate(-cx, -cy);
    }

    if (layer.shadow && layer.type !== 'text') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
      ctx.shadowBlur = 28 * scaleFactor;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 10 * scaleFactor;
    }

    if (blurPx > 0 && 'filter' in ctx) {
      ctx.filter = `blur(${blurPx}px)`;
    }

    if (layer.type === 'image' && layer.src) {
      try {
        const img = await loadImage(layer.src);
        const dest = computeObjectFitRect(
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          px,
          py,
          pw,
          ph,
          layer.fit || 'cover',
        );
        ctx.save();
        traceRoundedRect(ctx, px, py, pw, ph, layer.radius ?? 0);
        ctx.clip();
        ctx.drawImage(img, dest.x, dest.y, dest.w, dest.h);
        ctx.restore();
      } catch {
        ctx.fillStyle = '#d6cfc4';
        ctx.fillRect(px, py, pw, ph);
      }
    } else if (layer.type === 'shape' || layer.type === '3d') {
      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">${buildShapeInnerSvg(layer)}</svg>`;
      try {
        const img = await loadImage(svgToDataUrl(svgMarkup), 3000);
        ctx.drawImage(img, px, py, pw, ph);
      } catch {
        // skip shape if WebView fails to decode SVG
      }
    } else if (layer.type === 'panel') {
      traceRoundedRect(ctx, px, py, pw, ph, layer.radius ?? 0);
      ctx.fillStyle = layer.fill || '#e9e1d5';
      ctx.fill();
      if (layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = (layer.strokeWidth ?? 0) * scaleFactor;
        ctx.stroke();
      }
    } else if (layer.type === 'drawing' && layer.path) {
      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">${buildDrawingInnerSvg(layer)}</svg>`;
      try {
        const img = await loadImage(svgToDataUrl(svgMarkup), 3000);
        ctx.drawImage(img, px, py, pw, ph);
      } catch {
        // skip drawing if WebView fails to decode SVG
      }
    } else if (layer.type === 'text') {
      drawWrappedText(ctx, layer, px, py, pw, ph, scaleFactor);
    }

    ctx.restore();
  }

  return canvas;
}

function buildSvgLayerTransform(layer: Layer, px: number, py: number, pw: number, ph: number): string {
  const ops: string[] = [];
  const cx = px + pw / 2;
  const cy = py + ph / 2;
  if (layer.rotate || layer.skewX || layer.skewY || layer.flipX || layer.flipY) {
    ops.push(`translate(${cx.toFixed(2)} ${cy.toFixed(2)})`);
    if (layer.rotate) ops.push(`rotate(${layer.rotate})`);
    if (layer.skewX) ops.push(`skewX(${layer.skewX})`);
    if (layer.skewY) ops.push(`skewY(${layer.skewY})`);
    if (layer.flipX || layer.flipY) ops.push(`scale(${layer.flipX ? -1 : 1} ${layer.flipY ? -1 : 1})`);
    ops.push(`translate(${(-cx).toFixed(2)} ${(-cy).toFixed(2)})`);
  }
  return ops.length > 0 ? ` transform="${ops.join(' ')}"` : '';
}

/** Estimate and word-wrap styled text segments inside a target SVG pixel width `maxWidth`. */
export function wrapSvgStyledLines(
  segments: StyledSegment[],
  maxWidth: number,
  fontSize: number,
  letterSpacing = 0,
): StyledSegment[][] {
  const safeMaxW = Math.max(fontSize * 1.5, maxWidth);
  const measureWidth = (text: string, bold: boolean): number => {
    let w = 0;
    const boldMult = bold ? 1.055 : 1;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const base =
        ch === ' ' || ch === '\t'
          ? 0.28
          : /[ilIjtfr.,:;!|']/.test(ch)
            ? 0.32
            : /[mwMWQGHO@]/.test(ch)
              ? 0.78
              : 0.54;
      w += fontSize * base * boldMult + letterSpacing;
    }
    return w;
  };

  interface Token {
    seg: StyledSegment;
    width: number;
    isNewline: boolean;
    isSpace: boolean;
  }

  const tokens: Token[] = [];
  for (const seg of segments) {
    const parts = seg.text.split(/(\n|[ \t]+)/);
    for (const part of parts) {
      if (!part) continue;
      if (part === '\n') {
        tokens.push({ seg: { ...seg, text: '' }, width: 0, isNewline: true, isSpace: false });
        continue;
      }
      const isSpace = /^[ \t]+$/.test(part);
      tokens.push({
        seg: { ...seg, text: part },
        width: measureWidth(part, seg.bold),
        isNewline: false,
        isSpace,
      });
    }
  }

  const lines: StyledSegment[][] = [[]];
  let lineWidth = 0;

  const pushSeg = (target: StyledSegment[], seg: StyledSegment) => {
    const last = target[target.length - 1];
    if (
      last &&
      last.fill === seg.fill &&
      last.bold === seg.bold &&
      last.italic === seg.italic &&
      last.underline === seg.underline &&
      last.fontFamily === seg.fontFamily
    ) {
      last.text += seg.text;
    } else {
      target.push({ ...seg });
    }
  };

  for (const tok of tokens) {
    if (tok.isNewline) {
      lines.push([]);
      lineWidth = 0;
      continue;
    }
    const curLine = lines[lines.length - 1];
    if (tok.isSpace && curLine.length === 0) continue;
    if (!tok.isSpace && curLine.length > 0 && lineWidth + tok.width > safeMaxW) {
      while (curLine.length > 0 && /^[ \t]+$/.test(curLine[curLine.length - 1].text)) {
        curLine.pop();
      }
      lines.push([{ ...tok.seg }]);
      lineWidth = tok.width;
    } else {
      pushSeg(curLine, tok.seg);
      lineWidth += tok.width;
    }
  }
  return lines;
}

export interface BuildSvgOptions {
  uploadedFonts?: UploadedFont[];
  resolvedImages?: Record<string, string>;
}

/** Build a clean, scalable vector SVG document representing a single page (with word-wrapping, filters, embedded fonts & brushes). */
export function buildPageSvgMarkup(
  page: BookPage,
  book: BookDocument,
  options: BuildSvgOptions = {},
): string {
  const width = Math.round((book.pageSize?.width || 8.5) * 72);
  const height = Math.round((book.pageSize?.height || 11) * 72);
  const scaleFactor = width / 620;
  const defs: string[] = [];
  const body: string[] = [];

  if (options.uploadedFonts && options.uploadedFonts.length > 0) {
    const fontCss = options.uploadedFonts
      .map(
        (f) =>
          `@font-face{font-family:'${f.family.replace(/'/g, '')}';src:url('${f.dataUrl}');}`,
      )
      .join('\n');
    defs.push(`<style type="text/css"><![CDATA[${fontCss}]]></style>`);
  }

  body.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${escapeXml(page.background || '#fffdf8')}"/>`);

  page.layers.forEach((layer, idx) => {
    if (layer.visible === false) return;
    const px = (layer.x / 100) * width;
    const py = (layer.y / 100) * height;
    const pw = (layer.w / 100) * width;
    const ph = (layer.h / 100) * height;
    const opacity = layer.opacity ?? 1;
    const tx = buildSvgLayerTransform(layer, px, py, pw, ph);
    const clipId = `clip_${idx}`;
    const fxId = `fx_${idx}`;
    const blurPx = computeScaledBlur(layer.blur, scaleFactor);
    const hasFilter = blurPx > 0.1 || Boolean(layer.shadow);

    if (hasFilter) {
      const fxOps: string[] = [];
      if (blurPx > 0.1) {
        fxOps.push(`<feGaussianBlur stdDeviation="${(blurPx / 1.4).toFixed(2)}"/>`);
      }
      if (layer.shadow) {
        fxOps.push(
          `<feDropShadow dx="0" dy="${(6 * scaleFactor).toFixed(1)}" stdDeviation="${(8 * scaleFactor).toFixed(1)}" flood-color="#000000" flood-opacity="0.28"/>`,
        );
      }
      defs.push(`<filter id="${fxId}" x="-20%" y="-20%" width="140%" height="140%">${fxOps.join('')}</filter>`);
    }

    const filterAttr = hasFilter ? ` filter="url(#${fxId})"` : '';
    const blendStyle = layer.blend && layer.blend !== 'normal' ? ` style="mix-blend-mode:${escapeXml(layer.blend)}"` : '';
    const openGroup = `<g opacity="${opacity}"${tx}${filterAttr}${blendStyle}>`;

    if (layer.type === 'image' && layer.src) {
      const href = options.resolvedImages?.[layer.id] || layer.src;
      const r = Math.max(0, Math.min(Math.min(pw, ph) / 2, ((layer.radius ?? 0) / 100) * Math.min(pw, ph)));
      let clipAttr = '';
      if (r > 0.1) {
        defs.push(`<clipPath id="${clipId}"><rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" rx="${r.toFixed(2)}" ry="${r.toFixed(2)}"/></clipPath>`);
        clipAttr = ` clip-path="url(#${clipId})"`;
      }
      const par =
        layer.fit === 'cover'
          ? 'xMidYMid slice'
          : layer.fit === 'fill'
            ? 'none'
            : 'xMidYMid meet';
      const titleTag = layer.decorative ? '' : `<title>${escapeXml(layer.alt || layer.name || 'Image')}</title>`;
      body.push(`${openGroup}<image href="${escapeXml(href)}" x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" preserveAspectRatio="${par}"${clipAttr}>${titleTag}</image></g>`);
    } else if (layer.type === 'shape' || layer.type === '3d') {
      body.push(`${openGroup}<svg x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" viewBox="0 0 100 100" preserveAspectRatio="none">${buildShapeInnerSvg(layer)}</svg></g>`);
    } else if (layer.type === 'panel') {
      const r = Math.max(0, Math.min(Math.min(pw, ph) / 2, ((layer.radius ?? 0) / 100) * Math.min(pw, ph)));
      const stroke =
        layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0
          ? ` stroke="${escapeXml(layer.stroke)}" stroke-width="${((layer.strokeWidth ?? 0) * scaleFactor).toFixed(2)}"`
          : '';
      const fill = layer.fill === 'none' ? 'none' : layer.fill || '#e9e1d5';
      body.push(`${openGroup}<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" rx="${r.toFixed(2)}" ry="${r.toFixed(2)}" fill="${escapeXml(fill)}"${stroke}/></g>`);
    } else if (layer.type === 'drawing' && layer.path) {
      body.push(`${openGroup}<svg x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" viewBox="0 0 100 100" preserveAspectRatio="none">${buildDrawingInnerSvg(layer)}</svg></g>`);
    } else if (layer.type === 'text') {
      const fontSize = Math.max(2, (layer.fontSize ?? 24) * scaleFactor);
      const lineHeight = fontSize * (layer.lineHeight ?? 1.25);
      const letterSp = (layer.letterSpacing ?? 0) * scaleFactor;
      const baseFamily = layer.fontFamily || '"Fraunces", Georgia, serif';
      const baseFill = layer.fill || '#1e2028';
      const anchor = layer.align === 'center' ? 'middle' : layer.align === 'right' ? 'end' : 'start';
      const anchorX =
        layer.align === 'center' ? px + pw / 2 : layer.align === 'right' ? px + pw : px;
      const segments = buildStyledSegments(String(layer.text || ''), layer.textSpans, {
        fill: baseFill,
        bold: Boolean(layer.bold),
        italic: Boolean(layer.italic),
        underline: Boolean(layer.underline),
        fontFamily: baseFamily,
      });

      const lines = wrapSvgStyledLines(segments, pw, fontSize, letterSp);

      defs.push(`<clipPath id="${clipId}"><rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}"/></clipPath>`);
      const lsAttr = letterSp !== 0 ? ` letter-spacing="${letterSp.toFixed(2)}"` : '';
      const textEls = lines
        .map((lineSegs, li) => {
          const y = py + fontSize * 0.88 + li * lineHeight;
          const tspans = lineSegs
            .map((seg) => {
              const deco = seg.underline ? ' text-decoration="underline"' : '';
              return `<tspan fill="${escapeXml(seg.fill)}" font-family="${escapeXml(seg.fontFamily)}" font-weight="${seg.bold ? 700 : 400}" font-style="${seg.italic ? 'italic' : 'normal'}"${deco}>${escapeXml(seg.text)}</tspan>`;
            })
            .join('');
          return `<text x="${anchorX.toFixed(2)}" y="${y.toFixed(2)}" font-size="${fontSize.toFixed(2)}" text-anchor="${anchor}"${lsAttr} xml:space="preserve">${tspans}</text>`;
        })
        .join('');
      body.push(`${openGroup}<g clip-path="url(#${clipId})">${textEls}</g></g>`);
    }
  });

  const defsBlock = defs.length > 0 ? `<defs>${defs.join('')}</defs>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defsBlock}${body.join('')}</svg>`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

/** Export a single page as a true standalone scalable vector SVG file (with images inlined + custom fonts embedded). */
export async function exportPageAsSvg(
  page: BookPage,
  book: BookDocument,
  pageNumber: number,
  uploadedFonts?: UploadedFont[],
): Promise<{ filename: string; save: NativeSaveResult }> {
  const resolvedImages: Record<string, string> = {};
  for (const layer of page.layers) {
    if (layer.visible === false || layer.type !== 'image' || !layer.src) continue;
    if (layer.src.startsWith('data:')) {
      resolvedImages[layer.id] = layer.src;
      continue;
    }
    const bin = await resolveImageBinary(layer.src);
    if (bin) {
      resolvedImages[layer.id] = `data:${bin.mime};base64,${uint8ToBase64(bin.data)}`;
    }
  }
  const svgMarkup = buildPageSvgMarkup(page, book, { uploadedFonts, resolvedImages });
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const filename = `${safeSlug(book.title)}_page_${pageNumber}.svg`;
  const save = await saveExportBlob(filename, blob, 'image/svg+xml');
  return { filename, save };
}

/** Export a single page in the user's chosen image format (PNG, JPEG, WebP, or scalable SVG). */
export async function exportPageAsImage(
  page: BookPage,
  book: BookDocument,
  pageNumber: number,
  format: ImageExportFormat,
  uploadedFonts?: UploadedFont[],
): Promise<{ filename: string; save: NativeSaveResult }> {
  if (format === 'svg') {
    return exportPageAsSvg(page, book, pageNumber, uploadedFonts);
  }
  await waitForFontsSafe();
  const width = isNativePlatform() ? 1020 : 1275;
  const canvas = await renderPageToCanvas(page, book, width);
  const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  const quality = format === 'png' ? undefined : 0.9;
  const ext = format === 'jpeg' ? 'jpg' : format;
  const blob = await canvasToBlobSafe(canvas, mime, quality);
  canvas.width = 0;
  canvas.height = 0;
  const filename = `${safeSlug(book.title)}_page_${pageNumber}.${ext}`;
  const save = await saveExportBlob(filename, blob, mime);
  return { filename, save };
}

/** Rasterize a single page with full visual parity to PNG. */
export async function exportPageAsPng(
  page: BookPage,
  book: BookDocument,
  pageNumber: number,
): Promise<{ filename: string; save: NativeSaveResult }> {
  return exportPageAsImage(page, book, pageNumber, 'png');
}

async function rasterizeImageLayerToJpeg(
  layer: Layer,
  pageBg: string,
  targetW: number,
  targetH: number,
): Promise<PdfEmbeddedImage | null> {
  if (!layer.src) return null;
  try {
    const img = await loadImage(layer.src, 5000);
    const maxDim = isNativePlatform() ? 1024 : 1400;
    const scale = Math.min(1, maxDim / Math.max(targetW, targetH, 1));
    const cw = Math.max(16, Math.round(targetW * scale));
    const ch = Math.max(16, Math.round(targetH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = pageBg || '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    const dest = computeObjectFitRect(
      img.naturalWidth || img.width || cw,
      img.naturalHeight || img.height || ch,
      0,
      0,
      cw,
      ch,
      layer.fit || 'cover',
    );
    ctx.drawImage(img, dest.x, dest.y, dest.w, dest.h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    canvas.width = 0;
    canvas.height = 0;
    return {
      jpegBytes: dataUrlToBytes(dataUrl),
      pixelWidth: cw,
      pixelHeight: ch,
    };
  } catch {
    return null;
  }
}

/**
 * Generate a multi-page PDF 1.4 file offline.
 * - Default `'vector'` mode writes REAL visible PDF text (`0 Tr`, RGB colors, standard Type1 fonts),
 *   vector panels/shapes/drawings, and embedded image XObjects only for images.
 * - Optional `'flattened'` mode renders exact canvas pixels (for custom .ttf fonts / emojis) with searchable overlay.
 */
export async function exportBookAsPdf(
  book: BookDocument,
  onProgress?: (current: number, total: number) => void,
  mode: PdfExportMode = 'vector',
): Promise<{ filename: string; pageCount: number; save: NativeSaveResult }> {
  const pageWidthPt = (book.pageSize?.width || 8.5) * 72;
  const pageHeightPt = (book.pageSize?.height || 11) * 72;
  let pdfBytes: Uint8Array;

  if (mode === 'vector') {
    const vectorPages: PdfVectorPage[] = [];
    for (let i = 0; i < book.pages.length; i++) {
      onProgress?.(i + 1, book.pages.length);
      const page = book.pages[i];
      const images: Record<string, PdfEmbeddedImage> = {};
      for (const layer of page.layers) {
        if (layer.visible === false) continue;
        if (layer.type === 'image' && layer.src) {
          const pw = Math.max(24, (layer.w / 100) * pageWidthPt * 2);
          const ph = Math.max(24, (layer.h / 100) * pageHeightPt * 2);
          const embedded = await rasterizeImageLayerToJpeg(layer, page.background || '#fffdf8', pw, ph);
          if (embedded) images[layer.id] = embedded;
        }
      }
      vectorPages.push({ page, pageWidthPt, pageHeightPt, images });
    }
    pdfBytes = buildVectorPdf(vectorPages, {
      title: book.title,
      author: book.meta?.author,
    });
  } else {
    await waitForFontsSafe();
    const targetWidth = isNativePlatform() ? 980 : 1200;
    const pdfPages: PdfJpegPage[] = [];
    for (let i = 0; i < book.pages.length; i++) {
      onProgress?.(i + 1, book.pages.length);
      const page = book.pages[i];
      const canvas = await renderPageToCanvas(page, book, targetWidth);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      pdfPages.push({
        jpegBytes: dataUrlToBytes(dataUrl),
        pixelWidth: canvas.width,
        pixelHeight: canvas.height,
        pageWidthPt,
        pageHeightPt,
        textRuns: extractPdfTextRuns(page, pageWidthPt, pageHeightPt),
      });
      canvas.width = 0;
      canvas.height = 0;
    }
    pdfBytes = buildPdfFromJpegs(pdfPages);
  }

  const pdfBlob = new Blob(
    [pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer],
    { type: 'application/pdf' },
  );
  const filename = `${safeSlug(book.title)}${mode === 'flattened' ? '_exact' : ''}.pdf`;
  const save = await saveExportBlob(filename, pdfBlob, 'application/pdf');
  return { filename, pageCount: book.pages.length, save };
}

function getSortedTextLayers(page: BookPage): Layer[] {
  return page.layers
    .filter((l) => l.visible !== false && l.type === 'text' && String(l.text || '').trim().length > 0)
    .sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.x - b.x : a.y - b.y));
}

/** Build a clean Plain Text (.txt) export preserving reading order per page. */
export function buildBookAsPlainText(book: BookDocument): string {
  const lines: string[] = [];
  if (book.title) lines.push(book.title);
  if (book.meta?.author) lines.push(`by ${book.meta.author}`);
  if (lines.length > 0) lines.push('='.repeat(Math.min(48, Math.max(12, (book.title || 'Book').length))));

  book.pages.forEach((page, idx) => {
    lines.push('');
    lines.push(`--- Page ${idx + 1}: ${page.name || `Page ${idx + 1}`} ---`);
    lines.push('');
    const textLayers = getSortedTextLayers(page);
    if (textLayers.length === 0) {
      lines.push('(No text on this page)');
    } else {
      textLayers.forEach((l) => {
        lines.push(String(l.text || '').trim());
        lines.push('');
      });
    }
  });
  return lines.join('\n').trim() + '\n';
}

export async function exportBookAsTxt(
  book: BookDocument,
): Promise<{ filename: string; save: NativeSaveResult }> {
  const text = buildBookAsPlainText(book);
  const filename = `${safeSlug(book.title)}.txt`;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const save = await saveExportBlob(filename, blob, 'text/plain');
  return { filename, save };
}

/** Build a structured Markdown (.md) export preserving headings vs body text per page. */
export function buildBookAsMarkdown(book: BookDocument): string {
  const lines: string[] = [];
  lines.push(`# ${book.title || 'Untitled Book'}`);
  if (book.meta?.author) lines.push(`\n*By ${book.meta.author}*`);
  if (book.meta?.description) lines.push(`\n> ${book.meta.description}`);

  book.pages.forEach((page, idx) => {
    lines.push(`\n---\n\n<!-- Page ${idx + 1}: ${page.name || `Page ${idx + 1}`} -->\n`);
    const textLayers = getSortedTextLayers(page);
    textLayers.forEach((l) => {
      const content = String(l.text || '').trim();
      if (!content) return;
      if ((l.fontSize ?? 18) >= 28 && !content.includes('\n')) {
        lines.push(`## ${content}\n`);
      } else {
        lines.push(`${content}\n`);
      }
    });
  });
  return lines.join('\n').trim() + '\n';
}

export async function exportBookAsMarkdown(
  book: BookDocument,
): Promise<{ filename: string; save: NativeSaveResult }> {
  const md = buildBookAsMarkdown(book);
  const filename = `${safeSlug(book.title)}.md`;
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const save = await saveExportBlob(filename, blob, 'text/markdown');
  return { filename, save };
}

/** Build a self-contained single-file HTML book with truthful positioned real text, images & vector artwork. */
export function buildBookAsHtml(book: BookDocument): string {
  const pageW = Math.max(1, book.pageSize?.width || 8.5);
  const pageH = Math.max(1, book.pageSize?.height || 11);

  const pageSections = book.pages
    .map((page, idx) => {
      const layers = page.layers
        .filter((l) => l.visible !== false)
        .map((layer) => {
          const opacity = layer.opacity ?? 1;
          const tx = buildLayerCssTransform(layer);
          const basePos = `position:absolute;left:${layer.x}%;top:${layer.y}%;width:${layer.w}%;height:${layer.h}%;opacity:${opacity};${tx}box-sizing:border-box;overflow:hidden;`;

          if (layer.type === 'text') {
            const baseFill = layer.fill || '#1e2028';
            const baseFontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';
            const fontCqw = (((layer.fontSize ?? 24) / 620) * 100).toFixed(3);
            const fallbackPx = Math.max(10, Math.round((layer.fontSize ?? 24) * 0.85));
            return `<div style="${basePos}color:${escapeXml(baseFill)};font-family:${escapeXml(baseFontFamily)};font-size:${fallbackPx}px;font-size:${fontCqw}cqw;line-height:${layer.lineHeight ?? 1.3};text-align:${layer.align || 'left'};font-weight:${layer.bold ? '700' : '400'};font-style:${layer.italic ? 'italic' : 'normal'};text-decoration:${layer.underline ? 'underline' : 'none'};white-space:pre-wrap;word-wrap:break-word;">${renderTextLayerInnerHtml(layer)}</div>`;
          }
          if (layer.type === 'image' && layer.src) {
            const alt = layer.decorative ? '' : escapeXml(layer.alt || layer.name || '');
            return `<img src="${escapeXml(layer.src)}" alt="${alt}" style="${basePos}object-fit:${layer.fit || 'cover'};border-radius:${layer.radius ?? 0}%;"/>`;
          }
          if (layer.type === 'shape' || layer.type === '3d') {
            return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" style="${basePos}">${buildShapeInnerSvg(layer)}</svg>`;
          }
          if (layer.type === 'drawing' && layer.path) {
            return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" style="${basePos}">${buildDrawingInnerSvg(layer)}</svg>`;
          }
          if (layer.type === 'panel') {
            const border =
              layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0
                ? `border:${Math.round(layer.strokeWidth ?? 1)}px solid ${escapeXml(layer.stroke)};`
                : '';
            const bg = layer.fill === 'none' ? 'transparent' : layer.fill || '#e9e1d5';
            return `<div style="${basePos}background:${escapeXml(bg)};${border}border-radius:${layer.radius ?? 0}%;"></div>`;
          }
          return '';
        })
        .join('\n      ');
      return `<article class="sf-page" aria-label="Page ${idx + 1}: ${escapeXml(page.name || `Page ${idx + 1}`)}" style="background:${escapeXml(page.background || '#fffdf8')};">\n      ${layers}\n    </article>`;
    })
    .join('\n    ');

  return `<!DOCTYPE html>
<html lang="${escapeXml(book.meta?.language || 'en')}">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>${escapeXml(book.title || 'StoryForge Book')}</title>
  <style>
    body { margin: 0; padding: 24px 12px; background: #14171f; color: #f2f0ec; font-family: Georgia, serif; }
    header { max-width: 740px; margin: 0 auto 20px; text-align: center; }
    header h1 { margin: 0; font-size: 1.4rem; }
    header p { margin: 4px 0 0; color: #a7aebd; font-size: 0.9rem; }
    main { display: flex; flex-direction: column; align-items: center; gap: 24px; }
    .sf-page { position: relative; width: 100%; max-width: 740px; aspect-ratio: ${pageW} / ${pageH}; overflow: hidden; container-type: inline-size; box-shadow: 0 18px 48px rgba(0,0,0,0.45); page-break-after: always; }
    @media print { body { background: white; padding: 0; } header { display: none; } .sf-page { max-width: none; box-shadow: none; } }
  </style>
</head>
<body>
  <header>
    <h1>${escapeXml(book.title || 'Untitled Book')}</h1>
    ${book.meta?.author ? `<p>by ${escapeXml(book.meta.author)}</p>` : ''}
  </header>
  <main>
    ${pageSections}
  </main>
</body>
</html>`;
}

export async function exportBookAsHtml(
  book: BookDocument,
): Promise<{ filename: string; save: NativeSaveResult }> {
  const html = buildBookAsHtml(book);
  const filename = `${safeSlug(book.title)}.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const save = await saveExportBlob(filename, blob, 'text/html');
  return { filename, save };
}

function escapeRtfText(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const code = raw.charCodeAt(i);
    if (ch === '\\') out += '\\\\';
    else if (ch === '{') out += '\\{';
    else if (ch === '}') out += '\\}';
    else if (ch === '\n') out += '\\line ';
    else if (ch === '\r') continue;
    else if (code >= 0x20 && code <= 0x7e) out += ch;
    else {
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

/** Build a real editable Rich Text Format (.rtf) document compatible with Word, Google Docs & LibreOffice. */
export function buildBookAsRtf(book: BookDocument): string {
  const colors: string[] = ['#1e2028'];
  const colorIndex = (raw: string | undefined): number => {
    const key = (raw || '#1e2028').trim().toLowerCase();
    const existing = colors.indexOf(key);
    if (existing >= 0) return existing + 1;
    colors.push(key);
    return colors.length;
  };

  // Pre-collect all text colors into the RTF color table
  book.pages.forEach((page) => {
    getSortedTextLayers(page).forEach((l) => {
      colorIndex(l.fill);
      (l.textSpans || []).forEach((s) => {
        if (s.fill) colorIndex(s.fill);
      });
    });
  });

  const bodyParts: string[] = [];
  book.pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) bodyParts.push('\\page');
    const textLayers = getSortedTextLayers(page);
    if (textLayers.length === 0) {
      bodyParts.push(`\\pard\\sa160\\fs22\\cf1 ${escapeRtfText(page.name || `Page ${pageIdx + 1}`)}\\par`);
      return;
    }
    textLayers.forEach((l) => {
      const align = l.align === 'center' ? '\\qc' : l.align === 'right' ? '\\qr' : '\\ql';
      const fsHalfPt = Math.max(16, Math.min(160, Math.round((l.fontSize ?? 18) * 1.5)));
      const defaults = {
        fill: l.fill || '#1e2028',
        bold: Boolean(l.bold),
        italic: Boolean(l.italic),
        underline: Boolean(l.underline),
        fontFamily: l.fontFamily || 'Georgia, serif',
      };
      const segments = buildStyledSegments(String(l.text || ''), l.textSpans, defaults);
      const runs = segments
        .map((seg) => {
          const cf = colorIndex(seg.fill);
          const b = seg.bold ? '\\b' : '\\b0';
          const it = seg.italic ? '\\i' : '\\i0';
          const ul = seg.underline ? '\\ul' : '\\ul0';
          return `{${b}${it}${ul}\\cf${cf}\\fs${fsHalfPt} ${escapeRtfText(seg.text)}}`;
        })
        .join('');
      bodyParts.push(`\\pard${align}\\sa200 ${runs}\\par`);
    });
  });

  const colorTable = colors
    .map((c) => {
      const [r, g, b] = parseColorToRgb(c);
      return `\\red${Math.round(r * 255)}\\green${Math.round(g * 255)}\\blue${Math.round(b * 255)};`;
    })
    .join('');

  return `{\\rtf1\\ansi\\deff0\n{\\fonttbl{\\f0\\froman Georgia;}{\\f1\\fswiss Arial;}{\\f2\\fmodern Courier New;}}\n{\\colortbl;${colorTable}}\n{\\info{\\title ${escapeRtfText(book.title || 'Untitled Book')}}{\\author ${escapeRtfText(book.meta?.author || '')}}}\n${bodyParts.join('\n')}\n}`;
}

export async function exportBookAsRtf(
  book: BookDocument,
): Promise<{ filename: string; save: NativeSaveResult }> {
  const rtf = buildBookAsRtf(book);
  const filename = `${safeSlug(book.title)}.rtf`;
  const blob = new Blob([rtf], { type: 'application/rtf' });
  const save = await saveExportBlob(filename, blob, 'application/rtf');
  return { filename, save };
}

/** Sample rendered hex color at page-relative percentage coordinates `(xPct, yPct)` for the Eyedropper tool. */
export async function sampleRenderedPageColorAt(
  page: BookPage,
  book: BookDocument,
  xPct: number,
  yPct: number,
): Promise<string | null> {
  const clampedX = Math.max(0, Math.min(99.9, xPct));
  const clampedY = Math.max(0, Math.min(99.9, yPct));
  try {
    const canvas = await renderPageToCanvas(page, book, 420);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const px = Math.max(0, Math.min(canvas.width - 1, Math.round((clampedX / 100) * canvas.width)));
      const py = Math.max(0, Math.min(canvas.height - 1, Math.round((clampedY / 100) * canvas.height)));
      const pixel = ctx.getImageData(px, py, 1, 1).data;
      canvas.width = 0;
      canvas.height = 0;
      const toHex = (n: number) => n.toString(16).padStart(2, '0');
      return `#${toHex(pixel[0])}${toHex(pixel[1])}${toHex(pixel[2])}`;
    }
  } catch {
    // CORS-tainted canvas fallback: match topmost layer color at (xPct, yPct)
  }

  for (let i = page.layers.length - 1; i >= 0; i--) {
    const l = page.layers[i];
    if (l.visible === false) continue;
    if (clampedX >= l.x && clampedX <= l.x + l.w && clampedY >= l.y && clampedY <= l.y + l.h) {
      if (l.fill && l.fill !== 'none' && l.fill.startsWith('#')) return l.fill;
      if (l.stroke && l.stroke !== 'none' && l.stroke.startsWith('#')) return l.stroke;
    }
  }
  return page.background?.startsWith('#') ? page.background : '#fffdf8';
}

