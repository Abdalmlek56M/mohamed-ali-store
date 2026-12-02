import { ProductRail } from "@/components/ds/ProductRail";
import { StoreProductCard } from "@/features/catalog/StoreProductCard";
import type { ItemCardModel } from "@/features/catalog/item-card-rules";

/** `next/image` sizes of a rail card (the card is 176 to 224 px wide). */
const RAIL_SIZES = "(min-width: 640px) 224px, 176px";

/** A row of product cards under the product: related items, or the in-stock alternatives of a sold-out one. Hidden when empty. */
export function ProductItemRail({ title, href, models }: { title: string; href?: string; models: ItemCardModel[] }) {
  const available = models.filter((model) => model.card.stock !== "out");
  if (available.length === 0) return null;
  return <ProductRail title={title} href={href} items={available.map((model) => <StoreProductCard key={model.code} model={model} sizes={RAIL_SIZES} />)} />;
}
