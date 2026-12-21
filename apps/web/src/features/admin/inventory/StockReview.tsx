"use client";

import { Boxes, PackageCheck } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { StatusBadge } from "@/components/ds/StatusBadge";
import { formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { inspectionConditionKey } from "../aftersales/aftersales-rules";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { PageHeader } from "../kit/PageHeader";
import { Pager } from "../kit/Pager";
import { usePermissions } from "../use-permissions";
import { RelistReturnDialog } from "./RelistReturnDialog";
import { fetchStockReview, type ReturnRelistResult, type ReturnStockReviewEntry } from "./stock-review-api";

export function StockReview() {
  const t = useTranslations("admin.inventory.stockReview");
  const inventory = useTranslations("admin.inventory");
  const inspection = useTranslations("admin.returns.inspect.conditions");
  const locale = useLocale();
  const { has } = usePermissions();
  const canViewInventory = has("Inventory.View");
  const [page, setPage] = useState(1);
  const { state, reload } = useLoad(useCallback(() => fetchStockReview(page), [page]), "catalog");
  const [selected, setSelected] = useState<ReturnStockReviewEntry | null>(null);
  const [result, setResult] = useState<ReturnRelistResult | null>(null);
  const columns: Column<ReturnStockReviewEntry>[] = [
    {
      key: "model", header: inventory("columns.model"), phoneSlot: "title",
      cell: (row) => <bdi className="font-bold [overflow-wrap:anywhere]">{row.modelName}</bdi>
    },
    {
      key: "source", header: t("source"),
      cell: (row) => <bdi dir="ltr" className="font-mono">{row.sourceStockItemCode}</bdi>
    },
    {
      key: "condition", header: t("condition"),
      cell: (row) => {
        const key = inspectionConditionKey(row.inspectionCondition);
        return key ? <StatusBadge tone="warning">{inspection(key)}</StatusBadge> : inventory("none");
      }
    },
    {
      key: "date", header: t("inspected"),
      cell: (row) => <bdi className="font-price">{formatDateTime(row.inspectedAtUtc, locale)}</bdi>
    },
    actionsColumn((row) => (
      <Button variant="primary" iconStart={PackageCheck} onClick={() => setSelected(row)}>{t("action")}</Button>
    ))
  ];

  function refresh() {
    if (page > 1 && state.status === "ready" && state.data.items.length <= 1) setPage(page - 1);
    reload();
  }

  return (
    <>
      <PageHeader title={t("title")} actions={canViewInventory && (
        <Button href="/admin/inventory" variant="outline" iconStart={Boxes}>{inventory("title")}</Button>
      )} />
      <p className="text-body text-text-2">{t("intro")}</p>
      {result && (
        <Alert tone="success" title={t("done", { code: result.stockItemCode })}
          action={canViewInventory && <Button href={`/admin/inventory/${result.stockItemId}`} variant="outline">{t("viewListing")}</Button>}>
          {t("doneHint")}
        </Alert>
      )}
      <DataTable label={t("title")} columns={columns} rowKey={(row) => row.returnId} empty={t("empty")}
        state={state.status === "ready" ? { status: "ready", data: state.data.items } : state} onRetry={reload} />
      {state.status === "ready" && <Pager info={state.data} onPage={setPage} />}
      {selected && (
        <RelistReturnDialog key={selected.returnId} entry={selected}
          onClose={() => setSelected(null)}
          onStale={refresh}
          onDone={(relisted) => { setResult(relisted); setSelected(null); refresh(); }} />
      )}
    </>
  );
}
