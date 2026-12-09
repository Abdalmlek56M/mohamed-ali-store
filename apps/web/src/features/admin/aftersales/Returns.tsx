"use client";

import { Ban, ClipboardCheck } from "lucide-react";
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
import { fetchReturns, type OrderReturn } from "./aftersales-api";
import { canInspect, returnStatusKey, returnTone, RETURN_STATUSES, type ReturnStatus } from "./aftersales-rules";
import { InspectReturnDialog, RejectReturnDialog } from "./ReturnDialogs";

const FILTERS = { status: "PendingInspection" };

/** ADM-Returns: units customers brought back, waiting for inspection first; the inspector classifies the unit and pays the refund, or rejects the return. */
export function Returns() {
  const t = useTranslations("admin.returns");
  const locale = useLocale();
  const { has } = usePermissions();
  const canProcess = has("Sales.ProcessReturn");
  const { values, set } = useUrlFilters(FILTERS);
  const { state, reload } = useLoad(useCallback(() => fetchReturns(values.status), [values.status]));
  const [inspecting, setInspecting] = useState<OrderReturn | null>(null);
  const [rejecting, setRejecting] = useState<OrderReturn | null>(null);

  const tableState: Load<readonly OrderReturn[]> = useMemo(
    () => (state.status === "ready" ? { status: "ready", data: [...state.data].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc)) } : state),
    [state]
  );

  const tabs: ("" | ReturnStatus)[] = ["", ...RETURN_STATUSES];
  const columns: Column<OrderReturn>[] = [
    {
      key: "date",
      header: t("columns.date"),
      cell: (orderReturn) => <span dir="ltr" className="whitespace-nowrap font-price text-small text-text">{formatDateTime(orderReturn.createdAtUtc, locale)}</span>
    },
    {
      key: "order",
      header: t("columns.order"),
      cell: (orderReturn) => (
        <Link href={`/admin/orders?id=${orderReturn.orderId}`} className="text-small font-semibold text-link hover:underline">{t("openOrder")}</Link>
      )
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
      cell: (orderReturn) => (
        <span className="flex flex-col items-start gap-1">
          <Badge tone={returnTone(orderReturn.status)}>{t(`statuses.${returnStatusKey(orderReturn.status)}`)}</Badge>
          {orderReturn.inspectionCondition ? <span className="text-caption text-text-2">{orderReturn.inspectionCondition}</span> : null}
          {orderReturn.inspectionNotes ? <span className="max-w-48 truncate text-caption text-text-3">{orderReturn.inspectionNotes}</span> : null}
        </span>
      )
    }
  ];
  if (canProcess) {
    columns.push(
      actionsColumn((orderReturn) =>
        canInspect(orderReturn) ? (
          <span className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="primary" iconStart={ClipboardCheck} onClick={() => setInspecting(orderReturn)}>{t("inspect.action")}</Button>
            <Button size="sm" variant="ghost" iconStart={Ban} onClick={() => setRejecting(orderReturn)}>{t("reject.action")}</Button>
          </span>
        ) : null
      )
    );
  }

  return (
    <>
      <PageHeader title={t("title")} />
      <div role="group" aria-label={t("tabsLabel")} className="flex max-w-full flex-wrap gap-1 rounded-md border border-border bg-surface p-1">
        {tabs.map((status) => (
          <button
            key={status || "all"}
            type="button"
            aria-pressed={values.status === status}
            onClick={() => set({ status })}
            className={`flex h-9 items-center whitespace-nowrap rounded-sm px-3 text-small transition-colors duration-120 ease-standard ${
              values.status === status ? "bg-primary font-semibold text-on-primary" : "font-medium text-text-2 hover:bg-surface-3 hover:text-text"
            }`}
          >
            {t(`statuses.${status || "All"}`)}
          </button>
        ))}
      </div>
      <DataTable label={t("title")} columns={columns} state={tableState} onRetry={reload} rowKey={(orderReturn) => orderReturn.id} empty={t("empty")} />
      {inspecting ? <InspectReturnDialog orderReturn={inspecting} onClose={() => setInspecting(null)} onDone={reload} /> : null}
      {rejecting ? <RejectReturnDialog orderReturn={rejecting} onClose={() => setRejecting(null)} onDone={reload} /> : null}
    </>
  );
}
