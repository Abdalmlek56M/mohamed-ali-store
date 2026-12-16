import { ArrowRight, Bell, Heart, ImageOff, ShoppingCart } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { Price } from "./Price";
import { StockLine, type StockStatus } from "./StockLine";
import { cx, ICON_STROKE } from "./variants";

export interface ProductCardData {
  id: string;
  name: string;
  href: string;
  /** Photo; without one the tile shows a neutral placeholder icon. */
  imageSrc?: string;
  brand?: string;
  /** One spec line: "8 GB GDDR6 · 128-bit". */
  spec?: string;
  price: number;
  previousPrice?: number;
  condition?: "new" | "used";
  /** Stock state; without it (an offer line, no stock known) the card shows no stock line. */
  stock?: StockStatus;
  /** Replaces the add button with a link button (a part sold only inside a build, an offer line). */
  cta?: { href: string; label: string };
  /** Units left, for the `low` stock line. */
  stockCount?: number;
}

export type ProductCardVariant = "grid" | "list" | "compact";

interface ProductCardProps {
  product: ProductCardData;
  variant?: ProductCardVariant;
  wishlisted?: boolean;
  onAddToCart?: (id: string) => void;
  onNotify?: (id: string) => void;
  onToggleWishlist?: (id: string) => void;
  /** `next/image` sizes for the photo; defaults suit a 2-to-6 column grid. */
  sizes?: string;
  className?: string;
}

const GRID_SIZES = "(min-width: 1536px) 16vw, (min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw";

function discountOf(price: number, previous?: number): number {
  return previous !== undefined && previous > price ? Math.round(((previous - price) / previous) * 100) : 0;
}

/** The store's main element: photo on a tile, badges, brand, name, spec, stock, price and the add button. */
export function ProductCard({ product, variant = "grid", wishlisted = false, onAddToCart, onNotify, onToggleWishlist, sizes, className }: ProductCardProps) {
  const t = useTranslations("ds");
  const soldOut = product.stock === "out";
  const discount = discountOf(product.price, product.previousPrice);
  const compact = variant === "compact";
  const list = variant === "list";

  const photo = (
    <Link
      href={product.href}
      tabIndex={-1}
      aria-hidden="true"
      className={cx("relative block shrink-0 overflow-hidden bg-photo", compact ? "size-16 rounded-sm" : list ? "w-32 self-stretch sm:w-48" : "aspect-square w-full")}
    >
      {product.imageSrc ? (
        <Image
          src={product.imageSrc}
          alt=""
          fill
          sizes={sizes ?? (compact ? "64px" : list ? "192px" : GRID_SIZES)}
          className={cx("object-contain p-3 transition-transform duration-500 ease-standard group-hover/card:scale-105", soldOut && "opacity-60")}
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-text-3">
          <ImageOff className={compact ? "size-6" : "size-10"} strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
      )}
    </Link>
  );

  const name = (
    <Link
      href={product.href}
      dir="auto"
      className={cx("mas-product-title line-clamp-2 font-medium text-text hover:text-link", compact ? "text-small" : "min-h-11 text-body")}
    >
      <bdi>{product.name}</bdi>
    </Link>
  );

  if (compact) {
    return (
      <article
        data-mas-product-id={product.id}
        data-mas-price={product.price}
        data-mas-stock={product.stock ?? "in"}
        className={cx("mas-product-card group/card flex items-center gap-3 rounded-md border border-border bg-surface p-2 transition-[border-color,box-shadow] duration-200 ease-standard hover:border-border-strong hover:shadow-md", className)}
      >
        {photo}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {name}
          <span className="mas-price-final">
            <Price amount={product.price} size="sm" soldOut={soldOut} />
          </span>
        </div>
      </article>
    );
  }

  const action = product.cta ? (
    <Button href={product.cta.href} variant="outline" fullWidth iconEnd={ArrowRight} flipIconEnd>
      {product.cta.label}
    </Button>
  ) : soldOut ? (
    <Button variant="outline" fullWidth iconStart={Bell} onClick={onNotify ? () => onNotify(product.id) : undefined}>
      {t("notifyMe")}
    </Button>
  ) : (
    <Button fullWidth iconStart={ShoppingCart} onClick={onAddToCart ? () => onAddToCart(product.id) : undefined}>
      <span className="sm:hidden">{t("addShort")}</span>
      <span className="hidden sm:inline">{t("addToCart")}</span>
    </Button>
  );

  return (
    <article
      data-mas-product-id={product.id}
      data-mas-price={product.price}
      {...(product.previousPrice !== undefined ? { "data-mas-previous-price": product.previousPrice } : {})}
      data-mas-stock={product.stock ?? "in"}
      {...(product.condition ? { "data-mas-condition": product.condition } : {})}
      className={cx(
        "mas-product-card group/card relative flex rounded-md border border-border/70 bg-surface shadow-xs transition-[transform,border-color,box-shadow] duration-300 ease-standard hover:-translate-y-1 hover:border-primary/40 hover:shadow-md",
        list ? "flex-row overflow-hidden" : "flex-col overflow-hidden",
        className
      )}
    >
      {photo}
      <div className="absolute start-2 top-2 flex flex-wrap gap-1">
        {product.condition ? (
          <Badge tone={product.condition === "new" ? "brand" : "neutral"} appearance="solid" className="shadow-xs">
            {product.condition === "new" ? t("new") : t("used")}
          </Badge>
        ) : null}
        {discount > 0 && !soldOut ? (
          <Badge tone="sale" appearance="solid" className="shadow-xs">
            <bdi className="font-price">-{discount}%</bdi>
          </Badge>
        ) : null}
      </div>
      {onToggleWishlist ? (
        <div className="absolute end-2 top-2">
          <IconButton
            icon={Heart}
            size="sm"
            variant="outline"
            label={wishlisted ? t("removeFromWishlist") : t("addToWishlist")}
            aria-pressed={wishlisted}
            onClick={() => onToggleWishlist(product.id)}
            className={cx("transition-transform duration-150 active:scale-90", wishlisted && "border-sale/40 bg-sale-soft !text-sale [&_svg]:fill-current")}
          />
        </div>
      ) : null}
      <div className={cx("flex min-w-0 flex-1 flex-col gap-2 p-3", list && "sm:flex-row sm:items-center sm:gap-6")}>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {product.brand ? (
            <span dir="auto" className="text-overline uppercase text-text-3">
              {product.brand}
            </span>
          ) : null}
          {name}
          {product.spec ? (
            <p dir="auto" className="truncate text-small text-text-3">
              {product.spec}
            </p>
          ) : null}
          {product.stock ? <span className="mas-availability"><StockLine status={product.stock} count={product.stockCount} /></span> : null}
        </div>
        <div className={cx("flex flex-col gap-3", list && "sm:w-56 sm:shrink-0")}>
          <span className="mas-price-final" data-mas-final-price={product.price}>
            <Price amount={product.price} previousAmount={product.previousPrice} soldOut={soldOut} />
          </span>
          {action}
        </div>
      </div>
    </article>
  );
}
