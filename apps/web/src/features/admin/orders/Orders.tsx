"use client";

import { Columns3, Download, List, UserRound, X } from "lucide-react";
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
import { useUrlFilters } from "../kit/use-url-filters";
import { usePermissions } from "../use-permissions";
import { BlacklistPanel } from "./BlacklistPanel";
import { OrderStatusBadge, OrderTabs, PaymentStatusBadge } from "./OrderBadges";
import { OrderDetail } from "./OrderDetail";
import { OrdersBoard } from "./OrdersBoard";
import { filterOrders, matchesOrderTodo, orderContent, orderTodoKey, ORDER_STATUSES, ORDER_CHANNELS, reservationState } from "./order-rules";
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
  const { state, reload } = useLoad(useCallback(() => fetchOrders(board ? "" : values.status), [board, values.status]), "orders");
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
            className={`min-h-8 font-price text-body font-bold tabular-nums transition-colors duration-150 ease-standard hover:text-link focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none [overflow-wrap:anywhere] md:whitespace-nowrap md:text-small ${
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
      phoneFull: true,
      header: t("columns.customer"),
      cell: (order) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
            <span className="flex min-w-0 items-center gap-1.5">
              <UserRound className="size-4 shrink-0 text-link" aria-hidden />
              <span className="min-w-0 font-semibold text-text [overflow-wrap:anywhere] md:max-w-44 md:truncate" title={order.customerName}><bdi>{order.customerName}</bdi></span>
            </span>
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
            <span dir="auto" className="min-w-0 [overflow-wrap:anywhere] [unicode-bidi:isolate] md:max-w-64 md:truncate" title={first}>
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
      cell: (order) => <bdi dir="ltr" className="font-price text-body font-bold tabular-nums text-text md:whitespace-nowrap">{formatEgp(order.total, locale)}</bdi>
    },
    { key: "status", header: t("columns.status"), cell: (order) => <OrderStatusBadge status={order.status} /> },
    { key: "payment", header: t("columns.payment"), cell: (order) => <PaymentStatusBadge status={order.paymentStatus} /> },
    {
      key: "reservation", header: t("columns.reservation"), cell: (order) => <ReservationCell order={order} />,
      phoneOmit: (order) => reservationState(order, new Date()).kind === "none"
    },
    {
      ...actionsColumn<Order>((order) => <RowAction kind="view" subject={order.reference} current={values.id === order.id} onClick={() => set({ id: order.id })} />),
      phoneDuplicateOf: "order"
    }
  ];

  return (
    <>
      <PageHeader
        compactActions
        title={t("title")}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <details className="relative sm:hidden">
              <summary aria-label={t("exportOptions")} title={t("exportOptions")} className="grid size-11 cursor-pointer list-none place-items-center rounded-xl border border-border text-text [&::-webkit-details-marker]:hidden">
                <Download className="size-5" aria-hidden="true" />
              </summary>
              <ReportPrintBar dataset="orders" pdfTitle={t("title")} />
            </details>
            <div className="hidden sm:block"><ReportPrintBar
              dataset="orders"
              pdfTitle={t("title")}
            /></div>
            <div role="group" aria-label={t("view.label")} className="flex rounded-2xl bg-surface-2/80 p-1 ring-1 ring-border/60 print:hidden">
              <Button size="sm" variant={board ? "ghost" : "primary"} iconStart={List} aria-pressed={!board} onClick={() => set({ view: "" })} className="max-sm:size-11 max-sm:p-0" title={t("view.table")} aria-label={t("view.table")}><span className="hidden sm:inline">{t("view.table")}</span></Button>
              <Button size="sm" variant={board ? "primary" : "ghost"} iconStart={Columns3} aria-pressed={board} onClick={() => set({ view: "board", status: "", todo: "" })} className="max-sm:size-11 max-sm:p-0" title={t("view.board")} aria-label={t("view.board")}><span className="hidden sm:inline">{t("view.board")}</span></Button>
            </div>
          </div>
        )}
      />
      {board ? null : <div className="hidden min-w-0 sm:block"><OrderTabs active={values.status} onChange={(status) => set({ status, id: "", todo: "" })} /></div>}
      {todo ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="warning">{t(`todo.${todo}`)}</Badge>
          <Button size="sm" variant="ghost" iconStart={X} onClick={() => set({ todo: "" })}>
            {t("todo.clear")}
          </Button>
        </div>
      ) : null}
      <FilterBar>
        <div className="min-w-0 basis-full sm:flex-1">
          <SearchBox fill label={t("search")} value={values.q} onChange={(q) => set({ q })} />
        </div>
        {!board && <div className="min-w-0 flex-1 sm:hidden [&_select]:w-full">
          <FilterSelect
            label={t("tabsLabel")} value={values.status}
            onChange={(status) => set({ status, id: "", todo: "" })}
            options={[{ value: "", label: t("allStatuses") }, ...ORDER_STATUSES.map(status => ({ value: status, label: t(`statuses.${status}`) }))]}
          />
        </div>}
        <div className="min-w-0 max-sm:flex-1 max-sm:[&_select]:w-full">
        <FilterSelect
          label={t("channelLabel")}
          value={values.channel}
          onChange={(channel) => set({ channel })}
          options={[{ value: "", label: t("channels.All") }, ...ORDER_CHANNELS.map((channel) => ({ value: channel, label: t(`channels.${channel}`) }))]}
        />
        </div>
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
