"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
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
  split?: boolean;
  slides: BannerSlide[];
  /** Accessible name of the carousel. */
  label: string;
  /** Autoplay delay in ms (default 5 s). */
  interval?: number;
  className?: string;
}

const SWIPE_DISTANCE = 40;

/** Banner carousel: silky 5s autoplay that pauses on hover and focus and never runs under reduced motion; glass arrows, soft pill dots, swipe. */
export function BannerSlider({ slides, label, interval = 5000, split, className }: BannerSliderProps) {
  const t = useTranslations("ds");
  const [position, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const count = slides.length;
  const index = count ? position % count : 0;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (paused || hovered || reduceMotion || count < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), interval);
    return () => window.clearInterval(timer);
  }, [paused, hovered, reduceMotion, count, interval]);

  const go = (next: number) => {
    setPaused(true);
    setIndex((next + count) % count);
  };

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
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={(event) => { if (event.target.matches(":focus-visible")) setPaused(true); }}
      onTouchStart={(event) => {
        touchX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={onTouchEnd}
      className={cx("group/slider relative overflow-hidden rounded-2xl shadow-sm sm:rounded-3xl", className)}
    >
      {count > 1 && !reduceMotion ? (
        <div className="absolute end-2 top-2 z-10">
          <IconButton
            icon={paused ? Play : Pause}
            variant="outline"
            className="size-11 rounded-full bg-surface/95 shadow-sm"
            label={t(paused ? "playSlides" : "pauseSlides")}
            onClick={() => setPaused((value) => !value)}
          />
        </div>
      ) : null}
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
            <PromoBanner {...slide} placement={split ? "split" : "hero"} size="lg" priority={position === 0} cut={false} className={cx("rounded-none", !slide.isArtwork && "h-full md:px-20", count > 1 && !slide.isArtwork && "pt-14 pb-14")} />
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
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center">
            {slides.map((slide, position) => (
              <button
                key={slide.id}
                type="button"
                aria-label={t("goToSlide", { n: position + 1 })}
                aria-current={position === index}
                onClick={() => go(position)}
                className="group/dot pointer-events-auto inline-flex h-11 w-9 items-center justify-center"
              >
                <span className={cx("h-2 rounded-full transition-all duration-300 ease-standard", position === index ? "w-7 bg-primary shadow-xs" : "w-2 bg-text-3 shadow-xs ring-1 ring-surface group-hover/dot:bg-primary")} />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
