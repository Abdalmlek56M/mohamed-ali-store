"use client";

import { Ban, CalendarPlus } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { extendWarranty, voidWarranty, type Warranty } from "./aftersales-api";
import { extendMonths } from "./aftersales-rules";

interface WarrantyDialogProps {
  warranty: Warranty;
  onClose: () => void;
  onDone: () => void;
}

/** Extends a warranty by 1 to 36 months; the reason is recorded in the activity log. */
export function ExtendWarrantyDialog({ warranty, onClose, onDone }: WarrantyDialogProps) {
  const t = useTranslations("admin.warranties.extend");
  const submit = useSubmit();
  const [months, setMonths] = useState("3");
  const [reason, setReason] = useState("");
  const valid = extendMonths(months) !== null;

  return (
    <Dialog open onClose={onClose} title={t("title", { code: warranty.code })}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const value = extendMonths(months);
          if (value === null) return;
          void submit.run(async () => {
            await extendWarranty(warranty.id, value, reason.trim() || null, warranty.rowVersion);
            onDone();
            onClose();
          }, t("done"));
        }}
      >
        <p className="text-body text-text-2">{warranty.name}</p>
        <TextField
          label={t("months")}
          type="number"
          inputMode="numeric"
          min={1}
          max={36}
          dir="ltr"
          value={months}
          onChange={(event) => setMonths(event.target.value)}
          helper={t("hint")}
          error={submit.errors.fields.months}
        />
        <TextField label={t("reason")} value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} error={submit.errors.fields.reason} />
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={CalendarPlus} loading={submit.busy} disabled={!valid}>{t("confirm")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}

/** Voids a warranty (a refund, or damage the warranty does not cover); it cannot be switched back on. */
export function VoidWarrantyDialog({ warranty, onClose, onDone }: WarrantyDialogProps) {
  const t = useTranslations("admin.warranties.void");
  const submit = useSubmit();
  const [reason, setReason] = useState("");

  return (
    <Dialog open onClose={onClose} title={t("title", { code: warranty.code })}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit.run(async () => {
            await voidWarranty(warranty.id, reason.trim() || null, warranty.rowVersion);
            onDone();
            onClose();
          }, t("done"));
        }}
      >
        <p className="text-body text-text-2">{t("body", { name: warranty.name })}</p>
        <TextField label={t("reason")} value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} error={submit.errors.fields.reason} />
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
