"use client";

import { useEffect, type RefObject } from "react";

/**
 * Translates vertical mouse-wheel movement into smooth horizontal scrolling on a carousel/rail
 * WITHOUT scrolling the page simultaneously. Releases vertical scroll cleanly once the rail reaches
 * its start or end edge.
 */
export function useHorizontalWheel(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let snapTimer: number | null = null;

    const onWheel = (event: WheelEvent) => {
      const room = el.scrollWidth - el.clientWidth;
      if (room <= 2) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

      const rtl = getComputedStyle(el).direction === "rtl";
      const travelled = Math.abs(el.scrollLeft);
      const goingForward = event.deltaY > 0;
      const canMove = goingForward ? travelled < room - 2 : travelled > 2;
      if (!canMove) return;

      // Prevent vertical page scroll immediately BEFORE mutating scrollLeft.
      event.preventDefault();
      event.stopPropagation();

      // Temporarily disable scroll-snap & smooth behavior during wheel ticks so scrollLeft responds crisply.
      el.style.scrollSnapType = "none";
      el.style.scrollBehavior = "auto";
      const delta = event.deltaY * (rtl ? -1 : 1) * 1.15;
      el.scrollLeft += delta;

      if (snapTimer !== null) window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => {
        el.style.scrollSnapType = "";
        el.style.scrollBehavior = "";
        snapTimer = null;
      }, 160);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (snapTimer !== null) window.clearTimeout(snapTimer);
    };
  }, [ref]);
}
