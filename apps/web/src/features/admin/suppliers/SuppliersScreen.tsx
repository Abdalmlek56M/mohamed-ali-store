"use client";

import { Building2, Plus, Wallet } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Dialog } from "@/components/ds/Dialog";
import { StatCard } from "@/components/ds/StatCard";
import { Link, useRouter } from "@/i18n/navigation";
import { formatDate, formatEgp, joinValues } from "@/lib/format";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { fetchShippingRates } from "../customers/customers-api";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { FilterBar, FilterSelect, SearchBox } from "../kit/FilterBar";
import { PageHeader } from "../kit/PageHeader";
import { Pager } from "../kit/Pager";
import { RowAction } from "../kit/RowAction";
import { useUrlFilters } from "../kit/use-url-filters";
import { pageNumber } from "../kit/url-filters";
import { SellerFormCard } from "../purchases/SellerFormCard";
import { usePermissions } from "../use-permissions";
import { owedOnlyFilter, SUPPLIER_FILTERS, SUPPLIER_KIND_FILTERS, supplierKindKey } from "./supplier-rules";
import { fetchSuppliersSummary, type SupplierListItem } from "./suppliers-api";

/** Full suppliers directory: KPIs, search/kind/owed filters, paginated financial summary table, and create dialog. */
export function SuppliersScreen() {
  const t = useTranslations("admin.suppliers");
  const tSeller = useTranslations("admin.purchases.seller");
  const locale = useLocale();
  const router = useRouter();
  const { has } = usePermissions();
  const seeCosts = has("Inventory.ViewCosts");
  const canManage = has("Purchasing.ManageSuppliers");

  const { values, set } = useUrlFilters(SUPPLIER_FILTERS);
  const page = pageNumber(values.page);
  const owed = seeCosts && owedOnlyFilter(values.owed);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    () => fetchSuppliersSummary({ q: values.q || undefined, kind: values.kind || undefined, owed, page }),
    [values.q, values.kind, owed, page]
  );
  const { state, reload } = useLoad(load);
  const rates = useLoad(useCallback(async () => {
    if (!canManage || !creating) return [];
    const response = await fetchShippingRates();
    return response.governorates ?? [];
  }, [canManage, creating]));

  const tableState: Load<readonly SupplierListItem[]> =
    state.status === "ready" ? { status: "ready", data: state.data.items } : state;
  const summary = state.status === "ready" ? state.data.summary : null;
  const governorates = rates.state.status === "ready" ? rates.state.data : [];

  const columns: Column<SupplierListItem>[] = [
    {
      key: "name",
      header: t("columns.name"),
      cell: (item) => {
        const kind = supplierKindKey(item.kind);
        return (
          <div className="flex flex-col gap-0.5">
            <Link
              href={`/admin/suppliers/${item.id}`}
              onClick={(event) => event.stopPropagation()}
              className="font-semibold text-text [overflow-wrap:anywhere] hover:text-link"
            >
              {item.name}
            </Link>
            <div className="flex flex-wrap items-center gap-1.5 text-caption text-text-3">
              {kind ? <Badge tone="neutral">{tSeller(`kinds.${kind}`)}</Badge> : null}
              {item.governorate || item.area ? (
                <span>{joinValues([item.governorate, item.area], locale)}</span>
              ) : null}
            </div>
          </div>
        );
      }
    },
    {
      key: "phone",
      header: t("columns.phone"),
      cell: (item) => <span dir="ltr" className="font-price text-small text-text-2">{item.phone}</span>
    },
    {
      key: "purchases",
      header: t("columns.purchases"),
      align: "end",
      cell: (item) => <span dir="ltr" className="font-price font-semibold text-text">{item.purchaseCount}</span>
    },
    {
      key: "purchased",
      header: t("columns.totalPurchased"),
      align: "end",
      cell: (item) => <span dir="ltr" className="whitespace-nowrap font-price text-text">{item.totalPurchased == null ? "—" : formatEgp(item.totalPurchased, locale)}</span>
    },
    {
      key: "paid",
      header: t("columns.totalPaid"),
      align: "end",
      cell: (item) => <span dir="ltr" className="whitespace-nowrap font-price text-text-2">{item.totalPaid == null ? "—" : formatEgp(item.totalPaid, locale)}</span>
    },
    {
      key: "owed",
      header: t("columns.owed"),
      align: "end",
      cell: (item) =>
        item.totalOwed == null ? null : item.totalOwed > 0 ? (
          <Badge tone="warning">
            <span dir="ltr" className="font-price font-bold">{item.totalOwed == null ? "—" : formatEgp(item.totalOwed, locale)}</span>
          </Badge>
        ) : (
          <span dir="ltr" className="font-price text-text-3">{formatEgp(0, locale)}</span>
        )
    },
    {
      key: "lastDate",
      header: t("columns.lastPurchase"),
      cell: (item) => (
        <span dir="ltr" className="whitespace-nowrap font-price text-caption text-text-3">
          {item.lastPurchaseDate ? formatDate(`${item.lastPurchaseDate}T12:00:00Z`, locale) : "—"}
        </span>
      )
    },
    actionsColumn((item) => (
      <RowAction kind="view" subject={item.name} onClick={() => router.push(`/admin/suppliers/${item.id}`)} />
    ))
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          canManage ? (
            <Button variant="primary" size="md" iconStart={Plus} onClick={() => setCreating(true)}>
              {t("add")}
            </Button>
          ) : null
        }
      />

      {summary ? (
        <div className={seeCosts ? "grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3" : "grid gap-3"}>
          <StatCard compactMobile label={t("stats.total")} value={String(summary.totalSellers)} icon={Building2} />
          {seeCosts && <>
          <StatCard compactMobile label={t("stats.owedCount")} value={summary.owedSellers == null ? "—" : String(summary.owedSellers)} icon={Wallet} />
          <StatCard compactMobile className="max-sm:col-span-2" label={t("stats.owedTotal")} value={summary.totalOwed == null ? "—" : formatEgp(summary.totalOwed, locale)} icon={Wallet} />
          </>}
        </div>
      ) : null}

      <FilterBar>
        <SearchBox
          label={t("searchPlaceholder")}
          value={values.q}
          onChange={(q) => set({ q, page: "1" })}
        />
        <FilterSelect
          label={t("kindFilter")}
          value={values.kind}
          onChange={(kind) => set({ kind, page: "1" })}
          options={SUPPLIER_KIND_FILTERS.map((entry) => ({
            value: entry,
            label: entry ? tSeller(`kinds.${entry}`) : t("allKinds")
          }))}
        />
        {seeCosts && <Button
          variant={owed ? "primary" : "outline"}
          size="md"
          onClick={() => set({ owed: owed ? "" : "1", page: "1" })}
        >
          {t("owedOnly")}
        </Button>}
      </FilterBar>

      <DataTable
        label={t("title")}
        columns={seeCosts ? columns : columns.filter(column => !["purchased", "paid", "owed"].includes(column.key))}
        state={tableState}
        onRetry={reload}
        rowKey={(item) => item.id}
        empty={t("empty")}
        onRowClick={(item) => router.push(`/admin/suppliers/${item.id}`)}
      />

      {state.status === "ready" ? (
        <Pager
          info={{ page: state.data.page, pageSize: state.data.pageSize, total: state.data.total }}
          onPage={(next) => set({ page: String(next) })}
        />
      ) : null}

      {canManage && creating && <Dialog open onClose={() => setCreating(false)} title={tSeller("newTitle")} size="lg">
        <SellerFormCard
          seller={null}
          phone=""
          governorates={governorates}
          onSaved={(created) => {
            setCreating(false);
            router.push(`/admin/suppliers/${created.id}`);
          }}
          onStale={() => reload()}
          onCancel={() => setCreating(false)}
        />
      </Dialog>}
    </>
  );
}
