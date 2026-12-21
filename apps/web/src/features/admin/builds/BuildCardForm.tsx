"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatEgp } from "@/lib/format";
import { SelectField } from "@/features/admin/kit/SelectField";
import { TextAreaField } from "@/features/admin/kit/TextAreaField";
import { TextField } from "@/features/admin/kit/TextField";
import { USAGES } from "@/lib/usage";
import { formMessage } from "../form-message";
import { FormMessage } from "../kit/PageHeader";
import { WarrantyField } from "../stock/WarrantyField";
import { editBuild } from "./builds-api";
import { cardValid, stockModeBlock, SELL_MODES, STOCK_MODES, toCardForm, toEditRequest, type CardForm, type StockMode } from "./build-rules";
import { useBuildAction, type BuildActionProps } from "./use-build-action";
import { SaveIcon } from "@/components/ds/icons";
import { cardClass } from "@/components/ds/Card";
import { Button } from "../kit/Button";

/** The server field names this form shows next to their inputs; any other field error goes to the form message. */
const SHOWN_FIELDS = ["name", "publicTitleAr", "publicTitleEn", "salePrice", "usage", "sellMode", "stockMode", "warrantyLabel", "copies", "suitableForAr", "suitableForEn"];

/** The build's card: name, public titles (each in its own direction), sale price, usage, sell mode, warranty, copies and "suitable for". */
export function BuildCardForm({ warrantyLabels, canEdit, ...action }: BuildActionProps & { warrantyLabels: readonly string[] | null; canEdit: boolean }) {
  const t = useTranslations("admin.builds.card");
  const usage = useTranslations("usage");
  const locale = useLocale();
  const { build } = action;
  const { submit, run } = useBuildAction(action);
  const [form, setForm] = useState<CardForm>(() => toCardForm(build));
  const set = (patch: Partial<CardForm>) => setForm((current) => ({ ...current, ...patch }));
  const error = (field: string) => submit.errors.fields[field];

  async function save() {
    if (!cardValid(form)) return;
    await run(() => editBuild(build.id, toEditRequest(form, build)));
  }

  return (
    <form
      className={cardClass({ className: "gap-3" })}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <h2 className="m-0 text-[17px] font-bold">{t("title")}</h2>
        <TextField label={t("name")} name="name" value={form.name} onChange={(name) => set({ name })} error={error("name")} />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("titleAr")} name="publicTitleAr" dir="rtl" value={form.publicTitleAr} onChange={(publicTitleAr) => set({ publicTitleAr })} error={error("publicTitleAr")} />
          <TextField label={t("titleEn")} name="publicTitleEn" dir="ltr" value={form.publicTitleEn} onChange={(publicTitleEn) => set({ publicTitleEn })} error={error("publicTitleEn")} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("salePrice")} name="salePrice" type="number" ltr value={form.salePrice} onChange={(salePrice) => set({ salePrice })} error={error("salePrice")} placeholder={t("salePriceHint")} />
          <TextField label={t("copies")} name="copies" type="number" ltr value={form.copies} onChange={(copies) => set({ copies })} error={error("copies")} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-3">
          <span>{t("partsTotal", { amount: formatEgp(build.partsTotal, locale) })}</span>
          <Button size="sm" variant="secondary" onClick={() => set({ salePrice: String(build.partsTotal) })}>{t("useTotal")}</Button>
        </div>
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface-2 p-3">
          <legend className="px-1 text-[13px] font-bold">{t("stockMode.title")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {STOCK_MODES.map((mode) => {
              const active = form.stockMode === mode;
              const blocked = stockModeBlock(build, mode);
              return (
                <label
                  key={mode}
                  className={`flex ${blocked ? "cursor-not-allowed" : "cursor-pointer"} flex-col gap-1 rounded-sm border p-3 transition-colors ${
                    active ? "border-primary bg-primary-soft/40" : "border-border bg-surface hover:border-border-strong"
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm font-bold text-text">
                    <input
                      type="radio"
                      name="stockMode"
                      value={mode}
                      checked={active}
                      disabled={!!blocked}
                      onChange={() => set({ stockMode: mode as StockMode, ...(mode === "DisplayOnly" ? { sellMode: "Full" } : {}) })}
                      className="size-4 accent-primary"
                    />
                    {t(`stockMode.${mode}.label`)}
                  </span>
                  <span className="text-xs text-text-3">{blocked ? t(`stockMode.${blocked}`) : t(`stockMode.${mode}.hint`)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label={t("usage")} name="usage" value={form.usage} onChange={(next) => set({ usage: next })} error={error("usage")}
            options={[{ value: "", label: t("noUsage") }, ...USAGES.map((entry) => ({ value: entry, label: usage(entry) })), ...(form.usage && !USAGES.some((entry) => entry === form.usage) ? [{ value: form.usage, label: form.usage }] : [])]}
          />
          {form.stockMode === "Reserved" ? (
            <SelectField
              label={t("sellMode")} name="sellMode" value={form.sellMode} onChange={(sellMode) => set({ sellMode })} error={error("sellMode")}
              options={SELL_MODES.map((mode) => ({ value: mode, label: t(`sellModes.${mode}`) }))}
            />
          ) : null}
        </div>
        <WarrantyField value={form.warrantyLabel} onChange={(warrantyLabel) => set({ warrantyLabel })} options={warrantyLabels} error={error("warrantyLabel")} emptyLabel={t("eachPartWarranty")} />
        <p className="m-0 text-xs text-text-3">{t("warrantyHint")}</p>
        <TextAreaField label={t("suitableAr")} name="suitableForAr" dir="rtl" value={form.suitableForAr} onChange={(suitableForAr) => set({ suitableForAr })} rows={2} error={error("suitableForAr")} />
        <TextAreaField label={t("suitableEn")} name="suitableForEn" dir="ltr" value={form.suitableForEn} onChange={(suitableForEn) => set({ suitableForEn })} rows={2} error={error("suitableForEn")} />
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface-2 p-3">
          <legend className="px-1 text-[13px] font-bold">{t("schedule.title")}</legend>
          <p className="m-0 text-xs text-text-3">{t("schedule.hint")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t("schedule.publishAt")} name="publishAt" type="datetime-local" ltr value={form.publishAt ?? ""} onChange={(publishAt) => set({ publishAt })} />
            <TextField label={t("schedule.unpublishAt")} name="unpublishAt" type="datetime-local" ltr value={form.unpublishAt ?? ""} onChange={(unpublishAt) => set({ unpublishAt })} />
          </div>
        </fieldset>
        <FormMessage message={formMessage(submit.errors, SHOWN_FIELDS)} />
        {canEdit ? <Button type="submit" variant="primary" icon={SaveIcon} className="self-start" loading={submit.busy} disabled={!cardValid(form)}>{t("save")}</Button> : null}
      </fieldset>
      {submit.dialog}
    </form>
  );
}
