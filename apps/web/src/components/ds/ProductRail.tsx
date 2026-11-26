"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, type ReactNode } from "react";
import { IconButton } from "./IconButton";
import { cx } from "./variants";

interface ProductRailProps {
  /** Accessible name of the scroller. */
  label: string;
  /** One node per slide (usually a ProductCard). */
  items: ReactNode[];
  /** Width of one slide. */
  itemClassName?: string;
  className?: string;
}

/** Horizontal scroller with snap points and arrow buttons that flip in right-to-left layouts. */
export function ProductRail({ label, items, itemClassName = "w-44 sm:w-56", className }: ProductRailProps) {
  const t = useTranslations("ds");
  const scroller = useRef<HTMLUListElement>(null);

  function scroll(direction: 1 | -1) {
    const el = scroller.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    el.scrollBy({ left: direction * (rtl ? -1 : 1) * el.clientWidth * 0.8, behavior: "smooth" });
  }

  return (
    <div className={cx("group/rail relative", className)}>
      <ul
        ref={scroller}
        role="list"
        aria-label={label}
        tabIndex={0}
        className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto scroll-smooth py-1 motion-reduce:scroll-auto"
      >
        {items.map((item, index) => (
          <li key={index} className={cx("shrink-0 snap-start", itemClassName)}>
            {item}
          </li>
        ))}
      </ul>
      <div className="pointer-events-none absolute inset-y-0 start-0 hidden items-center md:flex">
        <span className="pointer-events-auto -ms-4">
          <IconButton icon={ChevronLeft} flipInRtl variant="outline" label={t("scrollPrevious")} onClick={() => scroll(-1)} className="shadow-md" />
        </span>
      </div>
      <div className="pointer-events-none absolute inset-y-0 end-0 hidden items-center md:flex">
        <span className="pointer-events-auto -me-4">
          <IconButton icon={ChevronRight} flipInRtl variant="outline" label={t("scrollNext")} onClick={() => scroll(1)} className="shadow-md" />
        </span>
      </div>
    </div>
  );
}
