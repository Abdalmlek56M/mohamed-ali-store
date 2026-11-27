"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { showsStickyBar } from "./product-rules";

/**
 * The phone purchase bar of a product or build page: it shows once the main action (the element given `mainAction`) has scrolled away above
 * the screen, and steps aside while the footer is on screen so it never covers the footer's last row.
 */
export function useStickyBar(): { mainAction: RefObject<HTMLDivElement | null>; showBar: boolean } {
  const mainAction = useRef<HTMLDivElement>(null);
  const [barVisible, setBarVisible] = useState(false);
  const [footerInView, setFooterInView] = useState(false);

  useEffect(() => {
    const target = mainAction.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setBarVisible(showsStickyBar({ isIntersecting: entry.isIntersecting, top: entry.boundingClientRect.top }));
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const footer = document.getElementById("site-footer");
    if (!footer) return;
    const observer = new IntersectionObserver(([entry]) => setFooterInView(Boolean(entry?.isIntersecting)));
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  return { mainAction, showBar: barVisible && !footerInView };
}
