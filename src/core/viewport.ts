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
  // Soft keyboard detection: > 130px drop from resting innerHeight on touch/narrow devices
  const isKeyboardOpen = keyboardHeight > 130 && width <= 1024;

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

  const canvasPaddingX = isCompactLandscape ? 16 : isCompactPortrait ? 16 : 48;
  const canvasPaddingY = isKeyboardOpen ? 10 : isCompactLandscape ? 12 : isCompactPortrait ? 18 : 40;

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
