import JSZip from 'jszip';
import { createId, type BookDocument, type BookPage, type Layer } from './model';
import { computeObjectFitRect, computeScaledBlur } from './renderStyle';
import { buildShapeInnerSvg } from './shapes';

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function safeSlug(title: string): string {
  return (title || 'storyforge-book').replace(/[^a-z0-9-_]+/gi, '_').replace(/^_|_$/g, '') || 'storyforge-book';
}

export function downloadProjectJson(book: BookDocument): void {
  const payload = {
    format: 'storyforge',
    version: 2,
    exportedAt: new Date().toISOString(),
    book,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(`${safeSlug(book.title)}.storyforge.json`, blob);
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
export async function exportBookAsEpub(book: BookDocument): Promise<{ filename: string; imageCount: number }> {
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
        const style = `color:${escapeXml(layer.fill || '#1e2028')};font-size:${Math.round(layer.fontSize || 18)}px;text-align:${layer.align || 'left'};font-weight:${layer.bold ? 'bold' : 'normal'};font-style:${layer.italic ? 'italic' : 'normal'};line-height:${layer.lineHeight || 1.4};margin:0 0 1em 0;`;
        parts.push(`<p style="${style}">${escapeXml(layer.text || '')}</p>`);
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
  triggerDownload(filename, blob);
  return { filename, imageCount };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:/i.test(src) && !src.startsWith(window.location.origin)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function waitForFontsSafe(timeoutMs = 1200): Promise<void> {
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
  const weight = layer.bold ? '700' : '400';
  const style = layer.italic ? 'italic' : 'normal';
  ctx.font = `${style} ${weight} ${fontSize}px ${layer.fontFamily || '"Fraunces", Georgia, serif'}`;
  ctx.fillStyle = layer.fill || '#1e2028';
  ctx.textBaseline = 'top';
  ctx.textAlign = layer.align || 'left';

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

  const anchorX =
    layer.align === 'center' ? px + pw / 2 : layer.align === 'right' ? px + pw : px;

  const paragraphs = String(layer.text || '').split('\n');
  let cursorY = py;
  for (const para of paragraphs) {
    const words = para.split(' ');
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > pw && line) {
        ctx.fillText(line, anchorX, cursorY);
        line = word;
        cursorY += lineHeight;
      } else {
        line = test;
      }
    }
    ctx.fillText(line, anchorX, cursorY);
    cursorY += lineHeight;
  }
  ctx.restore();
}

/** Rasterize a single page with full visual parity (z-order, blur, blend, fit, transforms, shadows) to PNG. */
export async function exportPageAsPng(
  page: BookPage,
  book: BookDocument,
  pageNumber: number,
): Promise<string> {
  await waitForFontsSafe();

  const width = 1275;
  const aspect = (book.pageSize.height || 11) / (book.pageSize.width || 8.5);
  const height = Math.round(width * aspect);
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
      const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      try {
        const img = await loadImage(url);
        ctx.drawImage(img, px, py, pw, ph);
      } finally {
        URL.revokeObjectURL(url);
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
      const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      try {
        const img = await loadImage(url);
        ctx.drawImage(img, px, py, pw, ph);
      } finally {
        URL.revokeObjectURL(url);
      }
    } else if (layer.type === 'text') {
      drawWrappedText(ctx, layer, px, py, pw, ph, scaleFactor);
    }

    ctx.restore();
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not generate PNG image.'));
        return;
      }
      const filename = `${safeSlug(book.title)}_page_${pageNumber}.png`;
      triggerDownload(filename, blob);
      resolve(filename);
    }, 'image/png');
  });
}
