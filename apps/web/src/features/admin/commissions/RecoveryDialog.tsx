"use client";

import { ApiError } from "@mas/api-client";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ds/Button";
import { Dialog } from "@/components/ds/Dialog";
import { formatEgp } from "@/lib/format";
import { fetchAccounts } from "../accounts/accounts-api";
import { isStepUpRequired } from "../kit/form-errors";
import { SelectField } from "../kit/SelectField";
import { useStepUp } from "../kit/StepUpDialog";
import { TextAreaField } from "../kit/TextAreaField";
import { TextField } from "../kit/TextField";
import { useToast } from "../kit/Toast";
import { useAdminQuery } from "../kit/use-admin-query";
import { paymentAmountValid } from "../orders/order-rules";
import { usePermissions } from "../use-permissions";
import { amountInput, canRecoverCommission } from "./commission-rules";
import { recover, type Beneficiary, type LedgerEntry, type Recovery } from "./commissions-api";

export type RecoveryAttempt = { body: Recovery; accountName: string };

export function RecoveryDialog({ person, row, pending, onPending, onClose }: {
  person: Beneficiary;
  row: LedgerEntry;
  pending?: RecoveryAttempt;
  onPending: (attempt: RecoveryAttempt | undefined) => void;
  onClose: (refresh: boolean) => void;
}) {
  const t = useTranslations("admin.commissions");
  const locale = useLocale();
  const { has } = usePermissions();
  const allowed = canRecoverCommission(has);
  const stepUp = useStepUp();
  const toast = useToast();
  const { state, retry } = useAdminQuery(allowed && !pending ? fetchAccounts : null);
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState("");
  const [note, setNote] = useState("");
  const [received, setReceived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState<"keyConflict" | "recoveryConflict" | null>(null);
  const lock = useRef(false);
  const accounts = state.status === "ready" ? state.data.filter(account => account.isActive) : [];
  const selected = accounts.find(item => item.id === account);
  const validAmount = paymentAmountValid(amount, row.recoverableAmount);
  const canSubmit = allowed && (!!pending || (!!selected && validAmount && received));

  function confirm() {
    if (lock.current || !canSubmit || rejected) return;
    const attempt = pending ?? (selected && {
      body: { operationId: crypto.randomUUID(), moneyAccountId: selected.id, amount: Number(amount), note: note.trim() || null },
      accountName: selected.name
    });
    if (!attempt) return;
    stepUp.confirm(async headers => {
      if (lock.current) return;
      lock.current = true;
      setBusy(true);
      try {
        await recover(person.id, row.id, attempt.body, headers);
        onPending(undefined);
        toast(t("recoveryDone"));
        onClose(true);
      } catch (error) {
        if (isStepUpRequired(error)) throw error;
        if (!(error instanceof ApiError) || error.status === 408 || error.status >= 500) {
          onPending(attempt);
        } else {
          onPending(undefined);
          setRejected(error.problem.code === "RECOVERY_KEY_CONFLICT" ? "keyConflict" : "recoveryConflict");
        }
      } finally {
        lock.current = false;
        setBusy(false);
      }
    });
  }

  const close = () => { if (!lock.current) onClose(!!rejected); };
  return (
    <Dialog open title={t("recover")} onClose={close}
      footer={<>
        <Button variant="outline" disabled={busy} onClick={close}>{t(rejected || pending ? "close" : "cancel")}</Button>
        {!rejected && <Button loading={busy} disabled={!canSubmit} onClick={confirm}>
          {t(pending ? "retryRecovery" : "confirmRecovery")}
        </Button>}
      </>}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-2 p-3 text-small">
          <bdi className="font-semibold [overflow-wrap:anywhere]">{person.name}</bdi>
          <span>{t("recoverable")} · <bdi>{formatEgp(row.recoverableAmount, locale)}</bdi></span>
        </div>
        {pending ? (
          <>
            <p className="m-0 text-small"><bdi>{pending.accountName}</bdi> · <bdi>{formatEgp(pending.body.amount, locale)}</bdi></p>
            {pending.body.note && <p dir="auto" className="m-0 text-small [overflow-wrap:anywhere]">{pending.body.note}</p>}
            <p role="alert" className="m-0 text-small text-warning">{t("recoveryUncertain")}</p>
          </>
        ) : !rejected && (
          <>
            <TextField label={t("amount")} name="recoveryAmount" inputMode="decimal" ltr value={amount}
              onChange={value => setAmount(amountInput(value))}
              error={amount && !validAmount ? t("recoveryAmountInvalid") : null} />
            {state.status === "error" ? (
              <div role="alert">{t("recoveryAccountError")} <Button variant="outline" onClick={retry}>{t("retry")}</Button></div>
            ) : (
              <SelectField name="recoveryAccount" label={t("recoveryAccount")} value={account} onChange={setAccount}
                disabled={state.status !== "ready" || !accounts.length}
                options={[{ value: "", label: t(state.status !== "ready" ? "loading" : accounts.length ? "choose" : "recoveryNoAccounts"), disabled: true },
                  ...accounts.map(item => ({ value: item.id, label: item.name }))]} />
            )}
            <TextAreaField name="recoveryNote" label={t("recoveryNote")} value={note} onChange={setNote} maxLength={500} />
            <label className="flex min-h-11 items-center gap-2 text-small font-medium text-text">
              <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={received}
                onChange={event => setReceived(event.target.checked)} />
              {t("recoveryReceived")}
            </label>
          </>
        )}
        {rejected && <p role="alert" className="m-0 text-small text-danger">{t(rejected)}</p>}
      </div>
      {stepUp.dialog}
    </Dialog>
  );
}
