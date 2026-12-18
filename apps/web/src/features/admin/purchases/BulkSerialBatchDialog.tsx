"use client";

import { Boxes, Package, PackageCheck, PackageX, Plus, Trash2, Wand2 } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { SelectField } from "@/features/admin/kit/SelectField";
import { TextField } from "@/features/admin/kit/TextField";
import { generateStoreSerialCode } from "@/lib/barcode-code128";
import { formatEgp } from "@/lib/format";
import { normalizeScannedSerial } from "@/lib/serial-scanner-rules";
import type { Brand } from "../brands/brands-api";
import type { Category } from "../categories/categories-api";
import { offeredPrices } from "../categories/category-rules";
import { Dialog } from "../kit/Dialog";
import { BrandSelect } from "../stock/BrandSelect";
import { CategorySelect } from "../stock/CategorySelect";
import { PartnerFields } from "../stock/PartnerFields";
import { SpecFields } from "../stock/SpecFields";
import { WarrantyField } from "../stock/WarrantyField";
import type { PartnerSource } from "../stock/use-partners";
import { ModelInput } from "./ModelInput";
import { dropPhotoCopy, emptyLine, pickModel, typeModel, type LineForm } from "./purchase-rules";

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
  newKey: () => string;
  onBrandCreated?: (brand: Brand) => void;
  onCommit: (lines: LineForm[]) => void;
  onClose: () => void;
}

let unitSeq = 0;
const nextUnitId = () => `batch-u-${++unitSeq}`;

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
  newKey,
  onBrandCreated,
  onCommit,
  onClose
}: BulkSerialBatchDialogProps) {
  const t = useTranslations("admin.purchases.lines");
  const locale = useLocale();
  const isAr = locale === "ar";

  const [base, setBase] = useState<LineForm>(() => ({
    ...emptyLine("batch-base"),
    condition: "New",
    quantity: "1",
    hasBox: true
  }));
  const [scanDraft, setScanDraft] = useState("");
  const [units, setUnits] = useState<BulkBatchUnit[]>([]);
  const [warning, setWarning] = useState<string | null>(null);

  const setBaseField = (patch: Partial<LineForm>) => setBase((current) => ({ ...current, ...patch }));
  const prices = offeredPrices(tree, base.categoryId || null);

  function addSerial(raw: string) {
    const clean = normalizeScannedSerial(raw);
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (existingSerials.has(lower) || units.some((u) => u.serial.toLowerCase() === lower)) {
      setWarning(isAr ? `السيريال ${clean} مسجّل بالفعل في الفاتورة.` : `Serial ${clean} is already in this purchase.`);
      setScanDraft("");
      return;
    }
    setUnits((current) => [
      ...current,
      {
        id: nextUnitId(),
        serial: clean,
        hasBox: base.hasBox,
        warrantyLabel: base.warrantyLabel
      }
    ]);
    setScanDraft("");
    setWarning(null);
  }

  function updateUnit(id: string, patch: Partial<BulkBatchUnit>) {
    setUnits((current) => current.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  }

  function removeUnit(id: string) {
    setUnits((current) => current.filter((u) => u.id !== id));
    setWarning(null);
  }

  function applyBoxToAll(hasBox: boolean) {
    setBaseField({ hasBox });
    setUnits((current) => current.map((u) => ({ ...u, hasBox })));
  }

  function applyWarrantyToAll(warrantyLabel: string) {
    setBaseField({ warrantyLabel });
    setUnits((current) => current.map((u) => ({ ...u, warrantyLabel })));
  }

  const parsedCost = Number(base.unitCost);
  const totalCost = Number.isFinite(parsedCost) && parsedCost > 0 ? parsedCost * units.length : 0;
  const canCommit = base.modelName.trim().length > 0 && units.length > 0;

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
      title={isAr ? "تسجيل كمية متشابهة بالسيريالات" : "Bulk Serial Intake Batch"}
    >
      <div className="flex flex-col gap-4">
        <p className="m-0 text-small text-text-2">
          {isAr
            ? "اكتب بيانات القطعة مرة واحدة ثم امسح سيريالات الكمية كلها بالتتابع — وتقدر تعدّل (بعلبة / بدون) أو الضمان لكل قطعة بضغطة واحدة."
            : "Enter the shared part details once, then rapid-scan all unit serials — with 1-click Box and Warranty overrides per piece."}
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
              {isAr ? "حالة العلبة (تُطبّق على الكل)" : "Default Box State (applies to all)"}
            </span>
            <div
              role="radiogroup"
              aria-label={isAr ? "حالة العلبة الافتراضية" : "Default box state"}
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
                <span>{isAr ? "بعلبة" : "With Box"}</span>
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
                <span>{isAr ? "بدون علبة" : "No Box"}</span>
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
                {isAr ? `السيريالات الممسوحة (${units.length} قطعة)` : `Scanned Serials (${units.length} units)`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <BarcodeScanButton
                continuous
                onScan={(code) => addSerial(code)}
                label={isAr ? "مسح متتالي بالكاميرا" : "Continuous camera scan"}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                iconStart={Wand2}
                onClick={() => addSerial(generateStoreSerialCode(null, units.length + 1))}
              >
                {isAr ? "سيريال تلقائي" : "Auto code"}
              </Button>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              dir="ltr"
              value={scanDraft}
              onChange={(e) => setScanDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSerial(scanDraft);
                }
              }}
              placeholder={isAr ? "امسح بالسكانر USB واضغط Enter لإضافة كل قطعة فوراً..." : "Scan with USB gun + Enter to add each piece..."}
              className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 font-mono text-small text-text focus:border-primary focus:outline-none"
            />
            <Button type="button" variant="primary" size="sm" iconStart={Plus} onClick={() => addSerial(scanDraft)} disabled={!scanDraft.trim()}>
              {isAr ? "إضافة" : "Add"}
            </Button>
          </div>

          {warning ? <p className="m-0 text-caption font-semibold text-danger">{warning}</p> : null}

          {units.length > 0 ? (
            <ul className="m-0 flex max-h-56 list-none flex-col gap-1.5 overflow-y-auto p-0 pt-1">
              {units.map((unit, idx) => (
                <li key={unit.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-2">
                  <span className="w-6 text-center font-price text-caption font-bold text-text-3">#{idx + 1}</span>
                  <span dir="ltr" className="min-w-28 flex-1 truncate font-mono text-small font-semibold text-text">
                    {unit.serial}
                  </span>
                  <div
                    role="radiogroup"
                    aria-label={isAr ? `حالة العلبة للقطعة ${unit.serial}` : `Box state for ${unit.serial}`}
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-xl bg-surface-2 p-0.5 ring-1 ring-border/70"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={unit.hasBox}
                      onClick={() => updateUnit(unit.id, { hasBox: true })}
                      className={cx(
                        "inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-all duration-150",
                        unit.hasBox
                          ? "bg-success text-on-status shadow-2xs"
                          : "text-text-3 hover:text-text"
                      )}
                    >
                      <Package className="size-3 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                      <span>{isAr ? "بعلبة" : "Box"}</span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!unit.hasBox}
                      onClick={() => updateUnit(unit.id, { hasBox: false })}
                      className={cx(
                        "inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-all duration-150",
                        !unit.hasBox
                          ? "bg-surface text-text shadow-2xs ring-1 ring-border-strong"
                          : "text-text-3 hover:text-text"
                      )}
                    >
                      <PackageX className="size-3 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                      <span>{isAr ? "بدون" : "None"}</span>
                    </button>
                  </div>
                  {warrantyLabels && warrantyLabels.length > 0 ? (
                    <select
                      value={unit.warrantyLabel}
                      onChange={(e) => updateUnit(unit.id, { warrantyLabel: e.target.value })}
                      aria-label={isAr ? "ضمان القطعة" : "Unit warranty"}
                      className="h-8 max-w-36 rounded-lg border border-border bg-bg px-2 text-caption text-text focus:border-primary focus:outline-none"
                    >
                      <option value="">{isAr ? "بدون ضمان" : "No warranty"}</option>
                      {warrantyLabels.map((label) => (
                        <option key={label} value={label}>{label}</option>
                      ))}
                    </select>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => removeUnit(unit.id)}
                    aria-label={isAr ? `حذف ${unit.serial}` : `Remove ${unit.serial}`}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-text-3 transition-colors hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 py-2 text-center text-caption text-text-3">
              {isAr ? "امسح أول سيريال للبدء..." : "Scan the first serial to start..."}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <span className="text-small font-semibold text-text-2">
            {units.length > 0 && totalCost > 0
              ? isAr
                ? `${units.length} قطعة · الإجمالي ${formatEgp(totalCost, locale)}`
                : `${units.length} units · Total ${formatEgp(totalCost, locale)}`
              : isAr
                ? `${units.length} قطعة جاهزة للإضافة`
                : `${units.length} units ready`}
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button type="button" variant="primary" iconStart={PackageCheck} disabled={!canCommit} onClick={handleCommit}>
              {isAr ? `إضافة (${units.length}) قطعة للفاتورة` : `Add ${units.length} Units to Purchase`}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
