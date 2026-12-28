import test from 'node:test';
import assert from 'node:assert/strict';
import { formatReleaseAssetLabel } from './branding';
import { appendEraseCircleToLayer } from './eraser';
import {
  applyListModeToText,
  computeMinTextBoxCapacity,
  getNextListPrefix,
  insertListContinuation,
  isDefaultPlaceholderText,
  PLACEHOLDER_BODY_TEXT,
  PLACEHOLDER_HEADING_TEXT,
} from './richText';
import { computePushPullOffsets } from './shapes3d';
import { probeNetworkOnline } from './network';
import {
  alignLayer,
  bringLayerBackToPage,
  buildDrawingLayerBounds,
  buildPathFromNodes,
  computeSmartGuides,
  computeStripDropIndex,
  getLayerAbsNodes,
  insertNodeNearestSegment,
  isCornerHandle,
  isLayerOutOfView,
  moveLayer,
  repackDrawingNodes,
  resizeLayer,
  resizeLayerWithContent,
  restoreLayerToSafeBounds,
  sampleStrokeToAbsNodes,
  scaleLayerFromCenter,
  snapToGrid,
  snapToPage,
} from './geometry';
import {
  formatDeviceLocationLabel,
  normalizeFolderPath,
  resolveDefaultNativeFolder,
  resolveProjectFileName,
  selectNewestBookRecovery,
} from './projectFolder';
import {
  checkAccessibility,
  contrastRatio,
  isValidBook,
  normalizeBookDocument,
  normalizeCustomTemplates,
  normalizeStarterAssets,
  normalizeUploadedFonts,
  validateBook,
} from './validation';
import {
  buildBookFromTemplate,
  createStarterBook,
  FONT_CATEGORIES,
  FONT_OPTIONS,
  TEMPLATE_SPECS,
} from './templates';
import {
  computeCenteredVisibleTextBox,
  computeFitPageWidth,
  computeLayoutProfile,
  computePinchZoom,
  computeReadingPageWidth,
  computeTightTextHeightPct,
  MAX_ZOOM,
  MIN_ZOOM,
  shouldPanInsteadOfDrag,
} from './viewport';
import {
  computeColorHarmonies,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  hsvToHsl,
  isValidHex,
  normalizeHex6,
  rgbToHex,
} from './color';
import {
  buildPdfFromJpegs,
  buildVectorPdf,
  encodePdfWinAnsiString,
  extractPdfTextRuns,
  parseColorToRgb,
  resolvePdfFontKey,
} from './pdf';
import {
  createEmptyHistory,
  pushHistorySnapshot,
  stepRedo,
  stepUndo,
} from './history';
import { sanitizeSvgMarkup, svgMarkupToDataUrl } from './svgSanitize';
import {
  buildBookAsHtml,
  buildBookAsMarkdown,
  buildBookAsPlainText,
  buildBookAsRtf,
  buildEpubPageXhtml,
  buildPageSvgMarkup,
  normalizeImageExtension,
  wrapSvgStyledLines,
} from './export';
import {
  buildCompressedProjectBlob,
  extractDeduplicatedBookPayload,
  hydrateDeduplicatedBookPayload,
  readCompressedProjectArchive,
} from './mediaStore';
import { buildDrawingInnerSvg } from './shapes';
import {
  applyStoryMention,
  createEmptyStoryBible,
  detectStoryMentionQuery,
  filterStoryBibleEntries,
} from './storyBible';
import {
  buildLayerTransform,
  computeObjectFitRect,
  computeScaledBlur,
  computeThumbnailDimensions,
} from './renderStyle';
import {
  applyStyleToRange,
  buildStyledSegments,
  clearStyleInRange,
  DEFAULT_TEXT_FONT,
  extractWordTokens,
  getRangeStyleSummary,
  shiftSpansForTextEdit,
  splitTextAtBoundary,
  stripSpanProp,
} from './richText';
import {
  APP_ICON_PRESETS,
  buildAppIconSvgDataUrl,
  compareSemver,
  DEFAULT_TOOL_TAB_ORDER,
  getStartupModalMode,
  hexToRgba,
  normalizeToolTabOrder,
} from './branding';
import { build3DScene, get3DFaceIds } from './shapes3d';
import { eraseLayerAtCircle, isPointNearDrawingStroke } from './eraser';
import { buildShapeInnerSvg } from './shapes';

test('moveLayer translates and clamps within bounds', () => {
  const moved = moveLayer({ x: 10, y: 20, w: 30, h: 40 }, { dx: 15, dy: -80 });
  assert.deepEqual(moved, { x: 25, y: -40, w: 30, h: 40 });

  const clampedMax = moveLayer({ x: 90, y: 95, w: 20, h: 20 }, { dx: 30, dy: 30 }, 100);
  assert.equal(clampedMax.x, 100);
  assert.equal(clampedMax.y, 100);
});

test('resizeLayer preserves opposite edge and respects minSize', () => {
  const resized = resizeLayer({ x: 20, y: 20, w: 30, h: 30 }, 'nw', { dx: 10, dy: 5 });
  assert.deepEqual(resized, { x: 30, y: 25, w: 20, h: 25 });

  const clamped = resizeLayer({ x: 20, y: 20, w: 10, h: 10 }, 'w', { dx: 50, dy: 0 }, 2);
  assert.deepEqual(clamped, { x: 28, y: 20, w: 2, h: 10 });
});

test('snapToPage, alignLayer, and snapToGrid compute accurate page coordinates', () => {
  assert.deepEqual(snapToPage({ x: -12, y: 85, w: 40, h: 30 }), { x: 0, y: 70, w: 40, h: 30 });
  assert.deepEqual(alignLayer({ x: 5, y: 5, w: 40, h: 20 }, 'centerX'), { x: 30, y: 5, w: 40, h: 20 });
  assert.deepEqual(alignLayer({ x: 5, y: 5, w: 40, h: 20 }, 'bottom', 5), { x: 5, y: 75, w: 40, h: 20 });
  assert.equal(snapToGrid(11.3, 2.5), 12.5);
});

test('computeSmartGuides detects center alignment within threshold', () => {
  const guides = computeSmartGuides({ x: 29.2, y: 39.5, w: 40, h: 20 }, 1.6);
  assert.equal(guides.verticalCenter, true);
  assert.equal(guides.horizontalCenter, true);
  assert.equal(guides.snappedX, 30);
  assert.equal(guides.snappedY, 40);
});

test('buildDrawingLayerBounds generates normalized SVG pass-through cubic path', () => {
  const res = buildDrawingLayerBounds([
    [10, 20],
    [30, 40],
    [50, 20],
  ]);
  assert.equal(res.x, 10);
  assert.equal(res.y, 20);
  assert.equal(res.w, 40);
  assert.equal(res.h, 20);
  assert.ok(res.path.startsWith('M 0 0 ') && res.path.includes(' C '));
  assert.ok(res.nodes.length >= 2);
  for (const node of res.nodes) {
    assert.ok(res.path.includes(`${node.x} ${node.y}`));
  }
});

test('validateBook and accessibility checker catch missing alt text and contrast issues', () => {
  const starter = createStarterBook();
  assert.equal(isValidBook(starter), true);
  assert.equal(validateBook(starter).length, 0);
  assert.equal(checkAccessibility(starter).filter((i) => i.severity === 'error').length, 0);

  const ratio = contrastRatio('#000000', '#ffffff');
  assert.equal(ratio, 21);

  const lowContrastBook = {
    title: '',
    pageSize: { width: 8.5, height: 11, unit: 'in' as const },
    meta: { language: '' },
    pages: [
      {
        id: 'p1',
        name: 'Page 1',
        background: '#ffffff',
        layers: [
          { id: 'img1', type: 'image', name: 'Hero', x: 0, y: 0, w: 30, h: 30, src: 'x', alt: '' },
          { id: 't1', type: 'text', name: 'Pale', x: 0, y: 40, w: 40, h: 10, fill: '#eeeeee', fontSize: 10 },
        ],
      },
    ],
  };
  const issues = checkAccessibility(lowContrastBook);
  assert.ok(issues.some((i) => i.id === 'missing-title'));
  assert.ok(issues.some((i) => i.id === 'missing-lang'));
  assert.ok(issues.some((i) => i.id === 'img-alt-img1'));
  assert.ok(issues.some((i) => i.id === 'text-size-t1'));
  assert.ok(issues.some((i) => i.id === 'text-contrast-t1'));
});

test('all 23 template specs produce valid multi-page books including Ember Cat 2.5D', () => {
  assert.equal(TEMPLATE_SPECS.length, 23);
  assert.equal(TEMPLATE_SPECS[0].id, 'ember-cat-25d');
  for (const spec of TEMPLATE_SPECS) {
    const doc = buildBookFromTemplate(spec);
    assert.equal(isValidBook(doc), true, `Template ${spec.name} produced invalid book`);
    assert.equal(doc.pages.length, 4);
  }
});

test('computeLayoutProfile and computeFitPageWidth handle desktop, portrait, landscape, and soft keyboard states', () => {
  const desktop = computeLayoutProfile({
    width: 1440,
    height: 900,
    fullHeight: 900,
    preference: 'auto',
  });
  assert.equal(desktop.layout, 'desktop');
  assert.equal(desktop.isKeyboardOpen, false);
  assert.equal(desktop.chromeCompact, false);
  assert.equal(desktop.defaultHideStrip, false);

  const portrait = computeLayoutProfile({
    width: 390,
    height: 844,
    fullHeight: 844,
    preference: 'auto',
  });
  assert.equal(portrait.layout, 'phone-portrait');
  assert.equal(portrait.isCompactPortrait, true);
  assert.equal(portrait.isKeyboardOpen, false);

  const portraitKb = computeLayoutProfile({
    width: 390,
    height: 480,
    fullHeight: 844,
    preference: 'auto',
  });
  assert.equal(portraitKb.isKeyboardOpen, true);
  assert.equal(portraitKb.keyboardHeight, 364);
  assert.equal(portraitKb.chromeCompact, true);
  assert.equal(portraitKb.defaultHideStrip, true);

  const landscape = computeLayoutProfile({
    width: 844,
    height: 390,
    fullHeight: 390,
    preference: 'auto',
  });
  assert.equal(landscape.layout, 'phone-landscape');
  assert.equal(landscape.isCompactLandscape, true);
  assert.equal(landscape.chromeCompact, true);
  assert.equal(landscape.defaultHideStrip, true);

  const manualPortrait = computeLayoutProfile({
    width: 844,
    height: 390,
    fullHeight: 390,
    preference: 'portrait',
  });
  assert.equal(manualPortrait.layout, 'phone-portrait');

  const manualLandscape = computeLayoutProfile({
    width: 390,
    height: 844,
    fullHeight: 844,
    preference: 'landscape',
  });
  assert.equal(manualLandscape.layout, 'phone-landscape');

  // Tall vs wide container fit widths
  const tallFit = computeFitPageWidth(390, 620, 8.5 / 11, 16, 18);
  assert.equal(tallFit, 358);

  const wideFit = computeFitPageWidth(844, 280, 8.5 / 11, 16, 12);
  assert.equal(wideFit, Math.round((280 - 24) * (8.5 / 11)));

  // Landscape soft keyboard detection with shorter resting height
  const landscapeKb = computeLayoutProfile({
    width: 780,
    height: 220,
    fullHeight: 360,
    preference: 'auto',
  });
  assert.equal(landscapeKb.isKeyboardOpen, true);
  assert.equal(landscapeKb.chromeCompact, true);
  assert.equal(landscapeKb.defaultHideStrip, true);

  // Reading width never shrinks when keyboard reduces vertical height
  assert.equal(computeReadingPageWidth(360, 344, 6), 348);
  assert.equal(computeReadingPageWidth(780, 260, 6), 620);
});

test('resizeLayerWithContent scales text fontSize and locks image aspect ratio on corner handles', () => {
  assert.equal(isCornerHandle('se'), true);
  assert.equal(isCornerHandle('nw'), true);
  assert.equal(isCornerHandle('e'), false);
  assert.equal(isCornerHandle('n'), false);

  // Corner drag on text scales fontSize proportionally
  const textScaled = resizeLayerWithContent({
    orig: { x: 10, y: 10, w: 40, h: 20 },
    handle: 'se',
    delta: { dx: 20, dy: 5 },
    layerType: 'text',
    origFontSize: 24,
  });
  assert.equal(textScaled.w, 60);
  assert.equal(textScaled.h, 30);
  assert.equal(textScaled.fontSize, 36);

  // Side drag on text wraps box width without altering fontSize
  const textSide = resizeLayerWithContent({
    orig: { x: 10, y: 10, w: 40, h: 20 },
    handle: 'e',
    delta: { dx: 20, dy: 0 },
    layerType: 'text',
    origFontSize: 24,
  });
  assert.equal(textSide.w, 60);
  assert.equal(textSide.h, 20);
  assert.equal(textSide.fontSize, undefined);

  // Corner drag on image locks aspect ratio by default
  const imgScaled = resizeLayerWithContent({
    orig: { x: 10, y: 10, w: 40, h: 30 },
    handle: 'se',
    delta: { dx: 20, dy: 2 },
    layerType: 'image',
  });
  assert.equal(imgScaled.w, 60);
  assert.equal(imgScaled.h, 45);
});

test('scaleLayerFromCenter scales any layer around its center, adjusts text fontSize, and clamps bounds safely', () => {
  // Scaling a text layer 2x keeps center (50, 40) fixed and doubles fontSize
  const textUp = scaleLayerFromCenter({
    orig: { x: 30, y: 30, w: 40, h: 20 },
    initialDistance: 100,
    currentDistance: 200,
    layerType: 'text',
    origFontSize: 20,
  });
  assert.equal(textUp.w, 80);
  assert.equal(textUp.h, 40);
  assert.equal(textUp.x, 10);
  assert.equal(textUp.y, 20);
  assert.equal(textUp.fontSize, 40);
  assert.equal(textUp.scale, 2);

  // Scaling an image/SVG layer down clamps to minSize while keeping center fixed
  const svgDown = scaleLayerFromCenter({
    orig: { x: 20, y: 20, w: 40, h: 20 },
    initialDistance: 200,
    currentDistance: 5,
    layerType: 'image',
    minSize: 3,
  });
  assert.equal(svgDown.h, 3);
  assert.equal(svgDown.w, 6);
  assert.equal(svgDown.x + svgDown.w / 2, 40);
  assert.equal(svgDown.y + svgDown.h / 2, 30);
  assert.equal(svgDown.fontSize, undefined);

  // Clamps text fontSize at 160px max and guards invalid pinch distances
  const textHuge = scaleLayerFromCenter({
    orig: { x: 10, y: 10, w: 40, h: 20 },
    initialDistance: 50,
    currentDistance: 500,
    layerType: 'text',
    origFontSize: 80,
  });
  assert.equal(textHuge.fontSize, 160);

  const badDist = scaleLayerFromCenter({
    orig: { x: 10, y: 15, w: 40, h: 20 },
    initialDistance: 0,
    currentDistance: 100,
    layerType: 'shape',
  });
  assert.deepEqual(badDist, { x: 10, y: 15, w: 40, h: 20, scale: 1 });
});

test('isLayerOutOfView and bringLayerBackToPage pull unreachable or oversized layers back onto the page', () => {
  assert.equal(isLayerOutOfView({ x: 10, y: 10, w: 50, h: 30 }), false);
  assert.equal(isLayerOutOfView({ x: -5, y: 10, w: 50, h: 30 }), true);
  assert.equal(isLayerOutOfView({ x: 120, y: 10, w: 20, h: 20 }), true);
  assert.equal(isLayerOutOfView({ x: 0, y: 0, w: 110, h: 40 }), true);

  // Completely off-canvas image is clamped cleanly inside 0..100
  const recovered = bringLayerBackToPage({ x: 145, y: -35, w: 30, h: 20, type: 'image' });
  assert.deepEqual(recovered, { x: 70, y: 0, w: 30, h: 20 });

  // Oversized text shrinks proportionally inside 96% bounds and scales fontSize down
  const shrunk = bringLayerBackToPage({ x: -20, y: -10, w: 160, h: 80, type: 'text', fontSize: 60 });
  assert.equal(shrunk.w, 96);
  assert.equal(shrunk.h, 48);
  assert.equal(shrunk.x, 0);
  assert.equal(shrunk.y, 0);
  assert.equal(shrunk.fontSize, 36);
});

test('FONT_OPTIONS provides a rich categorized list of unique book fonts', () => {
  assert.ok(FONT_OPTIONS.length >= 20);
  const uniqueValues = new Set(FONT_OPTIONS.map((f) => f.value));
  assert.equal(uniqueValues.size, FONT_OPTIONS.length);
  for (const category of FONT_CATEGORIES) {
    assert.ok(
      FONT_OPTIONS.some((f) => f.category === category),
      `Missing fonts for category ${category}`,
    );
  }
});

test('renderStyle helpers compute consistent transforms, blur scaling, object-fit rects, and thumbnails', () => {
  const tx = buildLayerTransform({
    id: 'l1',
    type: 'image',
    name: 'Fox',
    x: 0,
    y: 0,
    w: 50,
    h: 50,
    rotate: 12,
    skewX: 4,
    flipX: true,
  });
  assert.equal(tx, 'rotate(12deg) skewX(4deg) scaleX(-1)');

  // Blur scales proportionally to reference 620px width
  assert.equal(computeScaledBlur(10, 0.5), 5);
  assert.equal(computeScaledBlur(10, 2), 20);
  assert.equal(computeScaledBlur(0, 1), 0);

  // Cover fit crops wider image symmetrically
  const cover = computeObjectFitRect(1600, 800, 0, 0, 100, 100, 'cover');
  assert.equal(cover.w, 200);
  assert.equal(cover.h, 100);
  assert.equal(cover.x, -50);
  assert.equal(cover.y, 0);

  // Contain fit letterboxes wider image cleanly
  const contain = computeObjectFitRect(1600, 800, 0, 0, 100, 100, 'contain');
  assert.equal(contain.w, 100);
  assert.equal(contain.h, 50);
  assert.equal(contain.x, 0);
  assert.equal(contain.y, 25);

  // Thumbnail dimensions preserve exact aspect ratio without squashing
  const portraitThumb = computeThumbnailDimensions(8.5 / 11, 54, 68);
  assert.ok(portraitThumb.height <= 68);
  assert.ok(Math.abs(portraitThumb.width / portraitThumb.height - 8.5 / 11) < 0.03);
  assert.equal(portraitThumb.scale, portraitThumb.width / 620);
});

test('richText spans support overlapping selection styles, font overrides, clearing, edit shifting, and word tokens', () => {
  const text = 'Hello brave world';
  let spans = applyStyleToRange(text, [], 6, 11, {
    fill: '#c94a38',
    bold: true,
    fontFamily: '"Bangers", sans-serif',
  });
  // Overlay italic on part of "brave" + space + "wo"
  spans = applyStyleToRange(text, spans, 8, 14, { italic: true });

  const defaults = {
    fill: '#1e2028',
    bold: false,
    italic: false,
    underline: false,
    fontFamily: DEFAULT_TEXT_FONT,
  };
  const segments = buildStyledSegments(text, spans, defaults);
  assert.equal(segments.map((s) => s.text).join(''), text);
  assert.equal(segments.find((s) => s.text === 'br')?.fill, '#c94a38');
  assert.equal(segments.find((s) => s.text === 'br')?.bold, true);
  assert.equal(segments.find((s) => s.text === 'br')?.italic, false);
  assert.equal(segments.find((s) => s.text === 'br')?.fontFamily, '"Bangers", sans-serif');
  assert.equal(segments.find((s) => s.text === 'ave')?.italic, true);
  assert.equal(segments.find((s) => s.text === 'ave')?.fill, '#c94a38');
  assert.equal(segments.find((s) => s.text === ' wo')?.italic, true);
  assert.equal(segments.find((s) => s.text === ' wo')?.bold, false);
  assert.equal(segments.find((s) => s.text === ' wo')?.fontFamily, DEFAULT_TEXT_FONT);

  const summary = getRangeStyleSummary(text, spans, 6, 11, defaults);
  assert.equal(summary.bold, true);
  assert.equal(summary.fill, '#c94a38');
  assert.equal(summary.fontFamily, '"Bangers", sans-serif');
  assert.equal(summary.hasOverrides, true);

  // Strip only fontFamily when applying a global font
  const strippedFonts = stripSpanProp(spans, 'fontFamily');
  assert.equal(
    buildStyledSegments(text, strippedFonts, defaults).find((s) => s.text === 'br')?.fontFamily,
    DEFAULT_TEXT_FONT,
  );
  assert.equal(
    buildStyledSegments(text, strippedFonts, defaults).find((s) => s.text === 'br')?.fill,
    '#c94a38',
  );

  // Typing before styled word shifts spans right
  const shifted = shiftSpansForTextEdit(text, 'Oh! Hello brave world', spans);
  const shiftedSegs = buildStyledSegments('Oh! Hello brave world', shifted, defaults);
  assert.equal(shiftedSegs.find((s) => s.text === 'br')?.fill, '#c94a38');

  // Clear style on substring merges back cleanly with default styles
  const cleared = clearStyleInRange(text, spans, 6, 11);
  const clearedSegs = buildStyledSegments(text, cleared, defaults);
  assert.equal(clearedSegs[0]?.text, 'Hello brave');
  assert.equal(clearedSegs[0]?.bold, false);
  assert.equal(clearedSegs[0]?.fill, '#1e2028');
  assert.equal(clearedSegs[1]?.text, ' wo');
  assert.equal(clearedSegs[1]?.italic, true);

  // Clickable word tokens for touch selection
  const words = extractWordTokens(text);
  assert.deepEqual(words, [
    { word: 'Hello', start: 0, end: 5 },
    { word: 'brave', start: 6, end: 11 },
    { word: 'world', start: 12, end: 17 },
  ]);
});

test('buildPdfFromJpegs outputs valid PDF 1.4 binary with selectable text layer and accurate multi-page xref table', () => {
  const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const book = createStarterBook();
  book.pages[0].layers.push({
    id: 'rot-text',
    type: 'text',
    name: 'Caption',
    x: 10,
    y: 70,
    w: 50,
    h: 12,
    text: 'Hello (PDF) — “world”…',
    fontSize: 16,
    rotate: 15,
    align: 'center',
  });
  const textRunsPage1 = extractPdfTextRuns(book.pages[0], 612, 792);
  assert.ok(textRunsPage1.length >= 2);
  const rotatedRun = textRunsPage1.find((r) => r.text.includes('Hello (PDF)'));
  assert.ok(rotatedRun);
  assert.equal(rotatedRun.rotateDeg, 15);

  assert.equal(encodePdfWinAnsiString('“A” (B) \\ C — …'), '"A" \\(B\\) \\\\ C - ...');

  const pdf = buildPdfFromJpegs([
    {
      jpegBytes: dummyJpeg,
      pixelWidth: 850,
      pixelHeight: 1100,
      pageWidthPt: 612,
      pageHeightPt: 792,
      textRuns: textRunsPage1,
    },
    { jpegBytes: dummyJpeg, pixelWidth: 850, pixelHeight: 1100, pageWidthPt: 612, pageHeightPt: 792 },
  ]);
  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/Count 2'));
  assert.ok(text.includes('/MediaBox [0 0 612 792]'));
  assert.ok(text.includes('/Filter /DCTDecode'));
  assert.ok(text.includes('/BaseFont /Helvetica'));
  assert.ok(text.includes('/Font << /F1 3 0 R >>'));
  assert.ok(text.includes('3 Tr\n'));
  assert.ok(text.includes('(Hello \\(PDF\\) - "world"...) Tj'));
  // 15 deg CW CSS rotation becomes -15 deg CCW PDF rotation (sin(-15deg) = -0.25882)
  assert.ok(text.includes('-0.25882 0.25882'));
  assert.ok(text.endsWith('%%EOF\n'));

  // Verify xref points exactly to the start of object 1 ("1 0 obj")
  const match = text.match(/xref\n0 (\d+)\n0000000000 65535 f \n(\d{10}) 00000 n /);
  assert.ok(match);
  assert.equal(Number(match[1]), 10); // 2 root + 1 shared font + 2 pages * 3 objects + 1 free entry
  const obj1Offset = Number(match[2]);
  assert.equal(text.slice(obj1Offset, obj1Offset + 7), '1 0 obj');

  // Verify startxref points exactly to "xref"
  const sxMatch = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(sxMatch);
  const xrefOffset = Number(sxMatch[1]);
  assert.equal(text.slice(xrefOffset, xrefOffset + 4), 'xref');
});

test('computePinchZoom scales smoothly, clamps bounds, and ignores invalid distances', () => {
  assert.equal(computePinchZoom(100, 100, 200), 200);
  assert.equal(computePinchZoom(100, 100, 50), 50);
  assert.equal(computePinchZoom(100, 100, 500), MAX_ZOOM);
  assert.equal(computePinchZoom(100, 100, 10), MIN_ZOOM);
  assert.equal(computePinchZoom(120, 0, 100), 120);
  assert.equal(computePinchZoom(120, 100, -5), 120);
  assert.equal(computePinchZoom(120, NaN, 100), 120);
});

test('history shares image references without cloning and coalesces rapid edits into one undo step', () => {
  const bigPhoto = 'data:image/jpeg;base64,' + 'A'.repeat(2048);
  const book = createStarterBook();
  book.pages[0].layers.push({
    id: 'photo-1',
    type: 'image',
    name: 'Photo',
    x: 0,
    y: 0,
    w: 50,
    h: 50,
    src: bigPhoto,
  });

  let state = createEmptyHistory();
  state = pushHistorySnapshot(state, book, { coalesceKey: 'layer:t1:text', now: 1000 });
  const edited1 = {
    ...book,
    pages: book.pages.map((p, i) =>
      i === 0 ? { ...p, layers: p.layers.map((l) => (l.id === 'photo-1' ? l : { ...l, text: 'A' })) } : p,
    ),
  };
  // Same coalesceKey within 700ms reuses existing snapshot instead of duplicating history
  state = pushHistorySnapshot(state, edited1, { coalesceKey: 'layer:t1:text', now: 1200 });
  assert.equal(state.past.length, 1);

  const pastPhoto = state.past[0].pages[0].layers.find((l) => l.id === 'photo-1');
  assert.equal(Object.is(pastPhoto?.src, bigPhoto), true);

  // Different field or after window creates a second snapshot
  state = pushHistorySnapshot(state, edited1, { coalesceKey: 'layer:t1:text', now: 2500 });
  assert.equal(state.past.length, 2);

  // Undo and redo round-trip cleanly
  const undone = stepUndo(state, edited1);
  assert.ok(undone);
  assert.equal(undone.state.future.length, 1);
  const redone = stepRedo(undone.state, undone.book);
  assert.ok(redone);
  assert.equal(redone.state.past.length, 2);
});

test('SVG sanitizer strips scripts/handlers and buildPageSvgMarkup + normalizeImageExtension work cleanly', () => {
  const dirty =
    '<svg viewBox="0 0 10 10" onload="alert(1)"><script>evil()</script><foreignObject><b>x</b></foreignObject><a href="javascript:alert(2)"><rect width="10" height="10" fill="red" onclick="boom()"/></a></svg>';
  const clean = sanitizeSvgMarkup(dirty);
  assert.ok(clean.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(!/script/i.test(clean));
  assert.ok(!/foreignObject/i.test(clean));
  assert.ok(!/onload|onclick|javascript:/i.test(clean));
  assert.ok(clean.includes('fill="red"'));

  const dataUrl = svgMarkupToDataUrl(dirty);
  assert.ok(dataUrl.startsWith('data:image/svg+xml;base64,'));
  assert.throws(() => sanitizeSvgMarkup('<div>not an svg</div>'));

  assert.deepEqual(normalizeImageExtension('svg+xml'), { ext: 'svg', mime: 'image/svg+xml' });
  assert.deepEqual(normalizeImageExtension('jpeg'), { ext: 'jpg', mime: 'image/jpeg' });
  assert.deepEqual(normalizeImageExtension('webp'), { ext: 'webp', mime: 'image/webp' });

  const book = createStarterBook();
  book.pages[0].layers.push(
    { id: 'sh1', type: 'shape', name: 'Star', shape: 'star', x: 10, y: 10, w: 20, h: 20, fill: '#d9a45b' },
    { id: 'pn1', type: 'panel', name: 'Panel', x: 5, y: 5, w: 40, h: 20, fill: '#fff', stroke: '#000', strokeWidth: 2 },
    { id: 'dr1', type: 'drawing', name: 'Brush', x: 0, y: 0, w: 30, h: 30, path: 'M 0 0 L 50 50', fill: '#111', strokeWidth: 3 },
  );
  const svgOut = buildPageSvgMarkup(book.pages[0], book);
  assert.ok(svgOut.startsWith('<?xml version="1.0"'));
  assert.ok(svgOut.includes('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svgOut.includes('<text '));
  assert.ok(svgOut.includes('M 0 0 L 50 50'));
  assert.ok(svgOut.includes('stroke="#000"'));
});

test('buildVectorPdf emits real visible 0 Tr text, mapped Type1 fonts, RGB colors, vector paths, and valid xref offsets', () => {
  assert.equal(resolvePdfFontKey('"Fraunces", Georgia, serif', true, false), 'F6'); // Times-Bold
  assert.equal(resolvePdfFontKey('"Plus Jakarta Sans", sans-serif', false, true), 'F3'); // Helvetica-Oblique
  assert.equal(resolvePdfFontKey('"JetBrains Mono", monospace', true, true), 'F12'); // Courier-BoldOblique
  assert.deepEqual(parseColorToRgb('#ff0080'), [1, 0, 128 / 255]);

  const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const book = createStarterBook();
  book.pages[0].layers = [
    { id: 'bg-panel', type: 'panel', name: 'Card', x: 5, y: 5, w: 90, h: 40, fill: '#f0e6d2', stroke: '#2c2722', strokeWidth: 2, radius: 4 },
    { id: 'vec-star', type: 'shape', name: 'Star', shape: 'star', x: 10, y: 50, w: 20, h: 20, fill: '#d9a45b' },
    { id: 'brush', type: 'drawing', name: 'Arrow', x: 35, y: 55, w: 30, h: 20, path: 'M 0 50 Q 50 0 100 50', fill: '#1e2028', strokeWidth: 3 },
    { id: 'photo', type: 'image', name: 'Hero', x: 70, y: 50, w: 20, h: 20, src: 'data:image/jpeg;base64,AAAA' },
    {
      id: 'real-txt',
      type: 'text',
      name: 'Story',
      x: 10,
      y: 12,
      w: 80,
      h: 25,
      text: 'Hello real PDF world',
      fontFamily: '"Fraunces", Georgia, serif',
      fontSize: 22,
      fill: '#c94a38',
      bold: true,
      underline: true,
      align: 'center',
    },
  ];

  const pdfBytes = buildVectorPdf(
    [
      {
        page: book.pages[0],
        pageWidthPt: 612,
        pageHeightPt: 792,
        images: { photo: { jpegBytes: dummyJpeg, pixelWidth: 200, pixelHeight: 200 } },
      },
    ],
    { title: 'My Real Book', author: 'Author Name' },
  );
  const raw = new TextDecoder('latin1').decode(pdfBytes);

  assert.ok(raw.startsWith('%PDF-1.4\n'));
  assert.ok(raw.includes('0 Tr\n'), 'Must emit visible 0 Tr text rendering mode');
  assert.ok(!raw.includes('3 Tr\n'), 'Must NOT emit fake invisible 3 Tr text mode');
  assert.ok(raw.includes('/BaseFont /Times-Bold'));
  assert.ok(raw.includes('/F6 '), 'Bold serif should select /F6 Times-Bold');
  assert.ok(raw.includes('0.788 0.290 0.220 rg'), 'Text RGB color should match #c94a38');
  assert.ok(raw.includes('(Hello) Tj'));
  assert.ok(raw.includes('(real) Tj'));
  assert.ok(raw.includes('(PDF) Tj'));
  assert.ok(raw.includes('(world) Tj'));
  assert.ok(raw.includes('/Title (My Real Book)'));
  assert.ok(raw.includes('/Im0 Do'));
  assert.ok(raw.includes(' c\n'), 'Quadratic SVG drawing should elevate to cubic Bezier PDF curves');
  assert.ok(raw.endsWith('%%EOF\n'));

  const xrefMatch = raw.match(/xref\n0 (\d+)\n0000000000 65535 f \n(\d{10}) 00000 n /);
  assert.ok(xrefMatch);
  const obj1Off = Number(xrefMatch[2]);
  assert.equal(raw.slice(obj1Off, obj1Off + 7), '1 0 obj');
  const sxMatch = raw.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(sxMatch);
  assert.equal(raw.slice(Number(sxMatch[1]), Number(sxMatch[1]) + 4), 'xref');
});

test('EPUB positioned XHTML and TXT / MD / HTML / RTF builders preserve truthful real text and placement', () => {
  const book = createStarterBook();
  book.title = 'Moon Tales';
  book.meta.author = 'Ada';
  book.pages[0].layers = [
    {
      id: 't-head',
      type: 'text',
      name: 'Title',
      x: 12,
      y: 18,
      w: 76,
      h: 14,
      text: 'Chapter One',
      fontSize: 36,
      bold: true,
      fill: '#1e2028',
      textSpans: [{ start: 8, end: 11, fill: '#c94a38', italic: true }],
    },
    { id: 'sh', type: 'shape', name: 'Star', shape: 'star', x: 40, y: 50, w: 20, h: 20, fill: '#d9a45b' },
    { id: 'img', type: 'image', name: 'Cover art', x: 20, y: 40, w: 60, h: 40, src: 'data:image/png;base64,AA==' },
  ];

  const epubPage = buildEpubPageXhtml(book.pages[0], book, {
    img: 'images/cover.png',
    sh: 'images/star.svg',
  });
  assert.ok(epubPage.includes('position:absolute;left:12%;top:18%;width:76%;height:14%;'));
  assert.ok(epubPage.includes('color:#c94a38'));
  assert.ok(epubPage.includes('Chapter '));
  assert.ok(epubPage.includes('One'));
  assert.ok(epubPage.includes('images/cover.png'));
  assert.ok(epubPage.includes('images/star.svg'));

  const txt = buildBookAsPlainText(book);
  assert.ok(txt.includes('Moon Tales'));
  assert.ok(txt.includes('Chapter One'));

  const md = buildBookAsMarkdown(book);
  assert.ok(md.includes('# Moon Tales'));
  assert.ok(md.includes('## Chapter One'));

  const html = buildBookAsHtml(book);
  assert.ok(html.includes('position:absolute;left:12%;top:18%;'));
  assert.ok(html.includes('Chapter '));

  const rtf = buildBookAsRtf(book);
  assert.ok(rtf.startsWith('{\\rtf1\\ansi'));
  assert.ok(rtf.includes('\\colortbl;'));
  assert.ok(rtf.includes('Chapter '));
  assert.ok(rtf.includes('One'));
});

test('splitTextAtBoundary splits cleanly on paragraph/word boundaries and preserves styled textSpans', () => {
  const text = 'First paragraph here.\n\nSecond paragraph continues with brave words.';
  const spans = [
    { start: 6, end: 15, bold: true }, // "paragraph"
    { start: 55, end: 60, fill: '#2563eb' }, // "brave"
  ];
  const res = splitTextAtBoundary(text, spans, 28);
  assert.equal(res.firstText, 'First paragraph here.');
  assert.equal(res.restText, 'Second paragraph continues with brave words.');
  assert.equal(res.firstSpans.length, 1);
  assert.equal(res.firstText.slice(res.firstSpans[0].start, res.firstSpans[0].end), 'paragraph');
  assert.equal(res.restSpans.length, 1);
  assert.equal(res.restText.slice(res.restSpans[0].start, res.restSpans[0].end), 'brave');
});

test('shouldPanInsteadOfDrag routes touch panning safely when zoomed or in Zoom & Pan mode', () => {
  // Dedicated Zoom & Pan mode always pans regardless of pointer type or selection
  assert.equal(
    shouldPanInsteadOfDrag({ zoomMode: true, zoom: 100, isAlreadySelected: true, pointerType: 'touch' }),
    true,
  );
  assert.equal(
    shouldPanInsteadOfDrag({ zoomMode: true, zoom: 100, isAlreadySelected: true, pointerType: 'mouse' }),
    true,
  );

  // Touching an unselected layer while zoomed in pans instead of dragging the layer off-canvas
  assert.equal(
    shouldPanInsteadOfDrag({ zoomMode: false, zoom: 180, isAlreadySelected: false, pointerType: 'touch' }),
    true,
  );

  // Touching an already-selected layer while zoomed in still allows intentional dragging
  assert.equal(
    shouldPanInsteadOfDrag({ zoomMode: false, zoom: 180, isAlreadySelected: true, pointerType: 'touch' }),
    false,
  );

  // Resting zoom (<= 100%) allows normal direct touch dragging
  assert.equal(
    shouldPanInsteadOfDrag({ zoomMode: false, zoom: 100, isAlreadySelected: false, pointerType: 'touch' }),
    false,
  );

  // Mouse clicks drag layers directly unless Zoom & Pan mode is active
  assert.equal(
    shouldPanInsteadOfDrag({ zoomMode: false, zoom: 220, isAlreadySelected: false, pointerType: 'mouse' }),
    false,
  );
});

test('drawing nodes support sampling, smooth vs spike paths, repacking, absolute extraction, and nearest-segment insertion', () => {
  const nodes = sampleStrokeToAbsNodes([
    [10, 10],
    [25, 22],
    [40, 35],
    [55, 20],
    [70, 40],
  ]);
  assert.ok(nodes.length >= 4 && nodes.length <= 10);
  assert.equal(nodes[0].x, 10);
  assert.equal(nodes[nodes.length - 1].x, 70);

  const smoothPath = buildPathFromNodes([
    { x: 0, y: 0, mode: 'smooth' },
    { x: 50, y: 100, mode: 'smooth' },
    { x: 100, y: 0, mode: 'smooth' },
  ]);
  assert.ok(smoothPath.startsWith('M 0 0 C '));
  assert.ok(smoothPath.includes(' 50 100 C '));
  assert.ok(smoothPath.endsWith(' 100 0'));

  const mixedSpikePath = buildPathFromNodes([
    { x: 0, y: 0, mode: 'smooth' },
    { x: 50, y: 100, mode: 'spike' },
    { x: 100, y: 0, mode: 'smooth' },
  ]);
  assert.ok(mixedSpikePath.includes(' 50 100 50 100 C 50 100 '));

  const allSpikePath = buildPathFromNodes([
    { x: 0, y: 0, mode: 'spike' },
    { x: 50, y: 100, mode: 'spike' },
    { x: 100, y: 0, mode: 'spike' },
  ]);
  assert.equal(allSpikePath, 'M 0 0 L 50 100 L 100 0');

  const repacked = repackDrawingNodes([
    { x: 20, y: 10, mode: 'smooth' },
    { x: 60, y: 50, mode: 'spike' },
  ]);
  assert.equal(repacked.x, 20);
  assert.equal(repacked.y, 10);
  assert.equal(repacked.w, 40);
  assert.equal(repacked.h, 40);
  assert.equal(repacked.nodes[0].x, 0);
  assert.equal(repacked.nodes[1].x, 100);
  assert.equal(repacked.nodes[1].mode, 'spike');

  const abs = getLayerAbsNodes({
    id: 'draw1',
    type: 'drawing',
    name: 'Ink',
    x: repacked.x,
    y: repacked.y,
    w: repacked.w,
    h: repacked.h,
    path: repacked.path,
    nodes: repacked.nodes,
  });
  assert.equal(abs.length, 2);
  assert.equal(abs[0].x, 20);
  assert.equal(abs[1].y, 50);

  const withMid = insertNodeNearestSegment(abs, 40, 30);
  assert.equal(withMid.length, 3);
  assert.equal(withMid[1].x, 40);
  assert.equal(withMid[1].y, 30);
});

test('restoreLayerToSafeBounds returns exact prior in-bounds coordinates and falls back when absent', () => {
  const restored = restoreLayerToSafeBounds({
    x: 115,
    y: -15,
    w: 40,
    h: 25,
    type: 'text',
    fontSize: 32,
    lastSafeBounds: { x: 12, y: 18, w: 40, h: 20, fontSize: 24 },
  });
  assert.deepEqual(restored, { x: 12, y: 18, w: 40, h: 20, fontSize: 24 });

  const fallback = restoreLayerToSafeBounds({
    x: 130,
    y: -10,
    w: 30,
    h: 20,
    type: 'image',
  });
  assert.deepEqual(fallback, { x: 70, y: 0, w: 30, h: 20 });
});

test('Story Bible detects @/ category shortcuts, filters entries, and inserts bold mention spans with accurate caret', () => {
  const bible = createEmptyStoryBible();
  bible.characters.push(
    { id: 'c1', category: 'characters', name: 'Lyra Vance', synopsis: 'Clockmaker apprentice' },
    { id: 'c2', category: 'characters', name: 'Kaelen Mercer', synopsis: 'Airship navigator' },
  );
  bible.locations.push({
    id: 'l1',
    category: 'locations',
    name: 'Amber Observatory',
    synopsis: 'Brass dome above the clouds',
  });

  const match = detectStoryMentionQuery('She met @/ch lyr', 16);
  assert.ok(match);
  assert.equal(match.category, 'characters');
  assert.equal(match.shortcut, '@/ch');
  assert.equal(match.query, 'lyr');

  const locMatch = detectStoryMentionQuery('Headed to @/lo ', 15);
  assert.ok(locMatch);
  assert.equal(locMatch.category, 'locations');

  const filtered = filterStoryBibleEntries(bible, 'characters', 'lyr');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].name, 'Lyra Vance');

  const applied = applyStoryMention('She met @/ch lyr', [], match.triggerStart, match.triggerEnd, 'Lyra Vance');
  assert.equal(applied.nextText, 'She met Lyra Vance ');
  assert.equal(applied.caretPos, 'She met Lyra Vance '.length);
  assert.ok(applied.nextSpans.some((s) => s.bold && applied.nextText.slice(s.start, s.end) === 'Lyra Vance'));
});

test('mediaStore deduplicates repeated images across 150 pages and round-trips compressed .sfz archives losslessly', async () => {
  const book = createStarterBook();
  book.title = 'Massive Omnibus';
  const repeatedDataUrl = 'data:image/png;base64,' + 'B'.repeat(4096);
  const templatePage = book.pages[0];
  book.pages = Array.from({ length: 150 }, (_, idx) => ({
    ...templatePage,
    id: `p_${idx + 1}`,
    name: `Page ${idx + 1}`,
    layers: [
      {
        id: `img_${idx + 1}`,
        type: 'image' as const,
        name: 'Illustration',
        x: 10,
        y: 10,
        w: 80,
        h: 60,
        src: repeatedDataUrl,
      },
      {
        id: `txt_${idx + 1}`,
        type: 'text' as const,
        name: 'Body',
        x: 10,
        y: 75,
        w: 80,
        h: 15,
        text: `Chapter page ${idx + 1} prose content.`,
      },
    ],
  }));

  const deduped = extractDeduplicatedBookPayload(book);
  assert.equal(deduped.totalReferences, 150);
  assert.equal(deduped.uniqueAssets, 1);

  const hydrated = hydrateDeduplicatedBookPayload(deduped.payload);
  assert.equal(hydrated.pages.length, 150);
  assert.equal(hydrated.pages[149].layers[0].src, repeatedDataUrl);

  const { blob, uniqueAssets, totalReferences } = await buildCompressedProjectBlob(book);
  assert.equal(uniqueAssets, 1);
  assert.equal(totalReferences, 150);
  assert.ok(blob.size < 20_000, `Expected deduplicated compressed archive under 20KB, got ${blob.size}`);

  const unzipped = await readCompressedProjectArchive(await blob.arrayBuffer());
  assert.equal(unzipped.title, 'Massive Omnibus');
  assert.equal(unzipped.pages.length, 150);
  assert.equal(unzipped.pages[42].layers[0].src, repeatedDataUrl);
});

test('SVG exporter wraps text inside container width, emits blur/shadow filters, and renders all 7 brush styles', () => {
  const txt = 'This is a deliberately long sentence that must wrap cleanly across multiple SVG lines.';
  const segs = [
    {
      start: 0,
      end: txt.length,
      text: txt,
      fill: '#1e2028',
      bold: false,
      italic: false,
      underline: false,
      fontFamily: DEFAULT_TEXT_FONT,
    },
  ];
  const wrapped = wrapSvgStyledLines(segs, 160, 18, 0);
  assert.ok(wrapped.length >= 3, `Expected >= 3 wrapped lines, got ${wrapped.length}`);

  const styles = ['ink', 'paint', 'bold', 'dust', 'airbrush', 'marker', 'dashed'] as const;
  for (const brushStyle of styles) {
    const markup = buildDrawingInnerSvg({
      id: `b_${brushStyle}`,
      type: 'drawing',
      name: brushStyle,
      x: 10,
      y: 10,
      w: 50,
      h: 20,
      path: 'M 0 0 Q 50 100 100 0',
      fill: '#c94a38',
      strokeWidth: 4,
      brushStyle,
    });
    assert.ok(markup.includes('<path '), `Brush ${brushStyle} must emit SVG path`);
    if (brushStyle === 'paint' || brushStyle === 'airbrush') {
      assert.ok(markup.includes('feGaussianBlur'), `Brush ${brushStyle} should apply SVG blur filter`);
    }
    if (brushStyle === 'dust' || brushStyle === 'dashed') {
      assert.ok(markup.includes('stroke-dasharray='), `Brush ${brushStyle} should emit stroke-dasharray`);
    }
  }

  const book = createStarterBook();
  book.pages[0].layers.push({
    id: 'fx-shape',
    type: 'shape',
    name: 'Blurred Glow Star',
    shape: 'star',
    x: 20,
    y: 20,
    w: 30,
    h: 30,
    fill: '#d9a45b',
    blur: 6,
    shadow: true,
  });
  const svgDoc = buildPageSvgMarkup(book.pages[0], book, {
    uploadedFonts: [{ name: 'Custom.ttf', family: 'CustomTestFont', dataUrl: 'data:font/ttf;base64,AA==' }],
  });
  assert.ok(svgDoc.includes('<feGaussianBlur'));
  assert.ok(svgDoc.includes('<feDropShadow'));
  assert.ok(svgDoc.includes("font-family:'CustomTestFont'"));
});

test('normalizeBookDocument repairs partial legacy v1.0.2 saves without crashing checkAccessibility or exports', () => {
  const legacySave = {
    version: 1,
    book: {
      title: 'Legacy Save',
      pages: [
        {
          id: 'p1',
          layers: [
            { id: 'l1', type: 'text', x: 10, y: 10, w: 60, h: 15, text: 'Hello legacy', fill: '#111111' },
            null,
            { id: 'l2', type: 'image', x: 5, y: 30, w: 'bad', h: 20, src: 'data:image/png;base64,AA==' },
          ],
        },
      ],
    },
  };

  const normalized = normalizeBookDocument(legacySave);
  assert.ok(normalized);
  assert.equal(isValidBook(normalized), true);
  assert.equal(normalized.pageSize.width, 8.5);
  assert.equal(normalized.pageSize.height, 11);
  assert.equal(normalized.meta.language, 'en');
  assert.equal(normalized.pages[0].background, '#fffdf8');
  assert.equal(normalized.pages[0].layers.length, 2);
  assert.equal(normalized.pages[0].layers[0].name, 'Text 1');
  assert.equal(normalized.pages[0].layers[1].w, 60);

  // Also ensure checkAccessibility never throws even on raw unnormalized partial data
  const partialRaw = legacySave.book as unknown as Parameters<typeof checkAccessibility>[0];
  assert.doesNotThrow(() => checkAccessibility(partialRaw));

  // Invalid pageSize width/height is rejected by validateBook and repaired by normalizeBookDocument
  const badSize = { ...normalized, pageSize: { width: -5, height: 0, unit: 'in' } };
  assert.equal(isValidBook(badSize), false);
  const repairedSize = normalizeBookDocument(badSize);
  assert.equal(repairedSize?.pageSize.width, 8.5);
  assert.equal(repairedSize?.pageSize.height, 11);

  // Corrupted entries in templates/assets/fonts are filtered cleanly
  assert.equal(normalizeCustomTemplates([null, { id: 'bad' }, { id: 'ok', name: 'T', book: legacySave.book }]).length, 1);
  assert.equal(normalizeStarterAssets([null, { id: 'a1', title: 'Pic', src: 'x', category: 'U', alt: '' }]).length, 1);
  assert.equal(normalizeUploadedFonts([null, { name: 'F', family: 'FF', dataUrl: '' }, { name: 'F2', family: 'FF2', dataUrl: 'data:font/ttf;base64,AA==' }]).length, 1);
});

test('projectFolder syncs filenames to edited studio titles, normalizes folders, and recovers newest saved project', () => {
  assert.equal(resolveProjectFileName('The Lantern Fox!'), 'The_Lantern_Fox.storyforge.sfz');
  assert.equal(resolveProjectFileName('   '), 'Untitled_Storybook.storyforge.sfz');

  assert.equal(normalizeFolderPath('\\\\Swindle\\My Novels//Vol 1/'), 'Swindle/My Novels/Vol 1');
  assert.equal(normalizeFolderPath('../..//bad<name>'), 'bad_name_');
  assert.equal(normalizeFolderPath('   '), 'Swindle');

  assert.equal(resolveDefaultNativeFolder('Moonlit Castle'), 'Swindle/Moonlit_Castle');
  assert.equal(resolveDefaultNativeFolder('Moonlit Castle', 'Swindle/Moonlit_Castle'), 'Swindle/Moonlit_Castle');

  assert.equal(
    formatDeviceLocationLabel('documents', 'Swindle/Moonlit_Castle', 'Moonlit_Castle.storyforge.sfz'),
    'Documents/Swindle/Moonlit_Castle/Moonlit_Castle.storyforge.sfz',
  );
  assert.equal(
    formatDeviceLocationLabel('external', 'Books/Vol1'),
    'Storage/Books/Vol1',
  );

  const starter = createStarterBook();
  const idbOld = { ...starter, title: 'Draft 1', updatedAt: 1000 };
  const diskNew = { ...starter, title: 'Draft 2', updatedAt: 2500 };

  // Prefer newer disk project file saved to device folder (e.g. after shutdown / IndexedDB lag)
  const fromDisk = selectNewestBookRecovery(idbOld, diskNew);
  assert.equal(fromDisk.source, 'disk');
  assert.equal(fromDisk.book?.title, 'Draft 2');

  // Recover from disk automatically when IndexedDB is wiped/empty
  const wipedIdb = selectNewestBookRecovery(null, diskNew);
  assert.equal(wipedIdb.source, 'disk');
  assert.equal(wipedIdb.book?.title, 'Draft 2');

  // Keep newer IndexedDB edits when IndexedDB is fresher than disk
  const idbFresher = { ...starter, title: 'Draft 3', updatedAt: 5000 };
  const keepIdb = selectNewestBookRecovery(idbFresher, diskNew);
  assert.equal(keepIdb.source, 'idb');
  assert.equal(keepIdb.book?.title, 'Draft 3');
});

test('SwindleForge branding helpers validate 7 app icons, tab order normalization, and startup modal mode', () => {
  assert.equal(APP_ICON_PRESETS.length, 7);
  for (const preset of APP_ICON_PRESETS) {
    const dataUrl = buildAppIconSvgDataUrl(preset);
    assert.ok(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.ok(decodeURIComponent(dataUrl).includes(preset.glowLeft));
    assert.ok(decodeURIComponent(dataUrl).includes(preset.glowRight));
  }
  assert.equal(hexToRgba('#FFFC00', 0.5), 'rgba(255, 252, 0, 0.5)');
  const normalized = normalizeToolTabOrder(['pages', 'invalid' as 'create', 'pages', 'bible']);
  assert.equal(normalized.length, DEFAULT_TOOL_TAB_ORDER.length);
  assert.equal(normalized[0], 'pages');
  assert.equal(normalized[1], 'bible');
  assert.ok(normalized.includes('create'));
  // Node environment has no localStorage -> safely skips modal with 'none'
  assert.equal(getStartupModalMode(), 'none');
});

test('shapes3d projects real cube/sphere/cylinder meshes with hidden faces, colors, vertices, and semicircle works', () => {
  assert.equal(get3DFaceIds('cube').length, 6);
  assert.equal(get3DFaceIds('cylinder').length, 10);
  assert.equal(get3DFaceIds('sphere').length, 30);

  const cubeScene = build3DScene({
    id: 'c1',
    type: '3d',
    name: 'Cube',
    shape: 'cube',
    x: 20,
    y: 20,
    w: 30,
    h: 30,
    fill: '#d9a45b',
    rotX: 25,
    rotY: -35,
    rotZ: 10,
    faceColors: { front: '#FE2C55' },
    hiddenFaces: ['bottom'],
    selectedFaces: ['front'],
    showVertices: true,
  });
  assert.equal(cubeScene.faces.length, 5);
  assert.equal(cubeScene.faces.find((f) => f.id === 'front')?.selected, true);
  assert.equal(cubeScene.vertices.length, 8);
  assert.ok(cubeScene.edges.length >= 12);

  const semiSvg = buildShapeInnerSvg({
    id: 's1',
    type: 'shape',
    name: 'Semicircle',
    shape: 'semicircle',
    x: 10,
    y: 10,
    w: 30,
    h: 20,
    fill: '#00E676',
  });
  assert.ok(semiSvg.includes('A 46 46'));
});

test('eraser splits freehand strokes edge-by-edge and direct-stroke hit-test ignores empty interior', () => {
  const lineLayer = {
    id: 'd1',
    type: 'drawing' as const,
    name: 'Stroke',
    x: 10,
    y: 20,
    w: 80,
    h: 20,
    path: 'M 0 50 L 100 50',
    nodes: [
      { x: 0, y: 50, mode: 'spike' as const },
      { x: 100, y: 50, mode: 'spike' as const },
    ],
    fill: '#d9a45b',
    strokeWidth: 4,
  };

  assert.equal(isPointNearDrawingStroke(lineLayer, 50, 30, 3), true);
  assert.equal(isPointNearDrawingStroke(lineLayer, 50, 20, 3), false);

  const split = eraseLayerAtCircle(lineLayer, 50, 30, 6);
  assert.equal(split.changed, true);
  assert.equal(split.fragments.length, 2);
  assert.ok(split.fragments[0].x + split.fragments[0].w < 46);
  assert.ok(split.fragments[1].x > 54);

  const miss = eraseLayerAtCircle(lineLayer, 50, 80, 4);
  assert.equal(miss.changed, false);
});

test('compareSemver prevents older GitHub releases from offering downgrades', () => {
  assert.equal(compareSemver('1.0.6', '2.0.0'), -1);
  assert.equal(compareSemver('v1.0.6', '2.0.0'), -1);
  assert.equal(compareSemver('2.0.0', 'v2.0.0'), 0);
  assert.equal(compareSemver('v2.0.1', '2.0.0'), 1);
  assert.equal(compareSemver('2.1.0', '2.0.9'), 1);
  assert.equal(compareSemver('3.0.0-beta.1', '2.9.9'), 1);
});

test('computeCenteredVisibleTextBox shrinks and centers text boxes inside zoomed viewports', () => {
  // Simulate 250% zoom where only 40% wide x 32% tall slice of page is visible
  const visibleRect = { leftPct: 30, topPct: 40, widthPct: 40, heightPct: 32 };
  const body = computeCenteredVisibleTextBox({
    variant: 'body',
    visibleRect,
    anchor: { xPct: 68, yPct: 55 },
  });
  // Fits strictly inside visible horizontal bounds (never overflows right edge)
  assert.ok(body.w <= 40 * 0.87, `expected w=${body.w} to fit inside zoomed slice`);
  assert.ok(body.x >= visibleRect.leftPct);
  assert.ok(body.x + body.w <= visibleRect.leftPct + visibleRect.widthPct);
  // Centered horizontally inside the visible slice
  const bodyCenterX = body.x + body.w / 2;
  assert.ok(Math.abs(bodyCenterX - 50) <= 0.2, `expected centered X around 50, got ${bodyCenterX}`);

  // Also test heading created via Create menu (no anchor) at extreme zoom
  const heading = computeCenteredVisibleTextBox({
    variant: 'heading',
    visibleRect: { leftPct: 10, topPct: 20, widthPct: 35, heightPct: 28 },
  });
  assert.ok(heading.w < 35);
  assert.ok(heading.x >= 10);
  assert.ok(heading.x + heading.w <= 45);
  const headingCenterX = heading.x + heading.w / 2;
  assert.ok(Math.abs(headingCenterX - 27.5) <= 0.2);
});

test('color helpers convert HEX/RGB/HSV/HSL accurately and compute harmonies', () => {
  assert.equal(isValidHex('#fff'), true);
  assert.equal(isValidHex('#D9A45B'), true);
  assert.equal(isValidHex('nope'), false);
  assert.equal(normalizeHex6('#f0a'), '#ff00aa');
  assert.equal(normalizeHex6('bad', '#112233'), '#112233');

  const rgb = hexToRgb('#d9a45b');
  assert.deepEqual(rgb, { r: 217, g: 164, b: 91 });
  assert.equal(rgbToHex(rgb), '#d9a45b');

  const hsv = hexToHsv('#ff0000');
  assert.deepEqual(hsv, { h: 0, s: 100, v: 100 });
  assert.equal(hsvToHex({ h: 120, s: 100, v: 100 }), '#00ff00');
  assert.deepEqual(hsvToHsl({ h: 240, s: 100, v: 100 }), { h: 240, s: 100, l: 50 });

  const harmonies = computeColorHarmonies('#ff0000');
  assert.equal(isValidHex(harmonies.complementary), true);
  assert.equal(harmonies.complementary, '#00ffff');
  assert.equal(harmonies.analogous.length, 2);
  assert.equal(harmonies.triadic.length, 2);
  assert.equal(harmonies.split.length, 2);
});

test('computeTightTextHeightPct hugs content height and clamps safely', () => {
  assert.equal(
    computeTightTextHeightPct({ contentHeightPx: 42, canvasHeightPx: 800, paddingPx: 8 }),
    6.3,
  );
  assert.equal(
    computeTightTextHeightPct({ contentHeightPx: 4, canvasHeightPx: 800, paddingPx: 4, minHPct: 4.5 }),
    4.5,
  );
  assert.equal(
    computeTightTextHeightPct({ contentHeightPx: 1200, canvasHeightPx: 800, paddingPx: 8, maxHPct: 96 }),
    96,
  );
  assert.equal(
    computeTightTextHeightPct({ contentHeightPx: NaN, canvasHeightPx: 800, minHPct: 5 }),
    5,
  );
});

test('formatReleaseAssetLabel differentiates duplicate platform builds by extension', () => {
  assert.equal(formatReleaseAssetLabel('Swindle-v2.0.2-macOS.dmg'), 'macOS (.dmg)');
  assert.equal(formatReleaseAssetLabel('Swindle-v2.0.2-macOS.zip'), 'macOS (.zip)');
  assert.equal(formatReleaseAssetLabel('Swindle-v2.0.2-Windows.exe'), 'Windows Portable (.exe)');
  assert.equal(formatReleaseAssetLabel('Swindle-v2.0.2-Windows.zip'), 'Windows Portable (.zip)');
  assert.equal(formatReleaseAssetLabel('Swindle-v2.0.2-web-app.zip'), 'Web App (.zip)');
  assert.equal(formatReleaseAssetLabel('Swindle-v2.0.2.apk'), 'Android APK');
});

test('placeholder detection and min text box capacity behave reliably', () => {
  assert.equal(isDefaultPlaceholderText(PLACEHOLDER_HEADING_TEXT), true);
  assert.equal(isDefaultPlaceholderText(PLACEHOLDER_BODY_TEXT), true);
  assert.equal(isDefaultPlaceholderText('Real chapter title'), false);
  const cap = computeMinTextBoxCapacity({
    pageWidthPx: 620,
    pageHeightPx: 802,
    boxWidthPct: 80,
    fontSize: 18,
    lineHeight: 1.5,
  });
  assert.ok(cap > 400, `expected large min capacity, got ${cap}`);
});

test('list helpers auto-continue bullet, number, and alpha lists', () => {
  assert.equal(getNextListPrefix('bullet', '• First item', 12), '• ');
  assert.equal(getNextListPrefix('number', '1. First\n2. Second', 18), '3. ');
  assert.equal(getNextListPrefix('alpha', 'a. Alpha\nb. Beta', 16), 'c. ');
  assert.equal(getNextListPrefix('none', '1. Plain', 8), null);
  assert.equal(applyListModeToText('One\nTwo', 'bullet'), '• One\n• Two');
  assert.equal(applyListModeToText('• One\n• Two', 'number'), '1. One\n2. Two');
  assert.equal(applyListModeToText('1. One\n2. Two', 'alpha'), 'a. One\nb. Two');
  assert.equal(applyListModeToText('a. One\nb. Two', 'none'), 'One\nTwo');
});

test('appendEraseCircleToLayer stores unified non-splitting mask paths on drawing layer', () => {
  const layer = {
    id: 'draw-1',
    type: 'drawing' as const,
    name: 'Brush stroke',
    x: 10,
    y: 10,
    w: 50,
    h: 50,
    path: 'M 0 0 L 100 100',
    opacity: 1,
    visible: true,
  };
  const first = appendEraseCircleToLayer(layer, 35, 35, 5);
  assert.equal(first.hit, true);
  assert.equal(first.erasePaths.length, 1);
  assert.ok(first.erasePaths[0].d.includes('M '));

  const second = appendEraseCircleToLayer(
    { ...layer, erasePaths: first.erasePaths },
    40,
    40,
    5,
    [35, 35],
  );
  assert.equal(second.hit, true);
  assert.equal(second.erasePaths.length, 1);
  assert.ok(second.erasePaths[0].d.includes('L '));
});

test('computePushPullOffsets extrudes selected 3D cube face along outward normal', () => {
  const cube = {
    id: 'cube-1',
    type: '3d' as const,
    shape: 'cube' as const,
    name: 'Cube',
    x: 20,
    y: 20,
    w: 40,
    h: 40,
    opacity: 1,
    visible: true,
  };
  const offsets = computePushPullOffsets(cube, ['top'], 0.25);
  const keys = Object.keys(offsets);
  assert.ok(keys.length > 0, 'expected displaced vertex keys');
  const firstOffset = offsets[keys[0]];
  assert.ok(
    Math.abs(firstOffset.x) + Math.abs(firstOffset.y) + Math.abs(firstOffset.z) > 0,
    'expected non-zero displacement',
  );
});

test('probeNetworkOnline detects real offline state even when navigator.onLine lies true', async () => {
  const offlineViaNav = await probeNetworkOnline({
    navigatorOnline: false,
    fetchFn: async () => new Response('ok'),
  });
  assert.equal(offlineViaNav, false);

  const offlineViaFailedFetch = await probeNetworkOnline({
    navigatorOnline: true,
    probeUrls: ['https://example.invalid/ping'],
    fetchFn: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  assert.equal(offlineViaFailedFetch, false);

  const onlineViaProbe = await probeNetworkOnline({
    navigatorOnline: true,
    probeUrls: ['https://example.invalid/ping'],
    fetchFn: async () => new Response(null, { status: 204 }),
  });
  assert.equal(onlineViaProbe, true);
});

test('computeStripDropIndex picks nearest thumbnail center including gaps and edges', () => {
  const centers = [
    { idx: 0, cx: 40 },
    { idx: 1, cx: 110 },
    { idx: 2, cx: 180 },
    { idx: 3, cx: 250 },
  ];
  assert.equal(computeStripDropIndex(-50, centers, 2), 0);
  assert.equal(computeStripDropIndex(95, centers, 0), 1);
  assert.equal(computeStripDropIndex(146, centers, 0), 2);
  assert.equal(computeStripDropIndex(999, centers, 0), 3);
  assert.equal(computeStripDropIndex(100, [], 2), 2);
});

test('insertListContinuation preserves every character before Enter across multi-line lists', () => {
  const text = '• first line\n• second line\n• eyes of you';
  const res = insertListContinuation(text, text.length, text.length, 'bullet');
  assert.ok(res);
  assert.equal(res.nextText, '• first line\n• second line\n• eyes of you\n• ');
  assert.equal(res.nextCaret, res.nextText.length);

  const numText = '1. Alpha\n2. Beta';
  const numRes = insertListContinuation(numText, numText.length, numText.length, 'number');
  assert.ok(numRes);
  assert.equal(numRes.nextText, '1. Alpha\n2. Beta\n3. ');

  const alphaText = 'a. One\nb. Two';
  const alphaRes = insertListContinuation(alphaText, alphaText.length, alphaText.length, 'alpha');
  assert.ok(alphaRes);
  assert.equal(alphaRes.nextText, 'a. One\nb. Two\nc. ');
});



