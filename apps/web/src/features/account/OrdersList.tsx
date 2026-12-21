"use client";

import { CircleCheck, Hourglass, Package, ShoppingBag } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { DataTable, type DataColumn } from "@/components/ds/DataTable";
import { EmptyState } from "@/components/ds/EmptyState";
import { Pagination } from "@/components/ds/Pagination";
import { Price } from "@/components/ds/Price";
import { StatCard } from "@/components/ds/StatCard";
import { Link } from "@/i18n/navigation";
import { orderStatusKey } from "@/features/tracking/tracking-steps";
import { formatDate } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchOrders, type Order } from "./account-api";
import { CouponHistory } from "./CouponHistory";
import { LoadBoundary } from "./LoadBoundary";
import { orderBadgeTone, orderStats, ORDERS_PAGE_SIZE, pageOf, pieceCount } from "./order-view-rules";

function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("orderStatus");
  const key = orderStatusKey(status);
  return <Badge tone={orderBadgeTone(status)}>{t(key)}</Badge>;
}

function OrderNumber({ order }: { order: Order }) {
  return (
    <Link href={`/account/orders/${order.id}`} className="min-w-0 font-price font-semibold text-link [overflow-wrap:anywhere] hover:text-primary-hover">
      <bdi dir="ltr">{order.reference}</bdi>
    </Link>
  );
}

function ViewButton({ order }: { order: Order }) {
  const t = useTranslations("account.orders");
  return (
    <Button href={`/account/orders/${order.id}`} variant="outline" size="sm">
      {t("view")}
    </Button>
  );
}

function OrderCard({ order }: { order: Order }) {
  const t = useTranslations("account.orders");
  const locale = useLocale();
  return (
    <li className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <OrderNumber order={order} />
        <StatusBadge status={order.status} />
      </div>
      <p className="text-small text-text-2">
        {formatDate(order.createdAtUtc, locale)} · {t("itemCount", { count: pieceCount(order.items) })}
      </p>
      <div className="flex items-center justify-between gap-3">
        <Price amount={order.total} />
        <ViewButton order={order} />
      </div>
    </li>
  );
}

function Orders({ orders }: { orders: Order[] }) {
  const t = useTranslations("account.orders");
  const locale = useLocale();
  const [requested, setRequested] = useState(1);
  const { rows, page } = pageOf(orders, requested, ORDERS_PAGE_SIZE);

  const columns: DataColumn<Order>[] = [
    { id: "reference", header: t("columns.order"), cell: (order) => <OrderNumber order={order} /> },
    { id: "date", header: t("columns.date"), cell: (order) => formatDate(order.createdAtUtc, locale) },
    { id: "items", header: t("columns.items"), cell: (order) => <span className="font-price tabular-nums">{pieceCount(order.items)}</span> },
    { id: "status", header: t("columns.status"), cell: (order) => <StatusBadge status={order.status} /> },
    { id: "total", header: t("columns.total"), align: "end", cell: (order) => <Price amount={order.total} size="sm" className="items-end" /> },
    { id: "view", header: t("columns.view"), align: "end", cell: (order) => <ViewButton order={order} /> }
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="hidden md:block">
        <DataTable label={t("title")} columns={columns} rows={rows} getRowId={(order) => order.id} />
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {rows.map((order) => (
          <OrderCard key={order.id} order={order} />
        ))}
      </ul>
      {orders.length > ORDERS_PAGE_SIZE ? <Pagination page={page} pageSize={ORDERS_PAGE_SIZE} total={orders.length} onPageChange={setRequested} /> : null}
    </div>
  );
}

function Overview({ orders }: { orders: Order[] }) {
  const t = useTranslations("account.orders");
  const stats = orderStats(orders);

  if (orders.length === 0) {
    return (
      <EmptyState
        className="rounded-md border border-border bg-surface"
        icon={Package}
        title={t("empty")}
        description={t("emptyHint")}
        action={<Button href="/products" iconStart={ShoppingBag}>{t("shop")}</Button>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <StatCard compactMobile label={t("stats.orders")} value={String(stats.total)} icon={Package} />
        <StatCard compactMobile label={t("stats.inProgress")} value={String(stats.inProgress)} icon={Hourglass} />
        <StatCard compactMobile label={t("stats.delivered")} value={String(stats.delivered)} icon={CircleCheck} />
      </div>
      <section aria-labelledby="orders-title" className="flex flex-col gap-3">
        <h2 id="orders-title" className="font-display text-h3 text-text">{t("title")}</h2>
        <Orders orders={orders} />
      </section>
    </div>
  );
}

/** The account overview: three figures, then the person's orders (newest first, the API's order) as a table or cards. */
export function OrdersList() {
  const { state, reload } = useLoad(fetchOrders, undefined, { refetchOnReturn: true });

  return (
    <div className="flex flex-col gap-8">
      <LoadBoundary state={state} reload={reload}>
        {(orders) => <Overview orders={orders} />}
      </LoadBoundary>
      <CouponHistory />
    </div>
  );
}
