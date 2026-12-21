"use client";

import { ApiError } from "@mas/api-client";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { useToast } from "../kit/Toast";
import { SupplierCreditDialog } from "./SupplierCreditDialog";
import { DisbursementAccount } from "./DisbursementAccount";
import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SelectField } from "@/features/admin/kit/SelectField";
import { TextField } from "@/features/admin/kit/TextField";
import { WalletIcon } from "@/components/ds/icons";
import { isConflict } from "@/lib/api/conflict";
import { formatDate, formatEgp } from "@/lib/format";
import { Button } from "../kit/Button";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { SectionCard } from "../kit/SectionCard";
import { useSubmit } from "../kit/use-submit";
import { paymentAmountValid } from "../orders/order-rules";
import { usePermissions } from "../use-permissions";
import { postBill, paySeller, type Purchase } from "./purchases-api";
import { SELLER_PAYMENT_METHODS, type SellerPaymentMethod } from "./purchase-rules";

/** What is still owed to the seller of a received purchase, and a dialog to pay it (the money leaves the chosen kind of account). */
export function SellerPaymentCard({ purchase, onUpdated, onStale }: { purchase: Purchase; onUpdated: (purchase: Purchase) => void; onStale: () => void }) {
  const messages = useTranslations("admin.commissions");
  const t = useTranslations("admin.purchases.sellerPayment");
  const credit = useTranslations("admin.purchases.credit");
  const [creditOpen, setCreditOpen] = useState(false);
  const toast = useToast();
  const locale = useLocale();
  const [account, setAccount] = useState("");
  const [reference, setReference] = useState("");
  const [posting, setPosting] = useState(false);
  const [short, setShort] = useState(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const { has } = usePermissions();
  const submit = useSubmit();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<SellerPaymentMethod>("Cash");
  const [amount, setAmount] = useState(String(purchase.remaining ?? ""));
  if (!["Received", "PartiallyReceived"].includes(purchase.status) || !has("Inventory.ViewCosts") || purchase.remaining == null || purchase.paidAmount == null) return null;
  const needsPosting = purchase.isBillPosted === false;
  const canPay = has("Finance.Disburse") && (purchase.isBillPosted == null
    ? has("Purchasing.ReceiveGoods")
    : !needsPosting || has("Purchasing.PostBill"));
  const valid = paymentAmountValid(amount, purchase.remaining);

  async function post() {
    if (!needsPosting || !has("Purchasing.PostBill")) return;
    try {
      onUpdated(await postBill(purchase));
      toast(t("postedDone"));
    } catch (error) {
      if (isConflict(error)) onStale();
      toast(error instanceof ApiError ? error.problem.title || t("failed") : t("failed"), "error");
      throw error;
    }
  }

  async function confirm() {
    if (!canPay || !valid || submit.busy) return;
    const payment = { amount: Number(amount), method, moneyAccountId: account || null, reference: reference.trim() || null };
    const signature = JSON.stringify([purchase.id, purchase.rowVersion, payment]);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    const idempotencyKey = attempt.current.key;
    setShort(false);
    await submit.run(async () => {
      try {
        onUpdated(await paySeller(purchase, { ...payment, idempotencyKey }));
        attempt.current = null;
      } catch (error) {
        if (error instanceof ApiError && error.problem.code === "IDEMPOTENCY_KEY_CONFLICT")
          throw new ApiError(409, { title: messages("keyConflict") });
        if (error instanceof ApiError && error.problem.code === "INSUFFICIENT_ACCOUNT_BALANCE") setShort(true);
        else if (isConflict(error)) onStale();
        throw error;
      }
      setOpen(false);
    }, t("done"));
  }

  return (
    <SectionCard
      title={t("title")} icon={WalletIcon}
      actions={canPay && purchase.remaining > 0 ? <Button variant="primary" icon={WalletIcon} onClick={() => { setAmount(String(purchase.remaining)); setMethod("Cash"); setReference(""); setAccount(""); setShort(false); setOpen(true); }}>{t("button")}</Button> : null}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-small">
        <span className={needsPosting ? "font-medium text-text-2" : "font-semibold text-success"}>{t(needsPosting ? "pending" : "posted")}</span>
        {needsPosting && has("Purchasing.PostBill") && <Button onClick={() => setPosting(true)}>{t("post")}</Button>}
      </div>
      <ConfirmDialog open={posting} title={t("post")} body={t("postBody")} confirmLabel={t("post")} onConfirm={post} onClose={() => setPosting(false)} />
      <dl className="m-0 grid grid-cols-2 gap-3 text-sm">
        <div className="flex flex-col gap-0.5"><dt className="text-xs text-text-3">{t("paid")}</dt><dd className="m-0 font-bold">{formatEgp(purchase.paidAmount, locale)}</dd></div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-text-3">{t("remaining")}</dt>
          <dd className={`m-0 font-bold ${purchase.remaining > 0 ? "text-link" : ""}`}>{purchase.remaining > 0 ? formatEgp(purchase.remaining, locale) : t("settled")}</dd>
        </div>
      </dl>
      {(purchase.creditAppliedAmount ?? 0) > 0 && (
        <div className="flex flex-wrap justify-between gap-2 text-small">
          <span>{t("creditApplied")}</span><bdi className="font-price">{formatEgp(purchase.creditAppliedAmount ?? 0, locale)}</bdi>
        </div>
      )}
      {purchase.remaining > 0 && has("Purchasing.View") && has("Purchasing.PostBill") && (
        <div>
          <Button onClick={() => setCreditOpen(true)}>{credit("open")}</Button>
          {creditOpen && <SupplierCreditDialog purchase={purchase} onUpdated={onUpdated} onStale={onStale} onClose={() => setCreditOpen(false)} />}
        </div>
      )}
      {needsPosting && purchase.remaining > 0 && has("Finance.Disburse") && (
        <p role="status" className="m-0 text-small text-text-2">{t(canPay ? "postsOnPayment" : "needsPosting")}</p>
      )}
      {purchase.payments?.length ? (
        <details className="rounded-xl bg-surface-2 px-3 text-small">
          <summary className="cursor-pointer py-3 font-semibold">{t("history")} · {purchase.payments.length}</summary>
          <ul className="m-0 list-none divide-y divide-border p-0">
            {purchase.payments.map(row => {
              const key = SELLER_PAYMENT_METHODS.find(value => value === row.method);
              return (
                <li className="flex flex-wrap items-center justify-between gap-2 py-3" key={row.id}>
                  <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
                    <span>{row.method === "CreditApplied" ? t("creditApplied") : key ? t(`methods.${key}`) : t("unknown")}{row.isAdvance && " · " + t("advance")}</span>
                    <time dateTime={row.occurredOn} className="text-caption text-text-2">{formatDate(row.occurredOn, locale)}</time>
                    {row.reference && <bdi>{row.reference}</bdi>}
                  </div>
                  {row.amount != null && <bdi className="font-price font-bold">{formatEgp(row.amount, locale)}</bdi>}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
      {canPay && open ? (
        <Dialog open onClose={() => { if (!submit.busy) setOpen(false); }} title={t("dialogTitle")}>
          <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); if (valid) void confirm(); }}>
            <SelectField
              label={t("method")} name="method" value={method} onChange={(value) => { setMethod(value as SellerPaymentMethod); setAccount(""); setShort(false); }}
              options={SELLER_PAYMENT_METHODS.map((value) => ({ value, label: t(`methods.${value}`) }))} error={submit.errors.fields.method}
            />
            <DisbursementAccount method={method} value={account} onChange={(id) => { setAccount(id); setShort(false); }} />
            <TextField label={t("reference")} name="reference" value={reference} onChange={setReference} maxLength={120} error={submit.errors.fields.reference} />
            <TextField label={t("amount")} name="amount" type="number" ltr value={amount} onChange={(value) => { setAmount(value); setShort(false); }} error={amount && !valid ? t("invalid") : submit.errors.fields.amount} />
            <p className="m-0 text-xs text-text-3">{t("hint", { amount: formatEgp(purchase.remaining, locale) })}</p>
            {valid ? <p className="m-0 text-sm">{t("confirmLine", { amount: formatEgp(Number(amount), locale), seller: purchase.seller.name, method: t(`methods.${method}`) })}</p> : null}
            {needsPosting && <p className="m-0 text-small text-text-2">{t("postsOnPayment")}</p>}
            <FormMessage message={short ? t("insufficient") : submit.errors.general ?? submit.errors.fields.moneyAccountId ?? null} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" disabled={submit.busy} onClick={() => setOpen(false)}>{t("cancel")}</Button>
              <Button type="submit" variant="primary" icon={WalletIcon} loading={submit.busy} disabled={!valid}>{t("confirm")}</Button>
            </div>
            {submit.dialog}
          </form>
        </Dialog>
      ) : null}
    </SectionCard>
  );
}
