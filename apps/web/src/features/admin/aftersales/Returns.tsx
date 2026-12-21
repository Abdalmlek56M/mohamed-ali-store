"use client";

import { BadgePercent, Ban, Building2, ClipboardCheck, Plus, Undo2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Link } from "@/i18n/navigation";
import { formatDateTime, formatEgp } from "@/lib/format";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { PageHeader } from "../kit/PageHeader";
import { useUrlFilters } from "../kit/use-url-filters";
import { usePermissions } from "../use-permissions";
import { canReviewResaleAgreement, isInspectedResale, referenceLabel } from "../commissions/commission-rules";
import { ResaleAgreementDialog } from "../commissions/ResaleAgreementDialog";
import { SupplierReturnHistory } from "../suppliers/SupplierReturnHistory";
import { fetchReturns, type OrderReturn, type SupplierReturn } from "./aftersales-api";
import {
  canInspect,
  canInspectReturn,
  canRejectReturn,
  inspectionConditionKey,
  RETURN_CATEGORIES,
  RETURN_STATUSES,
  returnCategoryKey,
  returnCategoryTone,
  returnStatusKey,
  returnTone,
  supplierSettlementKey,
  type ReturnCategory,
  type ReturnStatus
} from "./aftersales-rules";
import { ManualReturnDialog } from "./ManualReturnDialog";
import { InspectReturnDialog, RejectReturnDialog } from "./ReturnDialogs";
import { SupplierReturnDialog } from "./SupplierReturnDialog";

const FILTERS = { tab: "sales", status: "PendingInspection", category: "" };

/** ADM-Returns: sales returns (from orders or manual) + supplier purchase returns, with classification filters (Warranty / Damaged / NotReceived). */
export function Returns() {
  const t = useTranslations("admin.returns");
  const commissions = useTranslations("admin.commissions");
  const locale = useLocale();
  const { has } = usePermissions();
  const canProcess = has("Sales.ProcessReturn");
  const canAgree = canReviewResaleAgreement(has);
  const canViewSuppliers = has("Purchasing.View");
  const canCreateSupplierReturn = canViewSuppliers && has("Purchasing.ReceiveGoods") && (has("Finance.VerifyPayment") || has("Purchasing.PostBill"));

  const { values, set } = useUrlFilters(FILTERS);
  const activeTab = values.tab === "suppliers" && canViewSuppliers ? "suppliers" : "sales";

  const { state: salesState, reload: reloadSales } = useLoad(
    useCallback(
      () => (activeTab === "sales" ? fetchReturns(values.status, values.category || undefined) : Promise.resolve([])),
      [activeTab, values.status, values.category]
    )
  );
  const [supplierRevision, setSupplierRevision] = useState(0);

  const [inspecting, setInspecting] = useState<OrderReturn | null>(null);
  const [resale, setResale] = useState<OrderReturn | null>(null);
  const [rejecting, setRejecting] = useState<OrderReturn | null>(null);
  const [openingManual, setOpeningManual] = useState(false);
  const [openingSupplier, setOpeningSupplier] = useState(false);

  const salesTableState: Load<readonly OrderReturn[]> = useMemo(
    () => (salesState.status === "ready" ? { status: "ready", data: [...salesState.data].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc)) } : salesState),
    [salesState]
  );

  const statusTabs: ("" | ReturnStatus)[] = ["", ...RETURN_STATUSES];
  const categoryTabs: ("" | ReturnCategory)[] = ["", ...RETURN_CATEGORIES];

  const salesColumns: Column<OrderReturn>[] = [
    {
      key: "date",
      header: t("columns.date"),
      cell: (orderReturn) => <span dir="ltr" className="whitespace-nowrap font-price text-small text-text">{formatDateTime(orderReturn.createdAtUtc, locale)}</span>
    },
    {
      key: "source",
      header: t("columns.order"),
      cell: (orderReturn) => (
        <span className="flex flex-col items-start gap-0.5">
          {orderReturn.orderId ? (
            <Link href={`/admin/orders?id=${orderReturn.orderId}`} className="text-small font-semibold text-link hover:text-primary-hover">
              {t("openOrder")}
            </Link>
          ) : (
            <Badge tone="neutral">{t("manualBadge")}</Badge>
          )}
          {orderReturn.itemName ? <span className="text-caption font-medium text-text">{orderReturn.itemName}</span> : null}
          {orderReturn.itemCode || orderReturn.customerName ? (
            <span className="flex flex-wrap gap-1.5 text-caption text-text-3">
              {orderReturn.itemCode ? <span dir="ltr" className="font-price">{orderReturn.itemCode}</span> : null}
              {canAgree && orderReturn.unitId && isInspectedResale(orderReturn) &&
                <bdi dir="ltr" className="font-mono">{referenceLabel(orderReturn.unitId)}</bdi>}
              {orderReturn.customerName ? <span>{orderReturn.customerName}</span> : null}
            </span>
          ) : null}
        </span>
      )
    },
    {
      key: "category",
      header: t("columns.category"),
      cell: (orderReturn) => {
        const cat = returnCategoryKey(orderReturn.category);
        return cat ? <Badge tone={returnCategoryTone(cat)}>{t(`categories.${cat}`)}</Badge> : <span className="text-caption text-text-3">—</span>;
      }
    },
    {
      key: "reason",
      header: t("columns.reason"),
      phoneFull: true,
      cell: (orderReturn) => <span className="max-w-72 text-text">{orderReturn.reason}</span>
    },
    {
      key: "refund",
      header: t("columns.refund"),
      align: "end",
      cell: (orderReturn) => <span className="whitespace-nowrap font-price font-bold text-text">{formatEgp(orderReturn.refundAmount, locale)}</span>
    },
    {
      key: "status",
      header: t("columns.status"),
      cell: (orderReturn) => {
        const condition = inspectionConditionKey(orderReturn.inspectionCondition);
        return (
          <span className="flex flex-col items-start gap-1">
            <Badge tone={returnTone(orderReturn.status)}>{t(`statuses.${returnStatusKey(orderReturn.status)}`)}</Badge>
            {condition && <span className="text-caption text-text-2">{t(`inspect.conditions.${condition}`)}</span>}
            {orderReturn.inspectionNotes ? <span className="max-w-48 truncate text-caption text-text-3">{orderReturn.inspectionNotes}</span> : null}
          </span>
        );
      }
    }
  ];
  if (canProcess || canAgree) {
    salesColumns.push(
      actionsColumn((orderReturn) =>
        canProcess && canInspect(orderReturn) ? (
          <span className="flex flex-wrap gap-1.5">
            {canInspectReturn(orderReturn, has) ? (
              <Button size="sm" variant="primary" iconStart={ClipboardCheck} onClick={() => setInspecting(orderReturn)}>{t("inspect.action")}</Button>
            ) : <span className="text-caption text-text-2">{t("inspect.financeRequired")}</span>}
            {canRejectReturn(orderReturn) && (
              <Button
                size="sm"
                variant="outline"
                iconStart={Ban}
                onClick={() => setRejecting(orderReturn)}
                className="border-danger/35 bg-danger-soft/45 text-danger hover:border-danger hover:bg-danger-soft"
              >
                {t("reject.action")}
              </Button>
            )}
          </span>
        ) : canAgree && orderReturn.unitId && isInspectedResale(orderReturn) ? (
          <Button size="sm" variant="outline" iconStart={BadgePercent}
            aria-label={commissions("resaleAction", { unit: referenceLabel(orderReturn.unitId) })}
            onClick={() => setResale(orderReturn)}>{commissions("resaleTitle")}</Button>
        ) : null
      )
    );
  }

  const supplierColumns: Column<SupplierReturn>[] = [
    {
      key: "date",
      header: t("columns.date"),
      cell: (row) => <span dir="ltr" className="whitespace-nowrap font-price text-small text-text">{formatDateTime(row.createdAtUtc, locale)}</span>
    },
    {
      key: "supplier",
      header: t("columns.supplier"),
      cell: (row) => (
        <span className="flex flex-col items-start gap-0.5">
          <Link href={`/admin/suppliers/${row.sellerId}`} className="text-small font-semibold text-link hover:underline">{row.sellerName}</Link>
          {row.purchaseCode ? <span dir="ltr" className="font-price text-caption text-text-3">{row.purchaseCode}</span> : null}
        </span>
      )
    },
    {
      key: "item",
      header: t("columns.item"),
      cell: (row) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="text-small font-medium text-text">{row.itemName}</span>
          {row.itemCode || (has("Inventory.ViewSerials") && row.serialNumber) ? (
            <span dir="ltr" className="flex flex-wrap gap-2 font-price text-caption text-text-3">
              {row.itemCode ? <span>{row.itemCode}</span> : null}
              {has("Inventory.ViewSerials") && row.serialNumber ? <span>SN: {row.serialNumber}</span> : null}
            </span>
          ) : null}
        </span>
      )
    },
    {
      key: "category",
      header: t("columns.category"),
      cell: (row) => {
        const cat = returnCategoryKey(row.category);
        return cat ? <Badge tone={returnCategoryTone(cat)}>{t(`categories.${cat}`)}</Badge> : <span className="text-caption text-text-3">—</span>;
      }
    },
    {
      key: "settlement",
      header: t("columns.settlement"),
      cell: (row) => {
        const key = supplierSettlementKey(row.settlement);
        return <Badge tone="neutral">{key ? t(`settlements.${key}`) : t("unknownSettlement")}</Badge>;
      }
    },
    {
      key: "reason",
      header: t("columns.reason"),
      phoneFull: true,
      cell: (row) => <span className="max-w-64 text-text">{row.reason}</span>
    },
    {
      key: "refund",
      header: t("columns.refund"),
      align: "end",
      cell: (row) => <span className="whitespace-nowrap font-price font-bold text-text">{row.refundAmount == null ? "—" : formatEgp(row.refundAmount, locale)}</span>
    }
  ];

  const headerActions = (
    <span className="flex flex-wrap gap-2">
      {activeTab === "sales" && canProcess ? (
        <Button variant="primary" iconStart={Plus} onClick={() => setOpeningManual(true)}>
          {t("manual.openAction")}
        </Button>
      ) : null}
      {activeTab === "suppliers" && canCreateSupplierReturn ? (
        <Button variant="primary" iconStart={Plus} onClick={() => setOpeningSupplier(true)}>
          {t("supplierDialog.openAction")}
        </Button>
      ) : null}
    </span>
  );

  return (
    <>
      <PageHeader title={t("title")} actions={headerActions} />

      {/* Top-level switch: Sales Returns vs Supplier Returns */}
      {canViewSuppliers ? (
        <div role="tablist" aria-label={t("sectionsLabel")} className="inline-flex max-w-full flex-wrap gap-1 rounded-2xl bg-surface-2/80 p-1 ring-1 ring-border/60">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "sales"}
            onClick={() => set({ tab: "sales" })}
            className={`flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-small transition-all duration-200 ease-standard ${
              activeTab === "sales" ? "bg-surface font-semibold text-link shadow-xs ring-1 ring-border/60" : "font-medium text-text-2 hover:text-text"
            }`}
          >
            <Undo2 className="size-4" aria-hidden="true" />
            {t("sections.sales")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "suppliers"}
            onClick={() => set({ tab: "suppliers" })}
            className={`flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-small transition-all duration-200 ease-standard ${
              activeTab === "suppliers" ? "bg-surface font-semibold text-link shadow-xs ring-1 ring-border/60" : "font-medium text-text-2 hover:text-text"
            }`}
          >
            <Building2 className="size-4" aria-hidden="true" />
            {t("sections.suppliers")}
          </button>
        </div>
      ) : null}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {activeTab === "sales" ? (
          <div role="group" aria-label={t("tabsLabel")} className="flex max-w-full flex-wrap gap-1 rounded-2xl bg-surface p-1 shadow-2xs ring-1 ring-border/60">
            {statusTabs.map((status) => (
              <button
                key={status || "all"}
                type="button"
                aria-pressed={values.status === status}
                onClick={() => set({ status })}
                className={`flex min-h-[38px] items-center whitespace-nowrap rounded-xl px-3 text-small transition-all duration-200 ease-standard ${
                  values.status === status ? "bg-primary font-semibold text-on-primary shadow-2xs" : "font-medium text-text-2 hover:bg-surface-2 hover:text-text"
                }`}
              >
                {t(`statuses.${status || "All"}`)}
              </button>
            ))}
          </div>
        ) : <span />}

        <div role="group" aria-label={t("categoryFilterLabel")} className="flex max-w-full flex-wrap gap-1 rounded-2xl bg-surface p-1 shadow-2xs ring-1 ring-border/60">
          {categoryTabs.map((cat) => (
            <button
              key={cat || "all-cat"}
              type="button"
              aria-pressed={values.category === cat}
              onClick={() => set({ category: cat })}
              className={`flex min-h-[36px] items-center whitespace-nowrap rounded-xl px-3 text-caption transition-all duration-200 ease-standard ${
                values.category === cat ? "bg-primary-soft font-semibold text-link" : "font-medium text-text-3 hover:bg-surface-2 hover:text-text"
              }`}
            >
              {t(`categories.${cat || "All"}`)}
            </button>
          ))}
        </div>
      </div>

      {activeTab === "sales" ? (
        <DataTable label={t("sections.sales")} columns={salesColumns} state={salesTableState} onRetry={reloadSales} rowKey={(orderReturn) => orderReturn.id} empty={t("empty")} />
      ) : (
        <SupplierReturnHistory key={values.category + ":" + supplierRevision} category={values.category}
          tableColumns={has("Inventory.ViewCosts") ? supplierColumns : supplierColumns.filter(column => column.key !== "refund")} />
      )}

      {inspecting ? <InspectReturnDialog orderReturn={inspecting} onClose={() => setInspecting(null)} onDone={reloadSales} /> : null}
      {resale && canAgree && <ResaleAgreementDialog row={resale} onClose={() => setResale(null)} />}
      {rejecting ? <RejectReturnDialog orderReturn={rejecting} onClose={() => setRejecting(null)} onDone={reloadSales} /> : null}
      {openingManual ? <ManualReturnDialog onClose={() => setOpeningManual(false)} onDone={reloadSales} /> : null}
      {openingSupplier ? <SupplierReturnDialog onClose={() => setOpeningSupplier(false)} onDone={() => setSupplierRevision(n => n + 1)} /> : null}
    </>
  );
}
