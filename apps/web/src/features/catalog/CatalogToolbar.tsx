"use client";

import { useState, type ReactNode } from "react";
import { LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { IconButton } from "@/components/ds/IconButton";
import { Select } from "@/components/ds/Select";
import { CatalogClickTracker } from "./CatalogClickTracker";
import { catalogHref, type CatalogState, type SortKey, type ViewMode } from "./catalog-query";
import { useCatalogNavigate } from "./use-catalog-navigate";

const SORT_KEYS: readonly SortKey[] = ["newest", "price_asc", "price_desc"];
const VIEWS: readonly { mode: ViewMode; icon: typeof LayoutGrid }[] = [
  { mode: "grid", icon: LayoutGrid },
  { mode: "list", icon: List }
];

interface CatalogToolbarProps {
  state: CatalogState;
  /** The filters, shown in the drawer on phone and tablet (the sidebar has its own copy on desktop). */
  filters: ReactNode;
  activeCount: number;
}

/** Above the results: the Filters button (phone and tablet), the sort select and the grid / list switch. */
export function CatalogToolbar({ state, filters, activeCount }: CatalogToolbarProps) {
  const t = useTranslations("catalog");
  const go = useCatalogNavigate();
  const queryKey = JSON.stringify(state);
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const close = () => setOpenedAt(null);

  return (
    <div className="flex items-center justify-between gap-3">
      <CatalogClickTracker queryKey={queryKey} />
      <div className="shrink-0 lg:hidden">
        <Button variant="outline" iconStart={SlidersHorizontal} aria-haspopup="dialog" onClick={() => setOpenedAt(queryKey)}>
          {t("filters.open")}
          {activeCount > 0 ? (
            <Badge tone="brand" appearance="solid">
              <bdi className="font-price">{activeCount}</bdi>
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
          {openedAt === null ? null : filters}
        </Drawer>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        <Select
          label={t("sort.label")}
          hideLabel
          value={state.sort}
          onChange={(event) => go(catalogHref(state, { sort: event.target.value as SortKey }))}
          wrapperClassName="min-w-0 flex-1 sm:w-60 sm:flex-none"
        >
          {SORT_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`sort.${key}`)}
            </option>
          ))}
        </Select>
        <div role="group" aria-label={t("view.label")} className="flex shrink-0 gap-1">
          {VIEWS.map(({ mode, icon }) => (
            <IconButton
              key={mode}
              icon={icon}
              label={t(`view.${mode}`)}
              variant={state.view === mode ? "secondary" : "outline"}
              href={catalogHref(state, { view: mode })}
              aria-current={state.view === mode ? "true" : undefined}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
