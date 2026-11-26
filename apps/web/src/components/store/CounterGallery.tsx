"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { IconButton } from "@/components/ui/Button";
import { ArrowBackIcon, ArrowEndIcon, CloseIcon } from "@/components/ui/icons";

export interface GalleryImage {
  src: string;
  alt: string;
}

export interface CounterGalleryProps {
  images: readonly GalleryImage[];
  className?: string;
}

/**
 * Counter product gallery (`brief.md §4.1`):
 * - Desktop (`>= md`): vertical thumbnail strip at the `start` side, large framed photo beside it.
 * - Phone (`< md`): touch horizontal swipe with a `"3 / 7"` tabular Montserrat counter; tap opens full-screen viewer.
 */
export function CounterGallery({ images, className = "" }: CounterGalleryProps) {
  const t = useTranslations("product.gallery");
  const tc = useTranslations("common");
  const [active, setActive] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState("50% 50%");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (viewerOpen && !dialog.open) dialog.showModal();
    if (!viewerOpen && dialog.open) dialog.close();
    document.body.style.overflow = viewerOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [viewerOpen]);

  if (images.length === 0) return null;
  const safeIndex = Math.min(active, images.length - 1);
  const current = images[safeIndex]!;

  function go(next: number) {
    const wrapped = (next + images.length) % images.length;
    setActive(wrapped);
    const track = stripRef.current;
    if (track) {
      const child = track.children[wrapped] as HTMLElement | undefined;
      child?.scrollIntoView({ behavior: "instant", block: "nearest", inline: "center" });
    }
  }

  return (
    <div className={`min-w-0 ${className}`}>
      {/* Desktop: vertical thumbnail strip at start + large photo beside it */}
      <div className="hidden items-start gap-3 md:flex">
        {images.length > 1 ? (
          <div className="flex max-h-[420px] w-[68px] shrink-0 flex-col gap-2 overflow-y-auto [scrollbar-width:none]">
            {images.map((img, idx) => {
              const selected = idx === safeIndex;
              return (
                <button
                  key={`${img.src}-${idx}`}
                  type="button"
                  aria-label={t("photo", { number: idx + 1 })}
                  aria-current={selected ? "true" : undefined}
                  onClick={() => setActive(idx)}
                  className={`photo-frame relative aspect-square w-full overflow-hidden rounded-sm border-2 p-1 transition-colors duration-150 ${
                    selected ? "border-blue" : "border-line hover:border-line-strong"
                  }`}
                >
                  <Image
                    src={img.src}
                    alt=""
                    fill
                    sizes="68px"
                    unoptimized={img.src.startsWith("data:")}
                    className="object-contain p-1"
                  />
                </button>
              );
            })}
          </div>
        ) : null}

        <button
          type="button"
          aria-label={t("open")}
          onClick={() => setViewerOpen(true)}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setZoomOrigin(`${((event.clientX - box.left) / box.width) * 100}% ${((event.clientY - box.top) / box.height) * 100}%`);
          }}
          className="group photo-frame relative aspect-[4/3] min-w-0 flex-1 cursor-zoom-in overflow-hidden rounded-md border border-line"
        >
          <Image
            src={current.src}
            alt={current.alt}
            fill
            sizes="(min-width: 1024px) 620px, 70vw"
            unoptimized={current.src.startsWith("data:")}
            style={{ transformOrigin: zoomOrigin }}
            className="gallery-photo-in object-contain p-3 transition-transform duration-200 motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.8]"
          />
          {images.length > 1 ? (
            <span
              dir="ltr"
              className="price-num absolute bottom-3 end-3 rounded-sm border border-line-strong bg-canvas/90 px-2.5 py-1 text-xs font-extrabold text-fg"
            >
              {safeIndex + 1} / {images.length}
            </span>
          ) : null}
        </button>
      </div>

      {/* Phone: horizontal swipe + "3 / 7" counter; tap opens full-screen viewer */}
      <div className="relative md:hidden">
        <div
          ref={stripRef}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.clientWidth <= 0) return;
            const idx = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
            if (idx >= 0 && idx < images.length && idx !== safeIndex) setActive(idx);
          }}
          className="flex snap-x snap-mandatory overflow-x-auto rounded-md border border-line bg-panel [scrollbar-width:none]"
        >
          {images.map((img, idx) => (
            <div key={`${img.src}-${idx}`} className="photo-frame relative aspect-[4/3] w-full min-w-full shrink-0 snap-center overflow-hidden">
              <Image
                src={img.src}
                alt={img.alt}
                fill
                sizes="100vw"
                loading={idx === 0 ? "eager" : "lazy"}
                fetchPriority={idx === 0 ? "high" : "auto"}
                unoptimized={img.src.startsWith("data:")}
                className="object-contain p-3"
              />
              <button
                type="button"
                aria-label={t("open")}
                onClick={() => {
                  setActive(idx);
                  setViewerOpen(true);
                }}
                className="absolute inset-0 h-full w-full"
              />
            </div>
          ))}
        </div>
        <span
          dir="ltr"
          className="price-num pointer-events-none absolute bottom-3 end-3 rounded-sm border border-line-strong bg-canvas/90 px-2.5 py-1 text-xs font-extrabold text-fg"
        >
          {safeIndex + 1} / {images.length}
        </span>
      </div>

      {/* Full-screen viewer */}
      <dialog
        ref={dialogRef}
        aria-label={t("viewer")}
        onClose={() => setViewerOpen(false)}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-canvas p-0 text-fg"
      >
        {viewerOpen ? (
          <div className="flex h-full flex-col">
            <div className="flex shrink-0 items-center justify-between border-b border-line bg-panel px-4 py-3">
              <span dir="ltr" className="price-num text-sm font-extrabold text-fg">
                {safeIndex + 1} / {images.length}
              </span>
              <IconButton icon={CloseIcon} label={tc("close")} variant="secondary" onClick={() => setViewerOpen(false)} />
            </div>
            <div className="relative flex min-h-0 flex-1 items-center justify-center p-4">
              <Image
                src={current.src}
                alt={current.alt}
                fill
                sizes="100vw"
                unoptimized={current.src.startsWith("data:")}
                className="object-contain p-6"
              />
              {images.length > 1 ? (
                <>
                  <div className="absolute start-4 top-1/2 -translate-y-1/2">
                    <IconButton icon={ArrowBackIcon} label={t("previous")} variant="secondary" onClick={() => go(safeIndex - 1)} />
                  </div>
                  <div className="absolute end-4 top-1/2 -translate-y-1/2">
                    <IconButton icon={ArrowEndIcon} label={t("next")} variant="secondary" onClick={() => go(safeIndex + 1)} />
                  </div>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
