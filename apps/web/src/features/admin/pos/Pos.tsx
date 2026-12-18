"use client";

import { useStoreChanges } from "@/lib/use-store-changes";
import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { listSeparator } from "@/lib/format";
import { toFormErrors, type FormErrors } from "../kit/form-errors";
import { useSubmit } from "../kit/use-submit";
import type { Order } from "../orders/orders-api";
import { usePermissions } from "../use-permissions";
import { createSale, previewSale, type PosPreview } from "./pos-api";
import { PosCart } from "./PosCart";
import { PosCustomer } from "./PosCustomer";
import { PosDelivery, type Governorate } from "./PosDelivery";
import { PosPayments } from "./PosPayments";
import { PosPicker } from "./PosPicker";
import { PosSold } from "./PosSold";
import { PosShortcutsDialog } from "./PosShortcutsDialog";
import { PosSummary } from "./PosSummary";
import { isTypingTarget, posShortcut } from "./pos-shortcuts";
import type { SetForm } from "./pos-parts";
import { addToCart, EMPTY_POS_FORM, fillRemaining, sendableLines, toSaleRequest, validateSale, withCustomer, type CartLine, type PosForm } from "./pos-rules";
import { Check, Clock, Keyboard } from "lucide-react";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { formatEgp } from "@/lib/format";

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
  const [cart, setCart] = useState<CartLine[]>([]);
  const [form, setForm] = useState<PosForm>(EMPTY_POS_FORM);
  const [result, setResult] = useState<{ request: string; preview: PosPreview | null; error: string | null } | null>(null);
  const [retry, setRetry] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const [sold, setSold] = useState<Order | null>(null);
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
      previewSale(JSON.parse(request)).then(
        (answer) => {
          if (!current) return;
          setResult({ request, preview: answer, error: null });
        },
        (error) => current && setResult({ request, preview: null, error: describe(toFormErrors(error, failed), locale) ?? failed })
      );
    }, PREVIEW_DELAY_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [priced, request, failed, locale, retry]);

  function sell(confirm: boolean) {
    setAttempted(true);
    if (!preview || submit.busy || validateSale(cart, form, total).length > 0) return;
    void submit.run(async () => {
      setSold(await createSale(toSaleRequest(cart, form, confirm)));
      onSold?.();
    }, t("sold.savedToast"));
  }

  // Keyboard shortcuts of the counter; the handler is replaced on every render, so it always sees the current cart and form.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const shortcut = posShortcut(event, isTypingTarget(event.target));
      if (!shortcut || sold || event.repeat || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (shortcut === "help") setHelpOpen(true);
      else if (shortcut === "focusItems" || shortcut === "focusCustomer") {
        const field = document.querySelector<HTMLInputElement>(`[data-focus="${shortcut === "focusItems" ? "pos-items" : "pos-customer"}"]`);
        field?.focus();
        field?.select();
      } else if (shortcut === "fillCash") {
        if (total !== null && total > 0) {
          setForm((current) => ({ ...current, payments: fillRemaining(current.payments, total) }));
        }
      } else if (cart.length > 0 && !submit.busy) sell(shortcut === "confirm");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Keep the barcode / item search field ready on load and immediately after starting a new sale.
  useEffect(() => {
    if (sold) return;
    const field = document.querySelector<HTMLInputElement>('[data-focus="pos-items"]');
    field?.focus();
  }, [sold]);

  function reset() {
    setCart([]);
    setForm(EMPTY_POS_FORM);
    setResult(null);
    setAttempted(false);
    setSold(null);
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-h2 text-text">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <IconButton icon={Keyboard} label={t("shortcuts.title")} variant="outline" aria-haspopup="dialog" onClick={() => setHelpOpen(true)} />
          {onRecent ? (
            <Button onClick={onRecent} variant="outline" iconStart={Clock}>{t("recent")}</Button>
          ) : has("Sales.ViewOrders") ? (
            <Button href="/admin/orders?channel=Store" variant="outline" iconStart={Clock}>{t("recent")}</Button>
          ) : null}
        </div>
      </div>
      <PosShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      {sold ? <PosSold order={sold} canDeliver={has("Sales.ApproveOrder")} onNewSale={reset} /> : (
        <div className="grid items-start gap-5 pb-24 lg:grid-cols-[minmax(0,1fr)_340px] lg:pb-0 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex min-w-0 flex-col gap-5">
            <PosPicker onAdd={(line) => setCart((current) => addToCart(current, line))} />
            <PosCart cart={cart} below={below} errors={errors} onChange={setCart} />
            <PosCustomer form={form} set={set} errors={errors} onPick={(customer) => setForm((current) => withCustomer(current, customer))} />
            <PosDelivery form={form} set={set} errors={errors} governorates={governorates} leadSources={leadSources} />
          </div>
          <div className="lg:sticky lg:top-20">
            <PosSummary
              lineCount={cart.length} preview={preview} previewError={previewError}
              onRetry={() => { setResult(null); setRetry((value) => value + 1); }}
              busy={submit.busy} saleError={describe(submit.errors, locale)} onSell={sell}
              couponCode={form.couponCode} onCouponCode={(code) => set("couponCode", code)}
            >
              <PosPayments form={form} set={set} errors={errors} total={total} />
            </PosSummary>
          </div>
        </div>
      )}
      {sold ? null : (
        <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-border bg-surface px-4 py-3 shadow-md lg:hidden">
          <div className="flex flex-col">
            <span className="text-caption text-text-2">{t("summary.total")}</span>
            <span dir="ltr" className="font-price text-h3 font-bold text-text">{total === null ? "—" : formatEgp(total, locale)}</span>
          </div>
          <Button variant="primary" size="lg" iconStart={Check} loading={submit.busy} disabled={!preview} onClick={() => sell(true)}>
            {t("summary.confirm")}
          </Button>
        </div>
      )}
      {submit.dialog}
    </>
  );
}
