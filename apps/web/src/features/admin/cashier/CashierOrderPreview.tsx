"use client";

import { beforeCoupon, lineAfterOffer } from "@/features/product/offer-rules";
import { OfferDetails } from "@/features/product/OfferDetails";
import { CheckCircle2, Package, Phone, User } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Dialog } from "@/components/ds/Dialog";
import { OrderBalance } from "../orders/OrderBalance";
import { PickupCash } from "../orders/PickupCash";
import { canCollectPickupCash } from "../orders/order-rules";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatDateTime, formatEgp } from "@/lib/format";
import { OrderInvoiceLinks } from "../orders/OrderInvoiceLinks";
import { hasInvoice, orderStatusKey, paymentStatusKey } from "../orders/order-rules";
import { usePermissions } from "../use-permissions";
import { useSerialReview } from "../orders/SerialReview";
import type { Order, SerialExceptions } from "../orders/orders-api";
import { isPickupWaiting } from "./cashier-rules";

interface CashierOrderPreviewProps {
  order: Order | null;
  onPaid: (order: Order) => void;
  onStale: () => void;
  onClose: () => void;
  onHandOver: (order: Order, exceptions: SerialExceptions, handleConflict: (error: unknown) => boolean) => Promise<"done" | "refresh" | "review">;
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
export function CashierOrderPreview({ order, onClose, onHandOver, onPaid, onStale }: CashierOrderPreviewProps) {
  const t = useTranslations("cashier");
  const tOrderStatus = useTranslations("admin.orders.statuses");
  const tPaymentStatus = useTranslations("admin.orders.paymentStatuses");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [busy, setBusy] = useState(false);

  const { has } = usePermissions();
  const canHandOver = !!order && isPickupWaiting(order) && (has("Sales.ApproveOrder") || has("Sales.FulfillStorePickup"));
  const allocate = order?.status === "New";
  const serials = useSerialReview(order, canHandOver && !allocate, busy);
  if (!order) return null;
  const unpaid = order.paymentStatus !== "Paid" && order.paymentStatus !== "Waived";

  async function confirm() {
    if (!order || busy || !serials.ready) return;
    setBusy(true);
    try {
      const result = await onHandOver(order, serials.exceptions, serials.handleConflict);
      if (result === "done") onClose();
      if (result === "refresh") serials.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={() => { if (!busy) onClose(); }}
      title={t("preview.title")}
      description={order.reference}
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
              <Button variant="primary" iconStart={CheckCircle2} disabled={!serials.ready} loading={busy} onClick={() => void confirm()}>
                {t(allocate ? "pickup.confirmForReview" : "pickup.confirmAction")}
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2.5">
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
        {!busy && canCollectPickupCash(order, has("Sales.CollectPickupCash") || has("Finance.VerifyPayment")) && (
          <PickupCash key={order.rowVersion} order={order} onUpdated={onPaid} onStale={onStale} />
        )}

        <div className="grid gap-3 rounded-2xl bg-surface p-3.5 ring-1 ring-border/70 sm:grid-cols-2">
          <div className="flex items-start gap-2.5">
            <User className="size-8 shrink-0 rounded-xl bg-primary-soft p-1.5 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-caption text-text-3">{t("lookup.customer")}</div>
              <div className="font-semibold text-text [overflow-wrap:anywhere]">{order.customerName}</div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Phone className="size-8 shrink-0 rounded-xl bg-primary-soft p-1.5 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-caption text-text-3">{t("preview.phone")}</div>
              <div dir="ltr" className="font-price font-semibold text-text">{order.phoneNumber}</div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 font-display text-body font-bold text-text">
            <Package className="size-5 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{t("preview.items", { count: order.items.length })}</span>
          </div>
          <ul className="divide-y divide-border rounded-2xl bg-surface ring-1 ring-border/70">
            {order.items.map((item) => (
              <li key={item.id} className="flex flex-col gap-1.5 px-3.5 py-3 text-small sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-text [overflow-wrap:anywhere]"><bdi>{item.name}</bdi></div>
                  <OfferDetails line={item} />
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-caption text-text-3">
                    <span dir="ltr" className="font-mono">{item.code}</span>
                    <span dir="ltr" className="rounded-xs bg-surface-2 px-1.5 py-0.5 font-price font-semibold text-text-2">
                      ×{item.quantity}
                    </span>
                  </div>
                </div>
                <div dir="ltr" className="shrink-0 self-end font-price font-bold text-text sm:self-center">
                  {formatEgp(lineAfterOffer(item), locale)}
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

        {(order.couponDiscount > 0 || order.deliveryFee > 0) && <div className="flex flex-col gap-1.5 px-1 text-small">
          <div className="flex items-center justify-between text-text-2">
            <span>{t("preview.subtotal")}</span>
            <span dir="ltr" className="font-price">{formatEgp(beforeCoupon(order), locale)}</span>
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
        </div>}
        <OrderBalance order={order} />
        {serials.panel}
      </div>
    </Dialog>
  );
}
