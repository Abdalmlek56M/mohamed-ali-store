import { ProductCard } from "@/components/ds/ProductCard";
import { ProductRail } from "@/components/ds/ProductRail";
import { StoreProductCard } from "@/features/catalog/StoreProductCard";
import type { OfferProduct } from "./home-rules";
import type { ItemCardModel } from "@/features/catalog/item-card-rules";

const CARD_SIZES = "(min-width: 640px) 224px, 176px";

/** A rail of store items that behave like catalog cards; "View All" opens the catalog. */
export function ItemRail({ title, href, models }: { title: string; href?: string; models: readonly ItemCardModel[] }) {
  if (models.length === 0) return null;
  return <ProductRail title={title} iconKey="products" href={href} items={models.map((model) => <StoreProductCard key={model.code} model={model} sizes={CARD_SIZES} />)} />;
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
