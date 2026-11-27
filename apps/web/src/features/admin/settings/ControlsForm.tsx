"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { Textarea } from "@/components/ds/Textarea";
import { TextField } from "@/components/ds/TextField";
import { CheckField } from "./CheckField";
import { controlsForm, controlsValue, HOMEPAGE_SECTION_KEYS } from "./controls-rules";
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

  function saveSection(rowVersion: number) {
    return saveControls(controlsValue(form), rowVersion);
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
        <CheckField label={t("maintenance")} hint={t("maintenanceHint")} checked={form.maintenanceMode} onChange={(maintenanceMode) => set({ maintenanceMode })} />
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
          <FieldNote>{t("homepageHint")}</FieldNote>
          <ListEditor
            fixed
            label={t("homepageLabel")}
            items={form.homepageSections}
            onChange={(homepageSections) => set({ homepageSections })}
            renderItem={(section, update) => {
              const known = HOMEPAGE_SECTION_KEYS.find((key) => key === section.key);
              return (
                <CheckField
                  label={known ? t(`homepage.${known}`) : section.key}
                  checked={section.visible}
                  onChange={(visible) => update({ ...section, visible })}
                />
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
