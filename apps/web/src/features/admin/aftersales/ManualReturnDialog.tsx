"use client";

import { Search, Undo2, X } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { latinNumber } from "@/lib/digits";
import { formatEgp } from "@/lib/format";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { createManualReturn, lookupReturnUnits, type ReturnLookupCandidate } from "./aftersales-api";
import { nonNegativeAmount, refundAmount, RETURN_CATEGORIES } from "./aftersales-rules";

interface ManualReturnDialogProps {
  onClose: () => void;
  onDone: () => void;
}

/**
 * Opens a customer return manually by item code/serial & customer from Admin or Cashier.
 * Searching matches sold units automatically; if none is found, staff can still log a standalone manual return.
 */
export function ManualReturnDialog({ onClose, onDone }: ManualReturnDialogProps) {
  const t = useTranslations("admin.returns.manual");
  const tCat = useTranslations("admin.returns.categories");
  const locale = useLocale();
  const submit = useSubmit();

  const [lookupQuery, setLookupQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<ReturnLookupCandidate[] | null>(null);
  const [selected, setSelected] = useState<ReturnLookupCandidate | null>(null);

  const [category, setCategory] = useState<string>("Warranty");
  const [itemCodeOrSerial, setItemCodeOrSerial] = useState("");
  const [itemName, setItemName] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [amount, setAmount] = useState("0");
  const [reason, setReason] = useState("");

  const parsedRefund = selected ? refundAmount(amount, selected.maxRefund) : nonNegativeAmount(amount);
  const hasItem = Boolean(selected || itemCodeOrSerial.trim() || itemName.trim());
  const hasCustomer = Boolean(selected || customerName.trim());
  const valid = parsedRefund !== null && hasItem && hasCustomer && reason.trim() !== "";

  async function runLookup(override?: string) {
    const q = (override ?? lookupQuery).trim();
    if (!q) return;
    setSearching(true);
    try {
      const list = await lookupReturnUnits(q);
      setCandidates(list);
      if (list.length === 1 && list[0] && !list[0].hasReturn) {
        pickCandidate(list[0]);
      }
    } catch {
      setCandidates([]);
    } finally {
      setSearching(false);
    }
  }

  function pickCandidate(candidate: ReturnLookupCandidate) {
    setSelected(candidate);
    setItemCodeOrSerial(candidate.serialNumber || candidate.stockItemCode);
    setItemName(candidate.itemName);
    setCustomerName(candidate.customerName);
    setCustomerPhone(candidate.phoneNumber);
    setAmount(String(candidate.maxRefund));
    setCandidates(null);
  }

  function clearSelected() {
    setSelected(null);
  }

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (parsedRefund === null || !valid) return;
          void submit.run(async () => {
            await createManualReturn({
              unitId: selected?.unitId ?? null,
              itemCodeOrSerial: itemCodeOrSerial.trim() || null,
              itemName: itemName.trim() || null,
              customerName: customerName.trim() || null,
              customerPhone: customerPhone.trim() || null,
              refundAmount: parsedRefund,
              reason: reason.trim(),
              category: category || null
            });
            onDone();
            onClose();
          }, t("done"));
        }}
      >
        {/* Fast lookup by code, serial, order ref, or customer */}
        <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                label={t("lookupLabel")}
                value={lookupQuery}
                onChange={(event) => setLookupQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void runLookup();
                  }
                }}
              />
            </div>
            <BarcodeScanButton
              onScan={(code) => {
                setLookupQuery(code);
                void runLookup(code);
              }}
              className="mb-0.5 shrink-0"
            />
            <Button type="button" variant="secondary" iconStart={Search} loading={searching} onClick={() => void runLookup()}>
              {t("lookupAction")}
            </Button>
          </div>
          {candidates !== null ? (
            candidates.length === 0 ? (
              <p className="text-caption text-text-3">{t("lookupEmpty")}</p>
            ) : (
              <ul className="flex max-h-44 flex-col gap-1.5 overflow-y-auto">
                {candidates.map((candidate) => (
                  <li key={`${candidate.orderItemId}-${candidate.unitId}`}>
                    <button
                      type="button"
                      disabled={candidate.hasReturn}
                      onClick={() => pickCandidate(candidate)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface px-2.5 py-2 text-start transition-colors hover:bg-surface-3 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-text-3"
                    >
                      <span className="flex flex-col gap-0.5">
                        <span className="text-small font-semibold text-text">{candidate.itemName}</span>
                        <span className="flex flex-wrap gap-2 text-caption text-text-3">
                          <span dir="ltr" className="font-price">{candidate.stockItemCode}</span>
                          {candidate.serialNumber ? <span dir="ltr" className="font-price">SN: {candidate.serialNumber}</span> : null}
                          <span>{candidate.orderReference}</span>
                          <span>{candidate.customerName}</span>
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        {candidate.hasReturn ? <Badge tone="neutral">{t("alreadyReturned")}</Badge> : null}
                        <span className="font-price text-small font-bold text-text">{formatEgp(candidate.maxRefund, locale)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
          {selected ? (
            <div className="flex items-center justify-between gap-2 rounded-sm border border-primary/40 bg-surface px-2.5 py-1.5 text-caption">
              <span className="text-text">
                {t("linkedTo", { ref: selected.orderReference, code: selected.stockItemCode })}
              </span>
              <Button type="button" size="sm" variant="ghost" iconStart={X} onClick={clearSelected}>
                {t("unlink")}
              </Button>
            </div>
          ) : null}
        </div>

        <Select label={t("category")} value={category} onChange={(event) => setCategory(event.target.value)}>
          {RETURN_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>{tCat(cat)}</option>
          ))}
        </Select>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={t("itemCode")}
            dir="ltr"
            value={itemCodeOrSerial}
            maxLength={64}
            onChange={(event) => setItemCodeOrSerial(event.target.value)}
            disabled={Boolean(selected)}
          />
          <TextField
            label={t("itemName")}
            value={itemName}
            maxLength={255}
            onChange={(event) => setItemName(event.target.value)}
            disabled={Boolean(selected)}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={t("customerName")}
            value={customerName}
            maxLength={200}
            onChange={(event) => setCustomerName(event.target.value)}
          />
          <TextField
            label={t("customerPhone")}
            dir="ltr"
            value={customerPhone}
            maxLength={32}
            onChange={(event) => setCustomerPhone(event.target.value)}
          />
        </div>

        <TextField
          label={t("amount")}
          inputMode="decimal"
          dir="ltr"
          value={amount}
          onChange={(event) => setAmount(latinNumber(event.target.value))}
          helper={selected ? t("maxHint", { max: formatEgp(selected.maxRefund, locale) }) : undefined}
          error={amount.trim() !== "" && parsedRefund === null ? t("amountInvalid") : submit.errors.fields.refundAmount}
        />

        <TextField
          label={t("reason")}
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
          error={submit.errors.fields.reason}
        />

        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={Undo2} loading={submit.busy} disabled={!valid}>{t("confirm")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
