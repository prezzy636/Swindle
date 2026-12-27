export type LayoutPreference = 'auto' | 'portrait' | 'landscape';

export type EffectiveLayout =
  | 'desktop'
  | 'tablet'
  | 'phone-portrait'
  | 'phone-landscape';

export interface ViewportInput {
  width: number;
  height: number;
  fullHeight: number;
  preference: LayoutPreference;
}

export interface LayoutProfile {
  layout: EffectiveLayout;
  isCompactLandscape: boolean;
  isCompactPortrait: boolean;
  isKeyboardOpen: boolean;
  keyboardHeight: number;
  chromeCompact: boolean;
  defaultHideStrip: boolean;
  canvasPaddingX: number;
  canvasPaddingY: number;
}

/** Compute deterministic responsive layout profile for desktop, tablet, phone portrait, and phone landscape. */
export function computeLayoutProfile({
  width,
  height,
  fullHeight,
  preference,
}: ViewportInput): LayoutProfile {
  const keyboardHeight = Math.max(0, Math.round(fullHeight - height));
  // Soft keyboard detection: > 130px drop on portrait/tablet, or > 80px drop on short landscape phones
  const kbThreshold = fullHeight <= 480 ? 80 : 130;
  const isKeyboardOpen = keyboardHeight > kbThreshold && width <= 1024;

  let layout: EffectiveLayout;
  if (preference === 'portrait') {
    layout = width >= 1024 ? 'tablet' : 'phone-portrait';
  } else if (preference === 'landscape') {
    layout = height <= 600 || width < 1024 ? 'phone-landscape' : 'desktop';
  } else if (width >= 1024 && height > 600) {
    layout = 'desktop';
  } else if (width > height && height <= 560) {
    layout = 'phone-landscape';
  } else if (width >= 768) {
    layout = 'tablet';
  } else {
    layout = 'phone-portrait';
  }

  const isCompactLandscape = layout === 'phone-landscape';
  const isCompactPortrait = layout === 'phone-portrait';
  const chromeCompact = isCompactLandscape || (isKeyboardOpen && height <= 540);
  const defaultHideStrip = isCompactLandscape || isKeyboardOpen;

  const canvasPaddingX = isKeyboardOpen ? 6 : isCompactLandscape ? 12 : isCompactPortrait ? 8 : 48;
  const canvasPaddingY = isKeyboardOpen ? 6 : isCompactLandscape ? 8 : isCompactPortrait ? 8 : 40;

  return {
    layout,
    isCompactLandscape,
    isCompactPortrait,
    isKeyboardOpen,
    keyboardHeight,
    chromeCompact,
    defaultHideStrip,
    canvasPaddingX,
    canvasPaddingY,
  };
}

/** Compute crisp fitted page width given container bounds, aspect ratio, and layout padding. */
export function computeFitPageWidth(
  containerWidth: number,
  containerHeight: number,
  pageAspect: number,
  paddingX: number,
  paddingY: number,
): number {
  const safeAspect = Number.isFinite(pageAspect) && pageAspect > 0 ? pageAspect : 8.5 / 11;
  const maxW = Math.max(160, containerWidth - paddingX * 2);
  const maxH = Math.max(140, containerHeight - paddingY * 2);
  return Math.round(Math.min(maxW, maxH * safeAspect, 720));
}

/**
 * Width-prioritized page scale used during inline text editing / soft keyboard so the
 * book page never shrinks tiny when the keyboard reduces vertical viewport height.
 */
export function computeReadingPageWidth(
  containerWidth: number,
  restingWidth: number,
  paddingX = 8,
): number {
  const safeAvail = Math.max(220, containerWidth - paddingX * 2);
  const target = Math.max(restingWidth, safeAvail);
  return Math.round(Math.min(safeAvail, target, 620));
}

export const MIN_ZOOM = 35;
export const MAX_ZOOM = 250;

/** Clamp a pinch-to-zoom gesture ratio smoothly between MIN_ZOOM and MAX_ZOOM. */
export function computePinchZoom(
  initialZoom: number,
  initialDistance: number,
  currentDistance: number,
  min = MIN_ZOOM,
  max = MAX_ZOOM,
): number {
  if (!Number.isFinite(initialDistance) || initialDistance <= 0) return initialZoom;
  if (!Number.isFinite(currentDistance) || currentDistance <= 0) return initialZoom;
  const raw = Math.round(initialZoom * (currentDistance / initialDistance));
  return Math.max(min, Math.min(max, raw));
}

/**
 * Determine whether a pointer press on a canvas layer should pan/navigate the canvas
 * instead of dragging the layer out of place.
 * - Always pan when Zoom/Pan mode is active.
 * - On touch while zoomed in (> 100%), dragging an unselected layer pans the view
 *   instead of accidentally flinging full-page text/images off canvas.
 */
export function shouldPanInsteadOfDrag(params: {
  zoomMode: boolean;
  zoom: number;
  isAlreadySelected: boolean;
  pointerType: string;
}): boolean {
  if (params.zoomMode) return true;
  if (params.pointerType === 'touch' && params.zoom > 100 && !params.isAlreadySelected) {
    return true;
  }
  return false;
}

export interface VisiblePageRect {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

/**
 * Compute a text box that fits comfortably inside the currently visible zoomed viewport
 * and sits centered in the writer's view (even at 250% zoom).
 */
export function computeCenteredVisibleTextBox(params: {
  variant: 'heading' | 'body';
  visibleRect?: VisiblePageRect | null;
  anchor?: { xPct: number; yPct: number } | null;
}): { x: number; y: number; w: number; h: number } {
  const isHeading = params.variant === 'heading';
  const defaultW = params.anchor ? 60 : isHeading ? 72 : 66;
  // Snug initial heights matching default text without excess bottom dead space
  const defaultH = isHeading ? 7.5 : 9.5;

  const rawRect = params.visibleRect;
  const hasValidRect =
    Boolean(rawRect) &&
    Number.isFinite(rawRect!.widthPct) &&
    Number.isFinite(rawRect!.heightPct) &&
    rawRect!.widthPct > 8 &&
    rawRect!.heightPct > 8;

  if (!hasValidRect) {
    const w = defaultW;
    const h = defaultH;
    const x = params.anchor
      ? Math.max(2, Math.min(100 - w - 2, Math.round((params.anchor.xPct - w / 2) * 10) / 10))
      : Math.round(((100 - w) / 2) * 10) / 10;
    const y = params.anchor
      ? Math.max(2, Math.min(100 - h - 2, Math.round((params.anchor.yPct - h / 2) * 10) / 10))
      : isHeading
        ? 16
        : 36;
    return { x, y, w, h };
  }

  const left = Math.max(0, Math.min(100, rawRect!.leftPct));
  const top = Math.max(0, Math.min(100, rawRect!.topPct));
  const right = Math.max(left, Math.min(100, left + rawRect!.widthPct));
  const bottom = Math.max(top, Math.min(100, top + rawRect!.heightPct));
  const visW = Math.max(12, right - left);
  const visH = Math.max(12, bottom - top);

  // Shrink width to leave breathing room on both sides of the visible zoomed viewport
  const maxFitW = Math.max(18, Math.round(visW * 0.84 * 10) / 10);
  const w = Math.min(defaultW, maxFitW);

  // Hug content height tightly while never exceeding the visible viewport slice
  const maxFitH = Math.max(6, Math.round(visH * 0.36 * 10) / 10);
  const h = Math.min(defaultH, maxFitH);

  // Always center cleanly inside the visible viewport so long-press and toolbar match
  const centerX = left + visW / 2;
  const centerY = top + visH / 2;
  const targetCenterY =
    params.anchor && visW >= 70
      ? Math.max(top + h / 2 + 1, Math.min(bottom - h / 2 - 1, params.anchor.yPct))
      : centerY;

  const x = Math.max(2, Math.min(100 - w - 2, Math.round((centerX - w / 2) * 10) / 10));
  const y = Math.max(2, Math.min(100 - h - 2, Math.round((targetCenterY - h / 2) * 10) / 10));

  return { x, y, w, h };
}

/**
 * Compute a tight page-percentage height that hugs measured text content
 * with a small comfortable padding (eliminating excess empty space below text).
 */
export function computeTightTextHeightPct(params: {
  contentHeightPx: number;
  canvasHeightPx: number;
  paddingPx?: number;
  minHPct?: number;
  maxHPct?: number;
}): number {
  const { contentHeightPx, canvasHeightPx, paddingPx = 8, minHPct = 4, maxHPct = 96 } = params;
  if (!Number.isFinite(contentHeightPx) || !Number.isFinite(canvasHeightPx) || canvasHeightPx <= 0) {
    return minHPct;
  }
  const pct = ((contentHeightPx + paddingPx) / canvasHeightPx) * 100;
  return Math.max(minHPct, Math.min(maxHPct, Math.round(pct * 10) / 10));
}


