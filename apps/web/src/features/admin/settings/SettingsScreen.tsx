"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Select } from "@/components/ds/Select";
import { useLoad } from "@/lib/hooks/use-load";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { useUnsavedGuard } from "../kit/use-unsaved-guard";
import { useUrlFilters } from "../kit/use-url-filters";
import { BackupForm } from "./BackupForm";
import { ContactLinksForm } from "./ContactLinksForm";
import { ControlsForm } from "./ControlsForm";
import { InvoiceForm } from "./InvoiceForm";
import { LanguageForm } from "./LanguageForm";
import { LeadSourcesForm } from "./LeadSourcesForm";
import { PaymentForm } from "./PaymentForm";
import { ReviewsForm } from "./ReviewsForm";
import { SalesForm } from "./SalesForm";
import { DirtyReportContext } from "./SectionForm";
import { fetchSettings, fetchShippingRates, type GovernorateRate, type SettingsView } from "./settings-api";
import { SETTINGS_FILTERS, SETTINGS_SECTIONS, settingsSection, type SectionProps, type SettingsSection } from "./settings-rules";
import { ShippingForm } from "./ShippingForm";
import { StoreInfoForm } from "./StoreInfoForm";
import { WarrantyForm } from "./WarrantyForm";
import { WatermarkForm } from "./WatermarkForm";
import { WhatsAppForm } from "./WhatsAppForm";

/** The one settings load: all sections and the governorate names the shipping groups need. */
async function loadSettings() {
  const [view, rates] = await Promise.all([fetchSettings(), fetchShippingRates()]);
  return { view, rates };
}

function SectionBody({ section, view, rates, onSaved, onStale }: SectionProps & {
  section: SettingsSection;
  rates: readonly GovernorateRate[];
}) {
  const props = { view, onSaved, onStale };
  switch (section) {
    case "store-info": return <StoreInfoForm {...props} />;
    case "contact-links": return <ContactLinksForm {...props} />;
    case "shipping": return <ShippingForm {...props} rates={rates} />;
    case "payment": return <PaymentForm {...props} />;
    case "controls": return <ControlsForm {...props} />;
    case "whatsapp-templates": return <WhatsAppForm {...props} />;
    case "reviews": return <ReviewsForm {...props} />;
    case "language": return <LanguageForm {...props} />;
    case "invoice": return <InvoiceForm {...props} />;
    case "lead-sources": return <LeadSourcesForm {...props} />;
    case "warranty-options": return <WarrantyForm {...props} />;
    case "sales": return <SalesForm {...props} />;
    case "watermark": return <WatermarkForm {...props} />;
    case "backup": return <BackupForm {...props} />;
    default: return null;
  }
}

/** ADM-Settings: one section at a time from the side list (a select on phones), each form saving on its own. */
export function SettingsScreen() {
  const t = useTranslations("admin.settings");
  const { values, set } = useUrlFilters(SETTINGS_FILTERS);
  const section = settingsSection(values.section);
  const load = useCallback(() => loadSettings(), []);
  const { state, reload } = useLoad(load);
  const [saved, setSaved] = useState<SettingsView | null>(null);
  const [generation, setGeneration] = useState(0);
  const [dirty, setDirty] = useState(false);
  const { dialog, guard } = useUnsavedGuard(dirty);
  const choose = (next: string) => guard(() => set({ section: next }));
  const view = saved ?? (state.status === "ready" ? state.data.view : null);

  const onSaved = (next: SettingsView) => setSaved(next);
  const onStale = () => {
    setSaved(null);
    setGeneration((current) => current + 1);
    reload();
  };

  return (
    <>
      {dialog}
      <PageHeader title={t("title")} />
      <div className="lg:hidden">
        <Select label={t("sectionsLabel")} value={section} onChange={(event) => choose(event.target.value)}>
          {SETTINGS_SECTIONS.map((key) => (
            <option key={key} value={key}>
              {t(`sections.${key}`)}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)] lg:items-start">
        <nav aria-label={t("sectionsLabel")} className="hidden flex-col gap-1 rounded-2xl bg-surface p-2.5 shadow-xs ring-1 ring-border/60 lg:flex">
          {SETTINGS_SECTIONS.map((key) => (
            <button
              key={key}
              type="button"
              aria-current={key === section ? "page" : undefined}
              onClick={() => choose(key)}
              className={`min-h-[40px] rounded-xl px-3.5 text-start text-body transition-all duration-200 ease-standard ${
                key === section ? "bg-primary-soft font-semibold text-link" : "font-medium text-text-2 hover:bg-surface-3/80 hover:text-text"
              }`}
            >
              {t(`sections.${key}`)}
            </button>
          ))}
        </nav>

        <div className="min-w-0">
          {state.status === "error" ? (
            <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />
          ) : view ? (
            <section key={`${section}-${generation}`} className="min-w-0 rounded-2xl bg-surface p-5 shadow-xs ring-1 ring-border/60 md:p-6">
              <DirtyReportContext.Provider value={setDirty}>
                <SectionBody section={section} view={view} rates={state.status === "ready" ? state.data.rates.governorates : []} onSaved={onSaved} onStale={onStale} />
              </DirtyReportContext.Provider>
            </section>
          ) : (
            <LoadingCard className="h-64" />
          )}
        </div>
      </div>
    </>
  );
}
