"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { ApiError } from "@mas/api-client";
import { formatEgp } from "@/lib/format";
import { Button } from "../kit/Button";
import { Dialog } from "../kit/Dialog";
import { SelectField } from "../kit/SelectField";
import { TextField } from "../kit/TextField";
import { useToast } from "../kit/Toast";
import { useAdminQuery } from "../kit/use-admin-query";
import { paymentAmountValid } from "../orders/order-rules";
import { SELLER_PAYMENT_METHODS } from "../purchases/purchase-rules";
import { fetchAccounts } from "../accounts/accounts-api";
import { usePermissions } from "../use-permissions";
import { amountInput } from "./commission-rules";
import { pay, type Statement, type Payment } from "./commissions-api";

export function PayoutDialog({ data, onClose }: { data: Statement; onClose: (refresh: boolean) => void }) {
  const t = useTranslations("admin.commissions");
  const money = useTranslations("admin.purchases.sellerPayment");
  const locale = useLocale();
  const toast = useToast();
  const { has } = usePermissions();
  const accountsVisible = has("Finance.ViewVaults");
  const { state, retry } = useAdminQuery(accountsVisible ? fetchAccounts : null);
  const [method, setMethod] = useState("Cash");
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [request, setRequest] = useState<Payment | null>(null);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [rejected, setRejected] = useState(false);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const accounts = state.status === "ready" ? state.data.filter(row => row.isActive && row.kind === method) : [];
  const selected = accounts.find(row => row.id === account);
  const valid = paymentAmountValid(amount, data.payableBalance) && (!accountsVisible || !!selected);
  const methodLabel = money(`methods.${SELLER_PAYMENT_METHODS.find(key => key === method) ?? "Cash"}`);
  const close = () => { if (!lock.current) onClose(uncertain || rejected); };

  async function confirm() {
    if (lock.current || !request || !has("Finance.Disburse")) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await pay(data.beneficiary.id, request);
      toast(t("paidDone"));
      onClose(true);
    } catch (error) {
      if (error instanceof ApiError && error.problem.code === "INSUFFICIENT_ACCOUNT_BALANCE") {
        setError(money("insufficient"));
      } else if (error instanceof ApiError && [400, 403, 404, 409].includes(error.status)) {
        setRejected(true);
        setError(t(error.problem.code === "IDEMPOTENCY_KEY_CONFLICT" ? "keyConflict" : "conflict"));
      } else {
        setUncertain(true);
        setError(t("uncertain"));
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog open title={t("pay")} onClose={close}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 p-3 text-small">
          <bdi className="font-semibold [overflow-wrap:anywhere]">{data.beneficiary.name}</bdi>
          <span>{t("due")} · <bdi className="font-price">{formatEgp(data.payableBalance, locale)}</bdi></span>
        </div>
        {request ? (
          <dl className="m-0 grid gap-3 text-small">
            {[[t("amount"), formatEgp(request.amount, locale)], [t("method"), methodLabel],
              [t("debit"), selected?.name ?? money("defaultAccount")], [t("reference"), request.reference],
              [t("balanceAfter"), formatEgp((Math.round(data.payableBalance * 100) - Math.round(request.amount * 100)) / 100, locale)]
            ].map(([label, value]) => value ? (
              <div key={label} className="flex flex-wrap justify-between gap-2">
                <dt className="text-text-2">{label}</dt><dd className="m-0 font-semibold [overflow-wrap:anywhere]"><bdi>{value}</bdi></dd>
              </div>
            ) : null)}
          </dl>
        ) : (
          <>
            <TextField label={t("amount")} name="amount" inputMode="decimal" ltr value={amount} onChange={value => setAmount(amountInput(value))}
              error={amount && !paymentAmountValid(amount, data.payableBalance) ? t("invalidAmount") : null} />
            <SelectField name="method" label={t("method")} value={method}
              options={SELLER_PAYMENT_METHODS.map(value => ({ value, label: money(`methods.${value}`) }))}
              onChange={next => { setMethod(next); setAccount(""); }} />
            {accountsVisible && (state.status === "error" ?
              <div role="alert">{money("accountError")} <Button onClick={retry}>{t("retry")}</Button></div> :
              <SelectField name="account" label={t("debit")} value={account} onChange={setAccount}
                disabled={state.status === "loading"}
                options={[{ value: "", label: state.status === "loading" ? t("loading") : accounts.length ? t("choose") : money("accountMissing"), disabled: true },
                  ...accounts.map(row => ({ value: row.id, label: row.name }))]} />)}
            <TextField name="reference" label={t("reference")} value={reference} onChange={setReference} maxLength={120} />
          </>
        )}
        <p className="m-0 text-small text-text-2">{t("fifo")}</p>
        {error && <div role="alert" className="text-small text-danger">{error}</div>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={() => {
            if (!request || uncertain || rejected) close();
            else { setRequest(null); setError(""); }
          }}>{t(uncertain || rejected ? "close" : request ? "edit" : "cancel")}</Button>
          {rejected ? null : request ? (
            <Button variant="primary" loading={busy} onClick={() => void confirm()}>{t(uncertain ? "retry" : "confirmPay")}</Button>
          ) : (
            <Button variant="primary" disabled={!valid} onClick={() => setRequest({
              amount: Number(amount), method, moneyAccountId: account || null,
              reference: reference.trim() || null, idempotencyKey: crypto.randomUUID()
            })}>{t("reviewPay")}</Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
