import JSZip from 'jszip';
import { createId, type BookDocument, type BookPage, type Layer } from './model';
import { isNativePlatform, saveExportBlob, type NativeSaveResult } from './nativeBridge';
import { buildPdfFromJpegs, dataUrlToBytes, type PdfJpegPage } from './pdf';
import { computeObjectFitRect, computeScaledBlur } from './renderStyle';
import { buildStyledSegments } from './richText';
import { buildShapeInnerSvg } from './shapes';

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

async function resolveImageBinary(src: string): Promise<{ data: Uint8Array; ext: string; mime: string } | null> {
  try {
    if (src.startsWith('data:image/')) {
      const match = src.match(/^data:image\/([a-z0-9+]+);base64,(.+)$/i);
      if (!match) return null;
      const rawExt = match[1].toLowerCase();
      const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
      const binary = atob(match[2]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return { data: bytes, ext, mime: `image/${rawExt === 'jpg' ? 'jpeg' : rawExt}` };
    }
    const response = await fetch(src);
    if (!response.ok) return null;
    const blob = await response.blob();
    const mime = blob.type || 'image/jpeg';
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const buffer = await blob.arrayBuffer();
    return { data: new Uint8Array(buffer), ext, mime };
  } catch {
    return null;
  }
}

/** Generate an accessible EPUB 3 archive locally using JSZip (no CDN required). */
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
  let imageCount = 0;

  for (let i = 0; i < book.pages.length; i++) {
    const page = book.pages[i];
    const parts: string[] = [];

    for (const layer of page.layers) {
      if (layer.visible === false) continue;
      if (layer.type === 'text') {
        const baseFill = layer.fill || '#1e2028';
        const baseBold = Boolean(layer.bold);
        const baseItalic = Boolean(layer.italic);
        const baseUnderline = Boolean(layer.underline);
        const baseFontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';
        const style = `color:${escapeXml(baseFill)};font-family:${escapeXml(baseFontFamily)};font-size:${Math.round(layer.fontSize || 18)}px;text-align:${layer.align || 'left'};font-weight:${baseBold ? 'bold' : 'normal'};font-style:${baseItalic ? 'italic' : 'normal'};text-decoration:${baseUnderline ? 'underline' : 'none'};line-height:${layer.lineHeight || 1.4};margin:0 0 1em 0;`;
        const segments = buildStyledSegments(String(layer.text || ''), layer.textSpans, {
          fill: baseFill,
          bold: baseBold,
          italic: baseItalic,
          underline: baseUnderline,
          fontFamily: baseFontFamily,
        });
        const innerHtml = segments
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
        parts.push(`<p style="${style}">${innerHtml}</p>`);
      } else if (layer.type === 'image' && layer.src) {
        const resolved = await resolveImageBinary(layer.src);
        if (resolved) {
          const fname = `img_${i + 1}_${imageCount + 1}.${resolved.ext}`;
          imgFolder.file(fname, resolved.data);
          manifest.push(
            `<item id="img_${imageCount + 1}" href="images/${fname}" media-type="${resolved.mime}"/>`,
          );
          const alt = layer.decorative ? '' : escapeXml(layer.alt || layer.name || '');
          const role = layer.decorative ? ' role="presentation"' : '';
          parts.push(`<figure style="margin:1em 0"><img src="images/${fname}" alt="${alt}"${role} style="max-width:100%;height:auto;border-radius:4px;"/></figure>`);
          imageCount++;
        }
      }
    }

    const pageFile = `page_${i + 1}.xhtml`;
    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${escapeXml(book.meta.language || 'en')}">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(page.name || `Page ${i + 1}`)}</title>
</head>
<body style="background:${escapeXml(page.background || '#fffdf8')};font-family:Georgia,serif;padding:24px;max-width:720px;margin:0 auto;">
  ${parts.join('\n  ')}
</body>
</html>`;
    oebps.file(pageFile, xhtml);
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
  );
  manifest.push('<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>');

  oebps.file(
    'content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:${createId()}-${createId()}</dc:identifier>
    <dc:title>${escapeXml(book.title || 'Untitled Book')}</dc:title>
    <dc:language>${escapeXml(book.meta.language || 'en')}</dc:language>
    ${book.meta.author ? `<dc:creator>${escapeXml(book.meta.author)}</dc:creator>` : ''}
    ${book.meta.description ? `<dc:description>${escapeXml(book.meta.description)}</dc:description>` : ''}
    ${book.meta.rights ? `<dc:rights>${escapeXml(book.meta.rights)}</dc:rights>` : ''}
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
  </metadata>
  <manifest>${manifest.join('\n    ')}</manifest>
  <spine>${spine.join('\n    ')}</spine>
</package>`,
  );

  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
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
  const aspect = (book.pageSize.height || 11) / (book.pageSize.width || 8.5);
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
      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${layer.path}" fill="none" stroke="${layer.fill || '#20232a'}" stroke-width="${layer.strokeWidth || 3}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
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

/** Rasterize a single page with full visual parity (z-order, blur, blend, fit, transforms, shadows) to PNG. */
export async function exportPageAsPng(
  page: BookPage,
  book: BookDocument,
  pageNumber: number,
): Promise<{ filename: string; save: NativeSaveResult }> {
  await waitForFontsSafe();
  const width = isNativePlatform() ? 1020 : 1275;
  const canvas = await renderPageToCanvas(page, book, width);
  const blob = await canvasToBlobSafe(canvas, 'image/png');
  const filename = `${safeSlug(book.title)}_page_${pageNumber}.png`;
  const save = await saveExportBlob(filename, blob, 'image/png');
  return { filename, save };
}

/** Generate a real multi-page PDF 1.4 file offline — works inside Android APKs where window.print() is unavailable. */
export async function exportBookAsPdf(
  book: BookDocument,
  onProgress?: (current: number, total: number) => void,
): Promise<{ filename: string; pageCount: number; save: NativeSaveResult }> {
  await waitForFontsSafe();
  const targetWidth = isNativePlatform() ? 980 : 1200;
  const pageWidthPt = (book.pageSize.width || 8.5) * 72;
  const pageHeightPt = (book.pageSize.height || 11) * 72;
  const pdfPages: PdfJpegPage[] = [];

  for (let i = 0; i < book.pages.length; i++) {
    onProgress?.(i + 1, book.pages.length);
    const canvas = await renderPageToCanvas(book.pages[i], book, targetWidth);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    pdfPages.push({
      jpegBytes: dataUrlToBytes(dataUrl),
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      pageWidthPt,
      pageHeightPt,
    });
    // Free canvas memory promptly on lower-RAM mobile devices
    canvas.width = 0;
    canvas.height = 0;
  }

  const pdfBytes = buildPdfFromJpegs(pdfPages);
  const pdfBlob = new Blob([pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
  const filename = `${safeSlug(book.title)}.pdf`;
  const save = await saveExportBlob(filename, pdfBlob, 'application/pdf');
  return { filename, pageCount: pdfPages.length, save };
}
