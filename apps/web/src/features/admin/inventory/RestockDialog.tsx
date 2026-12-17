"use client";

import { PackagePlus, Plus, X } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { ICON_STROKE } from "@/components/ds/variants";
import { latinNumber } from "@/lib/digits";
import { normalizeScannedSerial } from "@/lib/serial-scanner-rules";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { restockStockItem, type StockItem } from "./inventory-api";
import { restockInput } from "./inventory-rules";

interface RestockDialogProps {
  item: StockItem;
  /** What the last piece cost, when the staff member may see costs: the form starts from it. */
  lastCost: number | null;
  onClose: () => void;
  onDone: () => void;
}

/** Adds more pieces to an item already in stock, with optional rapid-fire serial scanning per piece. */
export function RestockDialog({ item, lastCost, onClose, onDone }: RestockDialogProps) {
  const t = useTranslations("admin.inventory.detail.restock");
  const locale = useLocale();
  const isAr = locale === "ar";
  const submit = useSubmit();
  const [quantity, setQuantity] = useState("1");
  const [cost, setCost] = useState(lastCost === null ? "" : String(lastCost));
  const [source, setSource] = useState("");
  const [serialDraft, setSerialDraft] = useState("");
  const [serials, setSerials] = useState<string[]>([]);
  const [serialWarning, setSerialWarning] = useState<string | null>(null);
  const input = restockInput(quantity, cost);

  function addSerial(raw: string) {
    const clean = normalizeScannedSerial(raw);
    if (!clean) return;
    if (serials.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
      setSerialWarning(isAr ? `السيريال ${clean} مضاف بالفعل.` : `Serial ${clean} is already added.`);
      setSerialDraft("");
      return;
    }
    const next = [...serials, clean];
    setSerials(next);
    setSerialDraft("");
    setSerialWarning(null);
    const parsedQty = Number.parseInt(quantity, 10);
    if (!Number.isFinite(parsedQty) || parsedQty < next.length) {
      setQuantity(String(next.length));
    }
  }

  function removeSerial(index: number) {
    setSerials((current) => current.filter((_, i) => i !== index));
    setSerialWarning(null);
  }

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!input) return;
          void submit.run(async () => {
            await restockStockItem(item.id, {
              ...input,
              source: source.trim() || null,
              serialNumbers: serials.length > 0 ? serials : null
            });
            onDone();
            onClose();
          }, t("done", { count: input.quantity }));
        }}
      >
        <p dir="auto" className="m-0 text-body font-semibold text-text [unicode-bidi:isolate]">{item.modelName}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={t("quantity")}
            inputMode="numeric"
            dir="ltr"
            value={quantity}
            onChange={(event) => setQuantity(latinNumber(event.target.value))}
            error={
              quantity.trim() !== "" && !/^\d+$/.test(quantity.trim())
                ? t("quantityInvalid")
                : serials.length > 0 && Number(quantity) < serials.length
                  ? (isAr ? `الكمية يجب أن تكون ${serials.length} على الأقل.` : `Quantity must be at least ${serials.length}.`)
                  : submit.errors.fields.quantity
            }
          />
          <TextField
            label={t("unitCost")}
            inputMode="decimal"
            dir="ltr"
            value={cost}
            onChange={(event) => setCost(latinNumber(event.target.value))}
            helper={t("unitCostHint")}
            error={submit.errors.fields.unitCost}
          />
        </div>
        <TextField label={t("source")} value={source} maxLength={300} onChange={(event) => setSource(event.target.value)} />

        {/* Rapid-fire serial scanner section */}
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-caption font-semibold text-text-2">
              {isAr ? `مسح السيريالات للكمية (${serials.length} مسجل)` : `Scan Unit Serials (${serials.length} added)`}
            </span>
            <BarcodeScanButton
              continuous
              onScan={(code) => addSerial(code)}
              label={isAr ? "مسح متتالي بالكاميرا" : "Continuous camera scan"}
            />
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              dir="ltr"
              value={serialDraft}
              onChange={(e) => setSerialDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSerial(serialDraft);
                }
              }}
              placeholder={isAr ? "امسح بالسكانر USB واضغط Enter لكل قطعة..." : "Scan with USB gun + Enter per unit..."}
              className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 font-mono text-small text-text focus:border-primary focus:outline-none"
            />
            <Button type="button" variant="outline" size="sm" iconStart={Plus} onClick={() => addSerial(serialDraft)} disabled={!serialDraft.trim()}>
              {isAr ? "إضافة" : "Add"}
            </Button>
          </div>
          {serialWarning ? <p className="m-0 text-caption font-semibold text-warning">{serialWarning}</p> : null}
          {serials.length > 0 ? (
            <ul className="m-0 flex max-h-32 list-none flex-wrap gap-1.5 overflow-y-auto p-0 pt-1">
              {serials.map((sn, idx) => (
                <li key={sn} className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-0.5 text-caption">
                  <span className="font-price text-[11px] text-text-3">#{idx + 1}</span>
                  <span dir="ltr" className="font-mono font-semibold text-text">{sn}</span>
                  <button
                    type="button"
                    onClick={() => removeSerial(idx)}
                    aria-label={isAr ? `حذف ${sn}` : `Remove ${sn}`}
                    className="inline-flex size-4 items-center justify-center rounded text-text-3 hover:text-danger"
                  >
                    <X className="size-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button
            type="submit"
            variant="primary"
            iconStart={PackagePlus}
            loading={submit.busy}
            disabled={!input || (serials.length > 0 && input.quantity < serials.length)}
          >
            {t("confirm")}
          </Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
