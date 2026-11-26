"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, CloseIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { useCart } from "@/features/cart/cart-context";
import { Link } from "@/i18n/navigation";

const BAR_MS = 4000;

/**
 * Short bottom bar shown when an item is added (`brief.md §4`:
 * "Cart: a page, not a side drawer. Adding an item shows a short bar at the bottom ('أُضيفت للسلة · عرض السلة')").
 */
export function AddedToCartBar() {
  const t = useTranslations("cart");
  const tc = useTranslations("common");
  const { addedModel, subtotal, dismissToast } = useCart();

  useEffect(() => {
    if (!addedModel) return;
    const timer = window.setTimeout(dismissToast, BAR_MS);
    return () => window.clearTimeout(timer);
  }, [addedModel, dismissToast]);

  return (
    <div role="status" aria-live="polite">
      {addedModel ? (
        <div className="fade-instant fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 border-t-2 border-blue bg-panel text-fg lg:bottom-0">
          <div className="mx-auto flex min-h-12 max-w-[1440px] items-center justify-between gap-3 px-4 py-2">
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-success text-on-success">
                <CheckIcon size={14} />
              </span>
              <span className="shrink-0 font-bold">{t("added")}</span>
              <span dir="ltr" className="min-w-0 truncate font-semibold text-muted [unicode-bidi:isolate]">
                {addedModel}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <Price amount={subtotal} size="sm" tone="deal" className="max-sm:hidden" />
              <Link
                href="/cart"
                onClick={dismissToast}
                className="inline-flex h-9 items-center rounded-sm bg-blue px-3 text-xs font-extrabold text-on-blue transition-colors duration-150 hover:bg-blue-hover"
              >
                {t("viewCart")}
              </Link>
              <button
                type="button"
                aria-label={tc("close")}
                onClick={dismissToast}
                className="inline-flex size-8 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-panel-raised hover:text-fg"
              >
                <CloseIcon size={15} />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
