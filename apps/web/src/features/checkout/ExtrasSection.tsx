"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FilterChip } from "@/components/ds/FilterChip";
import { TextField } from "@/components/ds/TextField";
import { Textarea } from "@/components/ds/Textarea";
import { CHECKOUT_USAGES } from "./checkout-request";
import { CheckoutSection, useFieldError, type SectionProps } from "./form-parts";

/** Chips that pick one value; a second click on the chosen one clears it (every choice here is optional). */
function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <p className="text-small font-medium text-text-2">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Notes, what the order is for and where the customer heard of the shop: all optional. */
export function ExtrasSection({ form, set, errors, leadSources }: SectionProps & { leadSources: string[] }) {
  const t = useTranslations("checkout.extras");
  const error = useFieldError(errors);

  return (
    <CheckoutSection number={4} title={t("title")}>
      <Textarea label={t("notes")} name="notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
      <ChipGroup label={t("usage")}>
        {CHECKOUT_USAGES.map((usage) => (
          <FilterChip
            key={usage} label={t(`usages.${usage}`)} selected={form.usage === usage}
            onToggle={() => set("usage", form.usage === usage ? null : usage)}
          />
        ))}
      </ChipGroup>
      {form.usage === "Other" ? (
        <TextField label={t("usageNote")} name="usageNote" value={form.usageNote} onChange={(e) => set("usageNote", e.target.value)} required error={error("usageNote")} />
      ) : null}
      {leadSources.length > 0 ? (
        <ChipGroup label={t("leadSource")}>
          {leadSources.map((source) => (
            <FilterChip
              key={source} label={source} selected={form.leadSource === source}
              onToggle={() => set("leadSource", form.leadSource === source ? null : source)}
            />
          ))}
        </ChipGroup>
      ) : null}
    </CheckoutSection>
  );
}
