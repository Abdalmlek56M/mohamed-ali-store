"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { FilterChip } from "@/components/ds/FilterChip";
import { ICON_STROKE } from "@/components/ds/variants";
import { Link } from "@/i18n/navigation";
import { useCatalogNavigate } from "./use-catalog-navigate";

export interface FilterChipModel {
  id: string;
  label: string;
  /** The catalog URL without this filter. */
  href: string;
}

/** Removable pills for active filters and a refined Clear All reset pill. */
export function ActiveFilters({ chips }: { chips: FilterChipModel[] }) {
  const t = useTranslations("catalog");
  const go = useCatalogNavigate();
  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <FilterChip key={chip.id} label={chip.label} onRemove={() => go(chip.href)} />
      ))}
      <Link
        href="/products"
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface px-3 text-caption font-semibold text-text-2 shadow-2xs ring-1 ring-border/80 transition-[background-color,color,box-shadow,transform] duration-200 ease-standard hover:bg-danger-soft hover:text-danger hover:ring-danger/25 active:scale-95"
      >
        <RotateCcw className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
        <span>{t("filters.clearAll")}</span>
      </Link>
    </div>
  );
}
