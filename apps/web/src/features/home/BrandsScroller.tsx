"use client";

import { Award, ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { BrandTile } from "@/components/ds/BrandTile";
import { SectionHeader } from "@/components/ds/SectionHeader";
import { useHorizontalWheel } from "@/components/ds/use-horizontal-wheel";
import { ICON_STROKE } from "@/components/ds/variants";

export interface BrandShowcaseItem {
  id: string;
  name: string;
  href: string;
  logoSrc?: string;
  countLabel?: string;
}

/** Compact 2-row horizontally scrollable brand grid with smooth floating arrows and mouse-wheel scroll. */
export function BrandsScroller({ title, items }: { title: string; items: readonly BrandShowcaseItem[] }) {
  const t = useTranslations("ds");
  const scroller = useRef<HTMLUListElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  useHorizontalWheel(scroller, viewport);

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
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
    el.scrollBy({ left: direction * (rtl ? -1 : 1) * el.clientWidth * 0.75, behavior: "smooth" });
  }

  const hasOverflow = !(ends.start && ends.end);

  return (
    <section className="flex flex-col gap-4">
      <SectionHeader title={title} icon={Award} href="/products" />
      <div ref={viewport} className="relative">
        {hasOverflow && !ends.start ? (
          <button
            type="button"
            aria-label={t("scrollPrevious")}
            onClick={() => scroll(-1)}
            className="absolute start-1 top-1/2 z-10 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-text shadow-md backdrop-blur-xs transition-[transform,border-color,color] duration-300 ease-standard hover:scale-105 hover:border-primary hover:text-link md:inline-flex"
          >
            <ChevronLeft className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
        ) : null}
        {hasOverflow && !ends.end ? (
          <button
            type="button"
            aria-label={t("scrollNext")}
            onClick={() => scroll(1)}
            className="absolute end-1 top-1/2 z-10 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-text shadow-md backdrop-blur-xs transition-[transform,border-color,color] duration-300 ease-standard hover:scale-105 hover:border-primary hover:text-link md:inline-flex"
          >
            <ChevronRight className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
        ) : null}
        <ul
          ref={scroller}
          role="list"
          aria-label={title}
          className="no-scrollbar grid auto-cols-[136px] grid-flow-col grid-rows-2 gap-3 overflow-x-auto px-2.5 py-2 scroll-smooth sm:auto-cols-[156px]"
        >
          {items.map((brand) => (
            <li key={brand.id}>
              <BrandTile
                name={brand.name}
                href={brand.href}
                {...(brand.logoSrc ? { logoSrc: brand.logoSrc } : {})}
                {...(brand.countLabel ? { countLabel: brand.countLabel } : {})}
                className="h-full"
              />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
