"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Tracks the live pixel width of an element with a ResizeObserver.
 *
 * Charts need real pixels (not a stretched viewBox) so the strokes stay 1.5px
 * and the labels stay 10-11px on every screen size.
 */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState<number>(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 0;
      setWidth((previous) =>
        Math.abs(previous - next) > 0.5 ? next : previous
      );
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

