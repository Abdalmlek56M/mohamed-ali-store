"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type TouchEvent } from "react";
import { IconButton } from "./IconButton";
import { PromoBanner, type PromoBannerData, type PromoBannerTone } from "./PromoBanner";
import { cx } from "./variants";

export interface BannerSlide extends PromoBannerData {
  id: string;
  tone?: PromoBannerTone;
}

interface BannerSliderProps {
  slides: BannerSlide[];
  /** Accessible name of the carousel. */
  label: string;
  /** Autoplay delay in ms (design-system.md §6: 6 s). */
  interval?: number;
  className?: string;
}

const SWIPE_DISTANCE = 40;

/** Banner carousel: silky 5s autoplay that pauses on hover and focus and never runs under reduced motion; glass arrows, soft pill dots, swipe. */
export function BannerSlider({ slides, label, interval = 5000, className }: BannerSliderProps) {
  const t = useTranslations("ds");
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const count = slides.length;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (paused || reduceMotion || count < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), interval);
    return () => window.clearInterval(timer);
  }, [paused, reduceMotion, count, interval]);

  const go = (next: number) => setIndex((next + count) % count);

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touchX.current;
    touchX.current = null;
    if (start === null || !root.current) return;
    const end = event.changedTouches[0];
    if (!end) return;
    const delta = end.clientX - start;
    if (Math.abs(delta) < SWIPE_DISTANCE) return;
    const rtl = getComputedStyle(root.current).direction === "rtl";
    const forward = rtl ? delta > 0 : delta < 0;
    go(index + (forward ? 1 : -1));
  }

  return (
    <div
      ref={root}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(event) => {
        touchX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={onTouchEnd}
      className={cx("group/slider relative overflow-hidden rounded-2xl shadow-sm sm:rounded-3xl", className)}
    >
      <div
        className="flex transition-transform duration-500 ease-standard motion-reduce:transition-none"
        style={{ transform: `translateX(calc(var(--dir) * ${-index * 100}%))` }}
      >
        {slides.map((slide, position) => (
          <div
            key={slide.id}
            role="group"
            aria-roledescription="slide"
            aria-label={t("slideOf", { n: position + 1, total: count })}
            aria-hidden={position !== index}
            inert={position !== index}
            className="w-full shrink-0"
          >
            <PromoBanner {...slide} size="lg" priority={position === 0} cut={false} className="rounded-none md:px-20" />
          </div>
        ))}
      </div>

      {count > 1 ? (
        <>
          <div className="absolute start-3 top-1/2 hidden -translate-y-1/2 opacity-80 transition-opacity duration-200 group-hover/slider:opacity-100 md:block">
            <IconButton icon={ChevronLeft} flipInRtl variant="outline" label={t("previousSlide")} onClick={() => go(index - 1)} className="rounded-full border-0 bg-surface/80 shadow-md backdrop-blur-md hover:bg-surface" />
          </div>
          <div className="absolute end-3 top-1/2 hidden -translate-y-1/2 opacity-80 transition-opacity duration-200 group-hover/slider:opacity-100 md:block">
            <IconButton icon={ChevronRight} flipInRtl variant="outline" label={t("nextSlide")} onClick={() => go(index + 1)} className="rounded-full border-0 bg-surface/80 shadow-md backdrop-blur-md hover:bg-surface" />
          </div>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {slides.map((slide, position) => (
              <button
                key={slide.id}
                type="button"
                aria-label={t("goToSlide", { n: position + 1 })}
                aria-current={position === index}
                onClick={() => go(position)}
                className="group/dot inline-flex size-6 items-center justify-center"
              >
                <span className={cx("h-2 rounded-full transition-all duration-300 ease-standard", position === index ? "w-7 bg-primary shadow-xs" : "w-2 bg-surface/75 shadow-xs group-hover/dot:bg-surface")} />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
