"use client";

import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type TouchEvent, type WheelEvent } from "react";
import { IconButton } from "@/components/ds/IconButton";
import { useModalDialog } from "@/components/ds/use-modal-dialog";
import { cx } from "@/components/ds/variants";
import { mediaUrl } from "@/lib/media";
import type { Photo } from "./ProductGallery";

const SWIPE_MIN = 40;

interface ViewerProps {
  open: boolean;
  photos: readonly Photo[];
  selected: number;
  alt: string;
  onMove: (by: number) => void;
  onSelect: (index: number) => void;
  onClose: () => void;
}

/** The full-screen photo viewer: arrows, arrow keys, swipe, click to zoom, Escape or the close button to leave. */
export function ProductGalleryViewer({ open, photos, selected, alt, onMove, onSelect, onClose }: ViewerProps) {
  const t = useTranslations("product.gallery");
  const [zoomed, setZoomed] = useState(false);
  const touchStart = useRef<number | null>(null);
  const current = photos[selected];
  const count = photos.length;

  function leave() {
    setZoomed(false);
    onClose();
  }

  const dialogProps = useModalDialog(open, leave);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      const by = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (by === 0) return;
      event.preventDefault();
      const rtl = getComputedStyle(document.documentElement).direction === "rtl";
      setZoomed(false);
      onMove(rtl ? -by : by);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onMove]);

  function swipeStart(event: TouchEvent) {
    touchStart.current = event.touches[0]?.clientX ?? null;
  }

  function swipeEnd(event: TouchEvent) {
    const start = touchStart.current;
    touchStart.current = null;
    if (start === null) return;
    const end = event.changedTouches[0]?.clientX ?? start;
    if (Math.abs(end - start) >= SWIPE_MIN) step(end < start ? 1 : -1);
  }

  function step(by: number) {
    setZoomed(false);
    onMove(by);
  }

  const wheelLock = useRef(0);

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    if (count < 2 || zoomed) return;
    const now = Date.now();
    if (now - wheelLock.current < 220) return;
    const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (Math.abs(delta) < 10) return;
    wheelLock.current = now;
    step(delta > 0 ? 1 : -1);
  }

  return (
    <dialog
      {...dialogProps}
      aria-label={t("viewer")}
      onClick={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
      className="m-auto h-[84vh] max-h-[820px] w-[92vw] max-w-4xl overflow-hidden rounded-lg border border-border bg-surface p-0 text-text shadow-lg backdrop:bg-scrim backdrop:backdrop-blur-xs open:flex open:animate-fade-in open:flex-col"
    >
      {current ? (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3">
            <span dir="ltr" className="font-price text-body font-semibold tabular-nums text-text-2">
              {selected + 1} / {count}
            </span>
            <div className="flex items-center gap-2">
              <IconButton icon={zoomed ? ZoomOut : ZoomIn} variant="outline" label={zoomed ? t("zoomOut") : t("zoomIn")} aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)} />
              <IconButton icon={X} variant="outline" label={t("close")} onClick={leave} />
            </div>
          </div>
          <div className="relative min-h-0 flex-1 bg-photo" onTouchStart={swipeStart} onTouchEnd={swipeEnd} onWheel={onWheel}>
            <button
              type="button"
              aria-label={zoomed ? t("zoomOut") : t("zoomIn")}
              onClick={() => setZoomed(!zoomed)}
              className={cx("absolute inset-0 overflow-hidden", zoomed ? "cursor-zoom-out" : "cursor-zoom-in")}
            >
              <Image
                key={current.storageKey}
                src={mediaUrl(current.storageKey)}
                alt={current.altText?.trim() || alt}
                fill
                sizes="(min-width: 1024px) 896px, 92vw"
                className={cx("object-contain p-6 transition-transform duration-300 ease-standard motion-reduce:transition-none", zoomed ? "scale-175" : "scale-100")}
              />
            </button>
            {count > 1 ? (
              <>
                <div className="absolute start-3 top-1/2 -translate-y-1/2">
                  <IconButton icon={ChevronLeft} flipInRtl variant="outline" size="lg" label={t("previous")} onClick={() => step(-1)} className="rounded-full bg-surface/95 shadow-md" />
                </div>
                <div className="absolute end-3 top-1/2 -translate-y-1/2">
                  <IconButton icon={ChevronRight} flipInRtl variant="outline" size="lg" label={t("next")} onClick={() => step(1)} className="rounded-full bg-surface/95 shadow-md" />
                </div>
              </>
            ) : null}
          </div>
          {count > 1 ? (
            <ul role="list" className="no-scrollbar flex justify-center gap-2.5 overflow-x-auto border-t border-border bg-surface-2 px-4 py-3">
              {photos.map((photo, index) => (
                <li key={photo.storageKey} className="shrink-0">
                  <button
                    type="button"
                    aria-label={t("photo", { number: index + 1 })}
                    aria-pressed={index === selected}
                    onClick={() => {
                      setZoomed(false);
                      onSelect(index);
                    }}
                    className={cx(
                      "relative block size-16 overflow-hidden rounded-sm bg-photo transition-[transform,border-color,box-shadow] duration-250 ease-standard hover:scale-105",
                      index === selected ? "border-2 border-primary shadow-sm" : "border border-border opacity-75 hover:opacity-100"
                    )}
                  >
                    <Image src={mediaUrl(photo.thumbnailStorageKey)} alt="" fill sizes="64px" className="object-contain p-1.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </dialog>
  );
}
