"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ToastRegion } from "@/components/ds/ToastRegion";
import { useToasts } from "@/components/ds/use-toasts";
import { useCart } from "@/features/cart/cart-context";
import { opensMiniCart } from "@/features/cart/cart-view-rules";
import { usePathname, useRouter } from "@/i18n/navigation";

/** Width from which the header shows the cart button that opens the mini cart (the phone header goes to the cart page). */
const WIDE_QUERY = "(min-width: 1024px)";

/** "Added to cart" confirmation: the cart context raises `addedModel` on every add, this turns it into one toast whose View Cart opens the mini cart on wide screens and the cart page elsewhere. */
export function AddedToCartToast() {
  const t = useTranslations("site.toast");
  const { addedModel, dismissToast, open } = useCart();
  const pathname = usePathname();
  const router = useRouter();
  const { toasts, show, dismiss } = useToasts();

  useEffect(() => {
    if (!addedModel) return;
    show(t("addedItem", { name: addedModel }), {
      label: t("viewCart"),
      onClick: () => (opensMiniCart(pathname, window.matchMedia(WIDE_QUERY).matches) ? open() : router.push("/cart"))
    });
    // The signal is consumed, so adding the same model again raises it again.
    dismissToast();
  }, [addedModel, show, dismissToast, t, pathname, router, open]);

  useEffect(() => {
    const onWishlist = (event: Event) => {
      const detail = (event as CustomEvent<{ added: boolean; name: string }>).detail;
      if (!detail) return;
      show(
        detail.added ? t("wishlistAdded", { name: detail.name }) : t("wishlistRemoved", { name: detail.name }),
        detail.added ? { label: t("viewWishlist"), href: "/account/favourites" } : undefined
      );
    };
    window.addEventListener("mas:wishlist-toast", onWishlist);
    return () => window.removeEventListener("mas:wishlist-toast", onWishlist);
  }, [show, t]);

  return <ToastRegion toasts={toasts} onClose={dismiss} />;
}
