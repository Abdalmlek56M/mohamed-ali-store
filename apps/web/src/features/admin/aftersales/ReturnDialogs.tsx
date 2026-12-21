"use client";

import { Ban, ClipboardCheck, Wallet } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { formatEgp, joinValues } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchAccounts } from "../accounts/accounts-api";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { usePermissions } from "../use-permissions";
import { inspectReturn, rejectReturn, type OrderReturn } from "./aftersales-api";
import { activeRefundAccounts, canInspectReturn, INSPECTION_CONDITIONS, inspectionConditionKey, type InspectionCondition } from "./aftersales-rules";

interface ReturnDialogProps {
  orderReturn: OrderReturn;
  onClose: () => void;
  onDone: () => void;
}

export function InspectReturnDialog(props: ReturnDialogProps) {
  const { has } = usePermissions();
  if (!canInspectReturn(props.orderReturn, has)) return null;
  return <InspectReturnForm {...props} />;
}

const noRefundAccounts = () => Promise.resolve([]);

function InspectReturnForm({ orderReturn, onClose, onDone }: ReturnDialogProps) {
  const t = useTranslations("admin.returns.inspect");
  const locale = useLocale();
  const submit = useSubmit();
  const [condition, setCondition] = useState<InspectionCondition>("Used");
  const [notes, setNotes] = useState("");
  const [account, setAccount] = useState("");
  const paysRefund = orderReturn.refundAmount > 0;
  const { state: accountState, reload: retryAccounts } = useLoad(paysRefund ? fetchAccounts : noRefundAccounts);
  const accounts = accountState.status === "ready" ? activeRefundAccounts(accountState.data) : [];
  const selectedAccount = accounts.find(({ id }) => id === account);
  const canSubmit = !paysRefund || selectedAccount !== undefined;
  const conditionHint = condition === "Scrap" ? "scrapHint" : condition === "New" ? "stockHint" : "reviewHint";

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!canSubmit || submit.busy) return;
          void submit.run(async (headers) => {
            await inspectReturn(orderReturn.id, {
              condition, notes: notes.trim() || null, rowVersion: orderReturn.rowVersion,
              refundAccountId: paysRefund ? selectedAccount?.id ?? null : null
            }, headers);
            onDone();
            onClose();
          }, t("done"));
        }}
      >
        <div className="flex items-center gap-3 rounded-lg bg-primary-soft p-3">
          <Wallet className="size-5 shrink-0 text-link" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-small font-medium text-text-2">{t("refund")}</p>
            <p className="font-price text-h3 font-bold text-text">{formatEgp(orderReturn.refundAmount, locale)}</p>
          </div>
        </div>
        <Select label={t("condition")} value={condition}
          onChange={(event) => setCondition(INSPECTION_CONDITIONS.find((value) => value === event.target.value) ?? "Used")}
          helper={t(conditionHint)} error={submit.errors.fields.condition}>
          {INSPECTION_CONDITIONS.map((value) => <option key={value} value={value}>{t(`conditions.${inspectionConditionKey(value) ?? "Used"}`)}</option>)}
        </Select>
        {paysRefund && (
          <>
            {accountState.status === "loading" && <p role="status" className="text-small text-text-2">{t("loadingAccounts")}</p>}
            {accountState.status === "error" && (
              <Alert tone="danger">
                <span className="me-2">{t("accountsFailed")}</span>
                <Button variant="outline" size="sm" onClick={retryAccounts}>{t("retryAccounts")}</Button>
              </Alert>
            )}
            {accountState.status === "ready" && (accounts.length > 0 ? (
              <Select label={t("account")} required value={account} onChange={(event) => setAccount(event.target.value)}
                helper={t("verificationHint")} error={submit.errors.fields.refundAccountId}>
                <option value="">{t("chooseAccount")}</option>
                {accounts.map((entry) => (
                  <option key={entry.id} value={entry.id}>{joinValues([entry.name, formatEgp(entry.balance, locale)], locale)}</option>
                ))}
              </Select>
            ) : <Alert tone="warning">{t("noActiveAccounts")}</Alert>)}
          </>
        )}
        <TextField label={t("notes")} value={notes} maxLength={500} onChange={(event) => setNotes(event.target.value)} error={submit.errors.fields.notes} />
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={ClipboardCheck} loading={submit.busy} disabled={!canSubmit}>
            {t(paysRefund ? "confirm" : "confirmWithoutRefund")}
          </Button>
        </div>
      </form>
      {submit.dialog}
    </Dialog>
  );
}

/** Reject a return (no refund, the unit stays with the customer). */
export function RejectReturnDialog({ orderReturn, onClose, onDone }: ReturnDialogProps) {
  const t = useTranslations("admin.returns.reject");
  const submit = useSubmit();
  const [notes, setNotes] = useState("");

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit.run(async () => {
            await rejectReturn(orderReturn.id, notes.trim() || null, orderReturn.rowVersion);
            onDone();
            onClose();
          }, t("done"));
        }}
      >
        <p className="text-body text-text-2">{t("body")}</p>
        <TextField label={t("notes")} value={notes} maxLength={500} onChange={(event) => setNotes(event.target.value)} error={submit.errors.fields.notes} />
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="danger" iconStart={Ban} loading={submit.busy}>{t("confirm")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
