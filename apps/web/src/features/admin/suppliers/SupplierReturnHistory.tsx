"use client";

import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Select } from "@/components/ds/Select";
import { Link } from "@/i18n/navigation";
import { formatDate, formatEgp } from "@/lib/format";
import { useAdminQuery } from "../kit/use-admin-query";
import { DataTable, type Column } from "../kit/DataTable";
import { Pager } from "../kit/Pager";
import { fetchSupplierReturnPage, type SupplierReturn } from "../aftersales/aftersales-api";
import { SUPPLIER_RETURN_SETTLEMENTS, supplierSettlementKey } from "../aftersales/aftersales-rules";
import { usePermissions } from "../use-permissions";
import { settlementTotals } from "./supplier-rules";

export function SupplierReturnHistory({ sellerId, category, tableColumns }: {
  sellerId?: string; category?: string; tableColumns?: Column<SupplierReturn>[];
}) {
  const t = useTranslations("admin.suppliers.historyReturn");
  const returns = useTranslations("admin.returns");
  const locale = useLocale();
  const { has } = usePermissions();
  const [method, setMethod] = useState("");
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => fetchSupplierReturnPage({
    sellerId, category: category || undefined, settlement: method || undefined, page, pageSize: 10
  }, signal), [sellerId, category, method, page]);
  const { state, retry } = useAdminQuery(load);
  const view = state.status === "ready" ? state.data : null;
  const totals = view?.totals && has("Inventory.ViewCosts") ? settlementTotals(view.totals, method) : [];
  const columns: Column<SupplierReturn>[] = [
    {
      key: "item", header: returns("columns.item"), phoneFull: true,
      cell: row => (
        <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
          <bdi className="font-semibold">{row.itemName}</bdi>
          {has("Inventory.ViewSerials") && row.serialNumber && (
            <bdi dir="ltr" className="font-mono text-caption text-text-2">{row.serialNumber}</bdi>
          )}
          <span className="text-caption text-text-2">{row.reason}</span>
        </div>
      )
    },
    {
      key: "date", header: returns("columns.date"),
      cell: row => <time dateTime={row.createdAtUtc} className="font-price">{formatDate(row.createdAtUtc, locale)}</time>
    },
    {
      key: "purchase", header: t("purchase"),
      cell: row => row.purchaseId && row.purchaseCode ? (
        <Link dir="ltr" className="font-mono font-semibold text-link" href={`/admin/purchases/${row.purchaseId}`}>{row.purchaseCode}</Link>
      ) : <span className="text-caption text-text-2">{row.purchaseCode || t("unlinked")}</span>
    },
    {
      key: "settlement", header: t("settlement"),
      cell: row => {
        const key = supplierSettlementKey(row.settlement);
        return key ? t(`short.${key}`) : returns("unknownSettlement");
      }
    }
  ];
  if (has("Inventory.ViewCosts")) columns.push({
    key: "amount", header: t("amount"), align: "end",
    cell: row => <bdi className="font-price font-semibold">{row.refundAmount == null ? "—" : formatEgp(row.refundAmount, locale)}</bdi>
  });
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Select label={t("settlement")} value={method} onChange={event => { setMethod(event.target.value); setPage(1); }}>
          <option value="">{t("all")}</option>
          {SUPPLIER_RETURN_SETTLEMENTS.map(key => <option key={key} value={key}>{t(`short.${key}`)}</option>)}
        </Select>
        {view && <span role="status" className="py-2 text-small text-text-2">{t("matches", { count: view.total })}</span>}
      </div>
      {view && view.total > 0 && totals.length > 0 && (
        <dl aria-label={t("totals")} className="m-0 grid gap-2 rounded-2xl bg-surface p-3 shadow-xs ring-1 ring-border/70 sm:grid-cols-3">
          {totals.map(([key, amount]) => amount != null && (
            <div key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2.5 sm:flex-col sm:items-start">
              <dt className="text-small text-text-2">{t(`short.${key}`)}</dt>
              <dd className="m-0 font-price font-bold tabular-nums"><bdi>{formatEgp(amount, locale)}</bdi></dd>
            </div>
          ))}
        </dl>
      )}
      <DataTable label={sellerId ? t("title") : returns("sections.suppliers")} columns={tableColumns ?? columns} rowKey={row => row.id} onRetry={retry}
        empty={method ? t("noMatches") : sellerId ? t("empty") : returns("supplierEmpty")}
        state={state.status === "ready" ? { status: "ready", data: state.data.items } : state} />
      {view && (page > 1 || view.total > view.pageSize) && <Pager info={view} onPage={setPage} />}
    </>
  );
}
