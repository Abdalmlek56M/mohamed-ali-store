"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Accordion } from "@/components/ds/Accordion";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Pagination } from "@/components/ds/Pagination";
import { Stepper } from "@/components/ds/Stepper";
import { Tabs } from "@/components/ds/Tabs";
import { KitBlock, KitCell, KitSection } from "./KitSection";

export function KitNavigation() {
  const t = useTranslations("kit");
  const [tab, setTab] = useState("description");
  const [page, setPage] = useState(3);

  return (
    <KitSection id="navigation" title={t("section.navigation")}>
      <KitBlock title="Breadcrumbs">
        <div className="flex flex-col gap-4">
          <Breadcrumbs items={[{ label: t("s.home"), href: "/" }, { label: t("s.graphicsCards"), href: "/" }, { label: t("s.productName") }]} />
          <KitCell caption={t("s.longName")}>
            <div className="max-w-sm">
              <Breadcrumbs items={[{ label: t("s.home"), href: "/" }, { label: t("s.graphicsCards"), href: "/" }, { label: t("s.longProductName") }]} />
            </div>
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="Tabs">
        <div className="flex flex-col gap-2">
          <Tabs
            label="Tabs"
            idPrefix="kit-tabs"
            value={tab}
            onValueChange={setTab}
            items={[
              { value: "description", label: t("s.description") },
              { value: "specs", label: t("s.specs"), count: 12 },
              { value: "warranty", label: t("s.warranty") },
              { value: "soon", label: t("s.soon"), disabled: true }
            ]}
          />
          <div role="tabpanel" id={`kit-tabs-panel-${tab}`} aria-labelledby={`kit-tabs-tab-${tab}`} className="rounded-md bg-surface-2 p-4 text-body text-text-2">
            {t("s.tabContent")}
          </div>
        </div>
      </KitBlock>

      <KitBlock title="Pagination">
        <div className="flex flex-col gap-6">
          <Pagination page={page} pageSize={24} total={310} onPageChange={setPage} />
          <KitCell caption={`${t("state.disabled")} · 1`}>
            <Pagination page={1} pageSize={24} total={310} onPageChange={() => undefined} />
          </KitCell>
          <KitCell caption={t("state.empty")}>
            <Pagination page={1} pageSize={24} total={0} onPageChange={() => undefined} />
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="Accordion">
        <div className="max-w-xl">
          <Accordion
            name="kit-accordion"
            items={[
              { id: "brand", title: t("s.brand"), defaultOpen: true, content: t("s.accordionContent") },
              { id: "price", title: t("s.price"), content: t("s.accordionContent") },
              { id: "condition", title: t("s.condition"), content: t("s.accordionContent") }
            ]}
          />
        </div>
      </KitBlock>

      <KitBlock title="Stepper">
        <div className="flex flex-col gap-6">
          {[0, 1, 3].map((current) => (
            <Stepper key={current} current={current} steps={[{ label: t("s.cart") }, { label: t("s.delivery") }, { label: t("s.payment") }, { label: t("s.done") }]} />
          ))}
        </div>
      </KitBlock>
    </KitSection>
  );
}
