import type { BookPage } from './model';

export interface PdfTextRun {
  /** Plain text string to emit as selectable/searchable PDF text. */
  text: string;
  /** X origin in PDF points (left edge, origin at bottom-left of page). */
  xPt: number;
  /** Y baseline in PDF points (origin at bottom-left of page). */
  yPt: number;
  /** Font size in PDF points. */
  fontSizePt: number;
  /** Horizontal scale ratio (matches box width vs estimated Helvetica width). */
  horizontalScalePct?: number;
  /** Rotation in degrees clockwise (screen coordinates) around the run origin. */
  rotateDeg?: number;
}

export interface PdfJpegPage {
  /** Raw JPEG binary data (DCTDecode). */
  jpegBytes: Uint8Array;
  /** Pixel width of the rendered JPEG. */
  pixelWidth: number;
  /** Pixel height of the rendered JPEG. */
  pixelHeight: number;
  /** Page width in PDF points (1 in = 72 pt). */
  pageWidthPt: number;
  /** Page height in PDF points (1 in = 72 pt). */
  pageHeightPt: number;
  /** Optional invisible text runs (3 Tr) overlaid for text selection, copy & search. */
  textRuns?: PdfTextRun[];
}

const textEncoder = new TextEncoder();

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function pad10(n: number): string {
  return String(n).padStart(10, '0');
}

/**
 * Normalize common Unicode punctuation into WinAnsi-safe ASCII/Latin-1 bytes
 * and escape PDF literal string delimiters `(`, `)`, and `\`.
 */
export function encodePdfWinAnsiString(raw: string): string {
  const normalized = String(raw || '')
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2022\u2023\u25e6]/g, '-');

  let out = '';
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    const ch = normalized[i];
    if (ch === '\\') out += '\\\\';
    else if (ch === '(') out += '\\(';
    else if (ch === ')') out += '\\)';
    else if (code >= 0x20 && code <= 0x7e) out += ch;
    else if (code >= 0xa0 && code <= 0xff) out += ch;
    else if (code === 0x09) out += ' ';
    else out += ' ';
  }
  return out;
}

function estimateHelveticaWidthPt(text: string, fontSizePt: number): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilIj.,:;\'!| '.includes(ch)) units += 0.28;
    else if ('mwMW@'.includes(ch)) units += 0.85;
    else if (ch >= 'A' && ch <= 'Z') units += 0.66;
    else if (ch >= '0' && ch <= '9') units += 0.56;
    else units += 0.52;
  }
  return units * fontSizePt;
}

function wrapTextToLines(text: string, maxWidthPt: number, fontSizePt: number): string[] {
  const safeMax = Math.max(fontSizePt * 2, maxWidthPt);
  const paragraphs = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/[ \t]+/).filter(Boolean);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && estimateHelveticaWidthPt(candidate, fontSizePt) > safeMax) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Convert visible text layers on a page into positioned PDF text runs (origin at
 * bottom-left in PDF points) matching the canvas layout so PDF readers support
 * highlighting, copying, searching, and screen-reading text directly over the page.
 */
export function extractPdfTextRuns(
  page: BookPage,
  pageWidthPt: number,
  pageHeightPt: number,
): PdfTextRun[] {
  const scaleFactor = pageWidthPt / 620;
  const runs: PdfTextRun[] = [];

  for (const layer of page.layers) {
    if (layer.visible === false || layer.type !== 'text') continue;
    const rawText = String(layer.text || '');
    if (!rawText.trim()) continue;

    const px = (layer.x / 100) * pageWidthPt;
    const pyTop = (layer.y / 100) * pageHeightPt;
    const pw = Math.max(12, (layer.w / 100) * pageWidthPt);
    const ph = Math.max(12, (layer.h / 100) * pageHeightPt);
    const fontSizePt = Math.max(4, (layer.fontSize ?? 24) * scaleFactor);
    const lineHeightPt = fontSizePt * (layer.lineHeight ?? 1.25);
    const lines = wrapTextToLines(rawText, pw, fontSizePt);

    const cx = px + pw / 2;
    const cyTop = pyTop + ph / 2;
    const deg = layer.rotate || 0;
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const lineTopOffset = i * lineHeightPt;
      if (lineTopOffset > ph + fontSizePt) break;

      const estW = estimateHelveticaWidthPt(line, fontSizePt);
      const localLeft =
        layer.align === 'center'
          ? px + Math.max(0, (pw - Math.min(pw, estW)) / 2)
          : layer.align === 'right'
            ? px + Math.max(0, pw - Math.min(pw, estW))
            : px;
      const localBaselineTop = pyTop + lineTopOffset + fontSizePt * 0.85;

      // Rotate point around layer center in screen coords (Y down), then flip to PDF coords (Y up)
      let sx = localLeft;
      let sy = localBaselineTop;
      if (deg !== 0) {
        const dx = localLeft - cx;
        const dy = localBaselineTop - cyTop;
        sx = cx + dx * cos - dy * sin;
        sy = cyTop + dx * sin + dy * cos;
      }

      const xPt = sx;
      const yPt = pageHeightPt - sy;
      // Gently stretch/compress horizontally when the line is wider than its box so selection stays aligned
      const hScalePct = estW > pw && estW > 0 ? Math.max(55, Math.min(100, (pw / estW) * 100)) : 100;

      runs.push({
        text: line,
        xPt,
        yPt,
        fontSizePt,
        horizontalScalePct: Number(hScalePct.toFixed(1)),
        rotateDeg: deg,
      });
    }
  }

  return runs;
}

function buildTextOverlayCommands(runs: PdfTextRun[] | undefined): string {
  if (!runs || runs.length === 0) return '';
  const cmds: string[] = ['BT', '3 Tr']; // 3 Tr = invisible selectable/searchable text mode
  for (const r of runs) {
    const encoded = encodePdfWinAnsiString(r.text);
    if (!encoded) continue;
    const fs = Number(Math.max(4, r.fontSizePt).toFixed(2));
    const hScale = r.horizontalScalePct ?? 100;
    // PDF rotates counter-clockwise while CSS rotates clockwise → negate angle
    const rad = (-(r.rotateDeg || 0) * Math.PI) / 180;
    const a = Number(Math.cos(rad).toFixed(5));
    const b = Number(Math.sin(rad).toFixed(5));
    const c = Number((-Math.sin(rad)).toFixed(5));
    const d = Number(Math.cos(rad).toFixed(5));
    const e = Number(r.xPt.toFixed(2));
    const f = Number(r.yPt.toFixed(2));

    cmds.push(`/F1 ${fs} Tf`);
    cmds.push(`${hScale} Tz`);
    cmds.push(`${a} ${b} ${c} ${d} ${e} ${f} Tm`);
    cmds.push(`(${encoded}) Tj`);
  }
  cmds.push('ET');
  return cmds.join('\n') + '\n';
}

/**
 * Pure TypeScript PDF 1.4 builder that embeds one JPEG per page plus an optional
 * invisible searchable/selectable text layer (Type1 Helvetica / WinAnsiEncoding,
 * Text Rendering Mode 3) directly over each page's rendered typography.
 */
export function buildPdfFromJpegs(pages: PdfJpegPage[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Cannot create an empty PDF.');
  }

  const objects: Uint8Array[] = [];
  const pushObj = (body: Uint8Array): number => {
    objects.push(body);
    return objects.length; // 1-based PDF object number
  };

  // Reserve object 1 (Catalog), object 2 (Pages tree), object 3 (Shared Helvetica font)
  pushObj(new Uint8Array(0));
  pushObj(new Uint8Array(0));
  const fontObjNum = pushObj(
    textEncoder.encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),
  );

  const pageObjNums: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const wPt = Number(Math.max(1, p.pageWidthPt).toFixed(2));
    const hPt = Number(Math.max(1, p.pageHeightPt).toFixed(2));

    // Image XObject (DCTDecode JPEG stream)
    const imgHeader = textEncoder.encode(
      `<< /Type /XObject /Subtype /Image /Width ${Math.round(p.pixelWidth)} /Height ${Math.round(p.pixelHeight)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
    );
    const imgFooter = textEncoder.encode('\nendstream');
    const imgObjNum = pushObj(concatBytes([imgHeader, p.jpegBytes, imgFooter]));

    // Page content stream: full-bleed rendered page + invisible selectable text layer
    const textCommands = buildTextOverlayCommands(p.textRuns);
    const contentText = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n${textCommands}`;
    const contentBytes = textEncoder.encode(contentText);
    const contentObj = concatBytes([
      textEncoder.encode(`<< /Length ${contentBytes.length} >>\nstream\n`),
      contentBytes,
      textEncoder.encode('\nendstream'),
    ]);
    const contentObjNum = pushObj(contentObj);

    const hasText = Boolean(p.textRuns && p.textRuns.length > 0);
    const fontRes = hasText ? ` /Font << /F1 ${fontObjNum} 0 R >>` : '';
    const pageDict = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 ${imgObjNum} 0 R >>${fontRes} >> /Contents ${contentObjNum} 0 R >>`;
    const pageObjNum = pushObj(textEncoder.encode(pageDict));
    pageObjNums.push(pageObjNum);
  }

  // Fill reserved Catalog (1) and Pages tree (2)
  objects[0] = textEncoder.encode('<< /Type /Catalog /Pages 2 0 R >>');
  objects[1] = textEncoder.encode(
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`,
  );

  // Assemble PDF file bytes while recording exact byte offsets for xref
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let cursor = 0;

  const append = (bytes: Uint8Array) => {
    chunks.push(bytes);
    cursor += bytes.length;
  };

  // Binary comment line marks file as binary PDF 1.4
  append(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  for (let i = 0; i < objects.length; i++) {
    offsets.push(cursor);
    append(textEncoder.encode(`${i + 1} 0 obj\n`));
    append(objects[i]);
    append(textEncoder.encode('\nendobj\n'));
  }

  const xrefStart = cursor;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${pad10(offsets[i])} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  append(textEncoder.encode(xref + trailer));

  return concatBytes(chunks);
}

/** Decode a data:image/jpeg;base64,... URL into raw bytes. */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
