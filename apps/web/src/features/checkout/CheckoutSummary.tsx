"use client";

import { ImageOff } from "lucide-react";
import Image from "next/image";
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
export function CheckoutSummary({ form, set, errors, lines, count, subtotal, quote, minimum, freeShippingMinimum, warrantyVisible, busy, coupon, problem }: CheckoutSummaryProps) {
  const t = useTranslations("checkout.summary");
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
        <div className="flex flex-col gap-3">
          <Checkbox
            name="termsAccepted" checked={form.termsAccepted} onChange={(e) => set("termsAccepted", e.target.checked)} error={error("terms")}
            label={t.rich(warrantyVisible ? "termsWithWarranty" : "terms", {
              terms: (chunks) => <Link href="/policies/terms" className={POLICY_LINK}>{chunks}</Link>,
              warranty: (chunks) => <Link href="/policies/warranty" className={POLICY_LINK}>{chunks}</Link>,
              returns: (chunks) => <Link href="/policies/returns" className={POLICY_LINK}>{chunks}</Link>
            })}
          />
          {minimum !== null ? <Alert tone="warning">{t.rich("minimum", { amount: () => <Amount amount={minimum} className="text-text" /> })}</Alert> : null}
          {problem}
          <Button type="submit" size="lg" fullWidth loading={busy} disabled={minimum !== null}>
            {t("confirm")}
          </Button>
        </div>
      }
      note={t("callNote")}
    >
      <ul className="flex flex-col gap-3">
        {lines.map((line) => (
          <li key={cartLineId(line)} className="flex items-center gap-3">
            <span className="relative size-12 shrink-0 overflow-hidden rounded-sm bg-photo">
              {line.thumbnailStorageKey ? (
                <Image src={mediaUrl(line.thumbnailStorageKey)} alt="" fill sizes="48px" className="object-contain p-1" />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center text-text-3">
                  <ImageOff className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </span>
              )}
            </span>
            <span dir="auto" className="line-clamp-2 min-w-0 flex-1 text-small text-text">
              <bdi>{line.modelName}</bdi>
              {line.quantity > 1 ? <span className="ms-1 font-price tabular-nums text-text-3">× {line.quantity}</span> : null}
            </span>
            <Price amount={line.unitPrice * line.quantity} size="sm" className="shrink-0 items-end text-end" />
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
