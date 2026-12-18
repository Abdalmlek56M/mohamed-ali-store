"use client";

import { CheckCircle2, Package, Phone, User } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Dialog } from "@/components/ds/Dialog";
import { Price } from "@/components/ds/Price";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatDateTime, formatEgp } from "@/lib/format";
import { OrderInvoiceLinks } from "../orders/OrderInvoiceLinks";
import { hasInvoice, orderStatusKey, paymentStatusKey } from "../orders/order-rules";
import type { Order } from "../orders/orders-api";
import { isPickupWaiting } from "./cashier-rules";

interface CashierOrderPreviewProps {
  order: Order | null;
  onClose: () => void;
  onHandOver: (order: Order) => Promise<boolean>;
}

function statusTone(status: string): BadgeTone {
  switch (status) {
    case "Delivered":
    case "Completed":
      return "success";
    case "Cancelled":
      return "danger";
    case "Preparing":
    case "Confirmed":
      return "brand";
    default:
      return "warning";
  }
}

/** Full order preview modal inside `/cashier` so staff verify items, customer, and payment before confirming pickup hand-over. */
export function CashierOrderPreview({ order, onClose, onHandOver }: CashierOrderPreviewProps) {
  const t = useTranslations("cashier");
  const tOrderStatus = useTranslations("admin.orders.statuses");
  const tPaymentStatus = useTranslations("admin.orders.paymentStatuses");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [busy, setBusy] = useState(false);

  if (!order) return null;

  const canHandOver = isPickupWaiting(order);
  const unpaid = order.paymentStatus !== "Paid" && order.paymentStatus !== "Waived";

  async function confirm() {
    if (!order || busy) return;
    setBusy(true);
    try {
      if (await onHandOver(order)) onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${t("preview.title")} · ${order.reference}`}
      size="lg"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {hasInvoice(order) ? <OrderInvoiceLinks order={order} /> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              {tCommon("close")}
            </Button>
            {canHandOver ? (
              <Button variant="primary" iconStart={CheckCircle2} loading={busy} onClick={() => void confirm()}>
                {t("pickup.confirmAction")}
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface-2 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone(order.status)}>{tOrderStatus(orderStatusKey(order.status))}</Badge>
            <Badge tone={order.paymentStatus === "Paid" ? "success" : "warning"}>
              {tPaymentStatus(paymentStatusKey(order.paymentStatus))}
            </Badge>
          </div>
          <span dir="ltr" className="font-price text-caption text-text-3">
            {formatDateTime(order.createdAtUtc, locale)}
          </span>
        </div>

        {canHandOver && unpaid ? (
          <Alert tone="warning">{t("preview.unpaidWarning")}</Alert>
        ) : null}

        <div className="grid gap-3 rounded-sm border border-border bg-surface p-3.5 sm:grid-cols-2">
          <div className="flex items-start gap-2.5">
            <User className="mt-0.5 size-4 shrink-0 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-caption text-text-3">{t("lookup.customer")}</div>
              <div className="font-semibold text-text [overflow-wrap:anywhere]">{order.customerName}</div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Phone className="mt-0.5 size-4 shrink-0 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-caption text-text-3">{t("preview.phone")}</div>
              <div dir="ltr" className="font-price font-semibold text-text">{order.phoneNumber}</div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-small font-semibold text-text">
            <Package className="size-4 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{t("preview.items", { count: order.items.length })}</span>
          </div>
          <ul className="divide-y divide-border rounded-sm border border-border bg-surface">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-small">
                <div className="min-w-0 flex-1">
                  <div dir="auto" className="font-medium text-text [overflow-wrap:anywhere]">{item.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-caption text-text-3">
                    <span dir="ltr" className="font-mono">{item.code}</span>
                    <span dir="ltr" className="rounded-xs bg-surface-2 px-1.5 py-0.5 font-price font-semibold text-text-2">
                      ×{item.quantity}
                    </span>
                  </div>
                </div>
                <div dir="ltr" className="shrink-0 font-price font-bold text-text">
                  {formatEgp(item.lineTotal, locale)}
                </div>
              </li>
            ))}
          </ul>
        </div>

        {order.notes ? (
          <div className="rounded-sm border border-border bg-surface-2 px-3.5 py-2.5 text-small text-text-2">
            <span className="font-semibold text-text">{t("preview.notes")}: </span>
            <span>{order.notes}</span>
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5 rounded-sm border border-border bg-surface-2 p-3.5 text-small">
          <div className="flex items-center justify-between text-text-2">
            <span>{t("preview.subtotal")}</span>
            <span dir="ltr" className="font-price">{formatEgp(order.subtotal, locale)}</span>
          </div>
          {order.couponDiscount > 0 ? (
            <div className="flex items-center justify-between text-success">
              <span>{t("preview.discount")}</span>
              <span dir="ltr" className="font-price">-{formatEgp(order.couponDiscount, locale)}</span>
            </div>
          ) : null}
          {order.deliveryFee > 0 ? (
            <div className="flex items-center justify-between text-text-2">
              <span>{t("preview.shipping")}</span>
              <span dir="ltr" className="font-price">{formatEgp(order.deliveryFee, locale)}</span>
            </div>
          ) : null}
          <div className="mt-1 flex items-center justify-between border-t border-border pt-2 font-semibold text-text">
            <span>{t("lookup.total")}</span>
            <Price amount={order.total} size="md" />
          </div>
        </div>
      </div>
    </Dialog>
  );
}
