"use client";

import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { TextAreaField } from "@/features/admin/kit/TextAreaField";
import { TextField } from "@/features/admin/kit/TextField";
import { SaveIcon } from "@/components/ds/icons";
import { isConflict } from "@/lib/api/conflict";
import { offeredPrices } from "../categories/category-rules";
import type { Brand } from "../brands/brands-api";
import type { Category } from "../categories/categories-api";
import { Button } from "../kit/Button";
import { CharCount } from "../kit/CharCount";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { BrandSelect } from "../stock/BrandSelect";
import { CategorySelect } from "../stock/CategorySelect";
import { SpecFields } from "../stock/SpecFields";
import { WarrantyField } from "../stock/WarrantyField";
import { updateStockItem, type StockItem } from "./inventory-api";
import {
  displayCapValid,
  displayedStockCount,
  itemFormValid,
  LABEL_FIELDS,
  priceLabelInput,
  itemModes,
  modesOk,
  parseDisplayCap,
  toItemForm,
  toUpdateRequest,
  type StockItemForm as Form
} from "./inventory-rules";

const checkbox = "flex min-h-[44px] md:min-h-10 items-center gap-2.5 text-small font-semibold text-text cursor-pointer";
const MODES = ["alone", "withBoard", "inBuild"] as const;
/** The API's `StockItemRules.MaxDescriptionLength`. */
const DESCRIPTION_LENGTH = 4000;

/**
 * The item's edit form: core identity, specs, pricing, warranty, and Storefront Display Cap up front;
 * secondary descriptions, custom pricing modes, scheduling, and internal notes neatly tucked in a collapsible panel.
 */
export function StockItemForm({ item, tree, brands, warrantyLabels, canEdit, showCosts, onSaved, onStale }: {
  item: StockItem;
  tree: readonly Category[];
  brands: readonly Brand[];
  warrantyLabels: readonly string[] | null;
  canEdit: boolean;
  /** Staff who see costs may leave the item out of the stock value. */
  showCosts: boolean;
  onSaved: (item: StockItem) => void;
  onStale: () => void;
}) {
  const t = useTranslations("admin.inventory.form");
  const submit = useSubmit();
  const [form, setForm] = useState<Form>(() => toItemForm(item));
  const set = (patch: Partial<Form>) => setForm((current) => ({ ...current, ...patch }));
  const error = (field: string) => submit.errors.fields[field];
  const sameCategory = form.categoryId === (item.categoryId ?? "");
  const inherited = sameCategory ? item.inheritedPriceLabels : null;
  const categoryModes = sameCategory && item.priceOptionsInherited && item.effectivePriceOptions
    ? item.effectivePriceOptions : offeredPrices(tree, form.categoryId || null);
  const custom = !!priceLabelInput(form.labels);
  const source = !sameCategory ? "pending" : custom ? "custom" : item.priceLabelsSource === "Category" ? "category"
    : item.priceLabelsSource === "Store" ? "store" : item.priceLabelsSource === "Item" ? "inherited" : "default";
  const prices = itemModes(form, categoryModes);
  const setSpecs = useCallback((specs: Form["specs"]) => setForm((current) => ({ ...current, specs })), []);

  const capEnabled = form.maxDisplayedCount !== "";
  const capOk = displayCapValid(form.maxDisplayedCount, item.availableCount);
  const parsedCap = parseDisplayCap(form.maxDisplayedCount);
  const shownPreview = displayedStockCount(item.availableCount, parsedCap);
  const canSubmit = itemFormValid(form) && capOk;

  const hasAdvancedError = Boolean(
    error("description") || error("descriptionEn") || error("priceOptions") || error("priceLabels") || error("internalNote") || !modesOk(form)
  );

  async function save() {
    if (!canSubmit) return;
    await submit.run(async () => {
      try {
        onSaved(await updateStockItem(item.id, toUpdateRequest(form, item)));
      } catch (failure) {
        if (isConflict(failure)) onStale();
        throw failure;
      }
    });
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <h2 className="m-0 flex items-center gap-2 font-display text-h3 font-bold text-text">
          <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-link"><SlidersHorizontal size={18} aria-hidden /></span>{t("title")}
        </h2>

        <div className="flex flex-col gap-3">
          <TextField label={t("model")} name="modelName" ltr value={form.modelName} onChange={(modelName) => set({ modelName })} error={error("modelName")} />
          <div className="grid gap-3 sm:grid-cols-2">
            <CategorySelect tree={tree} value={form.categoryId} onChange={(categoryId) => set({ categoryId })} error={error("categoryId")} />
            <BrandSelect brands={brands} tree={tree} categoryId={form.categoryId} value={form.brandId} onChange={(brandId) => set({ brandId })} error={error("brandId")} />
          </div>
          <SpecFields categoryId={form.categoryId} values={form.specs} onChange={setSpecs} namePrefix="spec" error={error("specs")} />
        </div>

        <section className="flex flex-col gap-3 rounded-2xl bg-surface-2/60 p-4 ring-1 ring-border/60">
          <h4 className="m-0 text-small font-semibold text-text">{t("pricingTitle")}</h4>
          <div className="grid items-end gap-3 sm:grid-cols-3">
            <TextField label={t("price")} name="price" type="number" ltr value={form.price} onChange={(price) => set({ price })} error={error("price")} />
            {prices.withBoard ? (
              <TextField label={t("withBoardExtra")} name="withBoardExtra" type="number" ltr value={form.withBoardExtra} onChange={(withBoardExtra) => set({ withBoardExtra })} error={error("withBoardExtra")} />
            ) : null}
            {prices.alone ? (
              <TextField label={t("aloneExtra")} name="aloneExtra" type="number" ltr value={form.aloneExtra} onChange={(aloneExtra) => set({ aloneExtra })} error={error("aloneExtra")} />
            ) : null}
          </div>
          {prices.withBoard || prices.alone ? <p className="m-0 text-caption text-text-3">{t("priceHint")}</p> : null}
          <WarrantyField value={form.warrantyLabel} onChange={(warrantyLabel) => set({ warrantyLabel })} options={warrantyLabels} error={error("warrantyLabel")} />
          <label className={checkbox}>
            <input type="checkbox" checked={form.hasBox} onChange={(event) => set({ hasBox: event.target.checked })} className="size-4 accent-primary" />
            {t("hasBox")}
          </label>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl bg-primary-soft/30 p-4 ring-1 ring-primary/25">
          <div className="flex flex-col gap-0.5">
            <h4 className="m-0 text-small font-semibold text-text">{t("displayCap.title")}</h4>
            <p className="m-0 text-caption text-text-2">{t("displayCap.hint")}</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={!capEnabled}
              onClick={() => set({ maxDisplayedCount: "" })}
              className={`flex min-h-[44px] items-center justify-center rounded-xl px-3 text-small font-semibold transition-all duration-200 ease-standard ${
                !capEnabled
                  ? "bg-surface text-link ring-2 ring-primary shadow-2xs"
                  : "bg-surface/70 text-text-2 ring-1 ring-border/70 hover:bg-surface hover:text-text"
              }`}
            >
              {t("displayCap.showAll", { count: item.availableCount })}
            </button>
            <button
              type="button"
              aria-pressed={capEnabled}
              onClick={() => set({ maxDisplayedCount: form.maxDisplayedCount || String(item.availableCount) })}
              className={`flex min-h-[44px] items-center justify-center rounded-xl px-3 text-small font-semibold transition-all duration-200 ease-standard ${
                capEnabled
                  ? "bg-surface text-link ring-2 ring-primary shadow-2xs"
                  : "bg-surface/70 text-text-2 ring-1 ring-border/70 hover:bg-surface hover:text-text"
              }`}
            >
              {t("displayCap.capMode")}
            </button>
          </div>
          {capEnabled ? (
            <div className="flex flex-col gap-1.5">
              <TextField
                label={t("displayCap.capLabel", { max: item.availableCount })}
                name="maxDisplayedCount"
                type="number"
                min="0"
                max={String(item.availableCount)}
                ltr
                value={form.maxDisplayedCount}
                onChange={(maxDisplayedCount) => set({ maxDisplayedCount })}
                error={!capOk ? t("displayCap.capLabel", { max: item.availableCount }) : error("maxDisplayedCount")}
              />
              {capOk ? (
                <p className="m-0 text-caption font-medium text-link">
                  {t("displayCap.capPreview", { shown: shownPreview, available: item.availableCount })}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        <details open={hasAdvancedError || undefined} className="group rounded-2xl bg-surface-2/60 p-4 ring-1 ring-border/60">
          <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between gap-2 text-small font-semibold text-text">
            <span className="flex flex-col gap-0.5">
              <span>{t("advancedTitle")}</span>
              <span className="text-caption font-normal text-text-3">{t("advancedHint")}</span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-text-3 transition-transform duration-200 ease-standard group-open:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </summary>

          <div className="mt-4 flex flex-col gap-4 border-t border-border/70 pt-4">
            <fieldset className="m-0 flex min-w-0 flex-col gap-3 rounded-xl border border-border/70 bg-surface p-3.5">
              <legend className="px-1 text-caption font-semibold text-text">{t("description.title")}</legend>
              <p className="m-0 text-caption text-text-3">{t("description.hint")}</p>
              <TextAreaField
                label={t("description.ar")} name="description" dir="rtl" rows={4} maxLength={DESCRIPTION_LENGTH} value={form.description}
                onChange={(description) => set({ description })} error={error("description")}
                labelEnd={<CharCount length={form.description.length} limit={DESCRIPTION_LENGTH} />}
              />
              <TextAreaField
                label={t("description.en")} name="descriptionEn" dir="ltr" rows={4} maxLength={DESCRIPTION_LENGTH} value={form.descriptionEn}
                onChange={(descriptionEn) => set({ descriptionEn })} error={error("descriptionEn")}
                labelEnd={<CharCount length={form.descriptionEn.length} limit={DESCRIPTION_LENGTH} />}
              />
            </fieldset>

            <fieldset className="m-0 flex min-w-0 flex-col gap-1 rounded-xl border border-border/70 bg-surface p-3.5">
              <legend className="px-1 text-caption font-semibold text-text">{t("modes.title")}</legend>
              <p className="m-0 text-caption text-text-3">{t("modes.hint")}</p>
              <label className={checkbox}>
                <input
                  type="checkbox"
                  checked={form.ownModes}
                  onChange={(event) => set(event.target.checked ? { ownModes: true, modes: { ...categoryModes } } : { ownModes: false })}
                  className="size-4 accent-primary"
                />
                {t("modes.own")}
              </label>
              <div className="flex flex-wrap gap-x-5 ps-6">
                {MODES.map((mode) => (
                  <label key={mode} className={`${checkbox} font-medium ${form.ownModes ? "" : "text-text-3"}`}>
                    <input
                      type="checkbox"
                      checked={prices[mode]}
                      disabled={!form.ownModes}
                      onChange={(event) => set({ modes: { ...form.modes, [mode]: event.target.checked } })}
                      className="size-4 accent-primary"
                    />
                    {t(`modes.${mode}`)}
                  </label>
                ))}
              </div>
              <p className="text-caption text-text-2">{form.ownModes ? t("tiers.independent") : t("tiers.follows")}</p>
              <FormMessage message={!modesOk(form) ? t("modes.none") : (error("priceOptions") ?? null)} />
            </fieldset>

            <fieldset className="m-0 flex min-w-0 flex-col gap-2 rounded-xl border border-border/70 bg-surface p-3.5">
              <legend className="px-1 text-caption font-semibold text-text">{t("tiers.title")}</legend>
              <p className="text-small text-text-2">{t("tiers.help")}</p>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p role="status" className="text-caption font-semibold text-link">{t(`tiers.${source}`)}</p>
                {custom && <button type="button" className="min-h-11 rounded-lg px-3 text-small font-semibold text-link hover:bg-surface-2" onClick={() => set({ labels: {} })}>{t("tiers.reset")}</button>}
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                {LABEL_FIELDS.map(field => (
                  <TextField key={field} label={t(`tiers.${field}`)} name={field}
                    dir={field.endsWith("Ar") ? "rtl" : "ltr"} maxLength={60} value={form.labels[field] ?? ""}
                    onChange={value => set({ labels: { ...form.labels, [field]: value } })}
                    placeholder={inherited?.[field] || t("tiers.fallback")}
                    error={error(`priceLabels.${field}`)}
                  />
                ))}
              </div>
              <FormMessage message={error("priceLabels") ?? null} />
            </fieldset>

            <fieldset className="m-0 flex min-w-0 flex-col gap-2 rounded-xl border border-border/70 bg-surface p-3.5">
              <legend className="px-1 text-caption font-semibold text-text">{t("schedule.title")}</legend>
              <p className="m-0 text-caption text-text-3">{t("schedule.hint")}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label={t("schedule.publishAt")} name="publishAt" type="datetime-local" ltr value={form.publishAt ?? ""} onChange={(publishAt) => set({ publishAt })} />
                <TextField label={t("schedule.unpublishAt")} name="unpublishAt" type="datetime-local" ltr value={form.unpublishAt ?? ""} onChange={(unpublishAt) => set({ unpublishAt })} />
              </div>
            </fieldset>

            <div className="flex flex-col gap-1">
              {showCosts ? (
                <div className="flex flex-col gap-0.5">
                  <label className={checkbox}>
                    <input type="checkbox" checked={form.excludedFromStockValue} onChange={(event) => set({ excludedFromStockValue: event.target.checked })} className="size-4 accent-primary" />
                    {t("excludedFromStockValue")}
                  </label>
                  <p className="m-0 ps-6 text-caption text-text-3">{t("excludedFromStockValueHint")}</p>
                </div>
              ) : null}
              <label className={checkbox}>
                <input type="checkbox" checked={form.isHidden} onChange={(event) => set({ isHidden: event.target.checked })} className="size-4 accent-primary" />
                {t("isHidden")}
              </label>
            </div>

            <TextAreaField label={t("internalNote")} name="internalNote" value={form.internalNote} onChange={(internalNote) => set({ internalNote })} rows={2} hint={t("internalNoteHint")} error={error("internalNote")} />
          </div>
        </details>

        <FormMessage message={submit.errors.general} />
        {canEdit ? (
          <Button type="submit" variant="primary" icon={SaveIcon} className="self-start" loading={submit.busy} disabled={!canSubmit}>{t("save")}</Button>
        ) : null}
      </fieldset>
      {submit.dialog}
    </form>
  );
}
