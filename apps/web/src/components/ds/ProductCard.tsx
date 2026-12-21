import { ArrowRight, BellRing, Eye, Heart, ImageOff, ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { comparisonAttributes, type ComparisonData } from "@/features/product/comparison-rules";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { ProductPhoto } from "./ProductPhoto";
import { Price } from "./Price";
import { StockLine, type StockStatus } from "./StockLine";
import { cx, ICON_STROKE } from "./variants";

export interface ProductCardData {
  id: string;
  comparison?: ComparisonData;
  name: string;
  href: string;
  /** Photo; without one the tile shows a neutral placeholder icon. */
  imageSrc?: string;
  brand?: string;
  /** One spec line: "8 GB GDDR6 · 128-bit". */
  spec?: string;
  priceLabel?: string;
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
  onQuickView?: (id: string) => void;
  eager?: boolean;
  /** Kept for API compatibility. */
  sizes?: string;
  className?: string;
}

function discountOf(price: number, previous?: number): number {
  return previous !== undefined && previous > price ? Math.round(((previous - price) / previous) * 100) : 0;
}

/**
 * Mohamed Ali signature product card:
 * - Stationary hit-box (zero bottom-edge hover jitter) with crisp shadow & subtle brand ring on hover.
 * - True rounded image clipping (`max-h-full max-w-full w-auto h-auto rounded-xl`) so even real camera photos have soft rounded corners.
 * - Clear rose Sold Out badge + circular Cart/Notify icon actions that never collide with price.
 */
export function ProductCard({ product, variant = "grid", eager = false, wishlisted = false, onAddToCart, onNotify, onToggleWishlist, onQuickView, className }: ProductCardProps) {
  const t = useTranslations("ds");
  const soldOut = product.stock === "out";
  const discount = discountOf(product.price, product.previousPrice);
  const compact = variant === "compact";
  const list = variant === "list";
  const attributes = {
    "data-mas-product-id": product.id,
    "data-mas-price": product.price,
    "data-mas-previous-price": product.previousPrice,
    "data-mas-stock": product.stock ?? "in",
    "data-mas-condition": product.condition,
    ...(product.comparison ? comparisonAttributes(product.comparison) : {})
  };
  const specTags = product.spec
    ? product.spec
        .split("·")
        .map((part) => part.trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];

  // The same destination is linked twice per card. Load product routes on navigation, not on scroll.
  const photo = (
    <Link
      href={product.href}
      prefetch={false}
      tabIndex={-1}
      aria-hidden="true"
      className={cx(
        "relative flex shrink-0 items-center justify-center overflow-hidden bg-photo",
        compact
          ? "size-16 rounded-xl p-1.5 ring-1 ring-border/50"
          : list
            ? "h-36 w-36 self-center rounded-2xl p-2.5 ring-1 ring-border/60 shadow-2xs sm:h-40 sm:w-44"
            : "aspect-[4/3] w-full px-3 pb-3 pt-1 sm:px-4 sm:pb-4"
      )}
    >
      {product.imageSrc ? (
        <ProductPhoto
          src={product.imageSrc}
          alt=""
          loading={eager ? "eager" : "lazy"}
          className={cx(
            "product-image max-h-full max-w-full h-auto w-auto rounded-xl object-contain motion-safe:transition-transform duration-300 ease-standard motion-safe:group-hover/card:scale-[1.03]",
            soldOut && "opacity-75 saturate-[0.6]"
          )}
        />
      ) : (
        <span className="flex items-center justify-center text-text-3">
          <ImageOff className={compact ? "size-6" : "size-10"} strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
      )}
    </Link>
  );

  const name = (
    <Link
      href={product.href}
      prefetch={false}
      title={product.name}
      className={cx(
        "mas-product-title product-title product-link line-clamp-2 font-bold leading-snug text-text transition-colors duration-200 ease-standard group-hover/card:text-link motion-reduce:transition-none [overflow-wrap:anywhere]",
        compact ? "text-small" : list ? "text-h4" : "min-h-11 text-body"
      )}
    >
      <bdi>{product.name}</bdi>
    </Link>
  );

  const tier = product.priceLabel ? (
    <span dir="auto" className="block max-w-full truncate text-caption font-medium text-text-2" title={product.priceLabel}>{product.priceLabel}</span>
  ) : null;

  if (compact) {
    return (
      <article
        {...attributes}
        className={cx(
          "mas-product-card product-card group/card flex items-center gap-3 rounded-2xl border-0 bg-surface p-2.5 shadow-xs ring-1 ring-transparent transition-[box-shadow,border-color] duration-300 ease-standard hover:shadow-md hover:ring-link/20",
          className
        )}
      >
        {photo}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {name}
          {tier}
          <span className="mas-price-final" data-mas-final-price={product.price}>
            <Price productAmount amount={product.price} size="sm" soldOut={soldOut} />
          </span>
        </div>
      </article>
    );
  }

  const quickAction = product.cta ? (
    <Button href={product.cta.href} variant="outline" size="sm" iconEnd={ArrowRight} flipIconEnd className="rounded-full">
      {product.cta.label}
    </Button>
  ) : soldOut ? (
    <button
      type="button"
      title={t("notifyMe")}
      aria-label={t("notifyMe")}
      onClick={onNotify ? () => onNotify(product.id) : undefined}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning ring-1 ring-warning/25 transition-[background-color,color,transform,box-shadow] duration-200 ease-standard hover:bg-warning hover:text-on-status hover:shadow-sm active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <BellRing className="size-[18px]" strokeWidth={ICON_STROKE} aria-hidden="true" />
    </button>
  ) : (
    <button
      type="button"
      title={t("addToCart")}
      aria-label={t("addToCart")}
      onClick={onAddToCart ? () => onAddToCart(product.id) : undefined}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-link ring-1 ring-link/15 transition-[background-color,color,transform,box-shadow] duration-200 ease-standard hover:bg-primary hover:text-on-primary hover:shadow-md active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ShoppingBag className="size-[18px]" strokeWidth={ICON_STROKE} aria-hidden="true" />
    </button>
  );

  const utilityButtons = onToggleWishlist || onQuickView ? (
    <div className="ms-auto flex shrink-0 items-center gap-1 [&>button]:size-10 [&>button]:focus-visible:outline-2 [&>button]:focus-visible:outline-focus motion-reduce:[&>button]:transition-none motion-reduce:[&>button]:active:scale-100">
      {onToggleWishlist ? (
        <button
          type="button"
          title={wishlisted ? t("removeFromWishlist") : t("addToWishlist")}
          aria-label={wishlisted ? t("removeFromWishlist") : t("addToWishlist")}
          aria-pressed={wishlisted}
          onClick={() => onToggleWishlist(product.id)}
          className={cx(
            "inline-flex size-9 items-center justify-center rounded-full border-0 text-text-2 transition-[background-color,color,transform,box-shadow] duration-200 ease-standard hover:bg-primary-soft hover:text-link active:scale-90",
            list ? "bg-surface-2" : "bg-surface/90 shadow-sm ring-1 ring-border/50 backdrop-blur-md",
            wishlisted && "bg-primary-soft text-link ring-link/30 hover:bg-primary-soft hover:text-link [&_svg]:fill-current"
          )}
        >
          <Heart className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
      ) : null}
      {onQuickView ? (
        <button
          type="button"
          title={t("quickView")}
          aria-label={t("quickView")}
          onClick={() => onQuickView(product.id)}
          className={cx(
            "inline-flex size-9 items-center justify-center rounded-full border-0 text-text-2 transition-[background-color,color,transform,box-shadow] duration-200 ease-standard hover:bg-primary-soft hover:text-link active:scale-90",
            list ? "bg-surface-2" : "bg-surface/90 shadow-sm ring-1 ring-border/50 backdrop-blur-md"
          )}
        >
          <Eye className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  ) : null;

  if (list) {
    return (
      <article
        {...attributes}
        className={cx(
          "mas-product-card product-card group/card relative flex flex-col gap-4 overflow-hidden rounded-2xl border-0 bg-surface p-4 shadow-xs ring-1 ring-transparent transition-[box-shadow,border-color] duration-300 ease-standard hover:shadow-md hover:ring-link/20 sm:flex-row sm:items-center sm:gap-6 sm:p-5",
          className
        )}
      >
        <div className="relative shrink-0">
          {photo}
          <div className="absolute start-2 top-2 flex flex-wrap gap-1.5">
            {product.condition ? (
              <Badge className="product-condition" tone={product.condition === "new" ? "brand" : "used"} appearance="soft">
                {product.condition === "new" ? t("new") : t("used")}
              </Badge>
            ) : null}
            {discount > 0 && !soldOut ? (
              <Badge tone="sale" appearance="soft">
                <bdi className="font-price">-{discount}%</bdi>
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            {product.brand ? (
              <span dir="auto" className="product-brand text-overline uppercase tracking-wider text-link">
                {product.brand}
              </span>
            ) : null}
            {name}
            {tier}
            {specTags.length > 0 ? (
              <ul role="list" className="flex flex-wrap gap-1.5 pt-1">
                {specTags.map((tag) => (
                  <li key={tag} dir="auto" className="rounded-full bg-primary-soft/55 px-2.5 py-0.5 text-caption font-medium text-text ring-1 ring-link/15">
                    {tag}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="mas-price-final" data-mas-final-price={product.price}>
                <Price productAmount amount={product.price} previousAmount={product.previousPrice} soldOut={soldOut} size="md" />
              </span>
              {product.stock ? (
                <span className="mas-availability product-stock">
                  <StockLine status={product.stock} count={product.stockCount} />
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {utilityButtons}
              {quickAction}
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      {...attributes}
      className={cx(
        "mas-product-card product-card group/card relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border-0 bg-surface shadow-xs ring-1 ring-border/50 transition-shadow duration-200 ease-standard hover:shadow-md hover:ring-link/25 focus-within:ring-link/50 motion-reduce:transition-none",
        className
      )}
    >
      {(product.condition || (discount > 0 && !soldOut) || utilityButtons) && (
        <div className="flex flex-wrap items-center justify-between gap-1 bg-photo px-2 pb-1 pt-2 sm:px-3">
          <div className="flex min-w-min flex-1 flex-wrap gap-1 max-sm:[&>span]:px-1.5">
            {product.condition ? (
              <Badge className="product-condition" tone={product.condition === "new" ? "brand" : "used"} appearance="soft">
                {product.condition === "new" ? t("new") : t("used")}
              </Badge>
            ) : null}
            {discount > 0 && !soldOut ? (
              <Badge tone="sale" appearance="soft">
                <bdi className="font-price">-{discount}%</bdi>
              </Badge>
            ) : null}
          </div>
          {utilityButtons}
        </div>
      )}
      {photo}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5 p-3 sm:gap-3 sm:p-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          {product.brand ? (
            <span dir="auto" className="product-brand text-overline uppercase tracking-wider text-link">
              {product.brand}
            </span>
          ) : null}
          {name}
          {tier}
          {specTags.length > 0 ? (
            <ul role="list" className="flex flex-wrap gap-1.5 pt-0.5">
              {specTags.map((tag) => (
                <li key={tag} dir="auto" className="max-w-full rounded-xl bg-primary-soft/55 px-2.5 py-0.5 text-caption font-medium text-text ring-1 ring-link/15 [overflow-wrap:anywhere]">
                  {tag}
                </li>
              ))}
            </ul>
          ) : null}
          {product.stock ? (
            <span className="mas-availability product-stock pt-0.5">
              <StockLine status={product.stock} count={product.stockCount} />
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2.5 sm:gap-2 sm:pt-3">
          <span className="mas-price-final max-w-full" data-mas-final-price={product.price}>
            <Price productAmount amount={product.price} previousAmount={product.previousPrice} soldOut={soldOut} className="[&_.text-price]:max-sm:text-[15px]" />
          </span>
          {quickAction}
        </div>
      </div>
    </article>
  );
}
