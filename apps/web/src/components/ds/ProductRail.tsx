"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { IconButton } from "./IconButton";
import { SectionHeader } from "./SectionHeader";
import { cx } from "./variants";

interface ProductRailProps {
  /** Section title; also the accessible name of the scroller. */
  title: string;
  /** "View All" link target. */
  href?: string;
  /** One node per slide (usually a ProductCard). */
  items: ReactNode[];
  /** Width of one slide. */
  itemClassName?: string;
  className?: string;
}

const DRAG_THRESHOLD = 6;

/**
 * Section header + horizontal scroller with snap points and smooth mouse drag-to-scroll.
 * The arrows sit in the header (never over the cards), flip in right-to-left layouts and turn off at each end.
 */
export function ProductRail({ title, href, items, itemClassName = "w-44 sm:w-56", className }: ProductRailProps) {
  const t = useTranslations("ds");
  const scroller = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const [dragging, setDragging] = useState(false);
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

  const arrows =
    ends.start && ends.end ? null : (
      <div className="hidden items-center gap-2 md:flex">
        <IconButton icon={ChevronLeft} flipInRtl variant="outline" size="sm" label={t("scrollPrevious")} disabled={ends.start} onClick={() => scroll(-1)} />
        <IconButton icon={ChevronRight} flipInRtl variant="outline" size="sm" label={t("scrollNext")} disabled={ends.end} onClick={() => scroll(1)} />
      </div>
    );

  return (
    <section className={cx("flex flex-col gap-4", className)}>
      <SectionHeader title={title} href={href} actions={arrows} />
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
          "no-scrollbar flex gap-4 overflow-x-auto py-1 motion-reduce:scroll-auto",
          dragging ? "cursor-grabbing select-none" : "cursor-grab snap-x snap-mandatory scroll-smooth"
        )}
      >
        {items.map((item, index) => (
          <li key={index} className={cx("shrink-0 snap-start", itemClassName)}>
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}
