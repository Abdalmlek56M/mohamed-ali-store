"use client";

import { PackagePlus } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { latinNumber } from "@/lib/digits";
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

/** Adds more pieces to an item already in stock: how many, what each cost and (optionally) where they came from. */
export function RestockDialog({ item, lastCost, onClose, onDone }: RestockDialogProps) {
  const t = useTranslations("admin.inventory.detail.restock");
  const submit = useSubmit();
  const [quantity, setQuantity] = useState("1");
  const [cost, setCost] = useState(lastCost === null ? "" : String(lastCost));
  const [source, setSource] = useState("");
  const input = restockInput(quantity, cost);

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!input) return;
          void submit.run(async () => {
            await restockStockItem(item.id, { ...input, source: source.trim() || null });
            onDone();
            onClose();
          }, t("done", { count: input.quantity }));
        }}
      >
        <p dir="auto" className="m-0 text-body font-semibold text-text [unicode-bidi:isolate]">{item.modelName}</p>
        <TextField
          label={t("quantity")}
          inputMode="numeric"
          dir="ltr"
          value={quantity}
          onChange={(event) => setQuantity(latinNumber(event.target.value))}
          error={quantity.trim() !== "" && !/^\d+$/.test(quantity.trim()) ? t("quantityInvalid") : submit.errors.fields.quantity}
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
        <TextField label={t("source")} value={source} maxLength={300} onChange={(event) => setSource(event.target.value)} />
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={PackagePlus} loading={submit.busy} disabled={!input}>{t("confirm")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
