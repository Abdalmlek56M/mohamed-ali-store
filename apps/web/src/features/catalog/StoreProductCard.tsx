"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ProductCard, type ProductCardVariant } from "@/components/ds/ProductCard";
import { useCart } from "@/features/cart/cart-context";
import { favouriteStore } from "@/features/favourites/favourite-store";
import { NotifyMeSheet } from "@/features/requests/NotifyMeSheet";
import type { ItemCardModel } from "./item-card-rules";
import { ProductQuickViewModal } from "./ProductQuickViewModal";

export interface CardDisplayOptions {
  showSpecs?: boolean;
  showBrand?: boolean;
  showQuickView?: boolean;
}

/**
 * A store item as a design-system product card (grid or list) with Quick View modal, wishlist heart,
 * and quick-add / notify / builder actions.
 */
export function StoreProductCard({
  model,
  sizes,
  eager,
  variant,
  displayOptions
}: {
  model: ItemCardModel;
  sizes?: string;
  eager?: boolean;
  variant?: ProductCardVariant;
  displayOptions?: CardDisplayOptions;
}) {
  const t = useTranslations("catalog.card");
  const { add } = useCart();
  const saved = useSyncExternalStore(favouriteStore.subscribe, favouriteStore.getSnapshot, favouriteStore.getServerSnapshot).includes(model.code);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const { action, card } = model;
  const showSpecs = displayOptions?.showSpecs ?? true;
  const showBrand = displayOptions?.showBrand ?? true;
  const showQuickView = displayOptions?.showQuickView ?? true;
  const effectiveCard = {
    ...card,
    ...(showSpecs ? {} : { specs: undefined }),
    ...(showBrand ? {} : { brand: undefined })
  };

  return (
    <>
      <ProductCard
        product={action.kind === "build" ? { ...effectiveCard, cta: { href: action.href, label: t("buildIt") } } : effectiveCard}
        wishlisted={saved}
        onToggleWishlist={() => {
          const nextSaved = !saved;
          void favouriteStore.toggle(model.code).then(
            () => window.dispatchEvent(new CustomEvent("mas:wishlist-toast", { detail: { added: nextSaved, name: card.name } })),
            () => undefined
          );
        }}
        onQuickView={showQuickView ? () => setQuickViewOpen(true) : undefined}
        onAddToCart={action.kind === "cart" ? () => add(action.line) : undefined}
        onNotify={action.kind === "notify" ? () => setNotifyOpen(true) : undefined}
        variant={variant}
        sizes={sizes}
        eager={eager}
        className="h-full w-full"
      />
      {showQuickView && quickViewOpen ? (
        <ProductQuickViewModal
          open={quickViewOpen}
          model={model}
          onClose={() => setQuickViewOpen(false)}
          onAddToCart={action.kind === "cart" ? (qty) => add({ ...action.line, quantity: qty }) : undefined}
        />
      ) : null}
      {action.kind === "notify" ? (
        <NotifyMeSheet open={notifyOpen} onClose={() => setNotifyOpen(false)} target={{ itemCode: action.itemCode, modelName: action.modelName }} />
      ) : null}
    </>
  );
}
