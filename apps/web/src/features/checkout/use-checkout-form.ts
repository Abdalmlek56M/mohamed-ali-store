"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "@/i18n/navigation";
import { newSubmission, sameSubmission, type Submission } from "@/lib/submission-rules";
import { useMounted } from "@/lib/hooks/use-mounted";
import type { CheckoutSettings } from "@/lib/storefront";
import { useCart } from "@/features/cart/cart-context";
import { useSession } from "@/features/auth/use-session";
import {
  FIELD_INPUT, toCheckoutRequest, validateCheckout, type CheckoutFormState, type FieldKey
} from "./checkout-request";
import { clearCheckoutDraft, mergeDraft, readCheckoutDraft, saveCheckoutDraft } from "./checkout-draft";
import { normalizePhone } from "../requests/request-fields";
import { useCheckoutCoupon } from "./use-checkout-coupon";
import { sessionStore } from "../auth/session-store";
import type { SetField } from "./form-parts";
import { saveLastOrder } from "./last-order";
import { isTransfer } from "./order-rules";
import { ApiError } from "@mas/api-client";
import { couponProblemFromFields } from "@/lib/coupon-problem";
import { cartStore } from "../cart/cart-store";
import { needsReview } from "../cart/evaluation-rules";
import { refreshLines } from "../cart/refresh-lines";
import { submitOrder } from "./submit-order";
import { uploadOrderTransferReceipt } from "./upload-receipt";
import { useQuote } from "./use-quote";

export type CheckoutProblem =
  | { kind: "incomplete"; fields: FieldKey[] }
  | { kind: "gone"; detail?: string }
  | { kind: "signIn" | "failed" | "review" | "attemptConflict" | "unconfirmed" }
  | { kind: "invalid"; messages: string[] };

const AUTOSAVE_MS = 400;

/** The checkout form's state and actions: draft autosave, profile prefill, validation/focus, coupon and order submit. */
export function useCheckoutForm(settings: CheckoutSettings) {
  const router = useRouter();
  const session = useSession();
  const mounted = useMounted();
  const { lines, subtotal, clear, refresh, notice } = useCart();
  const [form, setForm] = useState<CheckoutFormState>(() => mergeDraft(readCheckoutDraft()));
  const [prefilled, setPrefilled] = useState(false);
  const [errors, setErrors] = useState<FieldKey[]>([]);
  const [problem, setProblem] = useState<CheckoutProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState(false);
  const coupon = useCheckoutCoupon(lines, form.phone, session.status === "signedIn" ? session.user.username : null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const pending = useRef<Submission<Parameters<typeof submitOrder>[0]> | null>(null);
  const appliedCoupon = coupon.applied;
  // Free shipping is judged on the total after the coupon, as the server does when it places the order.
  const quote = useQuote(form.fulfillment === "Pickup", form.governorate, subtotal - (appliedCoupon?.discount ?? 0));

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Keep what the customer typed across a refresh, a crash or a sign-in round trip; the coupon result is never stored.
  useEffect(() => {
    if (!mounted || placed) return;
    const timer = window.setTimeout(() => saveCheckoutDraft(form), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [form, mounted, placed]);

  // Fill the empty fields from the profile once; a field the customer typed always wins.
  if (session.status === "signedIn" && !prefilled) {
    setPrefilled(true);
    const { fullName, phoneNumber, email } = session.user;
    setForm((current) => {
      const nextEmail = current.email || email;
      return {
        ...current,
        name: current.name || fullName,
        phone: current.phone || phoneNumber || "",
        email: nextEmail,
        // A profile email is already verified; a typed one still needs its confirmation.
        emailConfirm: current.emailConfirm || (current.email ? "" : nextEmail)
      };
    });
  }

  const set: SetField = (key, value) => {
    if (form[key] !== value) pending.current = null;
    if (key === "paymentMethod" && value !== form.paymentMethod) setReceiptFile(null);
    setForm((current) => ({ ...current, [key]: value }));
  };
  const minimum = settings.minimumOrderAmount > 0 && subtotal < settings.minimumOrderAmount ? settings.minimumOrderAmount : null;

  function focusFirst(fields: readonly FieldKey[]) {
    const first = fields[0];
    const field = first ? formRef.current?.querySelector<HTMLElement>(`[name="${FIELD_INPUT[first]}"]`) : null;
    if (!field) return;
    field.focus({ preventScroll: true });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    field.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }

  const submitting = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || placed || coupon.blocked || !lines.length) return;
    const found = validateCheckout(form);
    setErrors(found);
    if (found.length > 0) {
      setProblem({ kind: "incomplete", fields: found });
      focusFirst(found);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await send();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function prepare() {
    let evaluation;
    try {
      evaluation = await refreshLines(lines, {
        couponCode: appliedCoupon?.code ?? null,
        expectedCouponCode: appliedCoupon?.code ?? null,
        expectedSubtotal: Math.round((subtotal - (appliedCoupon?.discount ?? 0)) * 100) / 100,
        expectedCouponDiscount: appliedCoupon?.discount ?? 0,
        phone: normalizePhone(form.phone),
        fulfillmentMethod: form.fulfillment,
        governorate: form.fulfillment === "Delivery" ? form.governorate : null
      });
    } catch (error) {
      const reason = error instanceof ApiError && couponProblemFromFields(error.fieldErrors);
      if (reason) {
        coupon.reject(reason);
      } else {
        setProblem({ kind: "failed" });
      }
      return;
    }
    if (appliedCoupon && evaluation.coupon?.problem) {
      coupon.reject(evaluation.coupon.problem);
      setProblem({ kind: "review" });
      return;
    }
    const shown = subtotal - (appliedCoupon?.discount ?? 0);
    if (session !== sessionStore.getSnapshot() || lines !== cartStore.getSnapshot() ||
      !evaluation.canCheckout || needsReview(evaluation, shown) ||
      (appliedCoupon && evaluation.couponDiscount !== appliedCoupon.discount)) {
      if (appliedCoupon) coupon.apply(appliedCoupon.code);
      await refresh();
      setProblem({ kind: "review" });
      return;
    }
    return { expectedSubtotal: evaluation.subtotal, expectedCouponDiscount: evaluation.couponDiscount };
  }

  async function send() {
    const request = toCheckoutRequest({ ...form, couponCode: appliedCoupon?.code ?? "" }, lines);
    const signature = JSON.stringify([session.status, session.status === "signedIn" ? session.user.username : null,
      request, subtotal, appliedCoupon?.discount ?? 0, lines.map(line => line.unitPrice)]);
    // A successfully placed order can consume the last coupon use or change stock.
    // Replay its exact request before any new preview can reject a legitimate retry.
    let attempt = sameSubmission(pending.current, signature);
    if (!attempt) {
      pending.current = null;
      const expected = await prepare();
      if (!expected) return;
      attempt = newSubmission(signature, { ...request, ...expected });
    }
    pending.current = attempt;
    const outcome = await submitOrder(attempt.body);
    if (outcome.status === "failed") {
      setProblem({ kind: "unconfirmed" });
      return;
    }
    pending.current = null;
    if (outcome.status === "placed") {
      // The order already exists. Receipt retries belong to tracking, never a second checkout.
      saveLastOrder(outcome.order);
      if (receiptFile && isTransfer(outcome.order.paymentMethod)) {
        const receipt = await uploadOrderTransferReceipt(outcome.order.trackingToken, receiptFile);
        saveLastOrder({ ...outcome.order, receiptUpload: receipt ? "sent" : "failed" });
      }
      clearCheckoutDraft();
      setPlaced(true);
      clear();
      router.push("/checkout/success");
      return;
    }
    if (outcome.status === "review" && appliedCoupon) coupon.apply(appliedCoupon.code);
    if (outcome.status === "gone" || outcome.status === "review") await refresh();
    if (outcome.status === "coupon") {
      coupon.reject(outcome.problem);
      return;
    }
    setProblem(
      outcome.status === "invalid"
        ? { kind: "invalid", messages: outcome.messages }
        : outcome.status === "gone"
          ? { kind: "gone", detail: outcome.detail }
          : { kind: outcome.status }
    );
  }

  return {
    mounted,
    placed,
    lines,
    subtotal,
    notice,
    form,
    set,
    errors,
    problem,
    busy,
    coupon,
    minimum,
    quote,
    formRef,
    submit,
    receiptFile,
    setReceiptFile
  };
}
