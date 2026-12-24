import { useEffect, useRef, useState } from 'react';

export interface ViewportMetrics {
  width: number;
  height: number;
  fullHeight: number;
  offsetTop: number;
}

/** Tracks live window.visualViewport dimensions so mobile soft keyboards never clip or push the editor offscreen. */
export function useViewportMetrics(): ViewportMetrics {
  const restingHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 900,
  );
  const lastWidthRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );

  const [metrics, setMetrics] = useState<ViewportMetrics>(() => {
    if (typeof window === 'undefined') {
      return { width: 1440, height: 900, fullHeight: 900, offsetTop: 0 };
    }
    const vv = window.visualViewport;
    const h = vv ? vv.height : window.innerHeight;
    return {
      width: vv ? vv.width : window.innerWidth,
      height: h,
      fullHeight: window.innerHeight,
      offsetTop: vv ? vv.offsetTop : 0,
    };
  });

  useEffect(() => {
    const update = () => {
      const vv = window.visualViewport;
      const width = Math.round(vv ? vv.width : window.innerWidth);
      const height = Math.round(vv ? vv.height : window.innerHeight);
      const offsetTop = Math.round(vv ? vv.offsetTop : 0);

      // Update resting height when orientation changes or screen expands
      if (Math.abs(width - lastWidthRef.current) > 80) {
        restingHeightRef.current = window.innerHeight;
        lastWidthRef.current = width;
      } else {
        restingHeightRef.current = Math.max(restingHeightRef.current, window.innerHeight, height);
      }

      setMetrics({
        width,
        height,
        fullHeight: restingHeightRef.current,
        offsetTop,
      });
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, []);

  return metrics;
}
