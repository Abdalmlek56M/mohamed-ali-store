"use client";

import { ApiError } from "@mas/api-client";
import { useStoreChanges } from "@/lib/use-store-changes";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { listSeparator } from "@/lib/format";
import { toFormErrors, type FormErrors } from "../kit/form-errors";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { useSubmit } from "../kit/use-submit";
import type { Order } from "../orders/orders-api";
import { usePermissions } from "../use-permissions";
import { previewSale, type PosPreview, type PosSaleRequest } from "./pos-api";
import { PosCart } from "./PosCart";
import { PosCustomer } from "./PosCustomer";
import { withPosSupplier } from "./pos-supplier-rules";
import { PosDelivery, type Governorate } from "./PosDelivery";
import { PosPayments } from "./PosPayments";
import { PosPicker } from "./PosPicker";
import { PosSold } from "./PosSold";
import { PosShortcutsDialog } from "./PosShortcutsDialog";
import { PosSummary } from "./PosSummary";
import { isTypingTarget, posShortcut } from "./pos-shortcuts";
import type { SetForm } from "./pos-parts";
import { priceContext, confirmedAmounts, usablePreview, addToCart, EMPTY_POS_FORM, fillRemaining, paidTotal, paymentState, saleUnitCount, sendableLines, toSaleRequest, validateSale, withCustomer, type CartLine, type PosForm } from "./pos-rules";
import { Clock, Keyboard, ScanBarcode } from "lucide-react";
import { PAGE_SURFACE } from "@/components/ds/variants";
import { Button } from "@/components/ds/Button";
import { Alert } from "@/components/ds/Alert";
import { IconButton } from "@/components/ds/IconButton";
import { MobileSaleBar, SaleBack, type SaleStep } from "./MobileSaleBar";
import { usePosSaleAttempt } from "./use-pos-sale-attempt";

const PREVIEW_DELAY_MS = 400;

/** One line for the whole form: the message of the failure, or its field messages together. */
const describe = (errors: FormErrors, locale: string): string | null => errors.general ?? (Object.values(errors.fields).join(listSeparator(locale)) || null);

interface PosProps {
  leadSources: readonly string[];
  governorates: readonly Governorate[];
  onSold?: () => void;
  onRecent?: () => void;
}

/** ADM-POS: sell a piece or a build over the counter: cart, customer, payment, the server's live pricing, then confirm or save pending. */
export function Pos({ leadSources, governorates, onSold, onRecent }: PosProps) {
  const t = useTranslations("admin.pos");
  const locale = useLocale();
  const kit = useTranslations("admin.kit");
  const { has } = usePermissions();
  const submit = useSubmit();
  const saleAttempt = usePosSaleAttempt();
  const [retryOpen, setRetryOpen] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [form, setForm] = useState<PosForm>(EMPTY_POS_FORM);
  const [result, setResult] = useState<{ request: string; preview: PosPreview | null; error: string | null } | null>(null);
  const previous = useRef<{ context: string; preview: PosPreview } | null>(null);
  const [reviewPrice, setReviewPrice] = useState(false);
  const [staleSale, setStaleSale] = useState(false);
  const [retry, setRetry] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const [sold, setSold] = useState<Order | null>(null);
  const details = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<SaleStep>("items");
  const [helpOpen, setHelpOpen] = useState(false);

  const set: SetForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const priced = sendableLines(cart).length > 0;
  useStoreChanges((areas) => {
    if (!areas.has("catalog") || !priced || sold || submit.busy) return;
    setResult(null);
    setRetry((value) => value + 1);
  }, priced && !sold);
  const request = JSON.stringify(toSaleRequest(cart, form, true));
  const currentResult = priced && result?.request === request ? result : null;
  const preview = currentResult?.preview ?? null;
  const previewError = currentResult?.error ?? null;
  const total = preview?.total ?? null;
  const errors = attempted ? validateSale(cart, form, total) : [];
  const below = useMemo(
    () => new Set(priced && preview ? preview.lines.flatMap((line) => (line.belowCost && line.code ? [line.code] : [])) : []),
    [priced, preview]
  );

  // The server prices the cart as it changes; an answer for an older cart is dropped, a failure never leaves stale totals on the counter.
  const failed = kit("failed");
  useEffect(() => {
    if (!priced) return;
    let current = true;
    const timer = window.setTimeout(() => {
      const draft: ReturnType<typeof toSaleRequest> = JSON.parse(request);
      const context = priceContext(draft);
      const last = previous.current;
      const amounts = last?.context === context ? confirmedAmounts(last.preview) : {};
      previewSale({ ...draft, ...amounts }).then(
        (answer) => {
          if (!current) return;
          if (usablePreview(answer)) {
            previous.current = { context, preview: answer };
            if (answer.requiresConfirmation) setReviewPrice(true);
            setResult({ request, preview: answer, error: null });
          } else {
            setResult({ request, preview: null, error: failed });
          }
        },
        (error) => current && setResult({ request, preview: null, error: describe(toFormErrors(error, failed), locale) ?? failed })
      );
    }, PREVIEW_DELAY_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [priced, request, failed, locale, retry]);

  function moveTo(next: SaleStep) {
    setStep(next);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start" });
    });
  }

  function retryPreview() {
    setResult(null);
    setRetry(value => value + 1);
  }

  function review() {
    if (step === "items") return moveTo("details");
    const invalid = validateSale(cart, form, total).some((key) => key !== "payments" && key !== "overpaid" && key !== "discount");
    if (!invalid) {
      setAttempted(false);
      return moveTo("payment");
    }
    setAttempted(true);
    requestAnimationFrame(() => {
      const field = details.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]');
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: "center" });
    });
  }

  function sell(confirm: boolean) {
    setAttempted(true);
    if (!preview || reviewPrice || preview.coupon?.problem || submit.busy || validateSale(cart, form, total).length > 0) return;
    void sendSale({ ...toSaleRequest(cart, form, confirm), ...confirmedAmounts(preview) });
  }

  function sendSale(request?: PosSaleRequest) {
    return submit.run(async () => {
      setStaleSale(false);
      try {
        const order = await saleAttempt.send(request);
        if (!order) return;
        setSold(order);
      } catch (error) {
        if (error instanceof ApiError && "code" in error.problem && error.problem.code === "PRICE_CHANGED") {
          setStaleSale(true);
          setReviewPrice(true);
          setResult(null);
          setRetry(value => value + 1);
        }
        throw error;
      }
      requestAnimationFrame(() => heading.current?.scrollIntoView({ block: "start" }));
      onSold?.();
    }, t("sold.savedToast"));
  }

  // Keyboard shortcuts of the counter; the handler is replaced on every render, so it always sees the current cart and form.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = posShortcut(event, isTypingTarget(event.target));
      if (!shortcut || sold || saleAttempt.uncertain || event.repeat || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (shortcut === "help") setHelpOpen(true);
      else if (shortcut === "focusItems" || shortcut === "focusCustomer") {
        if (window.matchMedia("(width < 64rem)").matches) setStep(shortcut === "focusItems" ? "items" : "details");
        requestAnimationFrame(() => {
          const field = document.querySelector<HTMLInputElement>(`[data-focus="${shortcut === "focusItems" ? "pos-items" : "pos-customer"}"]`);
          field?.focus();
          field?.select();
        });
      } else if (shortcut === "fillCash") {
        if (!submit.busy && total !== null && paymentState(total, paidTotal(form.payments)).kind === "due") {
          setForm((current) => ({ ...current, payments: fillRemaining(current.payments, total) }));
        }
      } else if (cart.length > 0 && !submit.busy) {
        if (window.matchMedia("(width < 64rem)").matches && step !== "payment") review();
        else sell(shortcut === "confirm");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Keep the barcode / item search field ready on load and immediately after starting a new sale.
  useEffect(() => {
    if (sold || window.matchMedia("(pointer: coarse)").matches) return;
    const field = document.querySelector<HTMLInputElement>('[data-focus="pos-items"]');
    field?.focus();
  }, [sold]);

  function clearQuote() {
    previous.current = null;
    setReviewPrice(false);
    setStaleSale(false);
  }

  function reset() {
    clearQuote();
    setStep("items");
    setCart([]);
    setForm(EMPTY_POS_FORM);
    setResult(null);
    setAttempted(false);
    setSold(null);
  }

  return (
    <>
      <div className={`${PAGE_SURFACE} mb-3 flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 sm:mb-5 sm:gap-3 sm:px-5 sm:py-4`}>
        <div className="flex items-center gap-2">
          {!sold && !saleAttempt.uncertain && <SaleBack step={step} back={() => moveTo(step === "payment" ? "details" : "items")} busy={submit.busy} />}
          {!sold && <ScanBarcode className={`size-10 shrink-0 rounded-xl bg-primary p-2 text-on-primary shadow-xs sm:size-11 ${step === "items" ? "" : "hidden lg:block"}`} aria-hidden />}
          <h1 ref={heading} tabIndex={-1} className="scroll-mt-20 font-display text-h2 font-bold text-text outline-none sm:text-h1">
            <span className="lg:hidden">{t(!sold && step !== "items" ? (step === "details" ? "mobile.details" : "mobile.payment") : "title")}</span>
            <span className="hidden lg:inline">{t("title")}</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden lg:inline-flex"><IconButton icon={Keyboard} label={t("shortcuts.title")} variant="outline" aria-haspopup="dialog" onClick={() => setHelpOpen(true)} /></span>
          {onRecent ? (
            <IconButton onClick={onRecent} variant="outline" icon={Clock} label={t("recent")} tooltipAlign="end" className="max-sm:size-11" />
          ) : has("Sales.ViewOrders") ? (
            <Button href="/admin/orders?channel=Store" variant="outline" iconStart={Clock}>{t("recent")}</Button>
          ) : null}
        </div>
      </div>
      <PosShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      {saleAttempt.uncertain ? (
        <Alert tone="warning" title={t("retrySale.title")} action={(
          <Button loading={submit.busy} onClick={() => setRetryOpen(true)}>{t("retrySale.action")}</Button>
        )}>
          {t("retrySale.body")}
        </Alert>
      ) : sold ? <PosSold order={sold} canDeliver={has("Sales.ViewOrders") && (has("Sales.ApproveOrder") || has("Sales.FulfillStorePickup"))} onNewSale={reset} /> : (
        <div className="grid grid-cols-1 items-start gap-5 pb-24 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-0 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className={step === "payment" ? "hidden min-w-0 flex-col lg:flex lg:gap-5" : "flex min-w-0 flex-col lg:gap-5"}>
            <div className={step === "items" ? "" : "hidden lg:block"}>
              <PosPicker cart={cart} onAdd={(line) => setCart((current) => addToCart(current, line))} />
            </div>
            <div ref={details} className={`min-w-0 flex-col gap-4 max-lg:[&_input]:scroll-my-28 lg:flex lg:gap-5 ${step === "details" ? "flex" : "hidden"}`}>
              <PosCart cart={cart} preview={preview} below={below} errors={errors} onChange={(next) => {
                setCart(next);
                if (!next.length) {
                  clearQuote();
                  setResult(null);
                  setAttempted(false);
                  if (window.matchMedia("(width < 64rem)").matches) moveTo("items");
                  else setStep("items");
                }
              }} />
              <PosCustomer form={form} set={set} errors={errors}
                canPickSupplier={has("Sales.CreatePOS") && has("Sales.ViewCustomerContact") && has("Sales.SelectPosSupplier")}
                onPick={(customer) => setForm((current) => withCustomer(current, customer))}
                onSupplierPick={(supplier) => setForm((current) => withPosSupplier(current, supplier))} />
              <PosDelivery form={form} set={set} errors={errors} governorates={governorates} leadSources={leadSources} />
            </div>
          </div>
          <div className={step === "payment" ? "min-w-0 lg:sticky lg:top-20" : "hidden min-w-0 lg:sticky lg:top-20 lg:block"}>
            <PosSummary
              lineCount={cart.length} preview={preview} previewError={previewError}
              onRetry={retryPreview}
              reviewPrice={reviewPrice} onReviewed={() => setReviewPrice(false)}
              busy={submit.busy} saleError={staleSale ? null : describe(submit.errors, locale)} onSell={sell}
              couponCode={form.couponCode} onCouponCode={(code) => set("couponCode", code)}
            >
              <PosPayments form={form} set={set} errors={errors} total={total} />
            </PosSummary>
          </div>
        </div>
      )}
      {!sold && !saleAttempt.uncertain && cart.length > 0 && (
        <MobileSaleBar step={step} count={saleUnitCount(cart)} total={total} failed={!!previewError}
          busy={submit.busy} onNext={review} onRetry={retryPreview} />
      )}
      <ConfirmDialog open={retryOpen} title={t("retrySale.action")} body={t("retrySale.confirm")}
        confirmLabel={t("retrySale.action")} onClose={() => setRetryOpen(false)} onConfirm={() => sendSale()} />
      {submit.dialog}
    </>
  );
}
