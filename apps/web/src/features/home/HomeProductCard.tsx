"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ProductCard } from "@/components/ds/ProductCard";
import { useCart } from "@/features/cart/cart-context";
import { favouriteStore } from "@/features/favourites/favourite-store";
import { NotifyMeSheet } from "@/features/requests/NotifyMeSheet";
import type { ItemCardModel } from "./item-card-rules";

/**
 * A store item as a design-system product card with the catalog card's behaviour: the button adds the item to the cart,
 * asks to be told when it is back (sold out) or opens the builder (a part sold only inside a build); the heart saves it.
 */
export function HomeProductCard({ model, sizes }: { model: ItemCardModel; sizes?: string }) {
  const t = useTranslations("home.card");
  const { add } = useCart();
  const saved = useSyncExternalStore(favouriteStore.subscribe, favouriteStore.getSnapshot, favouriteStore.getServerSnapshot).includes(model.code);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const { action, card } = model;

  return (
    <>
      <ProductCard
        product={action.kind === "build" ? { ...card, cta: { href: action.href, label: t("buildIt") } } : card}
        wishlisted={saved}
        onToggleWishlist={() => void favouriteStore.toggle(model.code).catch(() => undefined)}
        onAddToCart={action.kind === "cart" ? () => add(action.line) : undefined}
        onNotify={action.kind === "notify" ? () => setNotifyOpen(true) : undefined}
        sizes={sizes}
        className="h-full"
      />
      {action.kind === "notify" ? (
        <NotifyMeSheet open={notifyOpen} onClose={() => setNotifyOpen(false)} target={{ itemCode: action.itemCode, modelName: action.modelName }} />
      ) : null}
    </>
  );
}
