"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { FilterBar, type ActiveFilter } from "@/components/ds/FilterBar";
import { Select } from "@/components/ds/Select";
import { CatalogClickTracker } from "@/features/catalog/CatalogClickTracker";
import { useCatalogNavigate } from "@/features/catalog/use-catalog-navigate";
import { CONDITIONS, parseCondition } from "@/lib/condition";
import { parseUsage, USAGES } from "@/lib/usage";
import { activeBuildFilters, BUDGETS, buildsHref, isBudget, isBuildSort, SORTS, type BuildsState } from "./build-query";

interface FiltersProps {
  state: BuildsState;
  /** The labels sit above the fields in the drawer; in the bar they are left to screen readers. */
  hideLabels: boolean;
}

/** Use, budget and condition as three selects; each choice is a URL change, so the list stays shareable. */
function FilterSelects({ state, hideLabels }: FiltersProps) {
  const t = useTranslations("builds.filters");
  const tu = useTranslations("usage");
  const tb = useTranslations("home.recommend.budgets");
  const tc = useTranslations("common.condition");
  const go = useCatalogNavigate();
  const wrapper = hideLabels ? "w-44" : "w-full";

  return (
    <>
      <Select
        label={t("usage")}
        hideLabel={hideLabels}
        value={state.usage ?? ""}
        onChange={(event) => go(buildsHref(state, { usage: parseUsage(event.target.value) }))}
        wrapperClassName={wrapper}
      >
        <option value="">{t("anyUsage")}</option>
        {USAGES.map((usage) => (
          <option key={usage} value={usage}>
            {tu(usage)}
          </option>
        ))}
      </Select>
      <Select
        label={t("budget")}
        hideLabel={hideLabels}
        value={state.budget ?? ""}
        onChange={(event) => go(buildsHref(state, { budget: isBudget(event.target.value) ? event.target.value : null }))}
        wrapperClassName={wrapper}
      >
        <option value="">{t("anyBudget")}</option>
        {BUDGETS.map((budget) => (
          <option key={budget} value={budget}>
            {tb(budget)}
          </option>
        ))}
      </Select>
      <Select
        label={t("condition")}
        hideLabel={hideLabels}
        value={state.condition ?? ""}
        onChange={(event) => go(buildsHref(state, { condition: parseCondition(event.target.value) }))}
        wrapperClassName={wrapper}
      >
        <option value="">{t("anyCondition")}</option>
        {CONDITIONS.map((condition) => (
          <option key={condition} value={condition}>
            {tc(condition)}
          </option>
        ))}
      </Select>
    </>
  );
}

/** Above the grid: use, budget and condition (a drawer on phone and tablet), the sort select and the removable active filters. */
export function BuildsToolbar({ state }: { state: BuildsState }) {
  const t = useTranslations("builds");
  const tu = useTranslations("usage");
  const tb = useTranslations("home.recommend.budgets");
  const tc = useTranslations("common.condition");
  const go = useCatalogNavigate();
  const queryKey = JSON.stringify(state);
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const close = () => setOpenedAt(null);
  const filters = activeBuildFilters(state);

  const labels: Record<(typeof filters)[number], string | null> = {
    usage: state.usage ? tu(state.usage) : null,
    budget: state.budget ? tb(state.budget) : null,
    condition: state.condition ? tc(state.condition) : null
  };
  const active: ActiveFilter[] = filters.map((id) => ({ id, label: labels[id] ?? id }));

  return (
    <>
      <CatalogClickTracker queryKey={queryKey} />
      <FilterBar
        active={active}
        onRemoveFilter={(id) => go(buildsHref(state, { [id]: null }))}
        onClearAll={() => go("/builds")}
        actions={
          <Select
            label={t("sort.label")}
            hideLabel
            value={state.sort}
            onChange={(event) => isBuildSort(event.target.value) && go(buildsHref(state, { sort: event.target.value }))}
            wrapperClassName="w-44 sm:w-56"
          >
            {SORTS.map((sort) => (
              <option key={sort} value={sort}>
                {t(`sort.${sort}`)}
              </option>
            ))}
          </Select>
        }
      >
        <div className="hidden items-center gap-3 lg:flex">
          <FilterSelects state={state} hideLabels />
        </div>
        <div className="lg:hidden">
          <Button variant="outline" iconStart={SlidersHorizontal} aria-haspopup="dialog" onClick={() => setOpenedAt(queryKey)}>
            {t("filters.open")}
            {filters.length > 0 ? (
              <Badge tone="brand" appearance="solid">
                <bdi className="font-price">{filters.length}</bdi>
              </Badge>
            ) : null}
          </Button>
          {/* The drawer closes by itself when a filter changes the query. */}
          <Drawer
            open={openedAt === queryKey}
            onClose={close}
            title={t("filters.title")}
            side="start"
            footer={
              <Button fullWidth onClick={close}>
                {t("filters.show")}
              </Button>
            }
          >
            {openedAt === null ? null : (
              <div className="flex flex-col gap-4">
                <FilterSelects state={state} hideLabels={false} />
              </div>
            )}
          </Drawer>
        </div>
      </FilterBar>
    </>
  );
}
