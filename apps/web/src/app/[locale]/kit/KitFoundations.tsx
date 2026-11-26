import { Heart, Search, ShoppingCart, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { KitBlock, KitSection } from "./KitSection";

/** Static class names (Tailwind reads them from the source) paired with the role they show. */
const ROLES = [
  ["--bg", "bg-bg"],
  ["--surface", "bg-surface"],
  ["--surface-2", "bg-surface-2"],
  ["--surface-3", "bg-surface-3"],
  ["--border", "bg-border"],
  ["--border-strong", "bg-border-strong"],
  ["--text", "bg-text"],
  ["--text-2", "bg-text-2"],
  ["--text-3", "bg-text-3"],
  ["--primary", "bg-primary"],
  ["--primary-hover", "bg-primary-hover"],
  ["--primary-soft", "bg-primary-soft"],
  ["--link", "bg-link"],
  ["--secondary", "bg-secondary"],
  ["--bar", "bg-bar"],
  ["--bar-2", "bg-bar-2"],
  ["--on-bar", "bg-on-bar"],
  ["--on-bar-2", "bg-on-bar-2"],
  ["--success", "bg-success"],
  ["--success-soft", "bg-success-soft"],
  ["--warning", "bg-warning"],
  ["--warning-soft", "bg-warning-soft"],
  ["--danger", "bg-danger"],
  ["--danger-soft", "bg-danger-soft"],
  ["--sale", "bg-sale"],
  ["--price", "bg-price-ink"],
  ["--focus", "bg-focus"],
  ["--whatsapp", "bg-whatsapp"]
] as const;

const STEPS = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"] as const;

const SCALES = [
  {
    name: "brand",
    classes: ["bg-brand-50", "bg-brand-100", "bg-brand-200", "bg-brand-300", "bg-brand-400", "bg-brand-500", "bg-brand-600", "bg-brand-700", "bg-brand-800", "bg-brand-900", "bg-brand-950"]
  },
  {
    name: "navy",
    classes: ["bg-navy-50", "bg-navy-100", "bg-navy-200", "bg-navy-300", "bg-navy-400", "bg-navy-500", "bg-navy-600", "bg-navy-700", "bg-navy-800", "bg-navy-900", "bg-navy-950"]
  },
  {
    name: "gray",
    classes: ["bg-gray-50", "bg-gray-100", "bg-gray-200", "bg-gray-300", "bg-gray-400", "bg-gray-500", "bg-gray-600", "bg-gray-700", "bg-gray-800", "bg-gray-900", "bg-gray-950"]
  }
] as const;

const TYPE_SCALE = [
  ["display", "40 / 48 · 800", "font-display text-display"],
  ["h1", "30 / 38 · 700", "font-display text-h1"],
  ["h2", "24 / 32 · 700", "font-display text-h2"],
  ["h3", "18 / 26 · 700", "font-display text-h3"],
  ["h4", "16 / 24 · 600", "text-h4"],
  ["body-lg", "16 / 26 · 400", "text-body-lg"],
  ["body", "14 / 22 · 400", "text-body"],
  ["small", "13 / 20 · 400", "text-small"],
  ["caption", "12 / 16 · 500", "text-caption"],
  ["overline", "11 / 16 · 600", "text-overline uppercase"],
  ["price-xl", "32 / 36 · 800", "font-display text-price-xl tabular-nums"],
  ["price", "18 / 24 · 700", "font-display text-price tabular-nums"],
  ["price-sm", "14 / 20 · 600", "font-display text-price-sm tabular-nums"]
] as const;

const SPACING = [
  [1, "w-1"],
  [2, "w-2"],
  [3, "w-3"],
  [4, "w-4"],
  [5, "w-5"],
  [6, "w-6"],
  [8, "w-8"],
  [10, "w-10"],
  [12, "w-12"],
  [16, "w-16"]
] as const;

const RADII = [
  ["xs 4", "rounded-xs"],
  ["sm 6", "rounded-sm"],
  ["md 8", "rounded-md"],
  ["lg 12", "rounded-lg"],
  ["full", "rounded-full"]
] as const;

const SHADOWS = [
  ["xs", "shadow-xs"],
  ["sm", "shadow-sm"],
  ["md", "shadow-md"],
  ["lg", "shadow-lg"]
] as const;

function Swatches({ theme, title }: { theme: "light" | "dark"; title: string }) {
  return (
    <div data-theme={theme} className="rounded-lg border border-border bg-bg p-4 text-text">
      <p className="mb-3 text-small font-semibold">{title}</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {ROLES.map(([name, swatch]) => (
          <li key={name} className="flex flex-col gap-1">
            <span className={`h-10 rounded-sm border border-border-strong ${swatch}`} />
            <span dir="ltr" className="font-mono text-caption text-text-2">{name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function KitFoundations() {
  const t = useTranslations("kit");
  return (
    <KitSection id="foundations" title={t("section.foundations")}>
      <KitBlock title={t("found.roles")} note={t("found.rolesNote")}>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Swatches theme="light" title={t("themeLight")} />
          <Swatches theme="dark" title={t("themeDark")} />
        </div>
      </KitBlock>

      <KitBlock title={t("found.scales")}>
        <div className="flex flex-col gap-4">
          {SCALES.map((scale) => (
            <div key={scale.name}>
              <p dir="ltr" className="mb-1 font-mono text-caption text-text-2">{scale.name}</p>
              <ul className="grid grid-cols-11 overflow-hidden rounded-sm border border-border">
                {scale.classes.map((swatch, index) => (
                  <li key={swatch} className={`flex h-12 items-end justify-center pb-1 text-overline text-text-3 ${swatch}`}>
                    <span className="rounded-xs bg-surface/80 px-0.5">{STEPS[index]}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </KitBlock>

      <KitBlock title={t("found.type")}>
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {TYPE_SCALE.map(([token, spec, classes]) => (
            <li key={token} className="flex flex-col gap-1 p-3 sm:flex-row sm:items-baseline sm:gap-6">
              <span dir="ltr" className="w-40 shrink-0 font-mono text-caption text-text-3">
                {token} · {spec}
              </span>
              <span className={`min-w-0 text-text ${classes}`}>{token.startsWith("price") ? "12,499" : t("found.typeSample")}</span>
            </li>
          ))}
        </ul>
      </KitBlock>

      <KitBlock title={t("found.spacing")} note={t("found.spacingNote")}>
        <ul className="flex flex-col gap-2">
          {SPACING.map(([step, width]) => (
            <li key={step} className="flex items-center gap-3">
              <span dir="ltr" className="w-16 font-mono text-caption text-text-3">{step * 4}px</span>
              <span className={`h-3 rounded-xs bg-primary ${width}`} />
            </li>
          ))}
        </ul>
      </KitBlock>

      <KitBlock title={t("found.radius")}>
        <ul className="flex flex-wrap gap-4">
          {RADII.map(([name, radius]) => (
            <li key={name} className="flex flex-col items-center gap-2">
              <span className={`size-16 border border-border-strong bg-surface-3 ${radius}`} />
              <span dir="ltr" className="font-mono text-caption text-text-3">{name}</span>
            </li>
          ))}
        </ul>
      </KitBlock>

      <KitBlock title={t("found.shadows")} note={t("found.shadowsNote")}>
        <ul className="flex flex-wrap gap-6 rounded-lg bg-bg p-6">
          {SHADOWS.map(([name, shadow]) => (
            <li key={name} className="flex flex-col items-center gap-2">
              <span className={`size-20 rounded-md border border-border bg-surface ${shadow}`} />
              <span dir="ltr" className="font-mono text-caption text-text-3">{name}</span>
            </li>
          ))}
        </ul>
      </KitBlock>

      <KitBlock title={t("found.icons")} note={t("found.iconsNote")}>
        <ul className="flex flex-wrap gap-8">
          {[
            ["16", "size-4"],
            ["20", "size-5"],
            ["24", "size-6"]
          ].map(([name, size]) => (
            <li key={name} className="flex flex-col items-center gap-2 text-text">
              <span className="flex items-center gap-3">
                {[Search, ShoppingCart, Heart, User].map((Icon, index) => (
                  <Icon key={index} className={size} strokeWidth={ICON_STROKE} aria-hidden="true" />
                ))}
              </span>
              <span dir="ltr" className="font-mono text-caption text-text-3">{name}</span>
            </li>
          ))}
        </ul>
      </KitBlock>
    </KitSection>
  );
}
