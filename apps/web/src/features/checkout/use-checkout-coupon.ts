import { useEffect, useRef, useState } from "react";
import type { CartLine } from "../cart/cart-rules";
import { refreshLines } from "../cart/refresh-lines";
import { couponContext, couponResult } from "./coupon-rules";

const RECHECK_DELAY = 300;

type Result = { key: string; applied: ReturnType<typeof couponResult>["applied"]; problem: string | null; failed?: boolean; review?: boolean; rechecked?: boolean };

/** Keep the code while the customer corrects a number. Only the latest preview can grant a discount. */
export function useCheckoutCoupon(lines: CartLine[], rawPhone: string, username: string | null) {
  const [selection, select] = useState<{ code: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const previous = useRef<{ previousPhone: string | null; expectedCouponCode: string; expectedCouponDiscount: number; expectedSubtotal: number } | null>(null);
  const { phone, incomplete, key } = couponContext(lines, rawPhone, username);
  // Invalidate even if the shopper switches A → B → A before B finishes.
  if (result && result.key !== key) setResult(null);
  const current = result?.key === key ? result : null;
  const pending = !!selection && !current;
  const code = selection?.code ?? "";

  useEffect(() => {
    if (!selection || incomplete || !lines.length) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const last = previous.current;
        const view = await refreshLines(lines, { ...last, couponCode: selection.code, phone });
        if (!active) return;
        previous.current = {
          previousPhone: view.evaluatedPhone ?? phone, expectedCouponCode: selection.code,
          expectedCouponDiscount: view.couponDiscount, expectedSubtotal: view.subtotal
        };
        setResult({
          key, ...couponResult(selection.code, view.coupon),
          review: !!last && (view.couponDiscount !== last.expectedCouponDiscount || view.subtotal !== last.expectedSubtotal),
          rechecked: view.couponChanged && view.couponChangeReason === "ReevaluatedForPhone"
        });
      } catch {
        if (active) setResult({ key, applied: null, problem: null, failed: true });
      }
    }, RECHECK_DELAY);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [selection, key, incomplete, phone, lines]);

  function apply(input: string) {
    setResult(null);
    select({ code: input.trim().toUpperCase() });
  }

  function remove() {
    previous.current = null;
    select(null);
    setResult(null);
  }

  function reject(problem: string) {
    select(null);
    setResult({ key, applied: null, problem });
  }

  return {
    code, applied: current?.applied ?? null, problem: current?.problem ?? null,
    checking: pending && !incomplete, needsPhone: pending && incomplete,
    review: current?.review ?? false, rechecked: current?.rechecked ?? false,
    accept: () => setResult(value => value ? { ...value, review: false } : null),
    failed: current?.failed ?? false, blocked: pending || !!current?.failed || !!current?.review,
    apply, remove, reject
  };
}

export type CheckoutCoupon = ReturnType<typeof useCheckoutCoupon>;
