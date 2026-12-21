"use client";

import { Boxes, Package, PackageCheck, PackageX, Plus, Trash2, Wand2 } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { SelectField } from "@/features/admin/kit/SelectField";
import { TextField } from "@/features/admin/kit/TextField";
import { normalizeScannedSerial } from "@/lib/serial-scanner-rules";
import { generateStoreSerialCode } from "@/lib/barcode-code128";
import { formatEgp } from "@/lib/format";
import type { Brand } from "../brands/brands-api";
import type { Category } from "../categories/categories-api";
import { offeredPrices } from "../categories/category-rules";
import { Dialog } from "../kit/Dialog";
import { BrandSelect } from "../stock/BrandSelect";
import { CategorySelect } from "../stock/CategorySelect";
import { PartnerFields } from "../stock/PartnerFields";
import { amountOk } from "../stock/stock-fields";
import { SpecFields } from "../stock/SpecFields";
import { WarrantyField } from "../stock/WarrantyField";
import type { PartnerSource } from "../stock/use-partners";
import { ModelInput } from "./ModelInput";
import { dropPhotoCopy, emptyLine, lineTotal, MAX_PURCHASE_LINES, MAX_PURCHASE_SERIAL_LENGTH, pickModel, prepareSerialBatch, serialKey, typeModel, type LineForm } from "./purchase-rules";

export interface BulkBatchUnit {
  id: string;
  serial: string;
  hasBox: boolean;
  warrantyLabel: string;
}

interface BulkSerialBatchDialogProps {
  tree: readonly Category[];
  brands: readonly Brand[];
  partners: PartnerSource | null;
  warrantyLabels: readonly string[] | null;
  existingSerials: ReadonlySet<string>;
  maxUnits: number;
  newKey: () => string;
  onBrandCreated?: (brand: Brand) => void;
  onCommit: (lines: LineForm[]) => void;
  onClose: () => void;
}

type BatchFeedback = { kind: "duplicates"; count: number } | { kind: "length" | "capacity" | "format" };

/**
 * Rapid-fire bulk serial intake modal:
 * Enter shared product details ONCE (e.g. Intel Core i5-12400F, cost, price, specs, default box & warranty),
 * then scan 10+ serials via USB/Bluetooth barcode gun or continuous camera — with 1-tap per-unit Box & Warranty overrides.
 */
export function BulkSerialBatchDialog({
  tree,
  brands,
  partners,
  warrantyLabels,
  existingSerials,
  maxUnits,
  newKey,
  onBrandCreated,
  onCommit,
  onClose
}: BulkSerialBatchDialogProps) {
  const t = useTranslations("admin.purchases.lines");
  const batch = useTranslations("admin.purchases.lines.batchEditor");
  const locale = useLocale();

  const [base, setBase] = useState<LineForm>(() => ({
    ...emptyLine("batch-base"),
    condition: "New",
    quantity: "1",
    hasBox: true
  }));
  const [scanDraft, setScanDraft] = useState("");
  const [{ units, feedback }, setBatch] = useState<{ units: BulkBatchUnit[]; feedback: BatchFeedback | null }>({ units: [], feedback: null });
  const setUnits = (update: (current: BulkBatchUnit[]) => BulkBatchUnit[]) =>
    setBatch((current) => ({ ...current, units: update(current.units) }));

  const setBaseField = (patch: Partial<LineForm>) => setBase((current) => ({ ...current, ...patch }));
  const prices = offeredPrices(tree, base.categoryId || null);

  function addSerials(rows: readonly string[], pasted = false) {
    if (pasted && rows.some((row) => row.includes("\t"))) {
      setBatch((current) => ({ ...current, feedback: { kind: "format" } }));
      return;
    }
    setBatch((current) => {
      const known = new Set([...existingSerials, ...current.units.map((unit) => serialKey(unit.serial))]);
      const result = prepareSerialBatch(rows, known, maxUnits - current.units.length);
      if ("error" in result) return { ...current, feedback: { kind: result.error } };
      const added = result.serials.map((serial) => ({ id: serialKey(serial), serial, hasBox: base.hasBox, warrantyLabel: base.warrantyLabel }));
      return {
        units: [...current.units, ...added],
        feedback: result.duplicates ? { kind: "duplicates", count: result.duplicates } : null
      };
    });
    if (!pasted && rows.every(row => normalizeScannedSerial(row).length <= MAX_PURCHASE_SERIAL_LENGTH)) setScanDraft("");
  }

  const addSerial = (raw: string) => addSerials([raw]);

  function updateUnit(id: string, patch: Partial<BulkBatchUnit>) {
    setUnits((current) => current.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  }

  function removeUnit(id: string) {
    setBatch((current) => ({ units: current.units.filter((u) => u.id !== id), feedback: null }));
  }

  function applyBoxToAll(hasBox: boolean) {
    setBaseField({ hasBox });
    setUnits((current) => current.map((u) => ({ ...u, hasBox })));
  }

  function applyWarrantyToAll(warrantyLabel: string) {
    setBaseField({ warrantyLabel });
    setUnits((current) => current.map((u) => ({ ...u, warrantyLabel })));
  }

  const totalCost = amountOk(base.unitCost) ? lineTotal(base) * units.length : null;
  const canCommit = base.modelName.trim().length > 0 && units.length > 0 && units.length <= maxUnits;

  function handleCommit() {
    if (!canCommit) return;
    const generated: LineForm[] = units.map((unit, idx) => {
      const line: LineForm = {
        ...base,
        key: newKey(),
        quantity: "1",
        serialNumber: unit.serial,
        hasBox: unit.hasBox,
        warrantyLabel: unit.warrantyLabel
      };
      // Copy photo source only onto the first line when New (lots merge cleanly) or every line when Used
      return idx === 0 || base.condition === "Used" ? line : dropPhotoCopy(line);
    });
    onCommit(generated);
    onClose();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      wide
      title={batch("title")}
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 border-s-2 border-primary ps-3 text-small leading-relaxed text-text-2">
          {batch("description")}
        </p>

        {/* Shared product metadata */}
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <CategorySelect
            tree={tree}
            name="batch-categoryId"
            value={base.categoryId}
            onChange={(categoryId) => setBaseField({ categoryId })}
          />
          <ModelInput
            name="batch-modelName"
            value={base.modelName}
            categoryId={base.categoryId}
            onType={(text) => setBase((current) => typeModel(current, text))}
            onPick={(suggestion) => setBase((current) => pickModel(current, suggestion))}
          />
          <BrandSelect
            brands={brands}
            tree={tree}
            categoryId={base.categoryId}
            name="batch-brandId"
            value={base.brandId}
            onChange={(brandId) => setBaseField({ brandId })}
            onCreated={onBrandCreated}
          />
          <SelectField
            label={t("condition")}
            name="batch-condition"
            value={base.condition}
            onChange={(condition) => setBaseField({ condition })}
            options={[{ value: "New", label: t("new") }, { value: "Used", label: t("used") }]}
          />
          <TextField
            label={t("unitCost")}
            name="batch-unitCost"
            type="number"
            ltr
            value={base.unitCost}
            onChange={(unitCost) => setBaseField({ unitCost })}
          />
          <TextField
            label={t("price")}
            name="batch-price"
            type="number"
            ltr
            value={base.price}
            onChange={(price) => setBaseField({ price })}
          />
          {prices.withBoard ? (
            <TextField
              label={t("withBoardExtra")}
              name="batch-withBoardExtra"
              type="number"
              ltr
              value={base.withBoardExtra}
              onChange={(withBoardExtra) => setBaseField({ withBoardExtra })}
            />
          ) : null}
          {prices.alone ? (
            <TextField
              label={t("aloneExtra")}
              name="batch-aloneExtra"
              type="number"
              ltr
              value={base.aloneExtra}
              onChange={(aloneExtra) => setBaseField({ aloneExtra })}
            />
          ) : null}
          <WarrantyField
            name="batch-warrantyLabel"
            value={base.warrantyLabel}
            onChange={applyWarrantyToAll}
            options={warrantyLabels}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-caption font-semibold text-text-2">
              {batch("boxDefaults")}
            </span>
            <div
              role="radiogroup"
              aria-label={batch("defaultBoxLabel")}
              className="inline-flex h-10 w-full items-center gap-1 rounded-xl bg-surface-2 p-1 ring-1 ring-border/70"
            >
              <button
                type="button"
                role="radio"
                aria-checked={base.hasBox}
                onClick={() => applyBoxToAll(true)}
                className={cx(
                  "inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-caption font-bold transition-all duration-150",
                  base.hasBox ? "bg-success text-on-status shadow-2xs" : "text-text-2 hover:bg-surface hover:text-text"
                )}
              >
                <Package className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{batch("withBox")}</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!base.hasBox}
                onClick={() => applyBoxToAll(false)}
                className={cx(
                  "inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-caption font-bold transition-all duration-150",
                  !base.hasBox ? "bg-surface text-text shadow-2xs ring-1 ring-border-strong" : "text-text-2 hover:bg-surface hover:text-text"
                )}
              >
                <PackageX className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{batch("withoutBox")}</span>
              </button>
            </div>
          </div>
          <PartnerFields
            source={partners}
            partnerId={base.partnerId}
            percent={base.partnerPercent}
            namePrefix="batch-partner"
            onChange={(patch) =>
              setBaseField({
                ...(patch.partnerId !== undefined ? { partnerId: patch.partnerId } : {}),
                ...(patch.percent !== undefined ? { partnerPercent: patch.percent } : {})
              })
            }
            errors={{}}
          />
        </div>

        <SpecFields categoryId={base.categoryId} values={base.specs} onChange={(specs) => setBaseField({ specs })} namePrefix="batch-spec" />

        {/* Rapid-fire serial scanner strip */}
        <div className="flex flex-col gap-2.5 rounded-2xl border border-primary/25 bg-primary-soft/35 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Boxes className="size-4 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span className="text-small font-bold text-text">
                {batch("count", { count: units.length })}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <BarcodeScanButton
                continuous
                onScan={(code) => addSerial(code)}
                label={batch("camera")}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                iconStart={Wand2}
                onClick={() => addSerial(generateStoreSerialCode(null, units.length + 1))}
              >
                {batch("autoCode")}
              </Button>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              dir="auto"
              value={scanDraft}
              aria-label={batch("serialInput")}
              onPaste={(event) => {
                const raw = event.clipboardData.getData("text");
                if (!/[\r\n\t]/.test(raw)) return;
                event.preventDefault();
                addSerials(raw.split(/\r\n|[\r\n]/), true);
              }}
              onChange={(e) => setScanDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSerial(scanDraft);
                }
              }}
              placeholder={batch("placeholder")}
              className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 font-mono text-small text-text focus:border-primary focus:outline-none"
            />
            <Button type="button" variant="primary" size="sm" iconStart={Plus} onClick={() => addSerial(scanDraft)} disabled={!scanDraft.trim()}>
              {batch("add")}
            </Button>
          </div>

          {feedback ? (
            <p role="status" className={cx("m-0 text-caption font-semibold", feedback.kind === "duplicates" ? "text-text-2" : "text-danger")}>
              {feedback.kind === "duplicates" ? batch("duplicates", { count: feedback.count }) :
                feedback.kind === "length" ? batch("length", { max: MAX_PURCHASE_SERIAL_LENGTH }) :
                feedback.kind === "capacity" ? batch("capacity", { max: MAX_PURCHASE_LINES }) : batch("format")}
            </p>
          ) : null}

          {units.length > 0 ? (
            <ul className="m-0 flex max-h-72 list-none flex-col gap-1.5 overflow-y-auto p-0 pt-1">
              {units.map((unit, idx) => (
                <li key={unit.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-2">
                  <div className="flex w-full min-w-0 items-center gap-2">
                    <span className="font-price text-caption font-bold text-text-3">#{idx + 1}</span>
                    <span dir="ltr" className="min-w-0 flex-1 font-mono text-small font-semibold text-text [overflow-wrap:anywhere]">{unit.serial}</span>
                    <button type="button" onClick={() => removeUnit(unit.id)} aria-label={batch("remove", { serial: unit.serial })}
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-text-2 hover:bg-danger-soft hover:text-danger">
                      <Trash2 className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    </button>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={batch("unitBox", { serial: unit.serial })}
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-xl bg-surface-2 p-0.5 ring-1 ring-border/70"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={unit.hasBox}
                      onClick={() => updateUnit(unit.id, { hasBox: true })}
                      className={cx(
                        "inline-flex h-11 items-center gap-1 rounded-lg px-2 text-caption font-bold transition-colors duration-150 motion-reduce:transition-none",
                        unit.hasBox
                          ? "bg-success text-on-status shadow-2xs"
                          : "text-text-3 hover:text-text"
                      )}
                    >
                      <Package className="size-3 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                      <span>{batch("box")}</span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!unit.hasBox}
                      onClick={() => updateUnit(unit.id, { hasBox: false })}
                      className={cx(
                        "inline-flex h-11 items-center gap-1 rounded-lg px-2 text-caption font-bold transition-colors duration-150 motion-reduce:transition-none",
                        !unit.hasBox
                          ? "bg-surface text-text shadow-2xs ring-1 ring-border-strong"
                          : "text-text-3 hover:text-text"
                      )}
                    >
                      <PackageX className="size-3 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                      <span>{batch("none")}</span>
                    </button>
                  </div>
                  {warrantyLabels && warrantyLabels.length > 0 ? (
                    <select
                      value={unit.warrantyLabel}
                      onChange={(e) => updateUnit(unit.id, { warrantyLabel: e.target.value })}
                      aria-label={batch("unitWarranty")}
                      className="h-11 min-w-20 max-w-full flex-1 rounded-lg border border-border bg-bg px-2 text-caption text-text focus:border-primary focus:outline-none"
                    >
                      <option value="">{batch("noWarranty")}</option>
                      {warrantyLabels.map((label) => (
                        <option key={label} value={label}>{label}</option>
                      ))}
                    </select>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 py-2 text-center text-caption text-text-3">
              {batch("empty")}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <span className="text-small font-semibold text-text-2">
            {units.length > 0 && totalCost !== null
              ? batch("total", { count: units.length, total: formatEgp(totalCost, locale) })
              : batch("ready", { count: units.length })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {batch("cancel")}
            </Button>
            <Button type="button" variant="primary" iconStart={PackageCheck} disabled={!canCommit} onClick={handleCommit}>
              {batch("commit", { count: units.length })}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
