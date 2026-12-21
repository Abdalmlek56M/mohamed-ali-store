"use client";

import { Boxes, Minus, PackagePlus, Plus, Wallet, X } from "lucide-react";
import { useReducer, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { TextField } from "@/components/ds/TextField";
import { ICON_STROKE } from "@/components/ds/variants";
import { latinNumber } from "@/lib/digits";
import { formatEgp } from "@/lib/format";
import { editBatch, emptyBatch } from "./restock-rules";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { restockStockItem, type StockItem } from "./inventory-api";
import { MAX_RESTOCK_QUANTITY, restockInput } from "./inventory-rules";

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
  const submit = useSubmit();
  const [{ quantity, serials, warning, fixedQuantity }, dispatch] = useReducer(editBatch, emptyBatch);
  const [cost, setCost] = useState(lastCost === null ? "" : String(lastCost));
  const [source, setSource] = useState("");
  const [serialDraft, setSerialDraft] = useState("");
  const input = restockInput(quantity, cost);
  const count = Number(quantity);
  const invalidQuantity = !/^\d+$/.test(quantity.trim()) || count < 1 || count > MAX_RESTOCK_QUANTITY;
  const hasDraft = !!serialDraft.trim();
  const canSave = input && input.quantity >= serials.length && !hasDraft && !warning && !submit.busy;

  function addSerial(raw: string) {
    dispatch({ type: "add", raw });
    setSerialDraft("");
  }

  return (
    <Dialog open onClose={() => { if (!submit.busy) onClose(); }} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!canSave || !input) return;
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
        <div className="flex items-center gap-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-link"><PackagePlus size={20} aria-hidden /></span>
          <div className="min-w-0">
            <p dir="auto" className="m-0 text-body font-bold text-text [overflow-wrap:anywhere]">{item.modelName}</p>
            <bdi className="font-mono text-caption text-text-2">{item.code}</bdi>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-start gap-2">
            <div className="min-w-0">
              <label className="mb-1.5 block text-small font-semibold text-text" htmlFor="restock-count">{t("quantity")}</label>
              <div dir="ltr" className="flex min-w-0 items-center rounded-xl bg-surface-2 ring-1 ring-border focus-within:ring-2 focus-within:ring-focus">
                <IconButton icon={Minus} type="button" label={t("decrease")} disabled={invalidQuantity || count <= Math.max(1, serials.length) || submit.busy}
                  onClick={() => dispatch({ type: "quantity", value: String(count - 1) })} />
                <input id="restock-count" inputMode="numeric" className="h-11 w-0 flex-1 text-center font-price text-body font-bold tabular-nums outline-none"
                  aria-describedby="restock-count-note" aria-invalid={invalidQuantity || count < serials.length}
                  value={quantity} disabled={submit.busy} onChange={(event) => dispatch({ type: "quantity", value: latinNumber(event.target.value) })} />
                <IconButton icon={Plus} type="button" label={t("increase")} disabled={invalidQuantity || count >= MAX_RESTOCK_QUANTITY || submit.busy}
                  onClick={() => dispatch({ type: "quantity", value: String(count + 1) })} />
              </div>
            </div>
            <TextField
              label={t("unitCost")}
              inputMode="decimal"
              dir="ltr"
              value={cost}
              onChange={(event) => setCost(latinNumber(event.target.value))}
              disabled={submit.busy}
              error={cost && !restockInput("1", cost) ? t("costInvalid") : submit.errors.fields.unitCost}
            />
          </div>
          <span id="restock-count-note" className={invalidQuantity || count < serials.length ? "text-caption text-danger" : "text-caption text-text-2"}>
            {invalidQuantity ? t("quantityInvalid") : count < serials.length ? t("minimumQuantity", { count: serials.length }) :
              submit.errors.fields.quantity ?? t(fixedQuantity ? "fixedMode" : "countMode")}
          </span>
        </div>
        <TextField label={t("source")} value={source} maxLength={300} onChange={(event) => setSource(event.target.value)} />

        {input ? (
          <div aria-live="polite" className="grid grid-cols-2 gap-2 rounded-xl bg-primary-soft p-3 text-caption">
            <div className="flex flex-col gap-1">
              <span className="flex items-center gap-1 text-text-2"><Boxes className="size-4 shrink-0 text-link" aria-hidden />{t("availableAfter")}</span>
              <bdi dir="ltr" className="font-price text-body font-bold tabular-nums">{item.availableCount} → {item.availableCount + input.quantity}</bdi>
            </div>
            <div className="min-w-0 border-s border-border ps-3">
              <span className="mb-1 flex items-center gap-1 text-text-2"><Wallet size={16} className="text-link" aria-hidden />{t("batchCost")}</span>
              <bdi className="font-price text-body font-bold tabular-nums [overflow-wrap:anywhere]">{formatEgp(Math.round(input.unitCost * 100) * input.quantity / 100, locale)}</bdi>
            </div>
          </div>
        ) : null}
        <p className="m-0 text-caption text-text-2">{t("inventoryOnly")}</p>
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-caption font-semibold text-text-2">
              {t("scanCount", { count: serials.length, total: invalidQuantity ? "—" : quantity })}
            </span>
            <BarcodeScanButton
              continuous
              disabled={hasDraft || submit.busy}
              onScan={(code) => addSerial(code)}
              label={t("camera")}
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
              aria-label={t("serialLabel")}
              onPaste={(event) => {
                const text = event.clipboardData.getData("text");
                if (!/[\r\n\t]/.test(text)) return;
                event.preventDefault();
                if (!hasDraft) addSerial(text);
              }}
              placeholder={t("serialPlaceholder")}
              className="h-11 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 font-mono text-small text-text placeholder:font-sans placeholder:text-start focus:border-primary focus:outline-none"
            />
            <Button type="button" variant="outline" size="sm" iconStart={Plus} onClick={() => addSerial(serialDraft)} disabled={!serialDraft.trim()}>
              {t("add")}
            </Button>
          </div>
          {hasDraft ? <p role="status" className="m-0 text-caption text-text-2">{t("pendingSerial")}</p> : null}
          {warning ? (
            <div className="flex flex-col items-start gap-1">
              <p role="alert" className="m-0 text-caption font-semibold text-danger">{t(warning.key, { position: warning.position })}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => dispatch({ type: "dismiss" })}>{t("dismiss")}</Button>
            </div>
          ) : null}
          {input && input.quantity > serials.length ? (
            <span className="text-caption text-text-2">{t("withoutSerial", { count: input.quantity - serials.length })}</span>
          ) : null}
          {serials.length > 0 ? (
            <ul className="m-0 flex max-h-32 list-none flex-wrap gap-1.5 overflow-y-auto p-0 pt-1">
              {serials.map((sn, idx) => (
                <li key={sn} className="inline-flex max-w-full items-center gap-1 rounded-lg border border-border bg-surface px-2 py-0.5 text-caption">
                  <span className="font-price text-[11px] text-text-3">#{idx + 1}</span>
                  <span dir="ltr" className="min-w-0 font-mono font-semibold text-text [overflow-wrap:anywhere]">{sn}</span>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "remove", index: idx })}
                    aria-label={t("remove", { serial: sn })}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded text-text-3 hover:text-danger"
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
          <Button type="button" variant="ghost" disabled={submit.busy} onClick={onClose}>{t("cancel")}</Button>
          <Button
            type="submit"
            variant="primary"
            iconStart={PackagePlus}
            loading={submit.busy}
            disabled={!canSave}
          >
            {t("confirm")}
          </Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
