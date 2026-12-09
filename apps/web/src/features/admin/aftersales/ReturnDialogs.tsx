"use client";

import { Ban, ClipboardCheck } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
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
import { INSPECTION_CONDITIONS } from "./aftersales-rules";

interface ReturnDialogProps {
  orderReturn: OrderReturn;
  onClose: () => void;
  onDone: () => void;
}

/** The refund comes out of a money account; only staff who may see the accounts choose one, the others leave it to the default (the cash drawer). */
function RefundAccountField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useTranslations("admin.returns.inspect");
  const locale = useLocale();
  const { has } = usePermissions();
  const canSee = has("Finance.ViewVaults");
  const { state } = useLoad(useCallback(() => (canSee ? fetchAccounts() : Promise.resolve([])), [canSee]));
  if (!canSee || state.status !== "ready") return null;
  const accounts = state.data.filter((account) => account.isActive);
  return (
    <Select label={t("account")} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{t("defaultAccount")}</option>
      {accounts.map((account) => (
        <option key={account.id} value={account.id}>{joinValues([account.name, formatEgp(account.balance, locale)], locale)}</option>
      ))}
    </Select>
  );
}

/** Inspect a returned unit: the condition decides where it goes (back to stock as that condition, or scrapped) and the refund is paid out. */
export function InspectReturnDialog({ orderReturn, onClose, onDone }: ReturnDialogProps) {
  const t = useTranslations("admin.returns.inspect");
  const locale = useLocale();
  const submit = useSubmit();
  const [condition, setCondition] = useState<string>("Used");
  const [notes, setNotes] = useState("");
  const [account, setAccount] = useState("");

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit.run(async () => {
            await inspectReturn(orderReturn.id, condition, notes.trim() || null, orderReturn.rowVersion, account || null);
            onDone();
            onClose();
          }, t("done"));
        }}
      >
        <p className="text-body text-text-2">{t("refund", { amount: formatEgp(orderReturn.refundAmount, locale) })}</p>
        <Select label={t("condition")} value={condition} onChange={(event) => setCondition(event.target.value)} helper={t(condition === "Scrap" ? "scrapHint" : "stockHint")}>
          {INSPECTION_CONDITIONS.map((value) => <option key={value} value={value}>{t(`conditions.${value === "Open Box" ? "OpenBox" : value}`)}</option>)}
        </Select>
        <RefundAccountField value={account} onChange={setAccount} />
        <TextField label={t("notes")} value={notes} maxLength={500} onChange={(event) => setNotes(event.target.value)} error={submit.errors.fields.notes} />
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={ClipboardCheck} loading={submit.busy}>{t("confirm")}</Button>
        </div>
        {submit.dialog}
      </form>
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
