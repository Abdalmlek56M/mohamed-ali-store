"use client";

import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { formatDateTime, formatEgp } from "@/lib/format";
import { PaymentStatusBadge } from "./OrderBadges";
import { boardColumns, orderContent, type OrderStatus } from "./order-rules";
import type { Order } from "./orders-api";

const COLUMN_LIMIT = 30;

const ACCENT: Record<OrderStatus, string> = {
  New: "border-t-warning",
  Confirmed: "border-t-primary",
  Preparing: "border-t-primary",
  Shipped: "border-t-primary",
  Delivered: "border-t-success",
  Completed: "border-t-success",
  Cancelled: "border-t-danger"
};

/** The order pipeline as columns by status (the ERP view): each card opens the order, each column shows its count and value. */
export function OrdersBoard({ orders, openId, onOpen }: { orders: readonly Order[]; openId: string; onOpen: (id: string) => void }) {
  const t = useTranslations("admin.orders");
  const locale = useLocale();
  const columns = boardColumns(orders);

  return (
    <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-3">
      {columns.map(({ status, orders: list, total }) => (
        <section key={status} aria-label={t(`statuses.${status}`)} className="flex w-72 shrink-0 snap-start flex-col gap-2 rounded-md border border-border bg-surface-2 p-2.5">
          <header className={`flex items-center justify-between gap-2 rounded-sm border-t-2 bg-surface px-3 py-2 ${ACCENT[status]}`}>
            <span className="flex items-center gap-2 text-body font-semibold text-text">
              {t(`statuses.${status}`)}
              <span className="rounded-full bg-surface-3 px-2 py-0.5 font-price text-caption text-text-2">{list.length}</span>
            </span>
            <span dir="ltr" className="font-price text-caption text-text-2">{formatEgp(total, locale)}</span>
          </header>
          {list.length === 0 ? <p className="px-2 py-6 text-center text-small text-text-3">{t("board.empty")}</p> : null}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {list.slice(0, COLUMN_LIMIT).map((order) => {
              const { first, more } = orderContent(order);
              return (
                <li key={order.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(order.id)}
                    aria-current={openId === order.id ? "true" : undefined}
                    className={`flex w-full flex-col gap-2 rounded-md border bg-surface p-3 text-start transition-colors duration-120 ease-standard hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                      openId === order.id ? "border-primary" : "border-border"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span dir="ltr" className="font-price text-small font-bold text-text">{order.reference}</span>
                      <span dir="ltr" className="font-price text-small font-bold text-text">{formatEgp(order.total, locale)}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-small text-text">
                      <span className="font-medium">{order.customerName}</span>
                      {order.isBlacklisted ? <Badge tone="danger">{t("blacklisted")}</Badge> : null}
                    </span>
                    <span dir="auto" className="truncate text-caption text-text-2 [unicode-bidi:isolate]">
                      {first}
                      {more > 0 ? ` ${t("moreItems", { count: more })}` : ""}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <PaymentStatusBadge status={order.paymentStatus} />
                      <span dir="ltr" className="font-price text-caption text-text-3">{formatDateTime(order.createdAtUtc, locale)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {list.length > COLUMN_LIMIT ? <p className="text-center text-caption text-text-3">{t("board.more", { count: list.length - COLUMN_LIMIT })}</p> : null}
        </section>
      ))}
    </div>
  );
}
