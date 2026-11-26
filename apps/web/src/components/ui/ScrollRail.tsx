"use client";

import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconButton } from "./Button";
import { ArrowBackIcon, ArrowEndIcon } from "./icons";

export interface ScrollRailProps {
  /** Accessible name of the scrolling region. */
  label: string;
  previousLabel: string;
  nextLabel: string;
  /** Width classes of every item (e.g. `w-[46%] sm:w-[31%] lg:w-[23%]`). */
  itemClassName: string;
  children: ReactNode;
  className?: string;
}

const EDGE_TOLERANCE_PX = 4;

/**
 * Horizontal scroll-snap rail with start/end arrows (`brief.md §4`): keyboard reachable (the track takes focus and arrow keys scroll it),
 * arrows hide at the edges and on touch screens swiping does the job. Direction-aware, so it works in RTL.
 */
export function ScrollRail({ label, previousLabel, nextLabel, itemClassName, children, className = "" }: ScrollRailProps) {
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ atStart: true, atEnd: false });
  const itemCount = Children.count(children);

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const offset = Math.abs(el.scrollLeft);
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ atStart: offset <= EDGE_TOLERANCE_PX, atEnd: max - offset <= EDGE_TOLERANCE_PX });
  }, []);

  useEffect(() => {
    measure();
    const el = track.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure, itemCount]);

  function scrollBySide(side: 1 | -1) {
    const el = track.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: side * (rtl ? -1 : 1) * el.clientWidth * 0.85, behavior: reduce ? "auto" : "smooth" });
  }

  const arrowClass = "absolute top-1/2 z-10 -translate-y-1/2 max-md:hidden shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)]";

  return (
    <div className={`group/rail relative min-w-0 ${className}`}>
      <ul
        ref={track}
        role="region"
        aria-label={label}
        tabIndex={0}
        onScroll={measure}
        className="rail-track m-0 flex list-none gap-3 overflow-x-auto p-0 pb-1 md:gap-4"
      >
        {Children.map(children, (child) => (
          <li className={`min-w-0 shrink-0 ${itemClassName}`}>{child}</li>
        ))}
      </ul>
      {edges.atStart ? null : (
        <div className={`${arrowClass} -start-3 lg:-start-4`}>
          <IconButton icon={ArrowBackIcon} label={previousLabel} variant="secondary" onClick={() => scrollBySide(-1)} />
        </div>
      )}
      {edges.atEnd ? null : (
        <div className={`${arrowClass} -end-3 lg:-end-4`}>
          <IconButton icon={ArrowEndIcon} label={nextLabel} variant="secondary" onClick={() => scrollBySide(1)} />
        </div>
      )}
    </div>
  );
}
