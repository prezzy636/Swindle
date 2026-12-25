import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignLayer,
  buildDrawingLayerBounds,
  computeSmartGuides,
  isCornerHandle,
  moveLayer,
  resizeLayer,
  resizeLayerWithContent,
  snapToGrid,
  snapToPage,
} from './geometry';
import { checkAccessibility, contrastRatio, isValidBook, validateBook } from './validation';
import {
  buildBookFromTemplate,
  createStarterBook,
  FONT_CATEGORIES,
  FONT_OPTIONS,
  TEMPLATE_SPECS,
} from './templates';
import { computeFitPageWidth, computeLayoutProfile } from './viewport';
import {
  buildLayerTransform,
  computeObjectFitRect,
  computeScaledBlur,
  computeThumbnailDimensions,
} from './renderStyle';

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

test('buildDrawingLayerBounds generates normalized SVG quadratic path', () => {
  const res = buildDrawingLayerBounds([
    [10, 20],
    [30, 40],
    [50, 20],
  ]);
  assert.equal(res.x, 10);
  assert.equal(res.y, 20);
  assert.equal(res.w, 40);
  assert.equal(res.h, 20);
  assert.ok(res.path.startsWith('M 0 0 Q'));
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

test('all 22 template specs produce valid multi-page books', () => {
  assert.equal(TEMPLATE_SPECS.length, 22);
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


