"use client";

import { ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { CartNotices } from "./CartNotices";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { EmptyState } from "@/components/ds/EmptyState";
import { Price } from "@/components/ds/Price";
import { usePathname } from "@/i18n/navigation";
import { useCart } from "./cart-context";
import { CartLines } from "./CartLines";
import { FreeShipping } from "./FreeShipping";

/** The cart in a side drawer: lines, subtotal, free-shipping progress, View Cart and Checkout. Opened from the header and the toast. */
export function MiniCart({ freeShippingMinimum, warrantyVisible }: { freeShippingMinimum: number | null; warrantyVisible: boolean }) {
  const t = useTranslations("cart");
  const { isOpen, close, lines, subtotal, notice } = useCart();
  const pathname = usePathname();
  const lastPath = useRef(pathname);

  // Following a link inside the drawer (or any navigation) closes it.
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    close();
  }, [pathname, close]);

  const footer =
    lines.length > 0 ? (
      <div className="flex w-full flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-h4 text-text">{t("subtotal")}</span>
          <Price amount={subtotal} size="md" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button href="/cart" variant="outline" size="lg">
            {t("viewCart")}
          </Button>
          <Button href="/checkout" size="lg">
            {t("checkout")}
          </Button>
        </div>
      </div>
    ) : undefined;

  return (
    <Drawer open={isOpen} onClose={close} side="end" title={t("title")} footer={footer}>
      {lines.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title={t("empty")}
          {...(notice ? { description: t(notice.boardRemoved ? "boardRemoved" : notice.bundleRemoved ? "bundleRemoved" : "removedNotice") } : {})}
          action={
            <Button href="/products" variant="outline" onClick={close}>
              {t("browse")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <CartNotices notice={notice} />
          <FreeShipping minimum={freeShippingMinimum} total={subtotal} />
          <CartLines warrantyVisible={warrantyVisible} />
        </div>
      )}
    </Drawer>
  );
}
