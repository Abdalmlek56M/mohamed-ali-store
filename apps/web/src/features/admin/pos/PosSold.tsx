"use client";

import { Eye, Plus, Truck } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { formatEgp } from "@/lib/format";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { useSerialReview } from "../orders/SerialReview";
import { OrderInvoiceLinks } from "../orders/OrderInvoiceLinks";
import { OrderStatusBadge } from "../orders/OrderBadges";
import { fetchOrder, setOrderStatus, type Order } from "../orders/orders-api";

interface PosSoldProps {
  order: Order;
  /** Staff who can move an order along may hand a store sale over right here. */
  canDeliver: boolean;
  onNewSale: () => void;
}

function Figure({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-caption text-text-2">{label}</dt>
      <dd className={`m-0 text-start font-bold ${mono ? "font-price" : ""}`}>
        {mono ? <span dir="ltr" className="inline-block [unicode-bidi:isolate]">{value}</span> : value}
      </dd>
    </div>
  );
}

/** What the sale became: its numbers, the way to the order, and (for a confirmed pickup sale) "hand over and print the invoice". */
export function PosSold({ order: sold, canDeliver, onNewSale }: PosSoldProps) {
  const t = useTranslations("admin.pos.sold");
  const locale = useLocale();
  const submit = useSubmit();
  const [order, setOrder] = useState<Order>(sold);
  const canHandOver = canDeliver && (order.status === "Confirmed" || order.status === "Preparing") && order.fulfillmentMethod === "Pickup";

  const serials = useSerialReview(order, canHandOver, submit.busy);

  /** Preparing, then Delivered (the server issues the invoice and the warranty then); the order keeps whatever step succeeded. */
  const handOver = () => submit.run(async () => {
    try {
      const preparing = order.status === "Preparing"
        ? order
        : await setOrderStatus(order.id, "Preparing", null, order.rowVersion);
      setOrder(preparing);
      setOrder(await setOrderStatus(order.id, "Delivered", null, preparing.rowVersion, serials.exceptions));
    } catch (error) {
      if (serials.handleConflict(error)) throw error;
      // A lost response may hide a completed transition. Never replay it automatically.
      const current = await fetchOrder(order.id).then(result => result.order, () => null);
      if (current) setOrder(current);
      if (current?.status !== "Delivered") { serials.refresh(); throw error; }
    }
  }, t("delivered"));

  return (
    <section className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-6 shadow-sm">
      <h2 className="m-0 font-display text-h3 text-text">{sold.status === "New" ? t("pending") : t("confirmed")}</h2>
      <dl className="m-0 grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Figure label={t("reference")} value={order.reference} mono />
        <div className="flex flex-col gap-1">
          <dt className="text-caption text-text-2">{t("status")}</dt>
          <dd className="m-0"><OrderStatusBadge status={order.status} /></dd>
        </div>
        <Figure label={t("total")} value={formatEgp(order.total, locale)} mono />
        <Figure label={t("paid")} value={formatEgp(order.paidAmount, locale)} mono />
        <Figure label={t("remaining")} value={formatEgp(order.remaining, locale)} mono />
      </dl>
      {serials.panel}
      <FormMessage message={submit.errors.general} />
      <div className="flex flex-wrap gap-2">
        {canHandOver ? <Button variant="primary" iconStart={Truck} disabled={!serials.ready} loading={submit.busy} onClick={() => void handOver()}>{t(order.status === "Preparing" ? "resumeDelivery" : "deliver")}</Button> : null}
        {order.status === "Delivered" ? <OrderInvoiceLinks order={order} /> : null}
        <Button href={`/admin/orders?id=${order.id}`} variant="outline" iconStart={Eye}>{t("openOrder")}</Button>
        <Button variant="secondary" iconStart={Plus} onClick={onNewSale}>{t("newSale")}</Button>
      </div>
      {submit.dialog}
    </section>
  );
}
