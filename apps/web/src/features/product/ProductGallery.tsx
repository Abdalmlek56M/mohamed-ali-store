"use client";

import { Camera, ChevronLeft, ChevronRight, ImageOff, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState, type CSSProperties, type PointerEvent, type TouchEvent } from "react";
import { Badge } from "@/components/ds/Badge";
import { IconButton } from "@/components/ds/IconButton";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { mediaUrl } from "@/lib/media";
import { ProductGalleryViewer } from "./ProductGalleryViewer";
import { wrapIndex } from "./product-rules";

export interface Photo {
  storageKey: string;
  thumbnailStorageKey: string;
  altText?: string | null;
  isRealConditionPhoto?: boolean;
}

const SWIPE_MIN = 40;

/**
 * Product photos with explicit user-controlled cursor-tracking zoom,
 * true rounded photo clipping (even for real camera photos), swipe on touch, and an interactive Lightbox viewer.
 */
export function ProductGallery({ photos, alt }: { photos: readonly Photo[]; alt: string }) {
  const t = useTranslations("product.gallery");
  const [selected, setSelected] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [origin, setOrigin] = useState("50% 50%");
  const touchStart = useRef<number | null>(null);
  const count = photos.length;
  const current = photos[selected];

  const move = useCallback((by: number) => {
    setZoomed(false);
    setSelected((index) => wrapIndex(index, by, count));
  }, [count]);

  function selectIndex(index: number) {
    setZoomed(false);
    setSelected(index);
  }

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
    if (!zoomed) return;
    const box = event.currentTarget.getBoundingClientRect();
    setOrigin(`${(((event.clientX - box.left) / box.width) * 100).toFixed(1)}% ${(((event.clientY - box.top) / box.height) * 100).toFixed(1)}%`);
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        className="relative h-[340px] overflow-hidden rounded-2xl border-0 bg-photo shadow-sm sm:h-[420px] lg:h-[480px]"
        onTouchStart={swipeStart}
        onTouchEnd={swipeEnd}
        style={{ touchAction: "pan-y" }}
      >
        {current ? (
          <button
            type="button"
            aria-label={zoomed ? t("zoomOut") : t("open")}
            onClick={() => (zoomed ? setZoomed(false) : setViewerOpen(true))}
            onPointerMove={aim}
            onPointerLeave={() => {
              if (zoomed) setOrigin("50% 50%");
            }}
            className={cx(
              "absolute inset-3 flex items-center justify-center overflow-hidden rounded-2xl bg-photo p-3 sm:inset-4 sm:p-4",
              zoomed ? "cursor-zoom-out" : "cursor-pointer"
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- intrinsic ratio lets border-radius round opaque camera photos cleanly */}
            <img
              key={current.storageKey}
              src={mediaUrl(current.storageKey)}
              alt={current.altText?.trim() || alt}
              style={{ transformOrigin: origin } as CSSProperties}
              className={cx(
                "max-h-full max-w-full h-auto w-auto rounded-2xl object-contain motion-reduce:transition-none",
                zoomed
                  ? "scale-[2.0] transition-[transform-origin] duration-75 ease-out"
                  : "scale-100 shadow-xs transition-transform duration-300 ease-standard"
              )}
            />
          </button>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-text-3">
            <ImageOff className="size-16" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
        {current?.isRealConditionPhoto ? (
          <div className="pointer-events-none absolute start-3 top-3 z-10">
            <Badge tone="success" appearance="solid" icon={Camera} className="shadow-xs">
              {t("realPhoto")}
            </Badge>
          </div>
        ) : null}
        {current ? (
          <div className="absolute end-3 top-3 z-10 flex items-center gap-1.5">
            <button
              type="button"
              aria-label={zoomed ? t("zoomOut") : t("zoomIn")}
              aria-pressed={zoomed}
              title={zoomed ? t("zoomOut") : t("zoomIn")}
              onClick={() => {
                setOrigin("50% 50%");
                setZoomed((value) => !value);
              }}
              className={cx(
                "inline-flex size-9 items-center justify-center rounded-full shadow-sm ring-1 ring-border/50 backdrop-blur-md transition-[background-color,color,transform] duration-200 ease-standard active:scale-95",
                zoomed
                  ? "bg-primary text-on-primary ring-primary"
                  : "bg-surface/90 text-text-2 hover:bg-primary-soft hover:text-link"
              )}
            >
              {zoomed ? <ZoomOut className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" /> : <ZoomIn className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />}
            </button>
            <button
              type="button"
              aria-label={t("open")}
              title={t("open")}
              onClick={() => {
                setZoomed(false);
                setViewerOpen(true);
              }}
              className="inline-flex size-9 items-center justify-center rounded-full bg-surface/90 text-text-2 shadow-sm ring-1 ring-border/50 backdrop-blur-md transition-[background-color,color,transform] duration-200 ease-standard hover:bg-primary-soft hover:text-link active:scale-95"
            >
              <Maximize2 className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </button>
          </div>
        ) : null}
        {count > 1 ? (
          <>
            <div className="absolute start-3 top-1/2 hidden -translate-y-1/2 md:block">
              <IconButton icon={ChevronLeft} flipInRtl variant="outline" label={t("previous")} onClick={() => move(-1)} className="rounded-full border-0 bg-surface/90 shadow-md backdrop-blur-md" />
            </div>
            <div className="absolute end-3 top-1/2 hidden -translate-y-1/2 md:block">
              <IconButton icon={ChevronRight} flipInRtl variant="outline" label={t("next")} onClick={() => move(1)} className="rounded-full border-0 bg-surface/90 shadow-md backdrop-blur-md" />
            </div>
            <span dir="ltr" className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-secondary/90 px-3 py-0.5 font-price text-caption tabular-nums text-on-secondary backdrop-blur-xs">
              {selected + 1} / {count}
            </span>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <ul role="list" className="no-scrollbar hidden gap-2.5 overflow-x-auto py-1 md:flex">
          {photos.map((photo, index) => (
            <li key={photo.storageKey} className="shrink-0">
              <button
                type="button"
                aria-label={t("photo", { number: index + 1 })}
                aria-pressed={index === selected}
                onClick={() => selectIndex(index)}
                className={cx(
                  "flex size-20 items-center justify-center overflow-hidden rounded-xl bg-photo p-1.5 transition-[transform,border-color,box-shadow] duration-200 ease-standard hover:scale-[1.03]",
                  index === selected ? "border-2 border-primary shadow-xs" : "border border-border/70 opacity-80 hover:border-border-strong hover:opacity-100"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(photo.thumbnailStorageKey)} alt="" loading="lazy" className="max-h-full max-w-full h-auto w-auto rounded-lg object-contain" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <ProductGalleryViewer open={viewerOpen} photos={photos} selected={selected} alt={alt} onMove={move} onSelect={selectIndex} onClose={() => setViewerOpen(false)} />
    </div>
  );
}
