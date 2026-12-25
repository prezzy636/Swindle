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
 * Pure TypeScript PDF 1.4 builder that embeds one JPEG per page with exact
 * physical dimensions and byte-accurate xref offsets. Zero external dependencies,
 * runs identically in browsers and inside Android WebView / Capacitor APKs.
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

  // Reserve object 1 (Catalog) and object 2 (Pages tree)
  pushObj(new Uint8Array(0));
  pushObj(new Uint8Array(0));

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

    // Page content stream placing the image full-bleed across the page
    const contentText = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = textEncoder.encode(contentText);
    const contentObj = concatBytes([
      textEncoder.encode(`<< /Length ${contentBytes.length} >>\nstream\n`),
      contentBytes,
      textEncoder.encode('\nendstream'),
    ]);
    const contentObjNum = pushObj(contentObj);

    // Page object
    const pageDict = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 ${imgObjNum} 0 R >> >> /Contents ${contentObjNum} 0 R >>`;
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
  const offsets: number[] = [0]; // index 0 = free object 0000000000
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
