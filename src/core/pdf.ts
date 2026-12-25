import type { BookPage, Layer } from './model';
import { buildStyledSegments } from './richText';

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

export interface PdfEmbeddedImage {
  /** Raw JPEG binary bytes (DCTDecode). */
  jpegBytes: Uint8Array;
  /** Pixel width of the JPEG image. */
  pixelWidth: number;
  /** Pixel height of the JPEG image. */
  pixelHeight: number;
}

export interface PdfVectorPage {
  page: BookPage;
  pageWidthPt: number;
  pageHeightPt: number;
  /** Map from layer.id -> pre-encoded JPEG image bytes (for image layers or complex 3D gradients). */
  images?: Record<string, PdfEmbeddedImage>;
}

export interface PdfMetadataInfo {
  title?: string;
  author?: string;
}

export type PdfStandardFontKey =
  | 'F1'
  | 'F2'
  | 'F3'
  | 'F4'
  | 'F5'
  | 'F6'
  | 'F7'
  | 'F8'
  | 'F9'
  | 'F10'
  | 'F11'
  | 'F12';

const PDF_STANDARD_FONTS: Record<PdfStandardFontKey, string> = {
  F1: 'Helvetica',
  F2: 'Helvetica-Bold',
  F3: 'Helvetica-Oblique',
  F4: 'Helvetica-BoldOblique',
  F5: 'Times-Roman',
  F6: 'Times-Bold',
  F7: 'Times-Italic',
  F8: 'Times-BoldItalic',
  F9: 'Courier',
  F10: 'Courier-Bold',
  F11: 'Courier-Oblique',
  F12: 'Courier-BoldOblique',
};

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

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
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

/** Parse hex (#rgb, #rrggbb) or rgb()/rgba() CSS colors into normalized 0..1 RGB tuple. */
export function parseColorToRgb(raw: string | undefined, fallback: [number, number, number] = [0.12, 0.13, 0.16]): [number, number, number] {
  if (!raw) return fallback;
  const s = raw.trim().toLowerCase();
  if (s === 'white') return [1, 1, 1];
  if (s === 'black') return [0, 0, 0];
  if (s === 'transparent' || s === 'none') return fallback;

  const hex3 = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if (hex3) {
    return [
      parseInt(hex3[1] + hex3[1], 16) / 255,
      parseInt(hex3[2] + hex3[2], 16) / 255,
      parseInt(hex3[3] + hex3[3], 16) / 255,
    ];
  }
  const hex6 = s.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
  if (hex6) {
    return [
      parseInt(hex6[1], 16) / 255,
      parseInt(hex6[2], 16) / 255,
      parseInt(hex6[3], 16) / 255,
    ];
  }
  const rgbMatch = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  if (rgbMatch) {
    return [
      Math.max(0, Math.min(1, Number(rgbMatch[1]) / 255)),
      Math.max(0, Math.min(1, Number(rgbMatch[2]) / 255)),
      Math.max(0, Math.min(1, Number(rgbMatch[3]) / 255)),
    ];
  }
  return fallback;
}

function rgbFill(color: string | undefined, fallback: [number, number, number] = [0.12, 0.13, 0.16]): string {
  const [r, g, b] = parseColorToRgb(color, fallback);
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`;
}

function rgbStroke(color: string | undefined, fallback: [number, number, number] = [0.12, 0.13, 0.16]): string {
  const [r, g, b] = parseColorToRgb(color, fallback);
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`;
}

/** Map a CSS font-family + bold/italic flags to the closest PDF Standard Type1 font key. */
export function resolvePdfFontKey(fontFamily: string | undefined, bold: boolean, italic: boolean): PdfStandardFontKey {
  const lower = (fontFamily || '').toLowerCase();
  const isMono = /mono|courier|consolas|fira code|source code|jetbrains|space mono|ibm plex mono/.test(lower);
  if (isMono) {
    if (bold && italic) return 'F12';
    if (bold) return 'F10';
    if (italic) return 'F11';
    return 'F9';
  }
  const isSerif = /serif|fraunces|georgia|times|lora|playfair|merriweather|garamond|baskerville|crimson|libre|palatino|bodoni|cormorant|literata|bitter|cinzel|abril/.test(lower) && !/sans-serif/.test(lower.replace(/["'][^"']*["']/g, ''));
  // Also explicitly treat common serif names even when fallback says serif
  const primaryName = lower.split(',')[0] || '';
  const primaryIsSerif = /fraunces|georgia|times|lora|playfair|merriweather|garamond|baskerville|crimson|palatino|bodoni|cormorant|literata|bitter|cinzel|abril|eb garamond|dm serif/.test(primaryName);
  const primaryIsSans = /inter|jakarta|roboto|arial|helvetica|poppins|nunito|montserrat|open sans|lato|dm sans|work sans|manrope|quicksand|outfit|bangers|fredoka|comic/.test(primaryName);
  if ((primaryIsSerif || isSerif) && !primaryIsSans) {
    if (bold && italic) return 'F8';
    if (bold) return 'F6';
    if (italic) return 'F7';
    return 'F5';
  }
  if (bold && italic) return 'F4';
  if (bold) return 'F2';
  if (italic) return 'F3';
  return 'F1';
}

function estimateTextWidthPt(text: string, fontSizePt: number, fontKey: PdfStandardFontKey): number {
  const isMono = fontKey === 'F9' || fontKey === 'F10' || fontKey === 'F11' || fontKey === 'F12';
  if (isMono) {
    return text.length * 0.6 * fontSizePt;
  }
  const isBold = fontKey === 'F2' || fontKey === 'F4' || fontKey === 'F6' || fontKey === 'F8';
  const isSerif = fontKey === 'F5' || fontKey === 'F6' || fontKey === 'F7' || fontKey === 'F8';
  const factor = (isBold ? 1.07 : 1) * (isSerif ? 0.96 : 1);
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilIj.,:;\'!| '.includes(ch)) units += 0.27;
    else if ('mwMW@'.includes(ch)) units += 0.84;
    else if (ch >= 'A' && ch <= 'Z') units += 0.66;
    else if (ch >= '0' && ch <= '9') units += 0.56;
    else units += 0.52;
  }
  return units * fontSizePt * factor;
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
      if (current && estimateTextWidthPt(candidate, fontSizePt, 'F1') > safeMax) {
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
 * bottom-left in PDF points) matching the canvas layout (used by optional flattened PDF mode).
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

      const estW = estimateTextWidthPt(line, fontSizePt, 'F1');
      const localLeft =
        layer.align === 'center'
          ? px + Math.max(0, (pw - Math.min(pw, estW)) / 2)
          : layer.align === 'right'
            ? px + Math.max(0, pw - Math.min(pw, estW))
            : px;
      const localBaselineTop = pyTop + lineTopOffset + fontSizePt * 0.85;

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

function appendRoundedRectPath(x: number, yBottom: number, w: number, h: number, rRaw: number): string {
  const r = Math.max(0, Math.min(rRaw, w / 2, h / 2));
  if (r <= 0.25) {
    return `${fmt(x)} ${fmt(yBottom)} ${fmt(w)} ${fmt(h)} re`;
  }
  const k = 0.5522847498;
  const c = r * k;
  const x0 = x;
  const x1 = x + r;
  const x2 = x + w - r;
  const x3 = x + w;
  const y0 = yBottom;
  const y1 = yBottom + r;
  const y2 = yBottom + h - r;
  const y3 = yBottom + h;
  return [
    `${fmt(x1)} ${fmt(y0)} m`,
    `${fmt(x2)} ${fmt(y0)} l`,
    `${fmt(x2 + c)} ${fmt(y0)} ${fmt(x3)} ${fmt(y1 - c)} ${fmt(x3)} ${fmt(y1)} c`,
    `${fmt(x3)} ${fmt(y2)} l`,
    `${fmt(x3)} ${fmt(y2 + c)} ${fmt(x2 + c)} ${fmt(y3)} ${fmt(x2)} ${fmt(y3)} c`,
    `${fmt(x1)} ${fmt(y3)} l`,
    `${fmt(x1 - c)} ${fmt(y3)} ${fmt(x0)} ${fmt(y2 + c)} ${fmt(x0)} ${fmt(y2)} c`,
    `${fmt(x0)} ${fmt(y1)} l`,
    `${fmt(x0)} ${fmt(y1 - c)} ${fmt(x1 - c)} ${fmt(y0)} ${fmt(x1)} ${fmt(y0)} c`,
    'h',
  ].join(' ');
}

function appendEllipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const k = 0.5522847498;
  const ox = rx * k;
  const oy = ry * k;
  return [
    `${fmt(cx + rx)} ${fmt(cy)} m`,
    `${fmt(cx + rx)} ${fmt(cy + oy)} ${fmt(cx + ox)} ${fmt(cy + ry)} ${fmt(cx)} ${fmt(cy + ry)} c`,
    `${fmt(cx - ox)} ${fmt(cy + ry)} ${fmt(cx - rx)} ${fmt(cy + oy)} ${fmt(cx - rx)} ${fmt(cy)} c`,
    `${fmt(cx - rx)} ${fmt(cy - oy)} ${fmt(cx - ox)} ${fmt(cy - ry)} ${fmt(cx)} ${fmt(cy - ry)} c`,
    `${fmt(cx + ox)} ${fmt(cy - ry)} ${fmt(cx + rx)} ${fmt(cy - oy)} ${fmt(cx + rx)} ${fmt(cy)} c`,
    'h',
  ].join(' ');
}

function svgPointsToPdfPolygon(
  pts: Array<[number, number]>,
  px: number,
  pyTop: number,
  pw: number,
  ph: number,
  pageHeightPt: number,
): string {
  const cmds: string[] = [];
  pts.forEach(([sx, sy], i) => {
    const xPt = px + (sx / 100) * pw;
    const yPt = pageHeightPt - (pyTop + (sy / 100) * ph);
    cmds.push(`${fmt(xPt)} ${fmt(yPt)} ${i === 0 ? 'm' : 'l'}`);
  });
  cmds.push('h');
  return cmds.join(' ');
}

function paintShapePdf(
  layer: Layer,
  px: number,
  pyTop: number,
  pw: number,
  ph: number,
  pageHeightPt: number,
  scaleFactor: number,
): string {
  const fillColor = layer.fill || '#d9a45b';
  const hasStroke = Boolean(layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0);
  const swPt = Math.max(0.5, (layer.strokeWidth ?? 1) * scaleFactor);
  const op = hasStroke ? 'B' : 'f';
  const stylePrefix = `${rgbFill(fillColor)}${hasStroke ? ` ${rgbStroke(layer.stroke)} ${fmt(swPt)} w 1 j 1 J` : ''}`;
  const yBottom = pageHeightPt - (pyTop + ph);
  const shape = layer.shape || 'rect';

  switch (shape) {
    case 'ellipse':
      return `${stylePrefix}\n${appendEllipsePath(px + pw / 2, yBottom + ph / 2, pw * 0.46, ph * 0.46)} ${op}`;
    case 'triangle':
      return `${stylePrefix}\n${svgPointsToPdfPolygon([[50, 6], [94, 92], [6, 92]], px, pyTop, pw, ph, pageHeightPt)} ${op}`;
    case 'star':
      return `${stylePrefix}\n${svgPointsToPdfPolygon(
        [[50, 5], [62, 36], [96, 38], [70, 60], [78, 94], [50, 76], [22, 94], [30, 60], [4, 38], [38, 36]],
        px,
        pyTop,
        pw,
        ph,
        pageHeightPt,
      )} ${op}`;
    case 'diamond':
      return `${stylePrefix}\n${svgPointsToPdfPolygon([[50, 4], [96, 50], [50, 96], [4, 50]], px, pyTop, pw, ph, pageHeightPt)} ${op}`;
    case 'bubble':
    case 'heart': {
      const r = Math.min(pw, ph) * (shape === 'bubble' ? 0.14 : 0.35);
      return `${stylePrefix}\n${appendRoundedRectPath(px + pw * 0.06, yBottom + ph * 0.12, pw * 0.88, ph * 0.78, r)} ${op}`;
    }
    case 'cube': {
      const [r, g, b] = parseColorToRgb(fillColor);
      const top = `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg\n${svgPointsToPdfPolygon([[50, 8], [90, 28], [50, 48], [10, 28]], px, pyTop, pw, ph, pageHeightPt)} f`;
      const left = `${(r * 0.8).toFixed(3)} ${(g * 0.8).toFixed(3)} ${(b * 0.8).toFixed(3)} rg\n${svgPointsToPdfPolygon([[10, 28], [50, 48], [50, 92], [10, 72]], px, pyTop, pw, ph, pageHeightPt)} f`;
      const right = `${(r * 0.58).toFixed(3)} ${(g * 0.58).toFixed(3)} ${(b * 0.58).toFixed(3)} rg\n${svgPointsToPdfPolygon([[90, 28], [50, 48], [50, 92], [90, 72]], px, pyTop, pw, ph, pageHeightPt)} f`;
      return `${top}\n${left}\n${right}`;
    }
    case 'cylinder': {
      const [r, g, b] = parseColorToRgb(fillColor);
      const body = `${(r * 0.84).toFixed(3)} ${(g * 0.84).toFixed(3)} ${(b * 0.84).toFixed(3)} rg\n${fmt(px + pw * 0.14)} ${fmt(yBottom + ph * 0.22)} ${fmt(pw * 0.72)} ${fmt(ph * 0.56)} re f`;
      const bot = `${(r * 0.84).toFixed(3)} ${(g * 0.84).toFixed(3)} ${(b * 0.84).toFixed(3)} rg\n${appendEllipsePath(px + pw * 0.5, yBottom + ph * 0.22, pw * 0.36, ph * 0.14)} f`;
      const top = `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg\n${appendEllipsePath(px + pw * 0.5, yBottom + ph * 0.78, pw * 0.36, ph * 0.14)} f`;
      return `${body}\n${bot}\n${top}`;
    }
    case 'sphere': {
      return `${rgbFill(fillColor)}\n${appendEllipsePath(px + pw / 2, yBottom + ph / 2, pw * 0.46, ph * 0.46)} f`;
    }
    case 'rect':
    default: {
      const r = ((layer.radius ?? 0) / 100) * Math.min(pw, ph);
      return `${stylePrefix}\n${appendRoundedRectPath(px + pw * 0.02, yBottom + ph * 0.02, pw * 0.96, ph * 0.96, r)} ${op}`;
    }
  }
}

/** Convert an SVG path string containing M, L, Q, C, Z commands in 0..100 space into PDF path commands. */
function convertSvgPathToPdf(
  svgPath: string,
  px: number,
  pyTop: number,
  pw: number,
  ph: number,
  pageHeightPt: number,
): string {
  const tokens = svgPath.match(/[MLQCZmlqcz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g);
  if (!tokens) return '';
  const mapX = (vx: number) => px + (vx / 100) * pw;
  const mapY = (vy: number) => pageHeightPt - (pyTop + (vy / 100) * ph);

  const out: string[] = [];
  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;

  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[MLQCZmlqcz]$/.test(t)) {
      cmd = t;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        out.push('h');
      }
      continue;
    }
    if (cmd === 'M' || cmd === 'm') {
      const x = parseFloat(tokens[i++]);
      const y = parseFloat(tokens[i++]);
      curX = cmd === 'm' ? curX + x : x;
      curY = cmd === 'm' ? curY + y : y;
      out.push(`${fmt(mapX(curX))} ${fmt(mapY(curY))} m`);
      cmd = cmd === 'm' ? 'l' : 'L';
    } else if (cmd === 'L' || cmd === 'l') {
      const x = parseFloat(tokens[i++]);
      const y = parseFloat(tokens[i++]);
      curX = cmd === 'l' ? curX + x : x;
      curY = cmd === 'l' ? curY + y : y;
      out.push(`${fmt(mapX(curX))} ${fmt(mapY(curY))} l`);
    } else if (cmd === 'Q' || cmd === 'q') {
      const cxRaw = parseFloat(tokens[i++]);
      const cyRaw = parseFloat(tokens[i++]);
      const xRaw = parseFloat(tokens[i++]);
      const yRaw = parseFloat(tokens[i++]);
      const qx = cmd === 'q' ? curX + cxRaw : cxRaw;
      const qy = cmd === 'q' ? curY + cyRaw : cyRaw;
      const nx = cmd === 'q' ? curX + xRaw : xRaw;
      const ny = cmd === 'q' ? curY + yRaw : yRaw;
      // Elevate quadratic Bézier to cubic Bézier for native PDF `c` operator
      const c1x = curX + (2 / 3) * (qx - curX);
      const c1y = curY + (2 / 3) * (qy - curY);
      const c2x = nx + (2 / 3) * (qx - nx);
      const c2y = ny + (2 / 3) * (qy - ny);
      out.push(
        `${fmt(mapX(c1x))} ${fmt(mapY(c1y))} ${fmt(mapX(c2x))} ${fmt(mapY(c2y))} ${fmt(mapX(nx))} ${fmt(mapY(ny))} c`,
      );
      curX = nx;
      curY = ny;
    } else if (cmd === 'C' || cmd === 'c') {
      const x1 = parseFloat(tokens[i++]);
      const y1 = parseFloat(tokens[i++]);
      const x2 = parseFloat(tokens[i++]);
      const y2 = parseFloat(tokens[i++]);
      const nx = parseFloat(tokens[i++]);
      const ny = parseFloat(tokens[i++]);
      const ax1 = cmd === 'c' ? curX + x1 : x1;
      const ay1 = cmd === 'c' ? curY + y1 : y1;
      const ax2 = cmd === 'c' ? curX + x2 : x2;
      const ay2 = cmd === 'c' ? curY + y2 : y2;
      const enx = cmd === 'c' ? curX + nx : nx;
      const eny = cmd === 'c' ? curY + ny : ny;
      out.push(
        `${fmt(mapX(ax1))} ${fmt(mapY(ay1))} ${fmt(mapX(ax2))} ${fmt(mapY(ay2))} ${fmt(mapX(enx))} ${fmt(mapY(eny))} c`,
      );
      curX = enx;
      curY = eny;
    } else {
      i++;
    }
  }
  return out.join('\n');
}

interface VectorTextToken {
  text: string;
  fill: string;
  fontKey: PdfStandardFontKey;
  underline: boolean;
  widthPt: number;
  isNewline: boolean;
  isSpace: boolean;
}

function buildVisibleTextLayerPdfCommands(
  layer: Layer,
  px: number,
  pyTop: number,
  pw: number,
  ph: number,
  pageHeightPt: number,
  scaleFactor: number,
): string {
  const rawText = String(layer.text || '');
  if (!rawText) return '';

  const fontSizePt = Math.max(4, (layer.fontSize ?? 24) * scaleFactor);
  const lineHeightPt = fontSizePt * (layer.lineHeight ?? 1.25);
  const baseFill = layer.fill || '#1e2028';
  const baseBold = Boolean(layer.bold);
  const baseItalic = Boolean(layer.italic);
  const baseUnderline = Boolean(layer.underline);
  const baseFontFamily = layer.fontFamily || '"Fraunces", Georgia, serif';

  const segments = buildStyledSegments(rawText, layer.textSpans, {
    fill: baseFill,
    bold: baseBold,
    italic: baseItalic,
    underline: baseUnderline,
    fontFamily: baseFontFamily,
  });

  const tokens: VectorTextToken[] = [];
  for (const seg of segments) {
    const fontKey = resolvePdfFontKey(seg.fontFamily, seg.bold, seg.italic);
    const parts = seg.text.split(/(\n|[ \t]+)/);
    for (const part of parts) {
      if (!part) continue;
      if (part === '\n') {
        tokens.push({
          text: '',
          fill: seg.fill,
          fontKey,
          underline: seg.underline,
          widthPt: 0,
          isNewline: true,
          isSpace: false,
        });
        continue;
      }
      const isSpace = /^[ \t]+$/.test(part);
      tokens.push({
        text: part,
        fill: seg.fill,
        fontKey,
        underline: seg.underline,
        widthPt: estimateTextWidthPt(part, fontSizePt, fontKey),
        isNewline: false,
        isSpace,
      });
    }
  }

  // Wrap tokens into visual lines matching the box width.
  const lines: VectorTextToken[][] = [[]];
  let lineWidth = 0;
  for (const tok of tokens) {
    if (tok.isNewline) {
      lines.push([]);
      lineWidth = 0;
      continue;
    }
    const currentLine = lines[lines.length - 1];
    if (tok.isSpace && currentLine.length === 0) continue;
    if (!tok.isSpace && currentLine.length > 0 && lineWidth + tok.widthPt > pw) {
      while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
        currentLine.pop();
      }
      lines.push([tok]);
      lineWidth = tok.widthPt;
    } else {
      currentLine.push(tok);
      lineWidth += tok.widthPt;
    }
  }

  const underlineThickness = Math.max(0.5, fontSizePt * 0.065);
  const yBottom = pageHeightPt - (pyTop + ph);
  const cmds: string[] = [
    'q',
    // Clip text strictly to the layer box so output matches canvas/preview
    `${fmt(px - 2)} ${fmt(yBottom - fontSizePt * 0.25)} ${fmt(pw + 4)} ${fmt(ph + fontSizePt * 0.35)} re W n`,
  ];
  const underlineRects: string[] = [];

  cmds.push('BT');
  cmds.push('0 Tr'); // 0 Tr = real visible, selectable, searchable, editable PDF text!

  const letterSpacingPt = (layer.letterSpacing ?? 0) * scaleFactor;
  if (Math.abs(letterSpacingPt) > 0.01) {
    cmds.push(`${fmt(letterSpacingPt)} Tc`);
  }

  lines.forEach((line, lineIdx) => {
    while (line.length > 0 && line[line.length - 1].isSpace) {
      line.pop();
    }
    if (line.length === 0) return;

    const lineTopOffset = lineIdx * lineHeightPt;
    if (lineTopOffset > ph + fontSizePt) return;

    const totalW = line.reduce((sum, t) => sum + t.widthPt, 0);
    let cursorX =
      layer.align === 'center'
        ? px + (pw - totalW) / 2
        : layer.align === 'right'
          ? px + (pw - totalW)
          : px;
    const baselineY = pageHeightPt - (pyTop + lineTopOffset + fontSizePt * 0.85);

    // Coalesce adjacent tokens sharing identical font, fill, and underline
    for (const tok of line) {
      const encoded = encodePdfWinAnsiString(tok.text);
      if (encoded) {
        cmds.push(`${rgbFill(tok.fill)}`);
        cmds.push(`/${tok.fontKey} ${fmt(fontSizePt)} Tf`);
        cmds.push(`1 0 0 1 ${fmt(cursorX)} ${fmt(baselineY)} Tm`);
        cmds.push(`(${encoded}) Tj`);
      }
      if (tok.underline && tok.widthPt > 0.1) {
        const uy = baselineY - fontSizePt * 0.14;
        underlineRects.push(`${rgbFill(tok.fill)}\n${fmt(cursorX)} ${fmt(uy)} ${fmt(tok.widthPt)} ${fmt(underlineThickness)} re f`);
      }
      cursorX += tok.widthPt;
    }
  });

  cmds.push('ET');
  if (underlineRects.length > 0) {
    cmds.push(...underlineRects);
  }
  cmds.push('Q');
  return cmds.join('\n');
}

function buildRotationPrefix(
  cx: number,
  cyBottom: number,
  rotateDeg: number,
  flipX: boolean,
  flipY: boolean,
): string | null {
  if (!rotateDeg && !flipX && !flipY) return null;
  // Translate center to origin -> rotate CCW (-deg since CSS is CW) -> flip -> translate back
  const rad = (-rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = flipX ? -1 : 1;
  const sy = flipY ? -1 : 1;
  const a = cos * sx;
  const b = sin * sx;
  const c = -sin * sy;
  const d = cos * sy;
  const ops = [
    `1 0 0 1 ${fmt(cx)} ${fmt(cyBottom)} cm`,
    `${Number(a.toFixed(5))} ${Number(b.toFixed(5))} ${Number(c.toFixed(5))} ${Number(d.toFixed(5))} 0 0 cm`,
    `1 0 0 1 ${fmt(-cx)} ${fmt(-cyBottom)} cm`,
  ];
  return ops.join('\n');
}

/**
 * Pure TypeScript PDF 1.4 builder that emits REAL visible, selectable, searchable,
 * and editable PDF text (`0 Tr`, RGB colors, standard Type1 fonts), vector shapes,
 * vector panels, vector drawings, and embedded image XObjects only for images.
 */
export function buildVectorPdf(pages: PdfVectorPage[], info?: PdfMetadataInfo): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Cannot create an empty PDF.');
  }

  const objects: Uint8Array[] = [];
  const pushObj = (body: Uint8Array): number => {
    objects.push(body);
    return objects.length; // 1-based PDF object number
  };

  // Reserve 1 (Catalog) and 2 (Pages tree)
  pushObj(new Uint8Array(0));
  pushObj(new Uint8Array(0));

  // Shared Standard Type1 font dictionary entries (objects 3..14)
  const fontObjNums: Record<PdfStandardFontKey, number> = {} as Record<PdfStandardFontKey, number>;
  (Object.keys(PDF_STANDARD_FONTS) as PdfStandardFontKey[]).forEach((key) => {
    fontObjNums[key] = pushObj(
      textEncoder.encode(
        `<< /Type /Font /Subtype /Type1 /BaseFont /${PDF_STANDARD_FONTS[key]} /Encoding /WinAnsiEncoding >>`,
      ),
    );
  });
  const sharedFontDict = (Object.keys(fontObjNums) as PdfStandardFontKey[])
    .map((k) => `/${k} ${fontObjNums[k]} 0 R`)
    .join(' ');

  // Optional Info dictionary
  let infoObjNum: number | null = null;
  if (info?.title || info?.author) {
    const entries: string[] = ['/Creator (StoryForge)'];
    if (info.title) entries.push(`/Title (${encodePdfWinAnsiString(info.title)})`);
    if (info.author) entries.push(`/Author (${encodePdfWinAnsiString(info.author)})`);
    infoObjNum = pushObj(textEncoder.encode(`<< ${entries.join(' ')} >>`));
  }

  const pageObjNums: number[] = [];

  for (const vp of pages) {
    const { page, pageWidthPt, pageHeightPt, images = {} } = vp;
    const wPt = Number(Math.max(1, pageWidthPt).toFixed(2));
    const hPt = Number(Math.max(1, pageHeightPt).toFixed(2));
    const scaleFactor = wPt / 620;

    // Register embedded JPEG XObjects for this page
    const imgObjEntries: string[] = [];
    const layerToImgName: Record<string, string> = {};
    let imgCounter = 0;

    for (const layer of page.layers) {
      if (layer.visible === false) continue;
      const embedded = images[layer.id];
      if (!embedded) continue;
      const imName = `Im${imgCounter++}`;
      const imgHeader = textEncoder.encode(
        `<< /Type /XObject /Subtype /Image /Width ${Math.round(embedded.pixelWidth)} /Height ${Math.round(embedded.pixelHeight)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${embedded.jpegBytes.length} >>\nstream\n`,
      );
      const imgFooter = textEncoder.encode('\nendstream');
      const imgObjNum = pushObj(concatBytes([imgHeader, embedded.jpegBytes, imgFooter]));
      imgObjEntries.push(`/${imName} ${imgObjNum} 0 R`);
      layerToImgName[layer.id] = imName;
    }

    const streamParts: string[] = [
      // Page background fill
      rgbFill(page.background || '#fffdf8', [1, 0.992, 0.973]),
      `0 0 ${fmt(wPt)} ${fmt(hPt)} re f`,
    ];

    for (const layer of page.layers) {
      if (layer.visible === false) continue;
      const px = (layer.x / 100) * wPt;
      const pyTop = (layer.y / 100) * hPt;
      const pw = Math.max(1, (layer.w / 100) * wPt);
      const ph = Math.max(1, (layer.h / 100) * hPt);
      const yBottom = hPt - (pyTop + ph);
      const cx = px + pw / 2;
      const cyBottom = yBottom + ph / 2;
      const rotPrefix = buildRotationPrefix(
        cx,
        cyBottom,
        layer.rotate || 0,
        Boolean(layer.flipX),
        Boolean(layer.flipY),
      );

      if (layer.type === 'image' && layerToImgName[layer.id]) {
        const imName = layerToImgName[layer.id];
        const r = ((layer.radius ?? 0) / 100) * Math.min(pw, ph);
        streamParts.push('q');
        if (rotPrefix) streamParts.push(rotPrefix);
        if (r > 0.25) {
          streamParts.push(`${appendRoundedRectPath(px, yBottom, pw, ph, r)} W n`);
        }
        streamParts.push(`${fmt(pw)} 0 0 ${fmt(ph)} ${fmt(px)} ${fmt(yBottom)} cm`);
        streamParts.push(`/${imName} Do`);
        streamParts.push('Q');
      } else if (layer.type === 'panel') {
        const r = ((layer.radius ?? 0) / 100) * Math.min(pw, ph);
        const hasStroke = Boolean(layer.stroke && layer.stroke !== 'none' && (layer.strokeWidth ?? 0) > 0);
        streamParts.push('q');
        if (rotPrefix) streamParts.push(rotPrefix);
        streamParts.push(rgbFill(layer.fill || '#e9e1d5'));
        if (hasStroke) {
          streamParts.push(`${rgbStroke(layer.stroke)} ${fmt(Math.max(0.5, (layer.strokeWidth ?? 1) * scaleFactor))} w`);
        }
        streamParts.push(`${appendRoundedRectPath(px, yBottom, pw, ph, r)} ${hasStroke ? 'B' : 'f'}`);
        streamParts.push('Q');
      } else if (layer.type === 'shape' || layer.type === '3d') {
        streamParts.push('q');
        if (rotPrefix) streamParts.push(rotPrefix);
        if (layerToImgName[layer.id]) {
          streamParts.push(`${fmt(pw)} 0 0 ${fmt(ph)} ${fmt(px)} ${fmt(yBottom)} cm`);
          streamParts.push(`/${layerToImgName[layer.id]} Do`);
        } else {
          streamParts.push(paintShapePdf(layer, px, pyTop, pw, ph, hPt, scaleFactor));
        }
        streamParts.push('Q');
      } else if (layer.type === 'drawing' && layer.path) {
        const pathCmds = convertSvgPathToPdf(layer.path, px, pyTop, pw, ph, hPt);
        if (pathCmds) {
          streamParts.push('q');
          if (rotPrefix) streamParts.push(rotPrefix);
          streamParts.push(rgbStroke(layer.fill || '#20232a'));
          streamParts.push(`${fmt(Math.max(0.75, (layer.strokeWidth ?? 3) * scaleFactor * 0.8))} w 1 J 1 j`);
          streamParts.push(pathCmds);
          streamParts.push('S');
          streamParts.push('Q');
        }
      } else if (layer.type === 'text') {
        const textCmd = buildVisibleTextLayerPdfCommands(layer, px, pyTop, pw, ph, hPt, scaleFactor);
        if (textCmd) {
          streamParts.push('q');
          if (rotPrefix) streamParts.push(rotPrefix);
          streamParts.push(textCmd);
          streamParts.push('Q');
        }
      }
    }

    const contentText = streamParts.join('\n') + '\n';
    const contentBytes = textEncoder.encode(contentText);
    const contentObj = concatBytes([
      textEncoder.encode(`<< /Length ${contentBytes.length} >>\nstream\n`),
      contentBytes,
      textEncoder.encode('\nendstream'),
    ]);
    const contentObjNum = pushObj(contentObj);

    const xObjPart = imgObjEntries.length > 0 ? ` /XObject << ${imgObjEntries.join(' ')} >>` : '';
    const pageDict = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /Font << ${sharedFontDict} >>${xObjPart} >> /Contents ${contentObjNum} 0 R >>`;
    pageObjNums.push(pushObj(textEncoder.encode(pageDict)));
  }

  objects[0] = textEncoder.encode('<< /Type /Catalog /Pages 2 0 R >>');
  objects[1] = textEncoder.encode(
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`,
  );

  return assemblePdfBytes(objects, infoObjNum);
}

function buildTextOverlayCommands(runs: PdfTextRun[] | undefined): string {
  if (!runs || runs.length === 0) return '';
  const cmds: string[] = ['BT', '3 Tr'];
  for (const r of runs) {
    const encoded = encodePdfWinAnsiString(r.text);
    if (!encoded) continue;
    const fs = Number(Math.max(4, r.fontSizePt).toFixed(2));
    const hScale = r.horizontalScalePct ?? 100;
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
 * Optional flattened image-based PDF 1.4 builder (exact pixel parity for custom .ttf / emojis)
 * with an invisible searchable text overlay (3 Tr).
 */
export function buildPdfFromJpegs(pages: PdfJpegPage[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Cannot create an empty PDF.');
  }

  const objects: Uint8Array[] = [];
  const pushObj = (body: Uint8Array): number => {
    objects.push(body);
    return objects.length;
  };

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

    const imgHeader = textEncoder.encode(
      `<< /Type /XObject /Subtype /Image /Width ${Math.round(p.pixelWidth)} /Height ${Math.round(p.pixelHeight)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
    );
    const imgFooter = textEncoder.encode('\nendstream');
    const imgObjNum = pushObj(concatBytes([imgHeader, p.jpegBytes, imgFooter]));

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

  objects[0] = textEncoder.encode('<< /Type /Catalog /Pages 2 0 R >>');
  objects[1] = textEncoder.encode(
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`,
  );

  return assemblePdfBytes(objects, null);
}

function assemblePdfBytes(objects: Uint8Array[], infoObjNum: number | null): Uint8Array {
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
  const infoEntry = infoObjNum ? ` /Info ${infoObjNum} 0 R` : '';
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${infoEntry} >>\nstartxref\n${xrefStart}\n%%EOF\n`;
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
