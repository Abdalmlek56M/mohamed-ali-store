"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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

/**
 * Section header + horizontal scroller with snap points. The arrows sit in the header (never over the cards), flip in
 * right-to-left layouts and turn off at each end of the list.
 */
export function ProductRail({ title, href, items, itemClassName = "w-44 sm:w-56", className }: ProductRailProps) {
  const t = useTranslations("ds");
  const scroller = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });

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
        className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth py-1 motion-reduce:scroll-auto"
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
