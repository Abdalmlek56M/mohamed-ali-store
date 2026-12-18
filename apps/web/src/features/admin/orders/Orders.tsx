"use client";

import { Columns3, List, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { formatDateTime, formatEgp } from "@/lib/format";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { FilterBar, FilterSelect, SearchBox } from "../kit/FilterBar";
import { PageHeader } from "../kit/PageHeader";
import { ReportPrintBar } from "../kit/ReportPrintBar";
import { RowAction } from "../kit/RowAction";
import { datasetExportHref } from "../stocktake/stocktake-api";
import { useUrlFilters } from "../kit/use-url-filters";
import { usePermissions } from "../use-permissions";
import { BlacklistPanel } from "./BlacklistPanel";
import { OrderStatusBadge, OrderTabs, PaymentStatusBadge } from "./OrderBadges";
import { OrderDetail } from "./OrderDetail";
import { OrdersBoard } from "./OrdersBoard";
import { filterOrders, matchesOrderTodo, orderContent, orderTodoKey, ORDER_CHANNELS, reservationState } from "./order-rules";
import { fetchOrders, type Order } from "./orders-api";

const FILTERS = { status: "", channel: "", q: "", id: "", todo: "", view: "" };

/** The API returns the newest orders only, up to this many. */
const LIST_LIMIT = 300;

function ReservationCell({ order }: { order: Order }) {
  const t = useTranslations("admin.orders");
  const state = reservationState(order, new Date());
  if (state.kind === "held") return <span className="inline-block min-w-24 whitespace-nowrap text-small text-text">{t("reservation.held", { hours: state.hoursLeft })}</span>;
  if (state.kind === "expired") return <span className="inline-block min-w-24 whitespace-nowrap text-small font-semibold text-danger">{t("reservation.expired")}</span>;
  return <span className="text-text-3">{t("none")}</span>;
}

/** ADM-Orders: the order list with status tabs, the selected order in a drawer over the list, and the blacklist. */
export function Orders() {
  const t = useTranslations("admin.orders");
  const locale = useLocale();
  const { has } = usePermissions();
  const { values, set } = useUrlFilters(FILTERS);
  const board = values.view === "board";
  const { state, reload } = useLoad(useCallback(() => fetchOrders(board ? "" : values.status), [board, values.status]));
  // Bumped when the blacklist changes: the open order and the panel read it again.
  const [blacklistVersion, setBlacklistVersion] = useState(0);

  const todo = orderTodoKey(values.todo);
  const tableState: Load<readonly Order[]> = useMemo(
    () => (state.status === "ready" ? { status: "ready", data: filterOrders(state.data, values).filter((order) => matchesOrderTodo(order, todo)) } : state),
    [state, values, todo]
  );
  const blacklistChanged = () => {
    setBlacklistVersion((version) => version + 1);
    reload();
  };

  const columns: Column<Order>[] = [
    {
      key: "order",
      header: t("columns.order"),
      cell: (order) => (
        <span className="flex flex-col items-start gap-0.5">
          <button
            type="button"
            dir="ltr"
            aria-current={values.id === order.id ? "true" : undefined}
            onClick={() => set({ id: order.id })}
            className={`min-h-8 whitespace-nowrap font-price text-small font-bold transition-colors duration-120 ease-standard hover:text-link hover:underline ${
              values.id === order.id ? "text-link" : "text-text"
            }`}
          >
            {order.reference}
          </button>
          <span dir="ltr" className="whitespace-nowrap font-price text-caption text-text-3">
            {formatDateTime(order.createdAtUtc, locale)}
          </span>
        </span>
      )
    },
    {
      key: "customer",
      header: t("columns.customer"),
      cell: (order) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="whitespace-nowrap font-medium text-text">{order.customerName}</span>
            {order.isBlacklisted ? <Badge tone="danger">{t("blacklisted")}</Badge> : null}
          </span>
          <span className="whitespace-nowrap text-caption text-text-3">{t(`channels.${order.channel === "Store" ? "Store" : "Online"}`)}</span>
        </span>
      )
    },
    {
      key: "content",
      header: t("columns.content"),
      cell: (order) => {
        const { first, more } = orderContent(order);
        return (
          <span className="flex items-center gap-1.5">
            <span dir="auto" className="max-w-64 truncate [unicode-bidi:isolate]">
              {first}
            </span>
            {more > 0 ? (
              <span dir="ltr" className="shrink-0 rounded-xs bg-surface-2 px-1.5 py-0.5 font-price text-caption font-semibold text-text-2">
                {t("moreItems", { count: more })}
              </span>
            ) : null}
          </span>
        );
      }
    },
    {
      key: "total",
      header: t("columns.total"),
      cell: (order) => <span className="whitespace-nowrap font-price font-bold text-text">{formatEgp(order.total, locale)}</span>
    },
    { key: "status", header: t("columns.status"), cell: (order) => <OrderStatusBadge status={order.status} /> },
    { key: "payment", header: t("columns.payment"), cell: (order) => <PaymentStatusBadge status={order.paymentStatus} /> },
    { key: "reservation", header: t("columns.reservation"), cell: (order) => <ReservationCell order={order} /> },
    actionsColumn((order) => <RowAction kind="view" subject={order.reference} current={values.id === order.id} onClick={() => set({ id: order.id })} />)
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <ReportPrintBar
              dataset="orders"
              pdfTitle={t("title")}
              excelHref={datasetExportHref("orders", "xlsx")}
              xmlHref={datasetExportHref("orders", "xml")}
              csvHref={datasetExportHref("orders", "csv")}
            />
            <div role="group" aria-label={t("view.label")} className="flex rounded-2xl bg-surface-2/80 p-1 ring-1 ring-border/60 print:hidden">
              <Button size="sm" variant={board ? "ghost" : "primary"} iconStart={List} aria-pressed={!board} onClick={() => set({ view: "" })}>{t("view.table")}</Button>
              <Button size="sm" variant={board ? "primary" : "ghost"} iconStart={Columns3} aria-pressed={board} onClick={() => set({ view: "board", status: "", todo: "" })}>{t("view.board")}</Button>
            </div>
          </div>
        )}
      />
      {board ? null : <OrderTabs active={values.status} onChange={(status) => set({ status, id: "", todo: "" })} />}
      {todo ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="warning">{t(`todo.${todo}`)}</Badge>
          <Button size="sm" variant="ghost" iconStart={X} onClick={() => set({ todo: "" })}>
            {t("todo.clear")}
          </Button>
        </div>
      ) : null}
      <FilterBar>
        <SearchBox label={t("search")} value={values.q} onChange={(q) => set({ q })} />
        <FilterSelect
          label={t("channelLabel")}
          value={values.channel}
          onChange={(channel) => set({ channel })}
          options={[{ value: "", label: t("channels.All") }, ...ORDER_CHANNELS.map((channel) => ({ value: channel, label: t(`channels.${channel}`) }))]}
        />
      </FilterBar>
      {board && tableState.status === "ready" ? (
        <OrdersBoard orders={tableState.data} openId={values.id} onOpen={(id) => set({ id })} />
      ) : (
      <DataTable label={t("title")} columns={columns} state={tableState} onRetry={reload} rowKey={(order) => order.id} empty={t("empty")} onRowClick={(order) => set({ id: order.id })} />
      )}
      {state.status === "ready" && state.data.length >= LIST_LIMIT ? (
        <p className="text-small text-text-3">{t("newestOnly", { count: LIST_LIMIT })}</p>
      ) : null}
      <Drawer open={values.id !== ""} onClose={() => set({ id: "" })} title={t("detail.heading")} side="end" wide>
        {values.id ? (
          <OrderDetail
            key={`${values.id}-${blacklistVersion}`}
            id={values.id}
            onClose={() => set({ id: "" })}
            onChanged={reload}
            onBlacklistChanged={blacklistChanged}
          />
        ) : null}
      </Drawer>
      {has("Sales.ViewCustomerContact") ? <BlacklistPanel reloadKey={blacklistVersion} onChanged={blacklistChanged} canManage={has("Sales.ApproveOrder")} /> : null}
    </>
  );
}
