"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { Textarea } from "@/components/ds/Textarea";
import { TextField } from "@/components/ds/TextField";
import { CheckField } from "./CheckField";
import { controlsForm, controlsValue, defaultHomepageSections, HERO_LAYOUTS, HOMEPAGE_SECTION_KEYS } from "./controls-rules";
import { FieldGrid, FieldNote, SubSection } from "./FieldGrid";
import { ListEditor } from "./ListEditor";
import { SectionForm, useSectionSave } from "./SectionForm";
import { saveControls } from "./settings-api";
import type { SectionProps } from "./settings-rules";
import { useSectionDraft } from "./use-section-draft";

type Risk = "maintenance" | "guest";

/** ADM-Settings — store controls: maintenance, announcement, sold-out, countdown, guest checkout, feature switches and homepage order. */
export function ControlsForm({ view, onSaved, onStale }: SectionProps) {
  const t = useTranslations("admin.settings.controls");
  const { submit, save } = useSectionSave(view.rowVersion, onSaved, onStale);
  const { form, set, dirty, reset } = useSectionDraft(controlsForm(view.controls));
  const [risks, setRisks] = useState<Risk[]>([]);

  function saveSection(rowVersion: number, headers: Record<string, string>) {
    return saveControls(controlsValue(form), rowVersion, headers);
  }

  function submitForm() {
    const found: Risk[] = [];
    if (!view.controls.maintenanceMode && form.maintenanceMode) found.push("maintenance");
    if (Boolean(view.controls.guestCheckoutEnabled) && !form.guestCheckoutEnabled) found.push("guest");
    if (found.length > 0) setRisks(found);
    else void save(saveSection);
  }

  return (
    <>
      <SectionForm
        title={t("title")}
        hint={t("hint")}
        dirty={dirty}
        onReset={reset}
        busy={submit.busy}
        error={submit.errors.general}
        dialog={submit.dialog}
        onSubmit={submitForm}
      >
        <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4">
          <CheckField label={t("maintenance")} hint={t("maintenanceHint")} checked={form.maintenanceMode} onChange={(maintenanceMode) => set({ maintenanceMode })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("maintenanceTitleAr")}
              name="maintenanceTitleAr"
              dir="rtl"
              maxLength={160}
              value={form.maintenanceTitleAr}
              onChange={(event) => set({ maintenanceTitleAr: event.target.value })}
            />
            <TextField
              label={t("maintenanceTitleEn")}
              name="maintenanceTitleEn"
              dir="ltr"
              maxLength={160}
              value={form.maintenanceTitleEn}
              onChange={(event) => set({ maintenanceTitleEn: event.target.value })}
            />
            <Textarea
              label={t("maintenanceMessageAr")}
              name="maintenanceMessageAr"
              dir="rtl"
              rows={2}
              maxLength={500}
              value={form.maintenanceMessageAr}
              onChange={(event) => set({ maintenanceMessageAr: event.target.value })}
            />
            <Textarea
              label={t("maintenanceMessageEn")}
              name="maintenanceMessageEn"
              dir="ltr"
              rows={2}
              maxLength={500}
              value={form.maintenanceMessageEn}
              onChange={(event) => set({ maintenanceMessageEn: event.target.value })}
            />
            <TextField
              label={t("maintenanceEndsAt")}
              name="maintenanceEndsAt"
              type="datetime-local"
              dir="ltr"
              value={form.maintenanceEndsAt}
              onChange={(event) => set({ maintenanceEndsAt: event.target.value })}
              helper={t("maintenanceEndsAtHint")}
            />
          </div>
        </div>
        <Textarea
          label={t("announcement")}
          name="announcementText"
          value={form.announcementText}
          onChange={(event) => set({ announcementText: event.target.value })}
          rows={2}
          maxLength={200}
          helper={t("announcementHint")}
        />

        <SubSection title={t("pagesTitle")}>
          <div className="grid gap-2 sm:grid-cols-2">
            <CheckField label={t("showSoldOut")} checked={form.showSoldOut} onChange={(showSoldOut) => set({ showSoldOut })} />
            <CheckField label={t("showCountdown")} checked={form.showOfferCountdown} onChange={(showOfferCountdown) => set({ showOfferCountdown })} />
            <CheckField label={t("guestCheckout")} hint={t("guestCheckoutHint")} checked={form.guestCheckoutEnabled} onChange={(guestCheckoutEnabled) => set({ guestCheckoutEnabled })} />
            <CheckField label={t("warranty")} hint={t("warrantyHint")} checked={form.warrantyEnabled} onChange={(warrantyEnabled) => set({ warrantyEnabled })} />
            <CheckField label={t("services")} hint={t("servicesHint")} checked={form.servicesEnabled} onChange={(servicesEnabled) => set({ servicesEnabled })} />
            <CheckField label={t("buildSharing")} hint={t("buildSharingHint")} checked={form.buildSharingEnabled} onChange={(buildSharingEnabled) => set({ buildSharingEnabled })} />
          </div>
          <FieldGrid>
            <TextField
              label={t("minimumOrder")}
              name="minimumOrderAmount"
              type="number"
              min="0"
              max="10000000"
              step="0.01"
              dir="ltr"
              value={form.minimumOrderAmount}
              onChange={(event) => set({ minimumOrderAmount: event.target.value })}
            />
          </FieldGrid>
        </SubSection>

        <SubSection title={t("homepageTitle")}>
          <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3">
            <label htmlFor="heroLayout" className="text-small font-semibold text-text">
              {t("heroLayoutLabel")}
            </label>
            <select
              id="heroLayout"
              value={form.heroLayout}
              onChange={(event) => set({ heroLayout: event.target.value as typeof form.heroLayout })}
              className="h-10 w-full max-w-md rounded-sm border border-border-strong bg-surface px-3 text-body text-text focus:border-primary focus:outline-none"
            >
              {HERO_LAYOUTS.map((mode) => (
                <option key={mode} value={mode}>
                  {t(`heroLayouts.${mode}`)}
                </option>
              ))}
            </select>
            <FieldNote>{t("heroLayoutHint")}</FieldNote>
            <TextField
              label={t("featuredCategorySlugsLabel")}
              name="featuredCategorySlugs"
              dir="ltr"
              value={form.featuredCategorySlugs}
              onChange={(event) => set({ featuredCategorySlugs: event.target.value })}
              helper={t("featuredCategorySlugsHint")}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FieldNote>{t("homepageHint")}</FieldNote>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => set({ homepageSections: defaultHomepageSections() })}
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t("homepageReset")}
            </Button>
          </div>
          <ListEditor
            fixed
            showStepButtons
            label={t("homepageLabel")}
            items={form.homepageSections}
            onChange={(homepageSections) => set({ homepageSections })}
            renderItem={(section, update) => {
              const known = HOMEPAGE_SECTION_KEYS.find((key) => key === section.key);
              const idx = form.homepageSections.findIndex((s) => s.key === section.key);
              return (
                <div className="flex items-center gap-2.5">
                  <span className="font-price inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-surface-2 text-xs font-bold text-text-2">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <CheckField
                      label={known ? t(`homepage.${known}`) : section.key}
                      checked={section.visible}
                      onChange={(visible) => update({ ...section, visible })}
                    />
                  </div>
                </div>
              );
            }}
          />
        </SubSection>
      </SectionForm>

      <ConfirmDialog
        open={risks.length > 0}
        title={t("risk.title")}
        description={risks.map((risk) => t(`risk.${risk}`)).join(" ")}
        confirmLabel={t("risk.confirm")}
        tone="danger"
        onClose={() => setRisks([])}
        onConfirm={async () => {
          await save(saveSection);
        }}
      />
    </>
  );
}
