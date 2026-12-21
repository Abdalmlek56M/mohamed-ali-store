"use client";

import { ApiError } from "@mas/api-client";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { isConflict } from "@/lib/api/conflict";
import { formatDate, formatEgp } from "@/lib/format";
import { Button } from "../kit/Button";
import { Pager } from "../kit/Pager";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { TextField } from "../kit/TextField";
import { useAdminQuery } from "../kit/use-admin-query";
import { useSubmit } from "../kit/use-submit";
import { paymentAmountValid } from "../orders/order-rules";
import { applySupplierCredit, supplierCredits, type Purchase } from "./purchases-api";

type Target = { sellerId: string; purchase?: never } | {
  purchase: Purchase;
  onUpdated: (purchase: Purchase) => void;
  onStale: () => void;
};

export function SupplierCreditDialog(props: Target & { onClose: () => void }) {
  const messages = useTranslations("admin.commissions");
  const t = useTranslations("admin.purchases.credit");
  const locale = useLocale();
  const sellerId = props.purchase ? props.purchase.seller.id : props.sellerId;
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => supplierCredits(sellerId, page, signal), [sellerId, page]);
  const { state, retry } = useAdminQuery(load);
  const ledger = state.status === "ready" && state.data.sellerId === sellerId ? state.data : null;
  const submit = useSubmit();
  const [amount, setAmount] = useState("");
  const [changed, setChanged] = useState(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const due = props.purchase?.remaining ?? 0;
  const limit = Math.min(ledger?.availableCredit ?? 0, due);
  const valid = paymentAmountValid(amount, limit);
  const money = (value: number | null | undefined) => value == null ? "—" : formatEgp(value, locale);

  async function apply() {
    if (!props.purchase || !valid || submit.busy || !ledger) return;
    const { purchase, onUpdated, onStale } = props;
    const signature = JSON.stringify([purchase.id, purchase.rowVersion, Number(amount)]);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    const { key } = attempt.current;
    setChanged(false);
    await submit.run(async () => {
      try {
        const updated = await applySupplierCredit(purchase, Number(amount), key);
        props.onClose();
        onUpdated(updated);
      } catch (error) {
        if (error instanceof ApiError && error.problem.code === "IDEMPOTENCY_KEY_CONFLICT")
          throw new ApiError(409, { title: messages("keyConflict") });
        if (error instanceof ApiError && error.problem.code === "INSUFFICIENT_SUPPLIER_CREDIT") {
          setChanged(true);
          retry();
        } else if (isConflict(error)) {
          props.onClose();
          onStale();
        }
        throw error;
      }
    }, t("done"));
  }

  return (
    <Dialog open title={t(props.purchase ? "open" : "title")} onClose={() => { if (!submit.busy) props.onClose(); }}>
      {state.status === "loading" ? <p role="status">{t("loading")}</p> :
        !ledger || ledger.availableCredit == null ? (
          <div role="alert">{t("error")} <Button onClick={retry}>{t("retry")}</Button></div>
        ) : (
          <div className="flex flex-col gap-4 text-small">
            <dl className="m-0 grid grid-cols-2 gap-2 rounded-xl bg-surface-2 p-3">
              {([["available", ledger.availableCredit], ["used", ledger.usedTotal],
                ["issued", ledger.issuedTotal], ["reversed", ledger.reversedTotal]] as const).map(([key, value]) => (
                <div key={key}><dt className="text-text-2">{t(key)}</dt>
                  <dd className="m-0 font-price font-semibold"><bdi>{money(value)}</bdi></dd>
                </div>
              ))}
            </dl>
            {props.purchase && (limit > 0 ? (
              <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void apply(); }}>
                <bdi className="font-semibold">{props.purchase.seller.name}</bdi>
                <TextField label={t("amount")} type="number" name="amount" step="0.01" ltr value={amount}
                  onChange={setAmount} error={amount && !valid ? t("invalid") : submit.errors.fields.amount} />
                <span className="text-text-2">{t("limit", { limit: money(limit) })}</span>
                {valid && <span role="status">{t("after", { amount: money((Math.round(due * 100) - Math.round(Number(amount) * 100)) / 100) })}</span>}
                <FormMessage message={changed ? t("stale") : submit.errors.general ?? null} />
                <Button type="submit" variant="primary" loading={submit.busy} disabled={!valid}>{t("apply")}</Button>
              </form>
            ) : <span role="status">{t("empty")}</span>)}
            {ledger.totalEntries > 0 && (
              <details open={!props.purchase || page > 1}>
                <summary className="cursor-pointer py-2 font-semibold">{t("history")} · {ledger.totalEntries}</summary>
                <ul className="m-0 list-none divide-y divide-border p-0">
                  {ledger.entries.map(row => {
                    const key = (["Issued", "Applied", "Reversed"] as const).find(value => value === row.entryType);
                    return (
                      <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                          <span>{t(key ?? "other")}</span>
                          <time className="text-caption text-text-2" dateTime={row.createdAtUtc}>{formatDate(row.createdAtUtc, locale)}</time>
                          {row.reference && <bdi>{row.reference}</bdi>}
                        </div>
                        <bdi className="font-price">{money(row.amount)}</bdi>
                      </li>
                    );
                  })}
                </ul>
                {ledger.totalEntries > ledger.pageSize && <Pager info={{ page, pageSize: ledger.pageSize, total: ledger.totalEntries }} onPage={setPage} />}
              </details>
            )}
          </div>
        )}
    </Dialog>
  );
}
