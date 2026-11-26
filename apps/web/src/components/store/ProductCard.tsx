"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConditionBadge } from "@/components/ui/ConditionBadge";
import { CartIcon, ImagePlaceholderIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { FavouriteButton } from "@/features/favourites/FavouriteButton";
import { Link } from "@/i18n/navigation";
import { mediaUrl } from "@/lib/media";
import { discountPercent } from "./product-card-rules";

export interface ProductCardProps {
  href: string;
  /** Favourite key (the item code); never shown to customers. */
  code: string;
  name: string;
  brand?: string | null;
  /** One short line of main specs ("8 GB GDDR6 · 128-bit"). */
  specLine?: string | null;
  /** Items carry a condition; ready builds do not. */
  condition?: "New" | "Used" | null;
  price: number;
  previousPrice?: number | null;
  soldOut?: boolean;
  imageSrc?: string | null;
  thumbnailStorageKey?: string | null;
  onAdd?: () => void;
  className?: string;
}

/**
 * The store's main element (`brief.md §4`), used in grids and carousels: photo tile with hover zoom, condition and discount tags,
 * wishlist heart, 2-line name, spec line, price with the old price struck, add to cart. Sold out: greyed, with "بلّغني".
 */
export function ProductCard({
  href,
  code,
  name,
  brand = null,
  specLine = null,
  condition = null,
  price,
  previousPrice = null,
  soldOut = false,
  imageSrc = null,
  thumbnailStorageKey = null,
  onAdd,
  className = ""
}: ProductCardProps) {
  const t = useTranslations("store.productCard");
  const src = imageSrc ?? (thumbnailStorageKey ? mediaUrl(thumbnailStorageKey) : null);
  const percent = soldOut ? null : discountPercent(price, previousPrice);

  return (
    <article className={`product-card group relative flex h-full min-w-0 flex-col overflow-hidden rounded-md border border-line bg-panel ${className}`}>
      <div className={`photo-frame relative aspect-square w-full shrink-0 overflow-hidden ${soldOut ? "sold-out-photo" : ""}`}>
        <Link href={href} aria-label={name} tabIndex={-1} className="absolute inset-0 flex items-center justify-center text-muted">
          {src ? (
            <Image
              src={src}
              alt=""
              fill
              sizes="(min-width: 1536px) 16vw, (min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
              className="product-card-photo object-contain p-3"
            />
          ) : (
            <ImagePlaceholderIcon size={72} />
          )}
        </Link>
        <div className="pointer-events-none absolute start-2 top-2 flex flex-col items-start gap-1">
          {condition ? <ConditionBadge condition={condition} /> : null}
          {percent !== null ? <span className="tag-cut-blue price-num" dir="ltr">{`-${percent}%`}</span> : null}
        </div>
        <FavouriteButton code={code} modelName={name} className="!absolute end-2 top-2 !size-9" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
        {brand ? <span dir="ltr" className="price-num truncate text-start text-[11px] font-black uppercase tracking-wider text-blue-text">{brand}</span> : null}
        <h3 className="m-0 line-clamp-2 min-h-[2.6em] text-sm font-extrabold leading-[1.3] text-fg [overflow-wrap:anywhere] [unicode-bidi:isolate]">
          <Link href={href} className="no-underline transition-colors duration-150 hover:text-blue-text">
            {name}
          </Link>
        </h3>
        {specLine ? <p dir="ltr" className="price-num m-0 truncate text-start text-xs font-medium text-muted">{specLine}</p> : null}

        <div className="mt-auto flex min-w-0 flex-col gap-2.5 pt-1.5">
          <Price amount={price} previousAmount={previousPrice} size="lg" tone={percent !== null ? "deal" : "default"} soldOut={soldOut} />
          {soldOut ? (
            <ButtonLink href={`${href}#notify`} variant="secondary" size="sm" className="w-full">
              {t("notify")}
            </ButtonLink>
          ) : onAdd ? (
            <Button variant="primary" size="sm" icon={CartIcon} className="w-full" onClick={onAdd}>
              {t("add")}
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
