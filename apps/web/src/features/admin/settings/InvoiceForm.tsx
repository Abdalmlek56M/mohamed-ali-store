"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { ICON_STROKE } from "@/components/ds/variants";
import { TextAreaField } from "@/features/admin/kit/TextAreaField";
import { TextField } from "@/features/admin/kit/TextField";
import { CheckField } from "./CheckField";
import { FieldGrid, FieldNote } from "./FieldGrid";
import { InvoicePreview } from "./InvoicePreview";
import { sampleInvoiceNumber } from "./preview-rules";
import { SectionForm, useSectionSave } from "./SectionForm";
import { useSectionDraft } from "./use-section-draft";
import { saveInvoice } from "./settings-api";
import { invoiceForm, invoiceValue, type SectionProps } from "./settings-rules";

/** ADM-Settings — invoice: number prefix, background logo, warranty QR, B&W print readiness summary, and terms line. */
export function InvoiceForm({ view, onSaved, onStale }: SectionProps) {
  const t = useTranslations("admin.settings.invoice");
  const { submit, save } = useSectionSave(view.rowVersion, onSaved, onStale);
  const { form, set, dirty, reset } = useSectionDraft(invoiceForm(view.invoice));

  return (
    <SectionForm
      title={t("title")} hint={t("hint")} dirty={dirty} onReset={reset} busy={submit.busy} error={submit.errors.general} dialog={submit.dialog}
      onSubmit={() => void save((rowVersion) => saveInvoice(invoiceValue(form), rowVersion))}
    >
      <div className="flex flex-col gap-3 rounded-2xl bg-surface-2/70 p-4 ring-1 ring-border/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-small font-semibold text-text">
            <Printer className="size-4 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {t("summaryTitle")}
          </span>
          <Badge tone="success">{t("summaryPrint")}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-caption text-text-2">
          <span>
            {t("summaryPrefix")}:{" "}
            <strong dir="ltr" className="font-price text-text">{sampleInvoiceNumber(form.numberPrefix, new Date().getFullYear())}</strong>
          </span>
          <span>{t("summaryPrintNote")}</span>
        </div>
      </div>

      <FieldGrid>
        <TextField label={t("prefix")} name="numberPrefix" ltr maxLength={6} required value={form.numberPrefix} onChange={(numberPrefix) => set({ numberPrefix: numberPrefix.toUpperCase() })} />
      </FieldGrid>
      <FieldNote>{t("prefixHint")}</FieldNote>
      <div className="grid gap-1 sm:grid-cols-2">
        <CheckField label={t("backgroundLogo")} checked={form.showBackgroundLogo} onChange={(showBackgroundLogo) => set({ showBackgroundLogo })} />
        <CheckField label={t("warrantyQr")} checked={form.showWarrantyQr} onChange={(showWarrantyQr) => set({ showWarrantyQr })} />
      </div>
      <TextAreaField label={t("terms")} name="termsLine" value={form.termsLine} onChange={(termsLine) => set({ termsLine })} rows={2} maxLength={300} hint={t("termsHint")} />
      <InvoicePreview
        storeName={view.storeInfo.name ?? ""} prefix={form.numberPrefix} backgroundLogo={form.showBackgroundLogo}
        warrantyQr={Boolean(view.controls.warrantyEnabled && form.showWarrantyQr)} termsLine={form.termsLine}
      />
    </SectionForm>
  );
}
