"use client";

import { useTranslations } from "next-intl";
import { CountBadge } from "@/components/ui/CountBadge";
import { CartIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { useCart } from "@/features/cart/cart-context";
import { Link } from "@/i18n/navigation";

/**
 * Header cart control (`brief.md §4`): the cart icon with the item count and, on wide screens, the live total in EGP.
 * `iconOnly` keeps just the icon and the count (phone header and the sticky bar).
 */
export function CartTotalLink({ iconOnly = false }: { iconOnly?: boolean }) {
  const t = useTranslations("cart");
  const { subtotal, count } = useCart();

  return (
    <Link
      href="/cart"
      aria-label={t("buttonAria", { count })}
      className={`group flex shrink-0 items-center gap-3 text-fg no-underline transition-colors duration-150 ${
        iconOnly
          ? "h-11 min-w-11 justify-center rounded-sm hover:bg-panel-raised"
          : "h-11 rounded-sm border-2 border-line-strong bg-panel-raised px-3 hover:border-blue"
      }`}
    >
      <span className="relative flex text-blue-text">
        <CartIcon size={iconOnly ? 22 : 24} />
        {count > 0 ? <CountBadge key={count}>{count > 99 ? "99+" : count}</CountBadge> : null}
      </span>
      {iconOnly ? null : (
        <span className="flex flex-col items-start gap-0.5 leading-none">
          <span className="text-[11px] font-bold text-muted">{t("title")}</span>
          <Price amount={subtotal} size="sm" tone={count > 0 ? "deal" : "muted"} />
        </span>
      )}
    </Link>
  );
}
