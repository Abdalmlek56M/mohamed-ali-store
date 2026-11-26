"use client";

import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type TouchEvent } from "react";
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

  return (
    <dialog
      {...dialogProps}
      aria-label={t("viewer")}
      className="m-0 h-full max-h-none w-full max-w-none bg-surface p-0 text-text backdrop:bg-scrim open:flex open:animate-fade-in open:flex-col"
    >
      {current ? (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-border p-3">
            <span dir="ltr" className="font-price text-body tabular-nums text-text-2">
              {selected + 1} / {count}
            </span>
            <div className="flex items-center gap-2">
              <IconButton icon={zoomed ? ZoomOut : ZoomIn} variant="outline" label={zoomed ? t("zoomOut") : t("zoomIn")} aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)} />
              <IconButton icon={X} variant="outline" label={t("close")} onClick={leave} />
            </div>
          </div>
          <div className="relative min-h-0 flex-1 bg-photo" onTouchStart={swipeStart} onTouchEnd={swipeEnd}>
            <button
              type="button"
              aria-label={zoomed ? t("zoomOut") : t("zoomIn")}
              onClick={() => setZoomed(!zoomed)}
              className={cx("absolute inset-0 overflow-hidden", zoomed ? "cursor-zoom-out" : "cursor-zoom-in")}
            >
              <Image
                key={current.storageKey}
                src={mediaUrl(current.storageKey)}
                alt={alt}
                fill
                sizes="100vw"
                className={cx("object-contain p-4 transition-transform duration-200 ease-standard motion-reduce:transition-none", zoomed ? "scale-200" : "scale-100")}
              />
            </button>
            {count > 1 ? (
              <>
                <div className="absolute start-3 top-1/2 -translate-y-1/2">
                  <IconButton icon={ChevronLeft} flipInRtl variant="outline" size="lg" label={t("previous")} onClick={() => step(-1)} className="shadow-md" />
                </div>
                <div className="absolute end-3 top-1/2 -translate-y-1/2">
                  <IconButton icon={ChevronRight} flipInRtl variant="outline" size="lg" label={t("next")} onClick={() => step(1)} className="shadow-md" />
                </div>
              </>
            ) : null}
          </div>
          {count > 1 ? (
            <ul role="list" className="no-scrollbar flex justify-center gap-2 overflow-x-auto border-t border-border p-3">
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
                    className={cx("relative block size-14 overflow-hidden rounded-sm bg-photo", index === selected ? "border-2 border-primary" : "border border-border")}
                  >
                    <Image src={mediaUrl(photo.thumbnailStorageKey)} alt="" fill sizes="56px" className="object-contain p-1" />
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
