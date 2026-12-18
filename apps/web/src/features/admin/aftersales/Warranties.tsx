"use client";

import { Ban, CalendarPlus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { ConditionBadge } from "@/components/ds/ConditionBadge";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { FilterBar, FilterSelect, SearchBox } from "../kit/FilterBar";
import { PageHeader } from "../kit/PageHeader";
import { Pager } from "../kit/Pager";
import { pageNumber } from "../kit/url-filters";
import { useUrlFilters } from "../kit/use-url-filters";
import { usePermissions } from "../use-permissions";
import { fetchWarranties, type Warranty } from "./aftersales-api";
import { canExtend, canVoid, endingSoon, warrantyStatusKey, warrantyTone, WARRANTY_STATUSES } from "./aftersales-rules";
import { ExtendWarrantyDialog, VoidWarrantyDialog } from "./WarrantyDialogs";

const FILTERS = { q: "", status: "", page: "1" };

/** ADM-Warranties: every warranty the shop gave, found by phone, serial, item code or invoice; extend or void from the row. */
export function Warranties() {
  const t = useTranslations("admin.warranties");
  const locale = useLocale();
  const { has } = usePermissions();
  const canManage = has("Sales.ProcessReturn");
  const { values, set } = useUrlFilters(FILTERS);
  const page = pageNumber(values.page);
  const { state, reload } = useLoad(
    useCallback(() => fetchWarranties({ q: values.q || undefined, status: values.status || undefined, page }), [values.q, values.status, page])
  );
  const [extending, setExtending] = useState<Warranty | null>(null);
  const [voiding, setVoiding] = useState<Warranty | null>(null);

  const tableState: Load<readonly Warranty[]> = useMemo(() => (state.status === "ready" ? { status: "ready", data: state.data.items } : state), [state]);

  const columns: Column<Warranty>[] = [
    {
      key: "item",
      header: t("columns.item"),
      phoneFull: true,
      cell: (warranty) => (
        <span className="flex flex-col items-start gap-0.5">
          <span dir="auto" className="max-w-64 truncate font-semibold text-text [unicode-bidi:isolate]">{warranty.name}</span>
          <span className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="font-price text-caption text-text-3">{warranty.code}</span>
            <ConditionBadge condition={warranty.condition === "New" ? "New" : "Used"} />
            {warranty.serialNumber ? <span dir="ltr" className="font-price text-caption text-text-2">S/N {warranty.serialNumber}</span> : null}
          </span>
        </span>
      )
    },
    {
      key: "customer",
      header: t("columns.customer"),
      cell: (warranty) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="font-medium text-text">{warranty.customerName ?? t("none")}</span>
          {warranty.phoneNumber ? <span dir="ltr" className="font-price text-caption text-text-3">{warranty.phoneNumber}</span> : null}
        </span>
      )
    },
    {
      key: "order",
      header: t("columns.order"),
      cell: (warranty) => (
        <span className="flex flex-col items-start gap-0.5">
          <Link href={`/admin/orders?id=${warranty.orderId}`} dir="ltr" className="font-price text-small font-bold text-link hover:underline">
            {warranty.orderReference}
          </Link>
          {warranty.invoiceNumber ? <span dir="ltr" className="font-price text-caption text-text-3">{warranty.invoiceNumber}</span> : null}
        </span>
      )
    },
    {
      key: "period",
      header: t("columns.period"),
      phoneFull: true,
      cell: (warranty) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="text-small font-semibold text-text">{warranty.label}</span>
          <span dir="ltr" className="font-price text-caption text-text-3 [unicode-bidi:isolate]">
            {formatDate(warranty.startsAtUtc, locale)} → {warranty.endsAtUtc ? formatDate(warranty.endsAtUtc, locale) : "—"}
          </span>
          {warranty.extendedMonths > 0 ? <span className="text-caption text-text-2">{t("extendedBy", { months: warranty.extendedMonths })}</span> : null}
        </span>
      )
    },
    {
      key: "status",
      header: t("columns.status"),
      cell: (warranty) => (
        <span className="flex flex-col items-start gap-1">
          <Badge tone={warrantyTone(warranty)}>{t(`statuses.${warrantyStatusKey(warranty.status)}`)}</Badge>
          {endingSoon(warranty) ? <span className="text-caption font-semibold text-warning">{t("daysLeft", { count: warranty.daysLeft ?? 0 })}</span> : null}
          {warranty.voidReason ? <span className="max-w-40 truncate text-caption text-text-3">{warranty.voidReason}</span> : null}
        </span>
      )
    }
  ];
  if (canManage) {
    columns.push(
      actionsColumn((warranty) => (
        <span className="flex flex-wrap gap-1.5">
          {canExtend(warranty) ? (
            <Button size="sm" variant="outline" iconStart={CalendarPlus} onClick={() => setExtending(warranty)}>{t("extend.action")}</Button>
          ) : null}
          {canVoid(warranty) ? (
            <Button
              size="sm"
              variant="outline"
              iconStart={Ban}
              onClick={() => setVoiding(warranty)}
              className="border-danger/35 bg-danger-soft/45 text-danger hover:border-danger hover:bg-danger-soft"
            >
              {t("void.action")}
            </Button>
          ) : null}
        </span>
      ))
    );
  }

  return (
    <>
      <PageHeader title={t("title")} />
      <FilterBar>
        <div className="flex items-end gap-1.5">
          <SearchBox label={t("search")} value={values.q} onChange={(q) => set({ q, page: "1" })} />
          <BarcodeScanButton onScan={(code) => set({ q: code, page: "1" })} className="mb-0.5 shrink-0" />
        </div>
        <FilterSelect
          label={t("columns.status")}
          value={values.status}
          onChange={(status) => set({ status, page: "1" })}
          options={[{ value: "", label: t("statuses.All") }, ...WARRANTY_STATUSES.map((status) => ({ value: status, label: t(`statuses.${status}`) }))]}
        />
      </FilterBar>
      <DataTable label={t("title")} columns={columns} state={tableState} onRetry={reload} rowKey={(warranty) => warranty.id} empty={t("empty")} />
      {state.status === "ready" ? (
        <Pager info={{ page: state.data.page, pageSize: state.data.pageSize, total: state.data.total }} onPage={(next) => set({ page: String(next) })} />
      ) : null}
      {extending ? <ExtendWarrantyDialog warranty={extending} onClose={() => setExtending(null)} onDone={reload} /> : null}
      {voiding ? <VoidWarrantyDialog warranty={voiding} onClose={() => setVoiding(null)} onDone={reload} /> : null}
    </>
  );
}
