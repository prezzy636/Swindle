import { useEffect, useRef, useState } from 'react';

export interface PopupOffset {
  x: number;
  y: number;
}

const INTERACTIVE_EXCLUDE =
  'button,input,select,textarea,a,label,[role="slider"],[aria-valuenow],[data-precision-slider],[data-no-popup-drag]';

interface StoredPopupState {
  offset: PopupOffset;
  locked: boolean;
}

function readStoredState(key?: string): StoredPopupState | null {
  if (!key || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`sf-popup:${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPopupState>;
    const x = Number(parsed?.offset?.x);
    const y = Number(parsed?.offset?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return {
      offset: { x, y },
      locked: Boolean(parsed.locked),
    };
  } catch {
    return null;
  }
}

/**
 * Drag-to-reposition hook for floating popups & toolbars.
 * - Never steals pointer gestures from sliders, buttons, or inputs.
 * - Supports locking a popup in place and remembers position + lock state across sessions.
 */
export function useDraggablePopup(
  storageKey?: string,
  initial: PopupOffset = { x: 0, y: 0 },
) {
  const [offset, setOffset] = useState<PopupOffset>(() => {
    return readStoredState(storageKey)?.offset ?? initial;
  });
  const [locked, setLocked] = useState<boolean>(() => {
    return readStoredState(storageKey)?.locked ?? false;
  });

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      const payload: StoredPopupState = { offset, locked };
      window.localStorage.setItem(`sf-popup:${storageKey}`, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, offset, locked]);

  const handleProps = {
    style: { touchAction: locked ? ('auto' as const) : ('none' as const) },
    onPointerDown: (e: React.PointerEvent) => {
      if (locked) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_EXCLUDE)) return;
      e.stopPropagation();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: offset.x,
        origY: offset.y,
      };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d || locked || e.pointerId !== d.pointerId) return;
      e.stopPropagation();
      const maxX = Math.max(120, Math.round(window.innerWidth * 0.45));
      const maxY = Math.max(120, Math.round(window.innerHeight * 0.45));
      const nextX = Math.max(-maxX, Math.min(maxX, d.origX + (e.clientX - d.startX)));
      const nextY = Math.max(-maxY, Math.min(maxY, d.origY + (e.clientY - d.startY)));
      setOffset({ x: nextX, y: nextY });
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) {
        dragRef.current = null;
      }
    },
    onPointerCancel: () => {
      dragRef.current = null;
    },
  };

  return {
    offset,
    setOffset,
    locked,
    setLocked,
    toggleLock: () => setLocked((prev) => !prev),
    resetOffset: () => setOffset({ x: 0, y: 0 }),
    handleProps,
  };
}
