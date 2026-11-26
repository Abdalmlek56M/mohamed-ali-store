"use client";

import { Truck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Amount } from "@/components/ds/Amount";
import { Progress } from "@/components/ds/Progress";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { freeShippingHint, freeShippingReached, freeShippingRemaining } from "./free-shipping";
import { freeShippingProgress } from "./cart-view-rules";

interface FreeShippingProps {
  minimum: number | null;
  total: number;
  /** The server's figure when it has one (the checkout quote); otherwise worked out from the total. */
  remaining?: number | null;
  className?: string;
}

/** "Add X to get free shipping" with a progress bar once the order is close; a plain "free shipping" line once reached. */
export function FreeShipping({ minimum, total, remaining, className }: FreeShippingProps) {
  const t = useTranslations("freeShipping");
  const reached = freeShippingReached(minimum, total);
  const amount = freeShippingHint(minimum, remaining === undefined ? freeShippingRemaining(minimum, total) : remaining);
  if (!reached && amount === null) return null;

  return (
    <div className={cx("flex flex-col gap-2 rounded-md bg-surface-2 p-3", className)}>
      <p className="flex items-start gap-2 text-small text-text-2">
        <Truck className={cx("mt-0.5 size-5 shrink-0", reached ? "text-success" : "text-text-3")} strokeWidth={ICON_STROKE} aria-hidden="true" />
        <span>{reached ? t("reached") : t.rich("hint", { amount: () => <Amount amount={amount ?? 0} className="text-text" /> })}</span>
      </p>
      <Progress label={t("progress")} value={freeShippingProgress(minimum, total)} tone={reached ? "success" : "brand"} />
    </div>
  );
}
