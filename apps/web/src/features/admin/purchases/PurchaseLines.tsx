"use client";

import { Boxes } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button as DsButton } from "@/components/ds/Button";
import type { Brand } from "../brands/brands-api";
import type { Category } from "../categories/categories-api";
import type { PartnerSource } from "../stock/use-partners";
import { BulkSerialBatchDialog } from "./BulkSerialBatchDialog";
import { PurchaseLineCard } from "./PurchaseLineCard";
import { dropPhotoCopy, emptyLine, repeatedSerialLines, type LineForm, type MissingField } from "./purchase-rules";
import { PlusIcon } from "@/components/ui/icons";
import { Button } from "../kit/Button";

let lineCounter = 0;
/** A client-only id for a line, so removing one keeps the others' inputs. */
export const newLineKey = () => `line-${++lineCounter}`;

/** The purchased lines: add, remove, repeat and collapse, each line edited in its own card. */
export function PurchaseLines({ lines, minLines, tree, brands, partners, warrantyLabels, errors, missing, submitted, revealKey, onChange, onBrandCreated }: {
  lines: readonly LineForm[];
  /** A whole PC needs two parts; a parts purchase needs one. */
  minLines: number;
  tree: readonly Category[];
  brands: readonly Brand[];
  partners: PartnerSource | null;
  warrantyLabels: readonly string[] | null;
  errors: Record<string, string>;
  missing: readonly MissingField[];
  submitted: boolean;
  /** A card the form asked to open after blocking a save (the parent remounts the list with this key). */
  revealKey: string | null;
  onChange: (lines: LineForm[]) => void;
  onBrandCreated?: (brand: Brand) => void;
}) {
  const t = useTranslations("admin.purchases.lines");
  const locale = useLocale();
  const isAr = locale === "ar";
  const [scanKey, setScanKey] = useState<string | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const repeated = repeatedSerialLines(lines);
  const existingSerials = useMemo(
    () => new Set(lines.map((line) => line.serialNumber.trim().toLowerCase()).filter(Boolean)),
    [lines]
  );
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(
    () => new Set(revealKey ? [revealKey] : lines.map((line) => line.key))
  );

  function add() {
    const line = emptyLine(newLineKey());
    const next = [...lines, line];
    onChange(next);
    setOpenKeys((current) => (next.length > 3 ? new Set([line.key]) : new Set([...current, line.key])));
  }

  /** Repeats a line right after itself (same model and prices, no serial) and returns the copy's key. */
  function duplicate(index: number): string | null {
    const source = lines[index];
    if (!source) return null;
    const copy = dropPhotoCopy({ ...source, key: newLineKey(), serialNumber: "" });
    const next = [...lines];
    next.splice(index + 1, 0, copy);
    onChange(next);
    setOpenKeys((current) => new Set([...current, copy.key]));
    return copy.key;
  }

  /** A scanner ends each serial with Enter: a scanned serial repeats the line below it and moves to its serial field for the next one. */
  function scanNext(index: number) {
    if (lines[index]?.serialNumber.trim()) setScanKey(duplicate(index));
  }

  function remove(key: string) {
    onChange(lines.filter((line) => line.key !== key));
    setOpenKeys((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  }

  function appendBatch(batchLines: LineForm[]) {
    if (batchLines.length === 0) return;
    // If the purchase currently only has one blank untouched line, replace it cleanly with the scanned batch.
    const onlyEmpty = lines.length === 1 && !lines[0]?.modelName.trim() && !lines[0]?.serialNumber.trim();
    const next = onlyEmpty ? batchLines : [...lines, ...batchLines];
    onChange(next);
    setOpenKeys(new Set([batchLines[0]!.key]));
  }

  return (
    <section data-field="lines" tabIndex={-1} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5 focus:outline-2 focus:outline-offset-2 focus:outline-focus">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[17px] font-bold">{t("title")}</h2>
        <DsButton type="button" variant="outline" size="sm" iconStart={Boxes} onClick={() => setBatchOpen(true)}>
          {isAr ? "تسجيل كمية بالسيريالات" : "Bulk Serial Batch"}
        </DsButton>
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {lines.map((line, index) => (
          <PurchaseLineCard
            key={line.key} line={line} index={index} tree={tree} brands={brands} partners={partners} warrantyLabels={warrantyLabels} errors={errors}
            missingFields={missing.filter((entry) => entry.line === index).map((entry) => entry.field)}
            submitted={submitted} open={openKeys.has(line.key)} serialRepeated={repeated.has(line.key)} focusSerial={line.key === scanKey}
            onToggle={() => setOpenKeys((current) => {
              const next = new Set(current);
              if (next.has(line.key)) next.delete(line.key);
              else next.add(line.key);
              return next;
            })}
            onChange={(next) => onChange(lines.map((entry) => (entry.key === line.key ? next : entry)))}
            onRemove={lines.length > 1 ? () => remove(line.key) : null}
            onDuplicate={() => void duplicate(index)}
            onScanNext={() => scanNext(index)}
            onBrandCreated={onBrandCreated}
          />
        ))}
      </ul>
      {lines.length < minLines ? <p role="status" className="m-0 text-sm font-bold text-error-text">{t("needMore", { count: minLines })}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={PlusIcon} className="self-start" onClick={add}>{t("add")}</Button>
        <DsButton type="button" variant="outline" size="sm" iconStart={Boxes} onClick={() => setBatchOpen(true)}>
          {isAr ? "إضافة كمية بالسيريالات (مسح متتالي)" : "Add Bulk Serial Batch"}
        </DsButton>
      </div>
      <p className="m-0 text-xs text-ink-muted">{t("modelHint")}</p>
      {batchOpen ? (
        <BulkSerialBatchDialog
          tree={tree}
          brands={brands}
          partners={partners}
          warrantyLabels={warrantyLabels}
          existingSerials={existingSerials}
          newKey={newLineKey}
          onBrandCreated={onBrandCreated}
          onCommit={appendBatch}
          onClose={() => setBatchOpen(false)}
        />
      ) : null}
    </section>
  );
}
