"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ToastRegion } from "@/components/ds/ToastRegion";
import { useToasts } from "@/components/ds/use-toasts";
import { useCart } from "@/features/cart/cart-context";

/** "Added to cart" confirmation: the cart context raises `addedModel` on every add, this turns it into one toast with a View Cart action. */
export function AddedToCartToast() {
  const t = useTranslations("site.toast");
  const { addedModel, dismissToast } = useCart();
  const { toasts, show, dismiss } = useToasts();

  useEffect(() => {
    if (!addedModel) return;
    show(t("added"), { label: t("viewCart"), href: "/cart" });
    // The signal is consumed, so adding the same model again raises it again.
    dismissToast();
  }, [addedModel, show, dismissToast, t]);

  return <ToastRegion toasts={toasts} onClose={dismiss} />;
}
