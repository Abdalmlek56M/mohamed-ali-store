"use client";

import { Banknote, Building2, Plus, Smartphone, WalletCards, X, Zap, type LucideIcon } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { Kbd } from "@/components/ds/Kbd";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatEgp } from "@/lib/format";
import { STORE_PAYMENT_METHODS, type StorePaymentMethod } from "../orders/order-rules";
import { MoneyInput, SaleHeading, usePosError, type SetForm } from "./pos-parts";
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
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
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
      <SaleHeading icon={WalletCards} title={t("title")} />
      <ul aria-label={t("methods")} className="m-0 flex list-none flex-col gap-2.5 p-0">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-col gap-2.5 rounded-2xl bg-surface-2/70 p-3 ring-1 ring-border/60">
            <div role="group" aria-label={t("method")} className="grid grid-cols-2 gap-1.5">
              {STORE_PAYMENT_METHODS.map((method) => {
                const Icon = METHOD_ICON[method];
                const active = row.method === method;
                return (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={active}
                    onClick={() => patch(row.key, { method })}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-start text-caption font-semibold transition-all duration-200 ease-standard ${
                      active
                        ? "bg-primary-soft text-link ring-2 ring-primary shadow-2xs"
                        : "bg-surface text-text-2 ring-1 ring-border/70 hover:bg-surface-3/60 hover:text-text"
                    }`}
                  >
                    <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{methods(method)}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <MoneyInput
                label={t("amount")}
                placeholder={t("amount")}
                value={row.amount}
                onChange={(amount) => patch(row.key, { amount })}
                invalid={row.amount.trim() !== "" && !moneyValid(row.amount)}
                className="w-full min-w-0 flex-1"
              />
              {rows.length > 1 ? (
                <IconButton icon={X} label={t("remove")} variant="ghost" className="size-11 shrink-0" onClick={() => setRows(rows.filter((other) => other.key !== row.key))} />
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" className="min-h-11 whitespace-normal px-2" iconStart={Plus} onClick={() => setRows([...rows, { key: `p${nextKey.current++}`, method: "Cash", amount: "" }])}>{t("add")}</Button>
        <Button size="sm" variant="secondary" className="min-h-11 whitespace-normal px-2" disabled={state.kind !== "due"} onClick={() => setRows(fillRemaining(rows, total ?? 0))}>
          <span>{t("fill")}</span>
          <span className="hidden xl:inline-flex" dir="ltr"><Kbd>F8</Kbd></span>
        </Button>
      </div>

      <dl aria-label={t("summary")} className="m-0 flex flex-col divide-y divide-border/70 rounded-2xl bg-surface-2/50 px-3.5 py-1.5 ring-1 ring-border/60">
        <Line label={t("discount")}>
          <MoneyInput label={t("discount")} placeholder="0" value={form.discount} onChange={(value) => set("discount", value)} invalid={error("discount") !== null} className="w-28 font-normal" />
        </Line>
        {total === null ? <Line label={t("total")}><span className="text-body font-normal text-text-3">{t("unpriced")}</span></Line> : null}
        <Line label={t("paid")}>{egp(paid)}</Line>
        {state.kind === "due" ? <Line label={t("remaining")} tone="due">{egp(state.amount)}</Line> : null}
        {state.kind === "settled" ? <Line label={t("remaining")} tone="done">{t("settled")}</Line> : null}
        {state.kind === "over" ? <Line label={t("over")} tone="error">{egp(state.amount)}</Line> : null}
      </dl>
      {problems.map((message) => <p key={message} role="alert" className="text-caption text-danger">{message}</p>)}
    </section>
  );
}
