"use client";

import { ProductCard } from "@/components/store/ProductCard";
import { useCart } from "@/features/cart/cart-context";
import { itemCartLine } from "./demo-cart";
import { demoSpecLine, type DemoItem } from "./demo-data";

/** A demo catalog item drawn as the real `ProductCard`; adding it fills the real cart and opens the mini cart. */
export function DemoProductCard({ item, productHref }: { item: DemoItem; productHref: (slug: string) => string }) {
  const cart = useCart();
  return (
    <ProductCard
      href={productHref(item.slug)}
      code={item.slug}
      name={item.name}
      brand={item.brand}
      specLine={demoSpecLine(item)}
      condition={item.condition}
      price={item.price}
      previousPrice={item.previousPrice}
      soldOut={item.soldOut}
      imageSrc={item.photos[0]}
      onAdd={item.soldOut ? undefined : () => cart.add(itemCartLine(item))}
    />
  );
}
