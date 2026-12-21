"use client";

import { useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { ORDER_STATUSES, orderStatusKey, paymentStatusKey, type OrderStatus, type PaymentStatus } from "./order-rules";

const STATUS_TONES: Record<OrderStatus, BadgeTone> = {
  New: "warning",
  Confirmed: "brand",
  Preparing: "brand",
  Shipped: "brand",
  Delivered: "success",
  Completed: "success",
  Cancelled: "danger"
};

const PAYMENT_TONES: Record<PaymentStatus, BadgeTone> = {
  Unpaid: "neutral",
  PendingVerification: "warning",
  Paid: "success",
  Refunded: "neutral",
  Waived: "neutral"
};

export function OrderStatusBadge({ status }: { status: string }) {
  const t = useTranslations("admin.orders.statuses");
  const key = orderStatusKey(status);
  return <Badge tone={STATUS_TONES[key]}>{t(key)}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: string }) {
  const t = useTranslations("admin.orders.paymentStatuses");
  const key = paymentStatusKey(status);
  return <Badge tone={PAYMENT_TONES[key]}>{t(key)}</Badge>;
}

/** The status filter as a segmented control (All + every status). */
export function OrderTabs({ active, onChange }: { active: string; onChange: (status: string) => void }) {
  const t = useTranslations("admin.orders");
  const tabs: ("" | OrderStatus)[] = ["", ...ORDER_STATUSES];
  return (
    <div role="group" aria-label={t("tabsLabel")} className="flex max-w-full gap-1 overflow-x-auto sm:flex-wrap rounded-2xl bg-surface p-1.5 shadow-xs ring-1 ring-border/70">
      {tabs.map((status) => (
        <button
          key={status || "all"}
          type="button"
          aria-pressed={active === status}
          onClick={() => onChange(status)}
          className={`flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-3 text-small transition-colors duration-150 ease-standard focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none ${
            active === status ? "bg-primary font-semibold text-on-primary" : "font-medium text-text-2 hover:bg-surface-3 hover:text-text"
          }`}
        >
          {t(`statuses.${status || "All"}`)}
        </button>
      ))}
    </div>
  );
}
