"use client";

import { useRef, useState } from "react";
import { ApiError } from "@mas/api-client";
import { useLocale, useTranslations } from "next-intl";
import { SelectField } from "@/features/admin/kit/SelectField";
import { TextField } from "@/features/admin/kit/TextField";
import { formatEgp, joinValues } from "@/lib/format";
import type { MoneyAccount } from "../expenses/expenses-api";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { addOrderPayment, type Order, type OrderPaymentBody, type PickupCashAccount } from "./orders-api";
import { paymentAmountValid, STORE_PAYMENT_METHODS, type StorePaymentMethod } from "./order-rules";
import { useOrderAction } from "./use-order-action";
import { ArrowBackIcon, WalletIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";

export type PendingPayment = OrderPaymentBody & { method: StorePaymentMethod; idempotencyKey: string };

/** The parent is scoped to the order and its version. Reopening resumes an uncertain payment exactly. */
export function RecordPaymentDialog({ order, accounts, cashAccounts, pending, setPending, onUpdated, onStale, onClose }: {
  pending: PendingPayment | null;
  setPending: (attempt: PendingPayment | null) => void;
  order: Order;
  accounts: readonly MoneyAccount[] | null;
  cashAccounts?: readonly PickupCashAccount[];
  onUpdated: (order: Order) => void;
  onStale: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("admin.orders.payment.record");
  const locale = useLocale();
  const { submit, run } = useOrderAction({ onUpdated, onStale });
  const [step, setStep] = useState<"form" | "confirm">(pending ? "confirm" : "form");
  const [method, setMethod] = useState<StorePaymentMethod>(pending?.method ?? "Cash");
  const [account, setAccount] = useState(pending?.moneyAccountId ?? "");
  const [amount, setAmount] = useState(String(pending?.amount ?? order.remaining));
  const [note, setNote] = useState(pending?.note ?? "");
  const sending = useRef(false);
  const valid = paymentAmountValid(amount, order.remaining) && (!cashAccounts ||
    (method === "Cash" && order.fulfillmentMethod === "Pickup" && (!!pending || cashAccounts.some(a => a.id === account))));
  // Store methods share their names with the account kinds, so only the accounts that take this method are offered.
  const matching = accounts?.filter((entry) => entry.kind === method) ?? [];

  async function confirm() {
    if (sending.current || !valid) return;
    const attempt = pending ?? {
      idempotencyKey: crypto.randomUUID(),
      method, amount: Number(amount), note: note.trim() || null, rowVersion: order.rowVersion, moneyAccountId: account || null
    };
    setPending(attempt);
    sending.current = true;
    try {
      await run(async () => {
        try {
          const updated = await addOrderPayment(order.id, attempt);
          setPending(null);
          onClose();
          return updated;
        } catch (error) {
          const unknown = !(error instanceof ApiError) || error.status >= 500 || error.status === 408;
          if (!unknown) setPending(null);
          throw error;
        }
      }, t("done"));
    } finally {
      sending.current = false;
    }
  }

  return (
    <Dialog open onClose={() => { if (!sending.current) onClose(); }} title={t(cashAccounts ? "pickup" : "title")}>
      {step === "form" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) setStep("confirm");
          }}
        >
          {cashAccounts ? (
            <SelectField label={t("account")} name="moneyAccountId" value={account} onChange={setAccount}
              options={[{ value: "", label: t("chooseCash") }, ...cashAccounts.map(entry => ({ value: entry.id, label: entry.name }))]}
              error={submit.errors.fields.moneyAccountId} />
          ) : <SelectField
            label={t("method")} name="method" value={method} onChange={(value) => { setMethod(value as StorePaymentMethod); setAccount(""); }}
            options={STORE_PAYMENT_METHODS.map((value) => ({ value, label: t(`methods.${value}`) }))} error={submit.errors.fields.method}
          />}
          {!cashAccounts && accounts !== null ? (
            <SelectField
              label={t("account")} name="moneyAccountId" value={account} onChange={setAccount}
              options={[{ value: "", label: t("defaultAccount") }, ...matching.map((entry) => ({ value: entry.id, label: joinValues([entry.name, formatEgp(entry.balance, locale)], locale) }))]}
              error={submit.errors.fields.moneyAccountId}
            />
          ) : null}
          <TextField label={t("amount")} name="amount" type="number" ltr value={amount} onChange={setAmount} error={submit.errors.fields.amount} />
          <p className="m-0 text-xs text-text-3">{t("hint", { amount: formatEgp(order.remaining, locale) })}</p>
          <TextField label={t("note")} name="note" value={note} onChange={(value) => setNote(value.slice(0, 500))} error={submit.errors.fields.note} />
          <FormMessage message={submit.errors.general} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" variant="primary" icon={WalletIcon} disabled={!valid}>{t("review")}</Button>
          </div>
          {submit.dialog}
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm">{t("confirmLine", { amount: formatEgp(Number(amount), locale), method: t(`adverbs.${method}`), reference: order.reference })}</p>
          {cashAccounts && <p className="m-0 rounded-xl bg-primary-soft p-3 text-small font-semibold">{t("account")} · <bdi>{cashAccounts.find(a => a.id === account)?.name ?? t("unconfirmed")}</bdi></p>}
          <FormMessage message={pending && !submit.busy ? t("unconfirmed") : submit.errors.general} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button icon={ArrowBackIcon} disabled={submit.busy || !!pending} onClick={() => setStep("form")}>{t("back")}</Button>
            <Button variant="primary" icon={WalletIcon} loading={submit.busy} onClick={() => void confirm()}>{t("confirm")}</Button>
          </div>
          {submit.dialog}
        </div>
      )}
    </Dialog>
  );
}
