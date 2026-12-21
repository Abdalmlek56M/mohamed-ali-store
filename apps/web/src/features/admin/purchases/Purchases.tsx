"use client";

import { Plus, ReceiptText, Wallet } from "lucide-react";
import { useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { StatCard } from "@/components/ds/StatCard";
import { Link, useRouter } from "@/i18n/navigation";
import { formatDate, formatEgp } from "@/lib/format";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { FilterBar, FilterSelect, SearchBox } from "../kit/FilterBar";
import { NameCell } from "../kit/NameCell";
import { PageHeader } from "../kit/PageHeader";
import { Pager } from "../kit/Pager";
import { RowAction } from "../kit/RowAction";
import { pageNumber } from "../kit/url-filters";
import { useUrlFilters } from "../kit/use-url-filters";
import { usePermissions } from "../use-permissions";
import { isDraft, kindKey, PURCHASE_STATUSES } from "./purchase-rules";
import { fetchPurchaseOwedSummary, fetchPurchases, type PurchaseListItem } from "./purchases-api";
import { PurchaseStatusBadge } from "./PurchaseStatusBadge";

const FILTERS = { status: "", q: "", owed: "", page: "1" };

/** ADM-Purchase list: every purchase with its seller, total and what is still owed; filtered by status and search. */
export function Purchases() {
  const t = useTranslations("admin.purchases");
  const locale = useLocale();
  const router = useRouter();
  const { has } = usePermissions();
  const seeCosts = has("Inventory.ViewCosts");
  const { values, set } = useUrlFilters(FILTERS);
  const page = pageNumber(values.page);
  const { state, reload } = useLoad(useCallback(
    () => fetchPurchases({ status: values.status || undefined, q: values.q || undefined, owed: seeCosts && values.owed === "1" || undefined, page }),
    [values.status, values.q, values.owed, page, seeCosts]
  ));
  const owedSummary = useLoad(useCallback(() => seeCosts ? fetchPurchaseOwedSummary() : Promise.resolve(null), [seeCosts])).state;
  const tableState: Load<readonly PurchaseListItem[]> = state.status === "ready" ? { status: "ready", data: state.data.items } : state;

  const columns: Column<PurchaseListItem>[] = [
    {
      key: "code",
      header: t("columns.code"),
      cell: (purchase) => (
        <Link href={`/admin/purchases/${purchase.id}`} dir="ltr" className="whitespace-nowrap font-price text-small font-bold text-text hover:text-link">
          {purchase.code}
        </Link>
      )
    },
    {
      key: "seller",
      header: t("columns.seller"),
      cell: (purchase) => <NameCell name={purchase.seller.name} detail={purchase.seller.phone} />
    },
    { key: "kind", header: t("columns.kind"), cell: (purchase) => <span className="whitespace-nowrap">{t(`kinds.${kindKey(purchase.kind)}`)}</span> },
    { key: "date", header: t("columns.date"), cell: (purchase) => <span className="whitespace-nowrap font-price text-caption text-text-3">{formatDate(purchase.purchaseDate, locale)}</span> },
    { key: "lines", header: t("columns.lines"), align: "end", cell: (purchase) => <span className="font-price">{purchase.lineCount}</span> },
    { key: "total", header: t("columns.total"), align: "end", cell: (purchase) => purchase.total == null ? null : <span className="whitespace-nowrap font-price font-bold text-text">{formatEgp(purchase.total, locale)}</span> },
    {
      key: "remaining",
      header: t("columns.remaining"),
      align: "end",
      cell: (purchase) => purchase.remaining == null ? null : (
        <span className={`whitespace-nowrap font-price ${purchase.remaining > 0 ? "font-bold text-danger" : "text-text-3"}`}>
          {formatEgp(purchase.remaining, locale)}
        </span>
      )
    },
    { key: "status", header: t("columns.status"), cell: (purchase) => <PurchaseStatusBadge status={purchase.status} /> },
    actionsColumn((purchase) => (
      <RowAction kind={isDraft(purchase) && seeCosts && has("Purchasing.CreateOrder") ? "edit" : "view"} subject={purchase.code} href={`/admin/purchases/${purchase.id}`} />
    ))
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          has("Purchasing.CreateOrder") ? (
            <Button href="/admin/purchases/new" variant="primary" size="sm" iconStart={Plus}>
              {t("new")}
            </Button>
          ) : null
        }
      />
      {seeCosts && <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <StatCard compactMobile
          label={t("summary.owed")}
          icon={Wallet}
          value={owedSummary.status === "ready" && owedSummary.data ? formatEgp(owedSummary.data.owedTotal, locale) : "—"}
          loading={owedSummary.status === "loading"}
        />
        <StatCard compactMobile
          label={t("summary.open")}
          icon={ReceiptText}
          value={owedSummary.status === "ready" && owedSummary.data ? String(owedSummary.data.openCount) : "—"}
          loading={owedSummary.status === "loading"}
        />
      </div>}
      <FilterBar>
        <SearchBox label={t("search")} value={values.q} onChange={(q) => set({ q, page: "1" })} />
        <FilterSelect
          label={t("statusLabel")}
          value={values.status}
          onChange={(status) => set({ status, page: "1" })}
          options={[{ value: "", label: t("statuses.all") }, ...PURCHASE_STATUSES.map((status) => ({ value: status, label: t(`statuses.${status}`) }))]}
        />
        {seeCosts && <FilterSelect
          label={t("owedFilter.label")}
          value={values.owed}
          onChange={(owed) => set({ owed, page: "1" })}
          options={[{ value: "", label: t("owedFilter.all") }, { value: "1", label: t("owedFilter.owed") }]}
        />}
      </FilterBar>
      <DataTable label={t("title")} columns={seeCosts ? columns : columns.filter(column => !["total", "remaining"].includes(column.key))} state={tableState} onRetry={reload} rowKey={(purchase) => purchase.id} empty={t("empty")} onRowClick={(purchase) => router.push(`/admin/purchases/${purchase.id}`)} />
      {state.status === "ready" ? (
        <Pager info={{ page: state.data.page, pageSize: state.data.pageSize, total: state.data.total }} onPage={(next) => set({ page: String(next) })} />
      ) : null}
    </>
  );
}
