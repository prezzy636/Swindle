import { useRef, useState } from 'react';

export interface PopupOffset {
  x: number;
  y: number;
}

/**
 * Lightweight drag-to-reposition hook for floating menus & popups.
 * Users can hold/drag the popup's header bar to move it anywhere comfortable on screen.
 */
export function useDraggablePopup(initial: PopupOffset = { x: 0, y: 0 }) {
  const [offset, setOffset] = useState<PopupOffset>(initial);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handleProps = {
    style: { touchAction: 'none' as const },
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('button,input,select,textarea,a')) return;
      e.stopPropagation();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: offset.x,
        origY: offset.y,
      };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.stopPropagation();
      const maxX = Math.max(120, Math.round(window.innerWidth * 0.45));
      const maxY = Math.max(120, Math.round(window.innerHeight * 0.45));
      const nextX = Math.max(-maxX, Math.min(maxX, d.origX + (e.clientX - d.startX)));
      const nextY = Math.max(-maxY, Math.min(maxY, d.origY + (e.clientY - d.startY)));
      setOffset({ x: nextX, y: nextY });
    },
    onPointerUp: () => {
      dragRef.current = null;
    },
    onPointerCancel: () => {
      dragRef.current = null;
    },
  };

  return {
    offset,
    setOffset,
    resetOffset: () => setOffset({ x: 0, y: 0 }),
    handleProps,
  };
}
