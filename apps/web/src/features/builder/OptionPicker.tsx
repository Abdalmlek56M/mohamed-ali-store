"use client";

import { RefreshCw, Search, SlidersHorizontal, Wallet } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { FilterChip } from "@/components/ds/FilterChip";
import { Select } from "@/components/ds/Select";
import { Skeleton } from "@/components/ds/Skeleton";
import { TextField } from "@/components/ds/TextField";
import { CONDITIONS, type Condition } from "@/lib/condition";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { IconButton } from "@/components/ds/IconButton";
import { formatEgp } from "@/lib/format";
import { lowestEligibleOption } from "./suggestion-rules";
import { showsInBuildPrice, type Evaluation } from "./builder-summary";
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
  evaluation: Evaluation | null;
  budget: string;
  currentPrice?: number;
  onPick: (code: string, available?: number) => void;
}

/** The slot's options: search, condition chips, live spec quick-filter chips (Socket/DDR/Chipset), and compact horizontal part rows. */
export function OptionPicker({ evaluation, budget, slot, partsKey, selectedCodes, filledSlots, slotFull, slotNames, specNames, warrantyVisible, currentPrice, onPick }: OptionPickerProps) {
  const t = useTranslations("builder.options");
  const locale = useLocale();
  const td = useTranslations("ds");
  const hasOtherParts = filledSlots.some((entry) => entry !== slot);
  const [condition, setCondition] = useState<Condition | null>(null);
  const [specFilter, setSpecFilter] = useState<{ specKey: string; value: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const compatibleOnly = !showAll && hasOtherParts;
  const [sort, setSort] = useState<OptionSort>("default");
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const { options, loading, failed, hasMore, more } = useOptions(slot, partsKey, condition, query);
  const allGroups = sortOptionGroups(
    groupOptions(options, selectedCodes, showsInBuildPrice(filledSlots.filter((entry) => entry !== slot), slot), slotFull),
    sort
  );
  const { visible: compatibilityFiltered, hiddenIncompatible } = filterCompatibleGroups(allGroups, compatibleOnly);
  const specChips = extractSpecFilters(compatibilityFiltered, specNames);
  const activeChipVisible = specChips.some((chip) => chip.specKey === specFilter?.specKey && chip.value === specFilter.value);
  const groups = compatibilityFiltered.filter((group) => matchesSpecFilter(group, specFilter));
  const [expanded, setExpanded] = useState(false);
  const searching = query !== search.trim();
  const lowest = evaluation && !failed && !loading && !searching
    ? lowestEligibleOption(slot, groups, new Map(options.map(({ item }) => [item.code, item.available])), evaluation, budget)
    : null;
  const gap = lowest?.balance != null && lowest.balance < 0 ? -lowest.balance : null;
  const suggestion = gap === null ? lowest : null;
  if (suggestion && sort === "default") {
    const index = groups.findIndex((g) => g.new?.code === suggestion.code || g.used?.code === suggestion.code);
    if (index > 0) groups.unshift(...groups.splice(index, 1));
  }
  const chips: { value: Condition | null; label: string }[] = [
    { value: null, label: t("all") },
    ...CONDITIONS.map((value) => ({ value, label: value === "New" ? td("new") : td("used") }))
  ];

  return (
    <div className="@container flex flex-col gap-3.5">
      {takesSeveralParts(slot) || hasOtherParts ? (
        <p className="text-small text-text-2">{takesSeveralParts(slot) ? t("hintSeveral", { max: slotLimit(slot).units }) : t("hint")}</p>
      ) : null}
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center">
        <TextField
          label={t("search")}
          hideLabel
          type="search"
          startIcon={Search}
          placeholder={t("search")}
          autoComplete="off"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setSpecFilter(null); }}
          onClear={() => { setSearch(""); setSpecFilter(null); }}
          wrapperClassName="@2xl:flex-1"
        />
        <div role="group" aria-label={t("conditionTabs")} className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <FilterChip className="min-h-11" key={chip.label} label={chip.label} selected={condition === chip.value} onToggle={() => { setCondition(chip.value); setSpecFilter(null); }} />
          ))}
          {hasOtherParts ? (
            <FilterChip
              className="min-h-11"
              label={t("compatibleOnly")}
              selected={compatibleOnly}
              onToggle={() => { setShowAll(!showAll); setSpecFilter(null); }}
            />
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {specChips.length > 0 ? (
            <IconButton label={t("specFilters")} icon={SlidersHorizontal} variant={expanded || specFilter ? "primary" : "outline"}
              className="size-11 rounded-xl sm:hidden" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} />
          ) : null}
          <Select
            label={t("sort.label")}
            hideLabel
            value={sort}
            onChange={(event) => setSort(event.target.value as OptionSort)}
            wrapperClassName="min-w-0 flex-1 @2xl:w-48"
          >
            <option value="default">{t("sort.default")}</option>
            <option value="priceAsc">{t("sort.priceAsc")}</option>
            <option value="priceDesc">{t("sort.priceDesc")}</option>
          </Select>
        </div>
      </div>
      {specFilter && (!expanded || !activeChipVisible) ? (
        <FilterChip className={activeChipVisible ? "min-h-11 self-start sm:hidden" : "min-h-11 self-start"} label={formatBuilderSpecValue(specFilter.specKey, specFilter.value)}
          dir="ltr" selected onRemove={() => setSpecFilter(null)} />
      ) : null}
      {specChips.length > 0 ? (
        <div className={expanded ? "flex flex-wrap items-center gap-2" : "hidden flex-wrap items-center gap-2 sm:flex"}>
          {specChips.map((chip) => {
            const active = specFilter?.specKey === chip.specKey && specFilter?.value === chip.value;
            return (
              <FilterChip
                key={`${chip.specKey}:${chip.value}`}
                label={formatBuilderSpecValue(chip.specKey, chip.value)}
                className="min-h-11"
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
            onClick={() => { setShowAll(true); setSpecFilter(null); }}
            className="font-semibold text-link hover:text-primary-hover"
          >
            {t("showAll")}
          </button>
        </div>
      ) : null}
      {gap !== null && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-primary-soft px-3 py-2.5 text-small text-text">
          <Wallet className="mt-0.5 size-4 shrink-0 text-link" aria-hidden="true" />
          {t("budgetGap", { amount: formatEgp(gap, locale) })}
        </p>
      )}
      {groups.length === 0 && !loading && !searching && !failed ? (
        <p role="status" className="py-6 text-center text-body text-text-2">
          {t("empty")}
        </p>
      ) : (
        <ul inert={searching} aria-busy={loading || searching} className="flex flex-col gap-2.5">
          {groups.length === 0 && !failed
            ? Array.from({ length: 3 }, (_, index) => (
                <li key={index}>
                  <Skeleton variant="card" className="h-24" />
                </li>
              ))
            : null}
          {groups.map((group) => (
            <OptionCard suggestion={suggestion} key={group.key} group={group} slotNames={slotNames} specNames={specNames} warrantyVisible={warrantyVisible} currentPrice={currentPrice} onPick={onPick} />
          ))}
        </ul>
      )}
      {failed && !searching ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-small text-danger">
          {t("failed")}
          <Button iconStart={RefreshCw} variant="outline" className="min-h-11" onClick={more}>{t("retry")}</Button>
        </div>
      ) : hasMore && !searching ? (
        <Button variant="outline" loading={loading} onClick={more} className="self-center">
          {t("more")}
        </Button>
      ) : null}
    </div>
  );
}
