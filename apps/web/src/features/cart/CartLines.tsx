"use client";

import { useLocale, useTranslations } from "next-intl";
import { CartLine, type CartLineData } from "@/components/ds/CartLine";
import type { PriceLabels } from "@/lib/categories";
import { mediaUrl } from "@/lib/media";
import { resolvePriceLabels } from "@/features/product/price-options";
import { useCart } from "./cart-context";
import { cartLineHref, cartLineId, cartLineSpec, findCartLine } from "./cart-view-rules";

/** The cart's lines as design-system rows: quantity, remove and the line total change the cart itself. */
export function CartLines({ warrantyVisible, priceLabels }: { warrantyVisible: boolean; priceLabels?: PriceLabels | null }) {
  const t = useTranslations("cart.spec");
  const locale = useLocale();
  const { lines, remove, setQuantity } = useCart();
  const resolved = resolvePriceLabels(locale, null, priceLabels, {
    Alone: "",
    WithBoard: t("WithBoard"),
    InBuild: t("InBuild")
  });
  const labels = {
    condition: { New: t("New"), Used: t("Used") },
    build: t("build"),
    option: resolved
  };

  const rows: CartLineData[] = lines.map((line) => ({
    id: cartLineId(line),
    name: line.modelName,
    href: cartLineHref(line),
    imageSrc: line.thumbnailStorageKey ? mediaUrl(line.thumbnailStorageKey) : undefined,
    spec: cartLineSpec(line, { ...labels, option: resolvePriceLabels(locale, line.priceLabels, null, resolved) }, warrantyVisible),
    unitPrice: line.unitPrice,
    quantity: line.quantity,
    // One-of-a-kind used parts are always a single piece.
    maxQuantity: line.condition === "Used" ? 1 : line.maxQuantity
  }));

  return (
    <ul className="divide-y divide-border">
      {rows.map((row) => (
        <li key={row.id}>
          <CartLine
            line={row}
            onQuantityChange={(id, quantity) => {
              const line = findCartLine(lines, id);
              if (line) setQuantity(line.code, line.priceOption, quantity);
            }}
            onRemove={(id) => {
              const line = findCartLine(lines, id);
              if (line) remove(line.code, line.priceOption);
            }}
          />
        </li>
      ))}
    </ul>
  );
}
