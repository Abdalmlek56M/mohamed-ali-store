import { getTranslations } from "next-intl/server";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { BuildUnitRow } from "./BuildUnitRow";
import { buildSuitableFor, showPartPrices } from "./build-view";
import { conditionCounts, unitSlot } from "./builds-list-rules";

interface BuildDetailsProps {
  build: Schemas["AssemblyPublicView"];
  locale: string;
  /** The builder's slots with the categories each covers, and their names in the visitor's language. */
  slots: readonly { slot: string; categoryIds: readonly string[]; name: string }[];
  warrantyVisible: boolean;
}

const PANEL = "overflow-hidden rounded-md border border-border bg-surface";
const PANEL_TITLE = "border-b border-border bg-surface-2 px-4 py-3 font-display text-h4 text-text";

/** Under the photo and the purchase box: the parts, one row each, and the build's facts (parts, New / Used, good for, warranty). */
export async function BuildDetails({ build, locale, slots, warrantyVisible }: BuildDetailsProps) {
  const t = await getTranslations("build");
  const td = await getTranslations("ds");
  const counts = conditionCounts(build.units);
  const suitableFor = buildSuitableFor(build, locale);
  const showPrices = showPartPrices(build);
  const facts = [
    { label: t("facts.parts"), value: <bdi className="font-price tabular-nums">{build.units.length}</bdi> },
    {
      label: t("facts.conditions"),
      value: (
        <span className="flex flex-wrap items-center justify-end gap-1.5">
          {counts.New > 0 ? (
            <Badge tone="brand">
              <bdi className="font-price tabular-nums">{counts.New}</bdi> {td("new")}
            </Badge>
          ) : null}
          {counts.Used > 0 ? (
            <Badge tone="neutral">
              <bdi className="font-price tabular-nums">{counts.Used}</bdi> {td("used")}
            </Badge>
          ) : null}
        </span>
      )
    },
    ...(suitableFor ? [{ label: t("facts.suitableFor"), value: <span dir="auto">{suitableFor}</span> }] : []),
    ...(warrantyVisible && build.warrantyLabel ? [{ label: t("facts.warranty"), value: <span dir="auto">{build.warrantyLabel}</span> }] : [])
  ];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
      <section aria-labelledby="build-parts" className={PANEL}>
        <h2 id="build-parts" className={`${PANEL_TITLE} scroll-mt-28`}>
          {t("parts.title")}
        </h2>
        <ul className="divide-y divide-border">
          {build.units.map((unit, index) => {
            const key = unitSlot(unit.categoryId, slots);
            const name = slots.find((entry) => entry.slot === key)?.name;
            return (
              <li key={`${unit.stockItemCode}-${index}`} className="p-4">
                <BuildUnitRow unit={unit} slot={key && name ? { key, name } : null} warrantyVisible={warrantyVisible} showPrice={showPrices} />
              </li>
            );
          })}
        </ul>
        {showPrices ? <p className="border-t border-border px-4 py-3 text-small text-text-3">{t("parts.splitNote")}</p> : null}
      </section>
      <section aria-labelledby="build-facts" className={PANEL}>
        <h2 id="build-facts" className={PANEL_TITLE}>
          {t("facts.title")}
        </h2>
        <dl className="divide-y divide-border">
          {facts.map((fact) => (
            <div key={fact.label} className="flex items-start justify-between gap-4 px-4 py-3 text-small">
              <dt className="shrink-0 text-text-2">{fact.label}</dt>
              <dd className="min-w-0 text-end font-medium text-text">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
