"use client";

import { ApiError } from "@mas/api-client";
import { BanknoteArrowDown, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ds/Button";
import { formatDateTime, formatEgp } from "@/lib/format";
import type { MoneyAccount } from "../expenses/expenses-api";
import { Dialog } from "../kit/Dialog";
import { isStepUpRequired } from "../kit/form-errors";
import { SelectField } from "../kit/SelectField";
import { useStepUp } from "../kit/StepUpDialog";
import { TextAreaField } from "../kit/TextAreaField";
import { useToast } from "../kit/Toast";
import { usePermissions } from "../use-permissions";
import { canRefundBeforeDelivery, netCollected, refundIssue } from "./order-rules";
import { refundBeforeDelivery, type RefundAttempt } from "./orders-api";
import type { OrderActionProps } from "./use-order-action";

type Issue = ReturnType<typeof refundIssue> | "unknown" | "denied";

/** The API computes the disbursement. Keep the exact request for retries after an ambiguous response. */
export function PreDeliveryRefund({ order, accounts, onUpdated, onStale }: OrderActionProps & { accounts: MoneyAccount[] | null }) {
  const t = useTranslations("admin.orders.refund");
  const locale = useLocale();
  const { has } = usePermissions();
  const stepUp = useStepUp();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [account, setAccount] = useState("");
  const [pending, setPending] = useState<RefundAttempt | null>(null);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = has("Finance.Disburse") && canRefundBeforeDelivery(order);
  const access = has("Finance.ViewVaults");
  const active = accounts?.find(entry => entry.id === account);
  const reload = issue && issue !== "unknown" && issue !== "insufficient";
  const valid = !!active && reason.trim().length >= 5 && reason.length <= 500;
  const amount = formatEgp(netCollected(order), locale);

  function confirm() {
    if (busy || !allowed || !access || (!pending && !valid)) return;
    const attempt = pending ?? {
      idempotencyKey: crypto.randomUUID(), moneyAccountId: account, reason: reason.trim(), rowVersion: order.rowVersion
    };
    stepUp.confirm(async headers => {
      setBusy(true);
      try {
        const updated = await refundBeforeDelivery(order.id, attempt, headers);
        setPending(null);
        setOpen(false);
        onUpdated(updated);
        toast(t("done"));
      } catch (error) {
        if (isStepUpRequired(error)) throw error;
        if (!(error instanceof ApiError) || error.status === 408 || error.status >= 500) {
          setPending(attempt);
          setIssue("unknown");
        } else if (error.status === 403) {
          setIssue("denied");
        } else {
          setPending(null);
          setIssue(refundIssue(error.problem.code));
        }
      } finally {
        setBusy(false);
      }
    });
  }

  return (
    <>
      {order.preDeliveryRefunds?.map(entry => (
        <div key={entry.id} className="flex min-w-0 flex-col gap-1 rounded-xl bg-surface-2 p-3 text-small">
          <div className="flex flex-wrap justify-between gap-2 font-bold">
            <span>{t("history")}</span><bdi>{formatEgp(entry.amount, locale)}</bdi>
          </div>
          <span className="text-caption text-text-2">{formatDateTime(entry.createdAtUtc, locale)}</span>
          {access && <bdi>{accounts?.find(a => a.id === entry.moneyAccountId)?.name}</bdi>}
          <p dir="auto" className="m-0 [overflow-wrap:anywhere]">{entry.reason}</p>
        </div>
      ))}
      {allowed && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          {!access ? <p className="m-0 text-small text-text-2">{t("permission")}</p> : !accounts?.length ? (
            <>
              <p className="m-0 text-small text-text-2">{t(accounts ? "empty" : "load")}</p>
              <Button variant="outline" iconStart={RefreshCw} onClick={onStale}>{t("reload")}</Button>
            </>
          ) : (
            <Button variant="outline" iconStart={BanknoteArrowDown} onClick={() => setOpen(true)}>
              {t(pending ? "retry" : "start")}
            </Button>
          )}
        </div>
      )}
      {open && allowed && access && (
        <Dialog open title={t("title")} onClose={() => { if (!busy) setOpen(false); }}>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary-soft p-3">
            <span className="flex items-center gap-2 text-small font-semibold"><BanknoteArrowDown size={20} className="text-link" aria-hidden />{t("amount")}</span>
            <bdi className="font-price text-h3 font-bold tabular-nums">{amount}</bdi>
          </div>
          <SelectField name="moneyAccountId" label={t("account")} value={account} disabled={busy || !!pending}
            onChange={value => { setAccount(value); if (issue === "insufficient") setIssue(null); }}
            options={[{ value: "", label: t("choose") }, ...(accounts ?? []).map(a => ({
              value: a.id, label: a.name + " · " + formatEgp(a.balance, locale)
            }))]} />
          <TextAreaField label={t("reason")} name="reason" value={reason} onChange={setReason} hint={t("hint")}
            disabled={busy || !!pending} maxLength={500} required />
          {issue && <p role="alert" className="m-0 text-small font-semibold text-danger">{t(issue)}</p>}
          {reload ? <Button variant="outline" iconStart={RefreshCw} onClick={onStale}>{t("reload")}</Button> : (
            <Button variant="primary" onClick={confirm} disabled={busy || (!pending && !valid)} iconStart={BanknoteArrowDown}>
              {t(pending ? "retry" : "confirm")}
            </Button>
          )}
          {stepUp.dialog}
        </Dialog>
      )}
    </>
  );
}
