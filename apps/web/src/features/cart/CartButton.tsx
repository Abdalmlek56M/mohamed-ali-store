"use client";

import { useTranslations } from "next-intl";
import { HEADER_ICON_BUTTON } from "@/components/layout/nav-links";
import { CountBadge } from "@/components/ui/CountBadge";
import { CartIcon } from "@/components/ui/icons";
import { useCart } from "./cart-context";

/** Desktop header cart button: outlined `10px` control with CartIcon, CountBadge, and "السلة" from `xl`. */
export function CartButton() {
  const t = useTranslations("cart");
  const { count, open } = useCart();

  return (
    <button
      type="button"
      aria-label={t("buttonAria", { count })}
      aria-haspopup="dialog"
      onClick={open}
      className={`relative ${HEADER_ICON_BUTTON} border border-line-strong bg-panel-raised xl:ps-3 xl:pe-4`}
    >
      <CartIcon />
      <span className="hidden text-sm font-bold xl:inline">{t("title")}</span>
      {count > 0 ? <CountBadge key={count}>{count > 99 ? "99+" : count}</CountBadge> : null}
    </button>
  );
}
