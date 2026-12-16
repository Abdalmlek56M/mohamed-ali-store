"use client";

import { Award, ChevronLeft, ChevronRight, Cpu, LayoutGrid, Pause, Percent, Play, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { IconButton } from "./IconButton";
import { SectionHeader } from "./SectionHeader";
import { cx, ICON_STROKE } from "./variants";

export type RailIconKey = "categories" | "offers" | "brands" | "products";

const RAIL_ICONS: Record<RailIconKey, LucideIcon> = {
  categories: LayoutGrid,
  offers: Percent,
  brands: Award,
  products: Cpu
};

interface ProductRailProps {
  /** Section title; also the accessible name of the scroller. */
  title: string;
  /** Optional icon key shown beside the section heading. */
  iconKey?: RailIconKey;
  /** "View All" link target. */
  href?: string;
  /** One node per slide (usually a ProductCard). */
  items: ReactNode[];
  /** Width of one slide. */
  itemClassName?: string;
  /** Enables gentle auto-scroll (pauses on hover, focus, drag, or reduced-motion). */
  autoScroll?: boolean;
  className?: string;
}

const DRAG_THRESHOLD = 6;
const AUTO_SCROLL_INTERVAL_MS = 3800;

/**
 * Section header + horizontal scroller with snap points, smooth auto-scroll, mouse drag-to-scroll,
 * and horizontal mouse-wheel scrolling when hovered.
 */
export function ProductRail({ title, iconKey, href, items, itemClassName = "w-44 sm:w-56", autoScroll = true, className }: ProductRailProps) {
  const t = useTranslations("ds");
  const scroller = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [paused, setPaused] = useState(false);
  const drag = useRef({ active: false, moved: false, startX: 0, startScroll: 0, pointerId: -1 });

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    // Right-to-left scrollers report a negative scrollLeft; the distance from the start is its absolute value.
    const travelled = Math.abs(el.scrollLeft);
    const room = el.scrollWidth - el.clientWidth;
    setEnds({ start: travelled <= 1, end: travelled >= room - 1 });
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      resize.disconnect();
    };
  }, [measure]);

  // Mouse wheel horizontal scrolling when hovered over the rail (passive: false so we can prevent vertical page jump).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      const room = el.scrollWidth - el.clientWidth;
      if (room <= 2) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const rtl = getComputedStyle(el).direction === "rtl";
      const delta = event.deltaY * (rtl ? -1 : 1);
      const before = el.scrollLeft;
      el.scrollLeft += delta;
      if (Math.abs(el.scrollLeft - before) > 0.5) {
        event.preventDefault();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Gentle auto-scroll that loops back to start at the end and pauses on hover/drag/user-pause/reduced-motion.
  useEffect(() => {
    if (!autoScroll || paused || hovered || dragging) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      const el = scroller.current;
      if (!el || document.visibilityState !== "visible") return;
      const room = el.scrollWidth - el.clientWidth;
      if (room <= 2) return;
      const rtl = getComputedStyle(el).direction === "rtl";
      const travelled = Math.abs(el.scrollLeft);
      if (travelled >= room - 4) {
        el.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        const step = Math.min(el.clientWidth * 0.45, 340);
        el.scrollBy({ left: (rtl ? -1 : 1) * step, behavior: "smooth" });
      }
    }, AUTO_SCROLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [autoScroll, paused, hovered, dragging]);

  function scroll(direction: 1 | -1) {
    const el = scroller.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollBy({ left: direction * (rtl ? -1 : 1) * el.clientWidth * 0.8, behavior: "smooth" });
  }

  function onPointerDown(event: PointerEvent<HTMLUListElement>) {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const el = scroller.current;
    if (!el) return;
    drag.current = { active: true, moved: false, startX: event.clientX, startScroll: el.scrollLeft, pointerId: event.pointerId };
  }

  function onPointerMove(event: PointerEvent<HTMLUListElement>) {
    const state = drag.current;
    const el = scroller.current;
    if (!state.active || !el) return;
    const dx = event.clientX - state.startX;
    if (!state.moved && Math.abs(dx) >= DRAG_THRESHOLD) {
      state.moved = true;
      setDragging(true);
      try {
        el.setPointerCapture(state.pointerId);
      } catch {
        // ignore if pointer already released
      }
    }
    if (state.moved) {
      el.scrollLeft = state.startScroll - dx;
    }
  }

  function endDrag() {
    const state = drag.current;
    const el = scroller.current;
    if (!state.active) return;
    state.active = false;
    setDragging(false);
    if (el && state.moved) {
      try {
        el.releasePointerCapture(state.pointerId);
      } catch {
        // ignore
      }
    }
  }

  function onClickCapture(event: MouseEvent<HTMLUListElement>) {
    if (drag.current.moved) {
      event.preventDefault();
      event.stopPropagation();
      drag.current.moved = false;
    }
  }

  const hasOverflow = !(ends.start && ends.end);
  const pauseControl =
    hasOverflow && autoScroll ? (
      <IconButton
        icon={paused ? Play : Pause}
        variant="outline"
        size="sm"
        label={paused ? t("scrollNext") : t("scrollPrevious")}
        aria-pressed={paused}
        onClick={() => setPaused((p) => !p)}
      />
    ) : null;

  return (
    <section
      className={cx("group/rail flex flex-col gap-4", className)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={() => setHovered(false)}
    >
      <SectionHeader title={title} icon={iconKey ? RAIL_ICONS[iconKey] : undefined} href={href} actions={pauseControl} />
      <div className="relative">
        {hasOverflow && !ends.start ? (
          <button
            type="button"
            aria-label={t("scrollPrevious")}
            onClick={() => scroll(-1)}
            className="absolute start-1 top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-text shadow-md backdrop-blur-xs transition-[transform,border-color,color,box-shadow] duration-300 ease-standard hover:scale-105 hover:border-primary hover:text-link hover:shadow-lg md:inline-flex"
          >
            <ChevronLeft className="size-5 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
        ) : null}
        {hasOverflow && !ends.end ? (
          <button
            type="button"
            aria-label={t("scrollNext")}
            onClick={() => scroll(1)}
            className="absolute end-1 top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-text shadow-md backdrop-blur-xs transition-[transform,border-color,color,box-shadow] duration-300 ease-standard hover:scale-105 hover:border-primary hover:text-link hover:shadow-lg md:inline-flex"
          >
            <ChevronRight className="size-5 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
        ) : null}
        <ul
          ref={scroller}
          role="list"
          aria-label={title}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClickCapture={onClickCapture}
          className={cx(
            "no-scrollbar flex gap-4 overflow-x-auto px-1 py-2 motion-reduce:scroll-auto",
            dragging ? "cursor-grabbing select-none" : "cursor-grab snap-x snap-mandatory scroll-smooth"
          )}
        >
          {items.map((item, index) => (
            <li key={index} className={cx("shrink-0 snap-start", itemClassName)}>
              {item}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
