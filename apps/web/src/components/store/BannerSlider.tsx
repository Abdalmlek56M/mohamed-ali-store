"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { IconButton } from "@/components/ui/Button";
import { ArrowBackIcon, ArrowEndIcon } from "@/components/ui/icons";
import { PromoBanner, type PromoBannerProps } from "./PromoBanner";

export interface BannerSlide extends Omit<PromoBannerProps, "size" | "priority" | "className"> {
  id: string;
}

export interface BannerSliderProps {
  slides: readonly BannerSlide[];
  label: string;
  previousLabel: string;
  nextLabel: string;
  /** Accessible name of the dot of slide number `slide` (1-based). */
  dotLabel: (slide: number) => string;
  intervalMs?: number;
  className?: string;
}

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void): () => void {
  const list = window.matchMedia(REDUCED_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

const readReduced = () => window.matchMedia(REDUCED_QUERY).matches;

/**
 * Hero slider (`brief.md §4`): autoplay, arrows and dots, paused on hover and focus, no autoplay under `prefers-reduced-motion`.
 * Only the visible slide is focusable.
 */
export function BannerSlider({ slides, label, previousLabel, nextLabel, dotLabel, intervalMs = 6000, className = "" }: BannerSliderProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useSyncExternalStore(subscribeReduced, readReduced, () => true);
  const count = slides.length;

  useEffect(() => {
    if (reduced || paused || count < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), intervalMs);
    return () => window.clearInterval(timer);
  }, [reduced, paused, count, intervalMs]);

  if (count === 0) return null;
  const go = (next: number) => setIndex((next + count) % count);
  const arrow =
    "absolute top-1/2 z-10 -translate-y-1/2 transition-opacity duration-150 max-md:hidden md:opacity-0 focus-within:opacity-100 group-hover/slider:opacity-100";

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`group/slider relative min-w-0 overflow-hidden rounded-md ${className}`}
    >
      <div className="banner-slide-track flex h-full" style={{ "--slide": index } as CSSProperties}>
        {slides.map((slide, position) => (
          <div
            key={slide.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${position + 1} / ${count}`}
            inert={position !== index}
            className="flex w-full shrink-0 [&>a]:w-full"
          >
            <PromoBanner {...slide} size="hero" priority={position === 0} className="!rounded-none !border-0" />
          </div>
        ))}
      </div>

      {count > 1 ? (
        <>
          <div className={`${arrow} start-3`}>
            <IconButton icon={ArrowBackIcon} label={previousLabel} variant="secondary" onClick={() => go(index - 1)} />
          </div>
          <div className={`${arrow} end-3`}>
            <IconButton icon={ArrowEndIcon} label={nextLabel} variant="secondary" onClick={() => go(index + 1)} />
          </div>
          <div className="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center gap-1">
            {slides.map((slide, position) => (
              <button
                key={slide.id}
                type="button"
                aria-label={dotLabel(position + 1)}
                aria-current={position === index ? "true" : undefined}
                onClick={() => setIndex(position)}
                className="group/dot flex h-6 items-center px-1"
              >
                <span
                  className={`block h-1.5 transition-[width,background-color] duration-200 ${position === index ? "w-7 bg-[#86dcff]" : "w-3 bg-white/50 group-hover/dot:bg-white"}`}
                />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
