"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ProductCard, type ProductCardVariant } from "@/components/ds/ProductCard";
import { useCart } from "@/features/cart/cart-context";
import { favouriteStore } from "@/features/favourites/favourite-store";
import { NotifyMeSheet } from "@/features/requests/NotifyMeSheet";
import type { ItemCardModel } from "./item-card-rules";

/**
 * A store item as a design-system product card (grid or list) with the catalog card's behaviour: the button adds the item to the cart,
 * asks to be told when it is back (sold out) or opens the builder (a part sold only inside a build); the heart saves it.
 */
export function StoreProductCard({ model, sizes, variant }: { model: ItemCardModel; sizes?: string; variant?: ProductCardVariant }) {
  const t = useTranslations("catalog.card");
  const { add } = useCart();
  const saved = useSyncExternalStore(favouriteStore.subscribe, favouriteStore.getSnapshot, favouriteStore.getServerSnapshot).includes(model.code);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const { action, card } = model;

  return (
    <>
      <ProductCard
        product={action.kind === "build" ? { ...card, cta: { href: action.href, label: t("buildIt") } } : card}
        wishlisted={saved}
        onToggleWishlist={() => {
          const nextSaved = !saved;
          void favouriteStore.toggle(model.code).then(
            () => window.dispatchEvent(new CustomEvent("mas:wishlist-toast", { detail: { added: nextSaved, name: card.name } })),
            () => undefined
          );
        }}
        onAddToCart={action.kind === "cart" ? () => add(action.line) : undefined}
        onNotify={action.kind === "notify" ? () => setNotifyOpen(true) : undefined}
        variant={variant}
        sizes={sizes}
        className="h-full w-full"
      />
      {action.kind === "notify" ? (
        <NotifyMeSheet open={notifyOpen} onClose={() => setNotifyOpen(false)} target={{ itemCode: action.itemCode, modelName: action.modelName }} />
      ) : null}
    </>
  );
}
