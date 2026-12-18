import { Package } from "lucide-react";
import { ProductCard } from "@/components/ds/ProductCard";
import { ProductRail } from "@/components/ds/ProductRail";
import { SectionHeader } from "@/components/ds/SectionHeader";
import { cx } from "@/components/ds/variants";
import { StoreProductCard, type CardDisplayOptions } from "@/features/catalog/StoreProductCard";
import { responsiveGridClass, type SectionLayoutStyle } from "@/lib/storefront-layout";
import type { OfferProduct } from "./home-rules";
import type { ItemCardModel } from "@/features/catalog/item-card-rules";

const CARD_SIZES = "(min-width: 640px) 224px, 176px";

/** A rail of store items that behave like catalog cards; "View All" opens the catalog. */
export function ItemRail({ title, href, models, cardOptions }: { title: string; href?: string; models: readonly ItemCardModel[]; cardOptions?: CardDisplayOptions }) {
  if (models.length === 0) return null;
  return <ProductRail title={title} iconKey="products" href={href} items={models.map((model) => <StoreProductCard key={model.code} model={model} sizes={CARD_SIZES} displayOptions={cardOptions} />)} />;
}

/** Customizer-managed product collection rendered as a horizontal rail, responsive grid, or compact list grid. */
export function CustomProductSection({
  title,
  href,
  models,
  layoutStyle = "rail",
  columnsDesktop = 4,
  columnsMobile = 2,
  cardOptions
}: {
  title: string;
  href?: string;
  models: readonly ItemCardModel[];
  layoutStyle?: SectionLayoutStyle;
  columnsDesktop?: number;
  columnsMobile?: number;
  cardOptions?: CardDisplayOptions;
}) {
  if (models.length === 0) return null;
  if (layoutStyle === "rail") {
    return <ItemRail title={title} href={href} models={models} cardOptions={cardOptions} />;
  }
  const gridClass = responsiveGridClass(columnsDesktop, columnsMobile);
  const variant = layoutStyle === "compact" ? "list" : "grid";
  return (
    <section className="flex flex-col gap-5">
      <SectionHeader title={title} icon={Package} href={href} />
      <div className={cx("grid gap-3.5 sm:gap-4", layoutStyle === "compact" ? "grid-cols-1 md:grid-cols-2" : gridClass)}>
        {models.map((model) => (
          <StoreProductCard key={model.code} model={model} variant={variant} sizes="(min-width: 1024px) 25vw, 50vw" displayOptions={cardOptions} />
        ))}
      </div>
    </section>
  );
}

/** The "Offers" rail: the offer price over the normal price. An offer names a catalog product, so the button opens the catalog for it. */
export function OffersRail({ title, viewLabel, products }: { title: string; viewLabel: string; products: readonly OfferProduct[] }) {
  if (products.length === 0) return null;
  return (
    <ProductRail
      title={title}
      iconKey="offers"
      href="/offers"
      items={products.map((product) => (
        <ProductCard
          key={product.id}
          product={{
            id: product.id,
            name: product.name,
            href: product.href,
            ...(product.imageSrc ? { imageSrc: product.imageSrc } : {}),
            price: product.price,
            ...(product.previousPrice ? { previousPrice: product.previousPrice } : {}),
            cta: { href: product.href, label: viewLabel }
          }}
          sizes={CARD_SIZES}
          className="h-full"
        />
      ))}
    />
  );
}
