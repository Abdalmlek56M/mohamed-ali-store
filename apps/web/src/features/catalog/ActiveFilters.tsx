"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { FilterChip } from "@/components/ds/FilterChip";
import { useCatalogNavigate } from "./use-catalog-navigate";

export interface FilterChipModel {
  id: string;
  label: string;
  /** The catalog URL without this filter. */
  href: string;
}

/** Removable chips for the filters that are on, and "Clear All" back to the plain catalog. */
export function ActiveFilters({ chips }: { chips: FilterChipModel[] }) {
  const t = useTranslations("catalog");
  const go = useCatalogNavigate();
  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <FilterChip key={chip.id} label={chip.label} onRemove={() => go(chip.href)} />
      ))}
      <Button href="/products" variant="link" size="sm">
        {t("filters.clearAll")}
      </Button>
    </div>
  );
}
