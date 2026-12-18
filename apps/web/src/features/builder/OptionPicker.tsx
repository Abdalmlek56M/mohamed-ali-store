"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { FilterChip } from "@/components/ds/FilterChip";
import { Select } from "@/components/ds/Select";
import { Skeleton } from "@/components/ds/Skeleton";
import { TextField } from "@/components/ds/TextField";
import { CONDITIONS, type Condition } from "@/lib/condition";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { showsInBuildPrice } from "./builder-summary";
import { sortOptionGroups, type OptionSort } from "./builder-view-rules";
import { formatBuilderSpecValue } from "./build-visual-map-rules";
import { extractSpecFilters, filterCompatibleGroups, groupOptions, matchesSpecFilter } from "./option-groups";
import { OptionCard } from "./OptionCard";
import { slotLimit, takesSeveralParts } from "./slot-limits";
import { useOptions } from "./use-options";

const SEARCH_DELAY_MS = 300;

interface OptionPickerProps {
  slot: string;
  /** The `parts` URL value of the chosen parts: what the options are checked against. */
  partsKey: string;
  selectedCodes: ReadonlySet<string>;
  /** Slots that already have a part, for the price shown on each choice. */
  filledSlots: readonly string[];
  /** A slot that takes several models (storage) holds all it can: nothing more can be added. */
  slotFull: boolean;
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
  warrantyVisible: boolean;
  onPick: (code: string) => void;
}

/** The slot's options: search, condition chips, live spec quick-filter chips (Socket/DDR/Chipset), and compact horizontal part rows. */
export function OptionPicker({ slot, partsKey, selectedCodes, filledSlots, slotFull, slotNames, specNames, warrantyVisible, onPick }: OptionPickerProps) {
  const t = useTranslations("builder.options");
  const td = useTranslations("ds");
  const hasOtherParts = filledSlots.some((entry) => entry !== slot);
  const [condition, setCondition] = useState<Condition | null>(null);
  const [specFilter, setSpecFilter] = useState<{ specKey: string; value: string } | null>(null);
  const [compatibleOnly, setCompatibleOnly] = useState(() => hasOtherParts);
  const [sort, setSort] = useState<OptionSort>("default");
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const { options, loading, failed, hasMore, more } = useOptions(slot, partsKey, condition, query);
  const allGroups = sortOptionGroups(
    groupOptions(options, selectedCodes, showsInBuildPrice(filledSlots.filter((entry) => entry !== slot), slot), slotFull),
    sort
  );
  const { visible: compatibilityFiltered, hiddenIncompatible } = filterCompatibleGroups(allGroups, compatibleOnly && hasOtherParts);
  const specChips = extractSpecFilters(compatibilityFiltered, specNames);
  const groups = compatibilityFiltered.filter((group) => matchesSpecFilter(group, specFilter));
  const chips: { value: Condition | null; label: string }[] = [
    { value: null, label: t("all") },
    ...CONDITIONS.map((value) => ({ value, label: value === "New" ? td("new") : td("used") }))
  ];

  return (
    <div className="@container flex flex-col gap-3.5">
      <p className="text-small text-text-2">{takesSeveralParts(slot) ? t("hintSeveral", { max: slotLimit(slot).units }) : t("hint")}</p>
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center">
        <TextField
          label={t("search")}
          hideLabel
          type="search"
          startIcon={Search}
          placeholder={t("search")}
          autoComplete="off"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onClear={() => setSearch("")}
          wrapperClassName="@2xl:flex-1"
        />
        <div role="group" aria-label={t("conditionTabs")} className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <FilterChip key={chip.label} label={chip.label} selected={condition === chip.value} onToggle={() => setCondition(chip.value)} />
          ))}
          {hasOtherParts ? (
            <FilterChip
              label={t("compatibleOnly")}
              selected={compatibleOnly}
              onToggle={() => setCompatibleOnly((cur) => !cur)}
            />
          ) : null}
        </div>
        <Select
          label={t("sort.label")}
          hideLabel
          value={sort}
          onChange={(event) => setSort(event.target.value as OptionSort)}
          wrapperClassName="@2xl:w-48"
        >
          <option value="default">{t("sort.default")}</option>
          <option value="priceAsc">{t("sort.priceAsc")}</option>
          <option value="priceDesc">{t("sort.priceDesc")}</option>
        </Select>
      </div>
      {specChips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {specChips.map((chip) => {
            const active = specFilter?.specKey === chip.specKey && specFilter?.value === chip.value;
            return (
              <FilterChip
                key={`${chip.specKey}:${chip.value}`}
                label={formatBuilderSpecValue(chip.specKey, chip.value)}
                count={chip.count}
                dir="ltr"
                selected={active}
                onToggle={() => setSpecFilter(active ? null : { specKey: chip.specKey, value: chip.value })}
              />
            );
          })}
        </div>
      ) : null}
      {hiddenIncompatible > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-caption text-text-2">
          <span>{t("hiddenIncompatible", { count: hiddenIncompatible })}</span>
          <button
            type="button"
            onClick={() => setCompatibleOnly(false)}
            className="font-semibold text-link hover:underline"
          >
            {t("showAll")}
          </button>
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="text-body text-danger">
          {t("failed")}
        </p>
      ) : groups.length === 0 && !loading ? (
        <p role="status" className="py-6 text-center text-body text-text-2">
          {t("empty")}
        </p>
      ) : (
        <ul aria-busy={loading} className="flex flex-col gap-2.5">
          {groups.length === 0
            ? Array.from({ length: 3 }, (_, index) => (
                <li key={index}>
                  <Skeleton variant="card" className="h-24" />
                </li>
              ))
            : null}
          {groups.map((group) => (
            <OptionCard key={group.key} group={group} slotNames={slotNames} specNames={specNames} warrantyVisible={warrantyVisible} onPick={onPick} />
          ))}
        </ul>
      )}
      {hasMore ? (
        <Button variant="outline" loading={loading} onClick={more} className="self-center">
          {t("more")}
        </Button>
      ) : null}
    </div>
  );
}
