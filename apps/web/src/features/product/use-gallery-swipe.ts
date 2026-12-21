import { useRef, type TouchEvent } from "react";
import { galleryStep } from "./product-rules";

export function useGallerySwipe(onMove: (by: number) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart(event: TouchEvent) {
      const first = event.touches[0];
      start.current = first && event.touches.length === 1 ? { x: first.clientX, y: first.clientY } : null;
    },
    onTouchCancel() {
      start.current = null;
    },
    onTouchEnd(event: TouchEvent) {
      const from = start.current;
      start.current = null;
      const end = event.changedTouches[0];
      if (!from || !end || event.touches.length) return;
      const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
      const step = galleryStep(end.clientX - from.x, end.clientY - from.y, rtl);
      if (step) onMove(step);
    }
  };
}
