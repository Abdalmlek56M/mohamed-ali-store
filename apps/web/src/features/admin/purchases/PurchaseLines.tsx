"use client";

import { Boxes } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button as DsButton } from "@/components/ds/Button";
import type { Brand } from "../brands/brands-api";
import type { Category } from "../categories/categories-api";
import type { PartnerSource } from "../stock/use-partners";
import { BulkSerialBatchDialog } from "./BulkSerialBatchDialog";
import { PurchaseLineCard } from "./PurchaseLineCard";
import { dropPhotoCopy, emptyLine, MAX_PURCHASE_LINES, repeatedSerialLines, serialKey, type LineForm, type MissingField } from "./purchase-rules";
import { PlusIcon } from "@/components/ds/icons";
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
  const atLimit = lines.length >= MAX_PURCHASE_LINES;
  const [batchOpen, setBatchOpen] = useState(false);
  const repeated = repeatedSerialLines(lines);
  const replaceEmptyLine = lines.length === 1 && JSON.stringify(lines[0]) === JSON.stringify(emptyLine(lines[0]!.key));
  const existingSerials = useMemo(
    () => new Set(lines.map((line) => serialKey(line.serialNumber)).filter(Boolean)),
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

  /** Repeats a line right after itself (same model and prices, no serial) only on explicit request. */
  function duplicate(index: number) {
    const source = lines[index];
    if (!source || atLimit) return;
    const copy = dropPhotoCopy({ ...source, id: undefined, key: newLineKey(), serialNumber: "" });
    const next = [...lines];
    next.splice(index + 1, 0, copy);
    onChange(next);
    setOpenKeys((current) => new Set([...current, copy.key]));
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
    const next = replaceEmptyLine ? batchLines : [...lines, ...batchLines];
    onChange(next);
    setOpenKeys(new Set([batchLines[0]!.key]));
  }

  return (
    <section data-field="lines" tabIndex={-1} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3 sm:p-5 focus:outline-2 focus:outline-offset-2 focus:outline-focus">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[17px] font-bold">{t("title")}</h2>
        <DsButton type="button" variant="outline" size="sm" iconStart={Boxes} disabled={atLimit} onClick={() => setBatchOpen(true)}>
          {t("openBatch")}
        </DsButton>
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {lines.map((line, index) => (
          <PurchaseLineCard
            key={line.key} line={line} index={index} tree={tree} brands={brands} partners={partners} warrantyLabels={warrantyLabels} errors={errors}
            missingFields={missing.filter((entry) => entry.line === index).map((entry) => entry.field)}
            submitted={submitted} open={openKeys.has(line.key)} serialRepeated={repeated.has(line.key)}
            onToggle={() => setOpenKeys((current) => {
              const next = new Set(current);
              if (next.has(line.key)) next.delete(line.key);
              else next.add(line.key);
              return next;
            })}
            onChange={(next) => onChange(lines.map((entry) => (entry.key === line.key ? next : entry)))}
            onRemove={lines.length > 1 ? () => remove(line.key) : null}
            onDuplicate={atLimit ? null : () => duplicate(index)}
            onBrandCreated={onBrandCreated}
          />
        ))}
      </ul>
      {lines.length < minLines ? <p role="status" className="m-0 text-sm font-bold text-danger">{t("needMore", { count: minLines })}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={atLimit} icon={PlusIcon} className="self-start" onClick={add}>{t("add")}</Button>
        {atLimit ? <span role="status" className="text-small text-text-2">{t("lineLimit")}</span> : null}
      </div>
      <p className="m-0 text-xs text-text-3">{t("modelHint")}</p>
      {batchOpen ? (
        <BulkSerialBatchDialog
          tree={tree}
          brands={brands}
          partners={partners}
          warrantyLabels={warrantyLabels}
          existingSerials={existingSerials}
          maxUnits={Math.max(0, MAX_PURCHASE_LINES - lines.length + Number(replaceEmptyLine))}
          newKey={newLineKey}
          onBrandCreated={onBrandCreated}
          onCommit={appendBatch}
          onClose={() => setBatchOpen(false)}
        />
      ) : null}
    </section>
  );
}
