"use client";

import { ChevronLeft, ChevronRight, ImageOff, Maximize2 } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState, type CSSProperties, type PointerEvent, type TouchEvent } from "react";
import { IconButton } from "@/components/ds/IconButton";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { mediaUrl } from "@/lib/media";
import { ProductGalleryViewer } from "./ProductGalleryViewer";
import { wrapIndex } from "./product-rules";

export interface Photo {
  storageKey: string;
  thumbnailStorageKey: string;
}

const SWIPE_MIN = 40;
const MAIN_SIZES = "(min-width: 1024px) 55vw, 100vw";

/**
 * The product photos: a large white tile with hover zoom (mouse only), thumbnails under it, arrows on desktop and swipe with a
 * "3 / 7" counter on the phone. A click opens the full-screen viewer.
 */
export function ProductGallery({ photos, alt }: { photos: readonly Photo[]; alt: string }) {
  const t = useTranslations("product.gallery");
  const [selected, setSelected] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [origin, setOrigin] = useState("50% 50%");
  const touchStart = useRef<number | null>(null);
  const count = photos.length;
  const current = photos[selected];

  const move = useCallback((by: number) => setSelected((index) => wrapIndex(index, by, count)), [count]);

  function swipeStart(event: TouchEvent) {
    touchStart.current = event.touches[0]?.clientX ?? null;
  }

  function swipeEnd(event: TouchEvent) {
    const start = touchStart.current;
    touchStart.current = null;
    if (start === null) return;
    const end = event.changedTouches[0]?.clientX ?? start;
    if (Math.abs(end - start) >= SWIPE_MIN) move(end < start ? 1 : -1);
  }

  function aim(event: PointerEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setOrigin(`${(((event.clientX - box.left) / box.width) * 100).toFixed(1)}% ${(((event.clientY - box.top) / box.height) * 100).toFixed(1)}%`);
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        className="relative h-[320px] overflow-hidden rounded-lg border-0 bg-photo shadow-xs sm:h-[400px] lg:h-[460px]"
        onTouchStart={swipeStart}
        onTouchEnd={swipeEnd}
        style={{ touchAction: "pan-y" }}
      >
        {current ? (
          <button
            type="button"
            aria-label={t("open")}
            onClick={() => setViewerOpen(true)}
            onPointerMove={aim}
            className="absolute inset-0 cursor-zoom-in overflow-hidden"
          >
            <Image
              key={current.storageKey}
              src={mediaUrl(current.storageKey)}
              alt={alt}
              fill
              priority={selected === 0}
              sizes={MAIN_SIZES}
              style={{ transformOrigin: origin } as CSSProperties}
              className="object-contain p-5 transition-transform duration-300 ease-standard hover:scale-150 motion-reduce:transition-none"
            />
          </button>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-text-3">
            <ImageOff className="size-16" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
        {current ? (
          <span aria-hidden="true" className="pointer-events-none absolute end-3 top-3 inline-flex size-8 items-center justify-center rounded-sm bg-surface/90 text-text-2 shadow-sm">
            <Maximize2 className="size-4" strokeWidth={ICON_STROKE} />
          </span>
        ) : null}
        {count > 1 ? (
          <>
            <div className="absolute start-3 top-1/2 hidden -translate-y-1/2 md:block">
              <IconButton icon={ChevronLeft} flipInRtl variant="outline" label={t("previous")} onClick={() => move(-1)} className="shadow-md" />
            </div>
            <div className="absolute end-3 top-1/2 hidden -translate-y-1/2 md:block">
              <IconButton icon={ChevronRight} flipInRtl variant="outline" label={t("next")} onClick={() => move(1)} className="shadow-md" />
            </div>
            <span dir="ltr" className="pointer-events-none absolute bottom-3 start-1/2 -translate-x-1/2 rounded-full bg-secondary px-2.5 py-0.5 font-price text-caption tabular-nums text-on-secondary">
              {selected + 1} / {count}
            </span>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <ul role="list" className="no-scrollbar hidden gap-2 overflow-x-auto py-1 md:flex">
          {photos.map((photo, index) => (
            <li key={photo.storageKey} className="shrink-0">
              <button
                type="button"
                aria-label={t("photo", { number: index + 1 })}
                aria-pressed={index === selected}
                onClick={() => setSelected(index)}
                className={cx(
                  "relative block size-20 overflow-hidden rounded-sm bg-photo transition-colors duration-120 ease-standard",
                  index === selected ? "border-2 border-primary" : "border border-border hover:border-border-strong"
                )}
              >
                <Image src={mediaUrl(photo.thumbnailStorageKey)} alt="" fill sizes="80px" className="object-contain p-1.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <ProductGalleryViewer open={viewerOpen} photos={photos} selected={selected} alt={alt} onMove={move} onSelect={setSelected} onClose={() => setViewerOpen(false)} />
    </div>
  );
}
