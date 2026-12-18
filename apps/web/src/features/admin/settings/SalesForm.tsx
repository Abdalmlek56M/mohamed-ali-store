"use client";

import { useTranslations } from "next-intl";
import { TextField } from "@/features/admin/kit/TextField";
import { CheckField } from "./CheckField";
import { FieldGrid, FieldNote, SubSection } from "./FieldGrid";
import { SectionForm, useSectionSave } from "./SectionForm";
import { useSectionDraft } from "./use-section-draft";
import { saveSales } from "./settings-api";
import { salesForm, salesValue, type SectionProps } from "./settings-rules";

/** ADM-Settings — orders and POS: stock reservation, the POS discount limit and the public sold feed. */
export function SalesForm({ view, onSaved, onStale }: SectionProps) {
  const t = useTranslations("admin.settings.sales");
  const { submit, save } = useSectionSave(view.rowVersion, onSaved, onStale);
  const { form, set, dirty, reset } = useSectionDraft(salesForm(view.sales));

  return (
    <SectionForm
      title={t("title")} hint={t("hint")} dirty={dirty} onReset={reset} busy={submit.busy} error={submit.errors.general} dialog={submit.dialog}
      onSubmit={() => void save((rowVersion) => saveSales(salesValue(form), rowVersion))}
    >
      <FieldGrid>
        <TextField label={t("reservationHours")} name="reservationHours" type="number" min="1" max="720" step="1" ltr required value={form.reservationHours} onChange={(reservationHours) => set({ reservationHours })} />
      </FieldGrid>
      <CheckField label={t("autoRelease")} hint={t("autoReleaseHint")} checked={form.reservationAutoRelease} onChange={(reservationAutoRelease) => set({ reservationAutoRelease })} />
      <FieldNote>{t("reservationHint")}</FieldNote>

      <SubSection title={t("posTitle")}>
        <FieldGrid>
          <TextField label={t("posDiscount")} name="posMaxDiscountPercent" type="number" min="0" max="100" step="0.01" ltr value={form.posMaxDiscountPercent} onChange={(posMaxDiscountPercent) => set({ posMaxDiscountPercent })} />
        </FieldGrid>
        <FieldNote>{t("posHint")}</FieldNote>
      </SubSection>

      <SubSection title={t("priceLabels.title")}>
        <FieldNote>{t("priceLabels.hint")}</FieldNote>
        <FieldGrid>
          <TextField label={t("priceLabels.aloneAr")} name="priceAloneLabelAr" dir="rtl" maxLength={60} value={form.priceAloneLabelAr} onChange={(priceAloneLabelAr) => set({ priceAloneLabelAr })} placeholder={t("priceLabels.aloneArPlaceholder")} />
          <TextField label={t("priceLabels.aloneEn")} name="priceAloneLabelEn" ltr maxLength={60} value={form.priceAloneLabelEn} onChange={(priceAloneLabelEn) => set({ priceAloneLabelEn })} placeholder={t("priceLabels.aloneEnPlaceholder")} />
          <TextField label={t("priceLabels.withBoardAr")} name="priceWithBoardLabelAr" dir="rtl" maxLength={60} value={form.priceWithBoardLabelAr} onChange={(priceWithBoardLabelAr) => set({ priceWithBoardLabelAr })} placeholder={t("priceLabels.withBoardArPlaceholder")} />
          <TextField label={t("priceLabels.withBoardEn")} name="priceWithBoardLabelEn" ltr maxLength={60} value={form.priceWithBoardLabelEn} onChange={(priceWithBoardLabelEn) => set({ priceWithBoardLabelEn })} placeholder={t("priceLabels.withBoardEnPlaceholder")} />
          <TextField label={t("priceLabels.inBuildAr")} name="priceInBuildLabelAr" dir="rtl" maxLength={60} value={form.priceInBuildLabelAr} onChange={(priceInBuildLabelAr) => set({ priceInBuildLabelAr })} placeholder={t("priceLabels.inBuildArPlaceholder")} />
          <TextField label={t("priceLabels.inBuildEn")} name="priceInBuildLabelEn" ltr maxLength={60} value={form.priceInBuildLabelEn} onChange={(priceInBuildLabelEn) => set({ priceInBuildLabelEn })} placeholder={t("priceLabels.inBuildEnPlaceholder")} />
        </FieldGrid>
      </SubSection>
    </SectionForm>
  );
}
