"use client";

import { Banknote, Building2, Plus, Smartphone, WalletCards, X, Zap, type LucideIcon } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { Select } from "@/components/ds/Select";
import { formatEgp } from "@/lib/format";
import { STORE_PAYMENT_METHODS, type StorePaymentMethod } from "../orders/order-rules";
import { MoneyInput, usePosError, type SetForm } from "./pos-parts";
import { fillRemaining, moneyValid, paidTotal, paymentState, type PaymentRow, type PosField, type PosForm } from "./pos-rules";

interface PosPaymentsProps {
  form: PosForm;
  set: SetForm;
  errors: readonly PosField[];
  /** The server's total for the cart (after the discount); null before the first preview. */
  total: number | null;
}

/** One icon per method, so the cashier reads a row at a glance. */
const METHOD_ICON: Record<StorePaymentMethod, LucideIcon> = { Cash: Banknote, InstaPay: Zap, Wallet: Smartphone, BankTransfer: Building2 };

function Line({ label, children, tone }: { label: string; children: ReactNode; tone?: "due" | "done" | "error" }) {
  const color = tone === "due" ? "text-warning" : tone === "done" ? "text-success" : tone === "error" ? "text-danger" : "text-text";
  return (
    <div className="flex min-h-10 items-center justify-between gap-3">
      <dt className="text-body text-text-2">{label}</dt>
      <dd className={`m-0 text-end font-price font-semibold tabular-nums ${color}`}>{children}</dd>
    </div>
  );
}

/** How the customer pays: one row per method (several rows split the payment), the discount, and paid / remaining against the total. */
export function PosPayments({ form, set, errors, total }: PosPaymentsProps) {
  const t = useTranslations("admin.pos.payments");
  const methods = useTranslations("admin.orders.methods");
  const locale = useLocale();
  const error = usePosError(errors);
  const nextKey = useRef(1);
  const rows = form.payments;
  const paid = paidTotal(rows);
  const state = paymentState(total, paid);
  const egp = (amount: number) => <span dir="ltr">{formatEgp(amount, locale)}</span>;
  const setRows = (next: PaymentRow[]) => set("payments", next);
  const patch = (key: string, change: Partial<PaymentRow>) => setRows(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const problems = (["payments", "overpaid", "discount"] as const).map(error).filter((message) => message !== null);

  return (
    <section aria-label={t("title")} className="flex flex-col gap-3">
      <h2 className="font-display text-h3 text-text">{t("title")}</h2>
      <ul aria-label={t("methods")} className="m-0 flex list-none flex-col gap-2 p-0">
        {rows.map((row) => {
          const Icon = METHOD_ICON[row.method];
          return (
            <li key={row.key} className="grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-md border border-border bg-surface-2 p-2">
              <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-surface text-link">
                <Icon className="size-5" strokeWidth={1.75} />
              </span>
              <div className="grid min-w-0 grid-cols-2 gap-2">
                <Select
                  label={t("method")}
                  hideLabel
                  value={row.method}
                  onChange={(event) => patch(row.key, { method: event.target.value as PaymentRow["method"] })}
                >
                  {STORE_PAYMENT_METHODS.map((method) => <option key={method} value={method}>{methods(method)}</option>)}
                </Select>
                <MoneyInput
                  label={t("amount")}
                  placeholder={t("amount")}
                  value={row.amount}
                  onChange={(amount) => patch(row.key, { amount })}
                  invalid={row.amount.trim() !== "" && !moneyValid(row.amount)}
                  className="w-full min-w-0"
                />
              </div>
              {rows.length > 1 ? (
                <IconButton icon={X} label={t("remove")} variant="ghost" size="sm" onClick={() => setRows(rows.filter((other) => other.key !== row.key))} />
              ) : (
                <span aria-hidden className="size-8" />
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" iconStart={Plus} onClick={() => setRows([...rows, { key: `p${nextKey.current++}`, method: "Cash", amount: "" }])}>{t("add")}</Button>
        {state.kind === "due" ? <Button size="sm" variant="outline" iconStart={WalletCards} onClick={() => setRows(fillRemaining(rows, total ?? 0))}>{t("fill")}</Button> : null}
      </div>

      <dl aria-label={t("summary")} className="m-0 flex flex-col divide-y divide-border rounded-md border border-border px-3 py-1">
        <Line label={t("discount")}>
          <MoneyInput label={t("discount")} placeholder="0" value={form.discount} onChange={(value) => set("discount", value)} invalid={error("discount") !== null} className="w-28 font-normal" />
        </Line>
        <Line label={t("total")}>{total === null ? <span className="text-body font-normal text-text-3">{t("unpriced")}</span> : egp(total)}</Line>
        <Line label={t("paid")}>{egp(paid)}</Line>
        {state.kind === "due" ? <Line label={t("remaining")} tone="due">{egp(state.amount)}</Line> : null}
        {state.kind === "settled" ? <Line label={t("remaining")} tone="done">{t("settled")}</Line> : null}
        {state.kind === "over" ? <Line label={t("over")} tone="error">{egp(state.amount)}</Line> : null}
      </dl>
      {problems.map((message) => <p key={message} role="alert" className="text-caption text-danger">{message}</p>)}
    </section>
  );
}
