"use client";

import { ArrowRight, ImageOff, ShoppingCart, X } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { unwrap, type Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Price } from "@/components/ds/Price";
import { QuantityStepper } from "@/components/ds/QuantityStepper";
import { StockLine } from "@/components/ds/StockLine";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { productDescription } from "@/features/product/description";
import { mediaUrl } from "@/lib/media";
import type { ItemCardModel } from "./item-card-rules";

interface ProductQuickViewModalProps {
  open: boolean;
  model: ItemCardModel;
  onClose: () => void;
  onAddToCart?: (quantity: number) => void;
}

const SPEC_LABELS: Record<string, { ar: string; en: string; unit?: string }> = {
  socket: { ar: "السوكت", en: "Socket" },
  cores: { ar: "عدد الأنوية", en: "Cores" },
  threads: { ar: "المسارات", en: "Threads" },
  power_w: { ar: "استهلاك الطاقة", en: "Power", unit: "W" },
  tdp: { ar: "استهلاك الطاقة", en: "TDP", unit: "W" },
  tdp_w: { ar: "استهلاك الطاقة", en: "Power", unit: "W" },
  wattage: { ar: "القدرة", en: "Wattage", unit: "W" },
  cache: { ar: "الذاكرة المؤقتة", en: "Cache", unit: "MB" },
  cache_mb: { ar: "الذاكرة المؤقتة", en: "Cache", unit: "MB" },
  base_clock: { ar: "التردد الأساسي", en: "Base Clock", unit: "GHz" },
  base_clock_ghz: { ar: "التردد الأساسي", en: "Base Clock", unit: "GHz" },
  boost_clock: { ar: "أقصى تردد", en: "Boost Clock", unit: "GHz" },
  boost_clock_ghz: { ar: "أقصى تردد", en: "Boost Clock", unit: "GHz" },
  memory_type: { ar: "نوع الذاكرة", en: "Memory Type" },
  chipset: { ar: "الشريحة", en: "Chipset" },
  form_factor: { ar: "المقاس", en: "Form Factor" },
  vram_gb: { ar: "ذاكرة الكارت", en: "VRAM", unit: "GB" },
  capacity_gb: { ar: "السعة", en: "Capacity", unit: "GB" },
  speed_mhz: { ar: "السرعة", en: "Speed", unit: "MHz" },
  interface: { ar: "الواجهة", en: "Interface" },
  refresh_rate: { ar: "معدل التحديث", en: "Refresh Rate", unit: "Hz" },
  panel_type: { ar: "نوع الشاشة", en: "Panel" },
  size_inch: { ar: "المقاس", en: "Size", unit: "\"" }
};

function formatQuickSpec(key: string, raw: unknown, isAr: boolean): { label: string; value: string } {
  const meta = SPEC_LABELS[key.toLowerCase()];
  const label = meta ? (isAr ? meta.ar : meta.en) : key.replace(/_/g, " ");
  const text = String(raw ?? "").trim();
  const value = meta?.unit && /^\d+(?:\.\d+)?$/.test(text) ? `${text} ${meta.unit}` : text;
  return { label, value };
}

/** Luxury floating Quick View modal: interactive gallery thumbnails, localized specs, quantity stepper, Add to Cart & Full Details. */
export function ProductQuickViewModal({ open, model, onClose, onAddToCart }: ProductQuickViewModalProps) {
  const t = useTranslations("ds");
  const locale = useLocale();
  const [detail, setDetail] = useState<Schemas["StoreItemDetail"] | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState(0);
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    void required(unwrap(browserApi().GET("/api/v1/store/items/{key}", { params: { path: { key: model.code } } })))
      .then((data) => {
        if (active && data) setDetail(data);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, model.code, onClose]);

  if (!open) return null;

  const { card } = model;
  const photos = detail?.photos?.length
    ? detail.photos
        .filter((p) => Boolean(p.storageKey))
        .map((p) => ({ full: mediaUrl(p.storageKey), thumb: mediaUrl(p.thumbnailStorageKey || p.storageKey) }))
    : card.imageSrc
      ? [{ full: card.imageSrc, thumb: card.imageSrc }]
      : [];
  const activePhoto = photos[selectedPhoto] ?? photos[0];
  const soldOut = card.stock === "out";
  const maxQty = card.condition === "used" ? 1 : Math.max(1, detail?.available ?? 10);
  const description = detail ? productDescription(detail, locale) : null;
  const specEntries = detail?.specs ? Object.entries(detail.specs).slice(0, 4) : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={card.name}
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative grid max-h-[90dvh] w-full max-w-3xl gap-6 overflow-y-auto rounded-lg bg-surface p-5 shadow-lg sm:p-7 md:grid-cols-2">
        <button
          type="button"
          aria-label={t("close")}
          onClick={onClose}
          className="absolute end-3.5 top-3.5 z-10 inline-flex size-9 items-center justify-center rounded-full bg-surface-2 text-text-2 transition-colors duration-200 ease-standard hover:bg-surface-3 hover:text-text"
        >
          <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>

        {/* Gallery side */}
        <div className="flex flex-col gap-3">
          <div className="relative flex h-64 w-full items-center justify-center overflow-hidden rounded-md bg-photo sm:h-72">
            {activePhoto ? (
              <Image src={activePhoto.full} alt={card.name} fill sizes="(min-width: 768px) 360px, 90vw" className="object-contain p-4" />
            ) : (
              <ImageOff className="size-12 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
            )}
          </div>
          {photos.length > 1 ? (
            <ul role="list" className="no-scrollbar flex gap-2 overflow-x-auto py-1">
              {photos.map((photo, index) => (
                <li key={photo.full} className="shrink-0">
                  <button
                    type="button"
                    aria-pressed={index === selectedPhoto}
                    onClick={() => setSelectedPhoto(index)}
                    className={cx(
                      "relative block size-14 overflow-hidden rounded-sm bg-photo transition-[border-color,box-shadow] duration-200 ease-standard",
                      index === selectedPhoto ? "border-2 border-primary ring-2 ring-primary/15" : "border border-border hover:border-border-strong"
                    )}
                  >
                    <Image src={photo.thumb} alt="" fill sizes="56px" className="object-contain p-1" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {/* Details side */}
        <div className="flex min-w-0 flex-col gap-3.5 pt-1">
          <div className="flex flex-wrap items-center gap-2 pe-8">
            {card.brand ? <span className="text-overline uppercase text-link">{card.brand}</span> : null}
            {card.condition ? (
              <Badge tone={card.condition === "new" ? "brand" : "neutral"} appearance="soft">
                {card.condition === "new" ? t("new") : t("used")}
              </Badge>
            ) : null}
          </div>

          <h2 className="text-start font-display text-h3 font-bold text-text">
            <bdi>{card.name}</bdi>
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <Price amount={card.price} previousAmount={card.previousPrice} size="xl" soldOut={soldOut} />
            {card.stock ? <StockLine status={card.stock} count={card.stockCount} /> : null}
          </div>

          {description ? (
            <p className="line-clamp-3 text-small text-text-2">{description}</p>
          ) : card.spec ? (
            <p className="text-small text-text-2">{card.spec}</p>
          ) : null}

          {specEntries.length > 0 ? (
            <dl className="grid grid-cols-2 gap-2.5 rounded-md bg-surface-2/70 p-3.5">
              {specEntries.map(([key, value]) => {
                const formatted = formatQuickSpec(key, value, locale === "ar");
                return (
                  <div key={key} className="min-w-0">
                    <dt className="truncate text-caption text-text-3">{formatted.label}</dt>
                    <dd dir="auto" className="truncate text-small font-semibold text-text">{formatted.value}</dd>
                  </div>
                );
              })}
            </dl>
          ) : null}

          <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-2">
            {onAddToCart && !soldOut ? (
              <>
                {maxQty > 1 ? <QuantityStepper size="sm" value={quantity} max={maxQty} onChange={setQuantity} /> : null}
                <Button
                  iconStart={ShoppingCart}
                  className="flex-1 rounded-full"
                  onClick={() => {
                    onAddToCart(quantity);
                    onClose();
                  }}
                >
                  {t("addToCart")}
                </Button>
              </>
            ) : null}
            <Button href={card.href} variant="outline" iconEnd={ArrowRight} flipIconEnd className="rounded-full" onClick={onClose}>
              {t("fullDetails")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
