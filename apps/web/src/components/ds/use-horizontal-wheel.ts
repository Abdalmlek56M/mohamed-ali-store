"use client";

import { useEffect, type RefObject } from "react";

/**
 * Silky momentum horizontal mouse-wheel scroll across an entire rail viewport:
 * - Intercepts vertical wheel smoothly with a rAF eased target (zero jerky stepping).
 * - Holds an edge-cooldown (380ms) at start/end so the page NEVER accidentally jumps up/down mid-browse.
 */
export function useHorizontalWheel(
  scrollRef: RefObject<HTMLElement | null>,
  captureRef?: RefObject<HTMLElement | null>
) {
  useEffect(() => {
    const scroller = scrollRef.current;
    const capture = captureRef?.current ?? scroller;
    if (!scroller || !capture) return;

    let rafId: number | null = null;
    let snapTimer: number | null = null;
    let target = scroller.scrollLeft;
    let active = false;
    let edgeHitAt = 0;

    const clamp = (val: number, rtl: boolean, room: number) =>
      rtl ? Math.max(-room, Math.min(0, val)) : Math.max(0, Math.min(room, val));

    const tick = () => {
      const diff = target - scroller.scrollLeft;
      if (Math.abs(diff) < 0.6) {
        scroller.scrollLeft = target;
        rafId = null;
        active = false;
        return;
      }
      scroller.scrollLeft += diff * 0.2;
      rafId = window.requestAnimationFrame(tick);
    };

    const onWheel = (event: WheelEvent) => {
      const room = scroller.scrollWidth - scroller.clientWidth;
      if (room <= 4) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

      const rtl = getComputedStyle(scroller).direction === "rtl";
      const travelled = Math.abs(scroller.scrollLeft);
      const goingForward = event.deltaY > 0;
      const atEdge = goingForward ? travelled >= room - 2 : travelled <= 2;

      if (atEdge) {
        const now = Date.now();
        if (edgeHitAt === 0) {
          edgeHitAt = now;
          event.preventDefault();
          return;
        }
        // Keep preventing vertical bounce briefly at the edge; release after deliberate pause
        if (now - edgeHitAt < 380) {
          event.preventDefault();
          return;
        }
        return;
      }

      edgeHitAt = 0;
      event.preventDefault();

      scroller.style.scrollSnapType = "none";
      scroller.style.scrollBehavior = "auto";

      if (!active) {
        target = scroller.scrollLeft;
        active = true;
      }
      const step = event.deltaY * (rtl ? -1 : 1) * 1.1;
      target = clamp(target + step, rtl, room);

      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }

      if (snapTimer !== null) window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => {
        scroller.style.scrollSnapType = "";
        scroller.style.scrollBehavior = "";
        snapTimer = null;
      }, 280);
    };

    capture.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      capture.removeEventListener("wheel", onWheel);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (snapTimer !== null) window.clearTimeout(snapTimer);
      scroller.style.scrollSnapType = "";
      scroller.style.scrollBehavior = "";
    };
  }, [scrollRef, captureRef]);
}
