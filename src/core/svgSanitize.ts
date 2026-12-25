/**
 * Sanitize untrusted imported SVG markup so vector graphics remain crisp and
 * scalable without allowing embedded scripts, event handlers, or foreign HTML.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = String(rawSvg || '').trim();
  if (!/<svg[\s>]/i.test(trimmed)) {
    throw new Error('The selected file is not a valid SVG vector image.');
  }

  // Strip XML scripts, event handlers, foreignObject, iframes, and javascript: URIs
  let clean = trimmed
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/<\s*foreignObject\b[^>]*>[\s\S]*?<\s*\/\s*foreignObject\s*>/gi, '')
    .replace(/<\s*iframe\b[^>]*>[\s\S]*?<\s*\/\s*iframe\s*>/gi, '')
    .replace(/<\s*object\b[^>]*>[\s\S]*?<\s*\/\s*object\s*>/gi, '')
    .replace(/<\s*embed\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|xlink:href)\s*=\s*(["'])\s*javascript:[\s\S]*?\2/gi, '$1=$2#$2');

  // Ensure XML namespace exists so standalone <img> / EPUB rendering always works
  if (!/\bxmlns\s*=/i.test(clean.slice(0, 300))) {
    clean = clean.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return clean;
}

export function svgMarkupToDataUrl(svgMarkup: string): string {
  const clean = sanitizeSvgMarkup(svgMarkup);
  // Encode safely for UTF-8 strings (works in Node tests and all browsers)
  const utf8Bytes = new TextEncoder().encode(clean);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < utf8Bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, Array.from(utf8Bytes.subarray(i, i + chunkSize)));
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}
