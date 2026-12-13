"use client";

import { Undo2 } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { formatEgp } from "@/lib/format";
import { latinNumber } from "@/lib/digits";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import type { OrderUnit } from "../orders/orders-api";
import { createReturn } from "./aftersales-api";
import { refundAmount, RETURN_CATEGORIES } from "./aftersales-rules";

interface OpenReturnDialogProps {
  orderId: string;
  unit: OrderUnit;
  onClose: () => void;
  onDone: () => void;
}

/** Opens a return for one sold unit: the refund (up to what was paid for it), classification, and reason; the unit then waits for inspection. */
export function OpenReturnDialog({ orderId, unit, onClose, onDone }: OpenReturnDialogProps) {
  const t = useTranslations("admin.returns.open");
  const tCat = useTranslations("admin.returns.categories");
  const locale = useLocale();
  const submit = useSubmit();
  const [amount, setAmount] = useState(String(unit.maxRefund));
  const [category, setCategory] = useState<string>("Warranty");
  const [reason, setReason] = useState("");
  const value = refundAmount(amount, unit.maxRefund);
  const valid = value !== null && reason.trim() !== "";

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (value === null || !valid) return;
          void submit.run(async () => {
            await createReturn(orderId, unit.orderItemId, unit.unitId, value, reason.trim(), category || null);
            onDone();
            onClose();
          }, t("done"));
        }}
      >
        <p className="flex flex-wrap items-baseline gap-2 text-body text-text">
          <span dir="auto" className="font-semibold [unicode-bidi:isolate]">{unit.name}</span>
          <span dir="ltr" className="font-price text-caption text-text-3">{unit.stockItemCode}</span>
        </p>
        <Select label={t("category")} value={category} onChange={(event) => setCategory(event.target.value)}>
          {RETURN_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>{tCat(cat)}</option>
          ))}
        </Select>
        <TextField
          label={t("amount")}
          inputMode="decimal"
          dir="ltr"
          value={amount}
          onChange={(event) => setAmount(latinNumber(event.target.value))}
          helper={t("hint", { max: formatEgp(unit.maxRefund, locale) })}
          error={amount.trim() !== "" && value === null ? t("amountInvalid") : submit.errors.fields.refundAmount}
        />
        <TextField label={t("reason")} value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} error={submit.errors.fields.reason} />
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={Undo2} loading={submit.busy} disabled={!valid}>{t("confirm")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
