"use client";

import { Check, Heart, ImageOff, ShoppingCart } from "lucide-react";
import Image from "next/image";
import { useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { Price } from "@/components/ds/Price";
import { StockLine } from "@/components/ds/StockLine";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { useCart } from "@/features/cart/cart-context";
import { favouriteStore } from "@/features/favourites/favourite-store";
import { productStock } from "@/features/product/product-rules";
import { Link } from "@/i18n/navigation";
import { mediaUrl } from "@/lib/media";
import { parseUsage } from "@/lib/usage";
import { buildCartLine, buildEffectivePrice, buildTitle } from "./build-view";
import { buildCondition, KEY_PARTS_SHOWN } from "./builds-list-rules";

/** `next/image` sizes of a card photo: 1 / 2 / 3 / 4 columns. */
const PHOTO_SIZES = "(min-width: 1536px) 22vw, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 100vw";

interface BuildCardProps {
  build: Schemas["AssemblyPublicView"];
  /** The cart line's warranty label shows only while the shop shows warranty to customers. */
  warrantyVisible: boolean;
  /** `next/image` sizes of the photo; defaults suit the builds grid. */
  sizes?: string;
  className?: string;
}

/** A ready build: photo on the white tile, use and name, the main parts, the price, then View Build and Add to Cart. */
export function BuildCard({ build, warrantyVisible, sizes = PHOTO_SIZES, className }: BuildCardProps) {
  const t = useTranslations("builds.card");
  const td = useTranslations("ds");
  const tu = useTranslations("usage");
  const locale = useLocale();
  const { add } = useCart();
  const saved = useSyncExternalStore(favouriteStore.subscribe, favouriteStore.getSnapshot, favouriteStore.getServerSnapshot).includes(build.code);
  const title = buildTitle(build, locale);
  const href = `/builds/${build.code}`;
  const usage = parseUsage(build.usage);
  const condition = buildCondition(build.units);
  const stock = productStock(build.copies, condition);
  const soldOut = build.copies <= 0;
  const effectivePrice = buildEffectivePrice(build);
  const hasOffer = effectivePrice < build.salePrice;
  const photo = build.photos[0];
  const parts = build.units.slice(0, KEY_PARTS_SHOWN);

  return (
    <article
      className={cx(
        "group/card relative flex flex-col overflow-hidden rounded-md border border-border bg-surface transition-[border-color,box-shadow] duration-200 ease-standard hover:border-border-strong hover:shadow-md",
        className
      )}
    >
      <Link href={href} tabIndex={-1} aria-hidden="true" className="relative block aspect-4/3 w-full shrink-0 overflow-hidden bg-photo">
        {photo ? (
          <Image
            src={mediaUrl(photo.thumbnailStorageKey)}
            alt=""
            fill
            sizes={sizes}
            className={cx("object-cover transition-transform duration-200 ease-standard group-hover/card:scale-104 motion-reduce:transition-none", soldOut && "opacity-60")}
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-text-3">
            <ImageOff className="size-10" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
      </Link>
      <div className="absolute start-2 top-2 flex flex-wrap gap-1">
        <Badge tone={condition === "New" ? "brand" : "used"}>{condition === "New" ? td("new") : td("used")}</Badge>
      </div>
      <div className="absolute end-2 top-2">
        <IconButton
          icon={Heart}
          size="sm"
          variant="outline"
          label={saved ? td("removeFromWishlist") : td("addToWishlist")}
          aria-pressed={saved}
          onClick={() => {
            const nextSaved = !saved;
            void favouriteStore.toggle(build.code).then(
              () => window.dispatchEvent(new CustomEvent("mas:wishlist-toast", { detail: { added: nextSaved, name: title } })),
              () => undefined
            );
          }}
          className={cx("rounded-full bg-surface/90 shadow-xs backdrop-blur-md transition-transform duration-150 active:scale-90", saved && "border-link/35 bg-primary-soft !text-link [&_svg]:fill-current")}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          {usage ? <span className="text-overline uppercase text-text-3">{tu(usage)}</span> : null}
          <h3 dir="auto" className="line-clamp-2 min-h-12 font-display text-h3 text-text">
            <Link href={href} className="hover:text-link">
              <bdi>{title}</bdi>
            </Link>
          </h3>
          <span className="text-caption font-semibold text-text-3">{td("bundleParts", { count: build.units.length })}</span>
        </div>
        <ul className="flex flex-col gap-1.5">
          {parts.map((unit) => (
            <li key={unit.stockItemCode} className="flex items-start gap-2 text-small text-text-2">
              <Check className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span dir="auto" className="min-w-0 truncate">
                <bdi>{unit.name}</bdi>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-auto flex flex-col gap-3 border-t border-border pt-3">
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
            <Price amount={effectivePrice} previousAmount={hasOffer ? build.salePrice : undefined} showSaving={hasOffer} soldOut={soldOut} />
            <StockLine status={stock.status} count={stock.count} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button href={href} variant="outline" fullWidth>
              {t("view")}
            </Button>
            <Button iconStart={ShoppingCart} fullWidth disabled={soldOut} onClick={() => add(buildCartLine(build, locale, warrantyVisible))}>
              <span className="sm:hidden">{td("addShort")}</span>
              <span className="hidden sm:inline">{td("addToCart")}</span>
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}
