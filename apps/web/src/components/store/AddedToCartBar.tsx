"use client";

import { useTranslations } from "next-intl";
import { ToastBar } from "@/components/ui/ToastBar";
import { useCart } from "@/features/cart/cart-context";

/**
 * Bottom "Added to cart" confirmation bar (`brief.md §4 & §4.1`):
 * Replaces the legacy side `CartDrawer` and top-centre `CartToast`.
 * One line at the bottom, cyan start stripe, no icon, gone after 3 s, with `"عرض السلة"` link.
 */
export function AddedToCartBar() {
  const t = useTranslations("cart");
  const { addedModel, dismissToast } = useCart();

  return (
    <ToastBar
      open={Boolean(addedModel)}
      tone="deal"
      onDismiss={dismissToast}
      actionLabel={t("viewCart")}
      actionHref="/cart"
      message={
        addedModel ? (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 font-extrabold">{t("added")}</span>
            <span dir="ltr" className="price-num min-w-0 truncate text-muted [unicode-bidi:isolate]">
              {addedModel}
            </span>
          </span>
        ) : null
      }
    />
  );
}
