"use client";

import { beforeCoupon } from "@/features/product/offer-rules";
import { OfferDetails } from "@/features/product/OfferDetails";
import { Banknote, MapPin, PackageSearch, Route, Truck, XCircle } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { CartLine, type CartLineData } from "@/components/ds/CartLine";
import { Dialog } from "@/components/ds/Dialog";
import { EmptyState } from "@/components/ds/EmptyState";
import { TextField } from "@/components/ds/TextField";
import { OrderSummary } from "@/components/ds/OrderSummary";
import { Price } from "@/components/ds/Price";
import { PaymentMarkChips } from "@/features/home/PaymentMarkChips";
import { OrderProgress } from "@/features/tracking/OrderProgress";
import { OrderFact, OrderFacts, OrderSection } from "@/features/tracking/OrderSection";
import { OrderWhatsAppLink, type OrderWhatsApp } from "@/features/tracking/OrderWhatsAppLink";
import { orderStatusKey } from "@/features/tracking/tracking-steps";
import { formatDate, joinValues } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { mediaUrl } from "@/lib/media";
import { cancelOrder, fetchOrder, type Order } from "./account-api";
import { LoadBoundary } from "./LoadBoundary";
import { OrderInvoiceLink } from "./OrderInvoiceLink";
import { isOpenOrder, onReceipt, orderBadgeTone, paymentMark, pieceCount } from "./order-view-rules";

function Items({ order }: { order: Order }) {
  const t = useTranslations("account.order");
  const lines: CartLineData[] = order.items.map((item, index) => ({
    id: String(index),
    name: item.name,
    imageSrc: item.thumbnailStorageKey ? mediaUrl(item.thumbnailStorageKey) : undefined,
    unitPrice: item.offerUnitPrice ?? item.unitPrice,
    quantity: item.quantity
  }));

  return (
    <section aria-labelledby="order-items-title" className="rounded-md border border-border bg-surface px-4 pt-4 md:px-5 md:pt-5">
      <h3 id="order-items-title" className="font-display text-h3 text-text">{t("items")}</h3>
      <div className="divide-y divide-border">
        {lines.map((line, index) => (
          <div key={line.id}>
            <CartLine line={line} readOnly />
            {order.items[index] ? <div className="empty:hidden pb-3"><OfferDetails line={order.items[index]} /></div> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function IconTile({ children }: { children: ReactNode }) {
  return <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-link">{children}</span>;
}

function Delivery({ order, pickupAddress }: { order: Order; pickupAddress: string | null }) {
  const t = useTranslations("account.order");
  const locale = useLocale();
  const pickup = order.fulfillmentMethod === "Pickup";
  const address = order.address
    ? joinValues([order.address.governorate, order.address.area, order.address.street, order.address.building, order.address.landmark], locale)
    : "";

  return (
    <OrderSection title={pickup ? t("pickupTitle") : t("deliveryTitle")}>
      <div className="flex items-start gap-3">
        <IconTile>{pickup ? <MapPin className="size-5" aria-hidden="true" /> : <Truck className="size-5" aria-hidden="true" />}</IconTile>
        <OrderFacts>
          <OrderFact label={pickup ? t("pickupFrom") : t("address")} wide>
            <span dir="auto">{pickup ? (pickupAddress ?? t("pickupShop")) : address || "—"}</span>
          </OrderFact>
          {order.deliveryTime && !pickup ? <OrderFact label={t("deliveryTime")}>{order.deliveryTime}</OrderFact> : null}
          {order.courierName ? <OrderFact label={t("courier")}>{order.courierName}</OrderFact> : null}
          {order.waybillNumber ? (
            <OrderFact label={t("waybill")}>
              <bdi dir="ltr" className="font-price tabular-nums">{order.waybillNumber}</bdi>
            </OrderFact>
          ) : null}
        </OrderFacts>
      </div>
    </OrderSection>
  );
}

function Payment({ order }: { order: Order }) {
  const t = useTranslations("account.order");
  const mark = paymentMark(order.paymentMethod);
  const open = isOpenOrder(order.status);

  return (
    <OrderSection title={t("payment")}>
      <div className="flex items-start gap-3">
        <IconTile><Banknote className="size-5" aria-hidden="true" /></IconTile>
        <OrderFacts>
          {mark ? (
            <OrderFact label={t("method")} wide>
              <PaymentMarkChips methods={[mark]} />
            </OrderFact>
          ) : null}
          <OrderFact label={t("paid")}><Price amount={order.paidAmount} size="sm" /></OrderFact>
          {order.refundedAmount > 0 ? <OrderFact label={t("refunded")}><Price amount={order.refundedAmount} size="sm" /></OrderFact> : null}
          {open && order.upfrontDue > 0 ? <OrderFact label={t("depositDue")}><Price amount={order.upfrontDue} size="sm" /></OrderFact> : null}
          {open ? <OrderFact label={t("remaining")}><Price amount={onReceipt(order)} size="sm" /></OrderFact> : null}
        </OrderFacts>
      </div>
    </OrderSection>
  );
}

function OrderBody({ order, whatsApp, pickupAddress, onCancelled }: { order: Order; whatsApp: OrderWhatsApp; pickupAddress: string | null; onCancelled: () => void }) {
  const t = useTranslations("account.order");
  const tStatus = useTranslations("orderStatus");
  const locale = useLocale();
  const delivery = order.fulfillmentMethod === "Delivery";
  const open = isOpenOrder(order.status);
  const canCancel = order.status === "New";
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  async function handleCancel() {
    setBusy(true);
    setCancelError(null);
    try {
      await cancelOrder(order.id, reason);
      setConfirmOpen(false);
      onCancelled();
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : t("cancel.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-display text-h2 font-bold text-text [overflow-wrap:anywhere]">
            {t.rich("heading", { reference: () => <bdi dir="ltr" className="inline-block max-w-full font-price text-h3 tabular-nums sm:text-h2">{order.reference}</bdi> })}
          </h2>
          <p className="text-body text-text-2">{t("placedOn", { date: formatDate(order.createdAtUtc, locale) })}</p>
        </div>
        <Badge tone={orderBadgeTone(order.status)}>{tStatus(orderStatusKey(order.status))}</Badge>
      </div>
      <OrderSection icon={Route} title={t("timeline")}>
        <OrderProgress status={order.status} fulfillmentMethod={order.fulfillmentMethod} timeline={order.timeline} />
      </OrderSection>
      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
          <Items order={order} />
          <Delivery order={order} pickupAddress={pickupAddress} />
          <Payment order={order} />
        </div>
        <div className="w-full lg:sticky lg:top-24 lg:w-96 lg:shrink-0">
          <OrderSummary
            itemCount={pieceCount(order.items)}
            subtotal={beforeCoupon(order)}
            shipping={delivery ? order.deliveryFee : 0}
            discount={order.couponDiscount > 0 ? order.couponDiscount : undefined}
            total={order.total}
            dueNow={open && order.upfrontDue > 0 ? order.upfrontDue : undefined}
            note={order.couponCode && order.couponDiscount > 0 ? t("couponUsed", { code: order.couponCode }) : undefined}
            action={
              <div className="flex flex-col gap-2">
                <OrderWhatsAppLink whatsApp={whatsApp} reference={order.reference} label={t("ask")} className="w-full" />
                <OrderInvoiceLink reference={order.reference} />
                <Button href={`/t/${order.trackingToken}`} variant="outline" iconStart={Truck} fullWidth>
                  {t("track")}
                </Button>
                {canCancel ? (
                  <Button
                    variant="outline"
                    iconStart={XCircle}
                    fullWidth
                    className="border-danger/40 text-danger hover:bg-danger-soft"
                    onClick={() => { setCancelError(null); setConfirmOpen(true); }}
                  >
                    {t("cancel.button")}
                  </Button>
                ) : null}
              </div>
            }
          />
        </div>
      </div>
      <Dialog
        open={confirmOpen}
        onClose={() => !busy && setConfirmOpen(false)}
        title={t("cancel.title")}
        description={t("cancel.description")}
        size="sm"
        footer={
          <>
            <Button variant="outline" disabled={busy} onClick={() => setConfirmOpen(false)}>
              {t("cancel.keep")}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void handleCancel()}>
              {t("cancel.confirm")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {cancelError ? <Alert tone="danger">{cancelError}</Alert> : null}
          <TextField
            label={t("cancel.reasonLabel")}
            placeholder={t("cancel.reasonPlaceholder")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={400}
          />
        </div>
      </Dialog>
    </div>
  );
}

/** One of the person's orders in full; a missing order says so. */
export function OrderDetail({ id, whatsApp, pickupAddress }: { id: string; whatsApp: OrderWhatsApp; pickupAddress: string | null }) {
  const t = useTranslations("account.order");
  const load = useCallback(() => fetchOrder(id), [id]);
  const { state, reload } = useLoad(load, undefined, { refetchOnReturn: true });

  return (
    <LoadBoundary state={state} reload={reload}>
      {(order) =>
        order ? (
          <OrderBody order={order} whatsApp={whatsApp} pickupAddress={pickupAddress} onCancelled={reload} />
        ) : (
          <EmptyState
            className="rounded-md border border-border bg-surface"
            icon={PackageSearch}
            title={t("notFound")}
            action={<Button href="/account" variant="outline">{t("back")}</Button>}
          />
        )
      }
    </LoadBoundary>
  );
}
