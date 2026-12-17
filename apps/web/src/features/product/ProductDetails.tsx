"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Accordion } from "@/components/ds/Accordion";
import { Tabs } from "@/components/ds/Tabs";

export interface DetailsSection {
  id: string;
  label: string;
  content: ReactNode;
}

/** Description, specifications and questions inside a grounded card container so details feel structured and authoritative. */
export function ProductDetails({ sections }: { sections: DetailsSection[] }) {
  const t = useTranslations("product");
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const shown = sections.find((section) => section.id === active) ?? sections[0];
  if (!shown) return null;

  return (
    <section aria-label={t("details")} className="rounded-2xl bg-surface p-5 shadow-sm sm:p-7">
      <div className="hidden md:block">
        <Tabs items={sections.map(({ id, label }) => ({ value: id, label }))} value={shown.id} onValueChange={setActive} label={t("details")} idPrefix="product" />
        <div role="tabpanel" id={`product-panel-${shown.id}`} aria-labelledby={`product-tab-${shown.id}`} tabIndex={0} className="animate-fade-in pt-6">
          {shown.content}
        </div>
      </div>
      <div className="md:hidden">
        <Accordion className="border-y-0" items={sections.map((section, index) => ({ id: section.id, title: section.label, content: section.content, defaultOpen: index === 0 }))} />
      </div>
    </section>
  );
}
