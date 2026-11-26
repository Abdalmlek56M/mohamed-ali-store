"use client";

import { Check, Percent } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Avatar } from "@/components/ds/Avatar";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Divider } from "@/components/ds/Divider";
import { FilterChip } from "@/components/ds/FilterChip";
import { Kbd } from "@/components/ds/Kbd";
import { Price } from "@/components/ds/Price";
import { StockLine } from "@/components/ds/StockLine";
import { Tooltip } from "@/components/ds/Tooltip";
import { KitBlock, KitCell, KitSection } from "./KitSection";

const TONES: BadgeTone[] = ["neutral", "brand", "success", "warning", "danger", "sale"];

export function KitDisplay() {
  const t = useTranslations("kit");
  const [stock, setStock] = useState(true);
  const [brand, setBrand] = useState(false);

  return (
    <KitSection id="display" title={t("section.display")}>
      <KitBlock title="Badge">
        <div className="flex flex-col gap-3">
          {(["soft", "solid"] as const).map((appearance) => (
            <div key={appearance} className="flex flex-wrap items-center gap-3">
              <span dir="ltr" className="w-12 font-mono text-caption text-text-3">{appearance}</span>
              {TONES.map((tone) => (
                <Badge key={tone} tone={tone} appearance={appearance}>
                  {tone}
                </Badge>
              ))}
              <Badge tone="success" appearance={appearance} icon={Check}>
                {t("s.inStock")}
              </Badge>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <span dir="ltr" className="w-12 font-mono text-caption text-text-3">{t("section.commerce")}</span>
            <Badge tone="brand">{t("s.new")}</Badge>
            <Badge>{t("s.used")}</Badge>
            <Badge tone="sale" appearance="solid" icon={Percent}>
              -15%
            </Badge>
            <Badge tone="success">{t("s.inStock")}</Badge>
            <Badge tone="warning">{t("s.lowStock")}</Badge>
            <Badge>{t("s.soldOut")}</Badge>
            <Badge tone="warning">{t("s.pending")}</Badge>
            <Badge tone="success">{t("s.delivered")}</Badge>
            <Badge tone="danger">{t("s.cancelled")}</Badge>
          </div>
        </div>
      </KitBlock>

      <KitBlock title="Price" note={t("s.priceNote")}>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
          <KitCell caption="xl">
            <Price amount={12499} size="xl" />
          </KitCell>
          <KitCell caption="md">
            <Price amount={8750} />
          </KitCell>
          <KitCell caption="sm">
            <Price amount={1299.5} size="sm" />
          </KitCell>
          <KitCell caption={t("s.withSaving")}>
            <Price amount={7499} previousAmount={8699} showSaving />
          </KitCell>
          <KitCell caption={`xl · ${t("s.withSaving")}`}>
            <Price amount={12499} previousAmount={13999} size="xl" showSaving />
          </KitCell>
          <KitCell caption={t("s.soldOut")}>
            <Price amount={8750} soldOut />
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="StockLine">
        <div className="flex flex-wrap items-center gap-6">
          <StockLine status="in" />
          <StockLine status="low" count={2} />
          <StockLine status="out" />
          <StockLine status="request" />
        </div>
      </KitBlock>

      <KitBlock title="FilterChip">
        <div className="flex flex-wrap items-center gap-3">
          <FilterChip label={t("s.graphicsCards")} onRemove={() => undefined} />
          <FilterChip label={t("s.inStock")} onToggle={() => setStock(!stock)} selected={stock} />
          <FilterChip label={t("s.brandName")} onToggle={() => setBrand(!brand)} selected={brand} />
          <FilterChip label={t("s.brandName")} onToggle={() => undefined} disabled />
        </div>
      </KitBlock>

      <KitBlock title="Kbd · Divider · Avatar · Tooltip">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <KitCell caption="Kbd">
            <p className="flex items-center gap-2 text-body text-text-2">
              {t("s.press")} <Kbd>/</Kbd> {t("s.toSearch")} · <Kbd>Esc</Kbd>
            </p>
          </KitCell>
          <KitCell caption="Avatar">
            <div className="flex items-center gap-3">
              <Avatar name={t("s.personName")} size="sm" />
              <Avatar name={t("s.personName")} />
              <Avatar name={t("s.personName")} size="lg" />
            </div>
          </KitCell>
          <KitCell caption="Divider">
            <div className="flex flex-col gap-4">
              <Divider />
              <Divider label={t("s.or")} />
              <div className="flex h-6 items-center gap-3 text-body text-text-2">
                {t("s.orders")}
                <Divider orientation="vertical" />
                {t("s.wishlist")}
              </div>
            </div>
          </KitCell>
          <KitCell caption="Tooltip">
            <div className="flex items-center gap-6 pt-8">
              <Tooltip label={t("s.tooltipText")}>
                <Button variant="outline">{t("s.hoverMe")}</Button>
              </Tooltip>
              <Tooltip label={t("s.tooltipText")} side="bottom">
                <Button variant="outline">{t("s.hoverMe")}</Button>
              </Tooltip>
            </div>
          </KitCell>
        </div>
      </KitBlock>
    </KitSection>
  );
}
