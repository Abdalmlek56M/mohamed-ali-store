"use client";

import { ArrowRight, ImageOff, ShoppingCart, X } from "lucide-react";
import { ProductPhoto } from "@/components/ds/ProductPhoto";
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-fade-in relative grid max-h-[92dvh] w-full max-w-3xl gap-4 overflow-y-auto rounded-t-3xl bg-surface p-4 pb-6 shadow-lg sm:gap-6 sm:rounded-3xl sm:p-7 md:grid-cols-2">
        <button
          type="button"
          aria-label={t("close")}
          onClick={onClose}
          className="absolute end-3.5 top-3.5 z-10 inline-flex size-9 items-center justify-center rounded-full bg-surface/90 text-text-2 shadow-sm ring-1 ring-border/70 backdrop-blur-md transition-colors duration-200 ease-standard hover:bg-surface-2 hover:text-text"
        >
          <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>

        {/* Gallery side */}
        <div className="flex flex-col gap-2.5">
          <div className="relative flex h-52 w-full items-center justify-center overflow-hidden rounded-2xl bg-photo p-3 ring-1 ring-border/60 sm:h-72">
            {activePhoto ? (
              <span className="relative block size-full overflow-hidden rounded-xl">
                <ProductPhoto src={activePhoto.full} fallbackSrc={activePhoto.thumb} alt={card.name} fill sizes="(min-width: 768px) 360px, 92vw" className="object-contain p-1" />
              </span>
            ) : (
              <ImageOff className="size-12 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
            )}
          </div>
          {photos.length > 1 ? (
            <ul role="list" className="no-scrollbar flex justify-center gap-2 overflow-x-auto py-1 sm:justify-start">
              {photos.map((photo, index) => (
                <li key={photo.full} className="shrink-0">
                  <button
                    type="button"
                    aria-pressed={index === selectedPhoto}
                    onClick={() => setSelectedPhoto(index)}
                    className={cx(
                      "relative block size-13 overflow-hidden rounded-xl bg-photo transition-[border-color,box-shadow] duration-200 ease-standard sm:size-14",
                      index === selectedPhoto ? "border-2 border-primary ring-2 ring-primary/15" : "border border-border hover:border-border-strong"
                    )}
                  >
                    <ProductPhoto src={photo.thumb} alt="" fill sizes="56px" className="object-contain p-1" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {/* Details side */}
        <div className="flex min-w-0 flex-col gap-3.5">
          <div className="flex flex-col gap-2 border-b border-border/60 pb-3">
            <div className="flex flex-wrap items-center gap-2 pe-8">
              {card.brand ? <span className="text-overline uppercase tracking-wider text-link">{card.brand}</span> : null}
              {card.condition ? (
                <Badge tone={card.condition === "new" ? "brand" : "used"} appearance="soft">
                  {card.condition === "new" ? t("new") : t("used")}
                </Badge>
              ) : null}
              {card.stock ? <StockLine status={card.stock} count={card.stockCount} /> : null}
            </div>

            <h2 className="text-start font-display text-h3 font-bold leading-snug text-text">
              <bdi>{card.name}</bdi>
            </h2>

            <Price amount={card.price} previousAmount={card.previousPrice} size="xl" soldOut={soldOut} />
          </div>

          {description ? (
            <p className="line-clamp-3 text-start text-small leading-relaxed text-text-2">{description}</p>
          ) : card.spec ? (
            <p className="text-start text-small text-text-2">{card.spec}</p>
          ) : null}

          {specEntries.length > 0 ? (
            <dl className="grid grid-cols-2 gap-2">
              {specEntries.map(([key, value]) => {
                const formatted = formatQuickSpec(key, value, locale === "ar");
                return (
                  <div key={key} className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-surface-2/80 px-3 py-2 text-start ring-1 ring-border/50">
                    <dt className="truncate text-[11px] font-medium text-text-3">{formatted.label}</dt>
                    <dd dir="auto" className="truncate text-small font-bold text-text">{formatted.value}</dd>
                  </div>
                );
              })}
            </dl>
          ) : null}

          <div className="mt-auto flex flex-col gap-2.5 pt-2 sm:flex-row sm:flex-wrap sm:items-center">
            {onAddToCart && !soldOut ? (
              <div className="flex items-center gap-2.5 sm:flex-1">
                {maxQty > 1 ? <QuantityStepper size="sm" value={quantity} max={maxQty} onChange={setQuantity} /> : null}
                <Button
                  iconStart={ShoppingCart}
                  className="min-h-[44px] flex-1 rounded-xl"
                  onClick={() => {
                    onAddToCart(quantity);
                    onClose();
                  }}
                >
                  {t("addToCart")}
                </Button>
              </div>
            ) : null}
            <Button href={card.href} variant="outline" iconEnd={ArrowRight} flipIconEnd className="min-h-[44px] w-full rounded-xl sm:w-auto" onClick={onClose}>
              {t("fullDetails")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
