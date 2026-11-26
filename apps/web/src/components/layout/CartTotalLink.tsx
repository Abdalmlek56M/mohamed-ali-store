"use client";

import { useTranslations } from "next-intl";
import { Price } from "@/components/ui/Price";
import { useCart } from "@/features/cart/cart-context";
import { Link } from "@/i18n/navigation";

/**
 * Header cart control (`brief.md §4`):
 * Displays the cart as a live total in EGP (linking straight to `/cart`), NOT an icon with a count badge.
 */
export function CartTotalLink() {
  const t = useTranslations("cart");
  const { subtotal, count } = useCart();

  return (
    <Link
      href="/cart"
      aria-label={t("buttonAria", { count })}
      className="inline-flex h-10 shrink-0 items-center gap-2.5 rounded-sm border-2 border-line-strong bg-panel-raised px-3.5 no-underline transition-colors duration-150 hover:border-blue"
    >
      <span className="text-xs font-extrabold text-muted">{t("title")}</span>
      <span aria-hidden="true" className="h-3.5 w-px bg-line-strong" />
      <Price amount={subtotal} size="sm" tone={count > 0 ? "deal" : "muted"} />
    </Link>
  );
}
