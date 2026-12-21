"use client";

import { Plus } from "lucide-react";
import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Link } from "@/i18n/navigation";
import { formatEgp } from "@/lib/format";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { parseUsage } from "@/lib/usage";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { FilterBar, FilterSelect, SearchBox } from "../kit/FilterBar";
import { PageHeader } from "../kit/PageHeader";
import { RowAction } from "../kit/RowAction";
import { useUrlFilters } from "../kit/use-url-filters";
import { usePermissions } from "../use-permissions";
import { BUILD_STATUSES, filterBuilds, isLocked, stockModeKey } from "./build-rules";
import { fetchBuilds, type Build } from "./builds-api";
import { BuildStatusBadge } from "./BuildStatusBadge";
import { NewBuildDialog } from "./NewBuildDialog";

const FILTERS = { status: "", q: "", new: "" };

/** ADM-Build list: every build with its status, parts and prices (status and search filter on the page). */
export function Builds() {
  const t = useTranslations("admin.builds");
  const usage = useTranslations("usage");
  const locale = useLocale();
  const { has } = usePermissions();
  const { values, set } = useUrlFilters(FILTERS);
  const { state, reload } = useLoad(fetchBuilds);
  const shown = useMemo(() => (state.status === "ready" ? filterBuilds(state.data, values.status, values.q) : []), [state, values.status, values.q]);
  const tableState: Load<readonly Build[]> = state.status === "ready" ? { status: "ready", data: shown } : state;
  const none = <span className="text-text-3">{t("none")}</span>;

  const columns: Column<Build>[] = [
    {
      key: "code",
      header: t("columns.code"),
      cell: (build) => (
        <Link href={`/admin/builds/${build.id}`} dir="ltr" className="whitespace-nowrap font-price text-small font-bold text-link hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-focus">
          {build.code}
        </Link>
      )
    },
    { key: "name", header: t("columns.name"), cell: (build) => <span dir="auto" className="font-medium text-text [unicode-bidi:isolate]">{build.name}</span> },
    {
      key: "usage",
      header: t("columns.usage"),
      cell: (build) => {
        const known = parseUsage(build.usage);
        return known ? <span className="whitespace-nowrap">{usage(known)}</span> : none;
      }
    },
    { key: "status", header: t("columns.status"), cell: (build) => (
      <span className="flex flex-wrap items-center gap-1.5">
        <BuildStatusBadge status={build.status} />
        {stockModeKey(build.stockMode) === "DisplayOnly" ? <Badge tone="brand">{t("stockModes.DisplayOnly")}</Badge> : null}
      </span>
    ) },
    { key: "parts", header: t("columns.parts"), align: "end", cell: (build) => (
      <span className="font-price">{stockModeKey(build.stockMode) === "DisplayOnly" ? build.plannedParts.length : build.units.length}</span>
    ) },
    { key: "copies", header: t("columns.copies"), align: "end", cell: (build) => <span className="font-price">{build.copies}</span> },
    { key: "price", header: t("columns.price"), align: "end", cell: (build) => <span className="whitespace-nowrap font-price font-bold text-text">{formatEgp(build.salePrice, locale)}</span> },
    { key: "partsTotal", header: t("columns.partsTotal"), align: "end", cell: (build) => <span className="whitespace-nowrap font-price text-text-2">{formatEgp(build.partsTotal, locale)}</span> },
    actionsColumn((build) => <RowAction kind={isLocked(build) ? "view" : "edit"} subject={build.code} href={`/admin/builds/${build.id}`} />)
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          has("Catalog.ManageProducts") ? (
            <Button variant="primary" size="sm" iconStart={Plus} onClick={() => set({ new: "1" })}>
              {t("new")}
            </Button>
          ) : null
        }
      />
      <FilterBar>
        <SearchBox label={t("search")} value={values.q} onChange={(q) => set({ q })} />
        <FilterSelect
          label={t("statusLabel")}
          value={values.status}
          onChange={(status) => set({ status })}
          options={[{ value: "", label: t("statuses.all") }, ...BUILD_STATUSES.map((status) => ({ value: status, label: t(`statuses.${status}`) }))]}
        />
      </FilterBar>
      <DataTable label={t("title")} columns={columns} state={tableState} onRetry={reload} rowKey={(build) => build.id} empty={t("empty")} />
      {values.new && has("Catalog.ManageProducts") ? <NewBuildDialog onClose={() => set({ new: "" })} /> : null}
    </>
  );
}
