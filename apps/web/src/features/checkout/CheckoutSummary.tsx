"use client";

import { ImageOff } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Alert } from "@/components/ds/Alert";
import { Amount } from "@/components/ds/Amount";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { OrderSummary } from "@/components/ds/OrderSummary";
import { Price } from "@/components/ds/Price";
import { ICON_STROKE } from "@/components/ds/variants";
import { FreeShipping } from "@/features/cart/FreeShipping";
import { cartLineId } from "@/features/cart/cart-view-rules";
import type { CartLine } from "@/features/cart/cart-rules";
import { Link } from "@/i18n/navigation";
import { mediaUrl } from "@/lib/media";
import { orderTotal } from "./checkout-view-rules";
import { CouponBox, type AppliedCoupon } from "./CouponBox";
import { useFieldError, type SectionProps } from "./form-parts";
import type { Quote } from "./use-quote";

interface CheckoutSummaryProps extends Pick<SectionProps, "form" | "set" | "errors"> {
  lines: CartLine[];
  count: number;
  subtotal: number;
  quote: Quote | null;
  /** Set when the order is below the store's minimum. */
  minimum: number | null;
  /** The total from which shipping is free; null while the store has no free shipping. */
  freeShippingMinimum: number | null;
  /** The warranty policy is linked in the terms only while warranty is shown to customers. */
  warrantyVisible: boolean;
  busy: boolean;
  /** True on the final checkout step so earlier steps do not show a competing Confirm button on mobile. */
  canSubmit?: boolean;
  coupon: {
    applied: AppliedCoupon | null;
    problem: string | null;
    phone: string | null;
    onApplied: (coupon: AppliedCoupon) => void;
    onRemoved: () => void;
    onProblem: (problem: string | null) => void;
  };
  /** Why the last send failed (already worded), shown above the button. */
  problem: ReactNode;
}

const POLICY_LINK = "text-link underline hover:no-underline";

/** The items, the coupon, the amounts (shipping and deposit from the quote), the terms and the Place Order button. */
export function CheckoutSummary({ form, set, errors, lines, count, subtotal, quote, minimum, freeShippingMinimum, warrantyVisible, busy, canSubmit = true, coupon, problem }: CheckoutSummaryProps) {
  const t = useTranslations("checkout.summary");
  const tSpec = useTranslations("cart.spec");
  const error = useFieldError(errors);
  const discount = coupon.applied?.discount ?? 0;
  const shippingFee = quote ? quote.shippingFee : null;

  return (
    <OrderSummary
      itemCount={count}
      subtotal={subtotal}
      shipping={shippingFee}
      discount={discount}
      total={orderTotal(subtotal, discount, shippingFee)}
      dueNow={quote?.upfrontTotal}
      action={
        canSubmit ? (
          <div className="flex flex-col gap-3.5">
            <div className="rounded-xl bg-surface-2/75 p-3.5 text-small leading-relaxed ring-1 ring-border/60">
              <Checkbox
                name="termsAccepted" checked={form.termsAccepted} onChange={(e) => set("termsAccepted", e.target.checked)} error={error("terms")}
                label={t.rich(warrantyVisible ? "termsWithWarranty" : "terms", {
                  terms: (chunks) => <Link href="/policies/terms" className={POLICY_LINK}>{chunks}</Link>,
                  warranty: (chunks) => <Link href="/policies/warranty" className={POLICY_LINK}>{chunks}</Link>,
                  returns: (chunks) => <Link href="/policies/returns" className={POLICY_LINK}>{chunks}</Link>
                })}
              />
            </div>
            {minimum !== null ? <Alert tone="warning">{t.rich("minimum", { amount: () => <Amount amount={minimum} className="text-text" /> })}</Alert> : null}
            {problem}
            <Button type="submit" size="lg" fullWidth loading={busy} disabled={minimum !== null} className="min-h-[48px] rounded-xl shadow-sm">
              {t("confirm")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {minimum !== null ? <Alert tone="warning">{t.rich("minimum", { amount: () => <Amount amount={minimum} className="text-text" /> })}</Alert> : null}
            {problem}
            <p className="m-0 rounded-xl bg-surface-2/80 px-3.5 py-2.5 text-center text-caption text-text-2">
              {t("finishStepsHint")}
            </p>
          </div>
        )
      }
      note={t("callNote")}
    >
      <ul className="max-h-[340px] divide-y divide-border/60 overflow-y-auto pe-1">
        {lines.map((line) => (
          <li key={cartLineId(line)} className="flex items-start gap-3.5 py-3.5 first:pt-0 last:pb-0">
            <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/60 bg-photo p-1.5 shadow-2xs">
              {line.thumbnailStorageKey ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={mediaUrl(line.thumbnailStorageKey)} alt="" loading="lazy" className="max-h-full max-w-full h-auto w-auto rounded-md object-contain" />
              ) : (
                <span className="flex items-center justify-center text-text-3">
                  <ImageOff className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </span>
              )}
              {line.quantity > 1 ? (
                <span dir="ltr" className="absolute -end-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1 font-price text-[11px] font-bold leading-5 text-on-primary tabular-nums shadow-xs">
                  ×{line.quantity}
                </span>
              ) : null}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span dir="auto" className="line-clamp-2 text-start text-small font-semibold leading-snug text-text">
                <bdi>{line.modelName}</bdi>
              </span>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {line.priceOption && (line.priceOption === "WithBoard" || line.priceOption === "InBuild") ? (
                  <span className="inline-flex w-fit items-center rounded-full bg-primary-soft/70 px-2 py-0.5 text-[11px] font-semibold text-link">
                    {tSpec(line.priceOption)}
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-text-3">×{line.quantity}</span>
                )}
                <Price amount={line.unitPrice * line.quantity} size="sm" />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <CouponBox
        orderTotal={subtotal} phone={coupon.phone} applied={coupon.applied} problem={coupon.problem}
        onApplied={coupon.onApplied} onRemoved={coupon.onRemoved} onProblem={coupon.onProblem}
      />
      <FreeShipping minimum={freeShippingMinimum} total={subtotal - discount} remaining={quote ? (quote.freeShippingRemaining ?? null) : undefined} />
    </OrderSummary>
  );
}
