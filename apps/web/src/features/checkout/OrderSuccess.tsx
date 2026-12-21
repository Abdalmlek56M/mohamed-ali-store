"use client";

import { beforeCoupon, lineAfterOffer, previousLineAmount } from "@/features/product/offer-rules";
import { OfferDetails } from "@/features/product/OfferDetails";
import { CalendarDays, CircleCheck, CreditCard, Hash, MapPin, PackageSearch, ShoppingBag, Truck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Amount } from "@/components/ds/Amount";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Price } from "@/components/ds/Price";
import { Skeleton } from "@/components/ds/Skeleton";
import { ICON_STROKE } from "@/components/ds/variants";
import { useSession } from "@/features/auth/use-session";
import { OrderWhatsAppLink, type OrderWhatsApp } from "@/features/tracking/OrderWhatsAppLink";
import { displayPhone } from "@/lib/contact";
import { formatDate, formatEgp } from "@/lib/format";
import { useMounted } from "@/lib/hooks/use-mounted";
import { readLastOrder, type PlacedOrder } from "./last-order";
import { depositOf, isTransfer } from "./order-rules";
import { TransferInstructions } from "./TransferInstructions";

/** The three things that happen after the order, worded for what this order is (pickup or delivery, deposit or not). */
function NextSteps({ order }: { order: PlacedOrder }) {
  const t = useTranslations("orderSuccess.steps");
  const locale = useLocale();
  const pickup = order.fulfillmentMethod === "Pickup";
  const deposit = depositOf(order.upfrontAmount, order.deliveryFee);
  const steps = [
    {
      title: t("confirmTitle"),
      body: [
        t("confirm"),
        !pickup && order.deliveryFee > 0 ? t("confirmShipping") : "",
        deposit > 0 ? t("confirmDeposit", { amount: formatEgp(deposit, locale) }) : ""
      ].filter(Boolean).join(" ")
    },
    { title: t("prepareTitle"), body: t("prepare") },
    { title: pickup ? t("pickupTitle") : t("shipTitle"), body: pickup ? t("pickup") : t("ship") }
  ];

  return (
    <section aria-labelledby="next-steps-title" className="rounded-2xl border-0 bg-surface p-5 shadow-sm md:p-6">
      <h2 id="next-steps-title" className="mb-4 font-display text-h3 text-text">{t("title")}</h2>
      <ol className="flex flex-col">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="relative flex items-start gap-3.5 pb-5 last:pb-0 after:absolute after:start-4 after:top-9 after:bottom-1 after:w-px after:-translate-x-1/2 after:bg-border last:after:hidden rtl:after:translate-x-1/2"
          >
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft font-price text-small font-bold tabular-nums text-link ring-1 ring-link/20">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="flex flex-col gap-0.5 pt-0.5">
              <span className="text-body font-semibold text-text">{step.title}</span>
              <span className="text-small leading-relaxed text-text-2">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Rich, structured Order Confirmation page inspired by leading modern hardware stores. */
export function OrderSuccess({ whatsApp, transferInstructions }: { whatsApp: OrderWhatsApp; transferInstructions: string | null }) {
  const t = useTranslations("orderSuccess");
  const tp = useTranslations("checkout.payment");
  const tf = useTranslations("checkout.fulfillment");
  const tds = useTranslations("ds");
  const locale = useLocale();
  const isAr = locale === "ar";
  const session = useSession();
  const mounted = useMounted();

  if (!mounted) return <Skeleton variant="block" className="h-96 w-full rounded-2xl" />;
  const order = readLastOrder();

  if (!order) {
    return (
      <EmptyState
        className="rounded-2xl border-0 bg-surface shadow-xs"
        icon={PackageSearch}
        title={t("missing")}
        description={t("missingHint")}
        action={<Button href="/products" iconStart={ShoppingBag} className="rounded-xl">{t("browse")}</Button>}
      />
    );
  }

  const transfer = isTransfer(order.paymentMethod);
  const payByTransfer = transferInstructions !== null && transfer;
  const delivery = order.fulfillmentMethod === "Delivery";
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const placedDate = order.createdAtUtc ? formatDate(order.createdAtUtc, locale) : formatDate(new Date().toISOString(), locale);
  const paymentLabel =
    order.paymentMethod === "CashOnDelivery" || order.paymentMethod === "InstaPay" || order.paymentMethod === "Wallet" || order.paymentMethod === "BankTransfer"
      ? tp(`methods.${order.paymentMethod}`)
      : order.paymentMethod;
  const fulfillmentLabel = delivery ? tf("delivery") : tf("pickup");
  const formatAddr = (val: string) =>
    isAr ? val.replace(/\bFloor\s+/gi, "الدور ").replace(/\bApt\s+/gi, "شقة ") : val;
  const addressParts = order.address
    ? [order.address.governorate, order.address.area, order.address.street, order.address.building, order.address.landmark]
        .filter((part): part is string => Boolean(part))
        .map(formatAddr)
    : [];

  return (
    <div className="animate-fade-in mx-auto flex w-full max-w-4xl flex-col gap-6">
      {/* Main Confirmation Card */}
      <section className="flex flex-col items-center gap-5 rounded-3xl bg-surface px-5 py-8 text-center shadow-sm sm:px-8 sm:py-10">
        <span className="inline-flex size-16 items-center justify-center rounded-full bg-success-soft text-success ring-4 ring-success/15">
          <CircleCheck className="size-9" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>

        <div className="flex flex-col gap-1.5">
          {transfer && order.receiptUpload === "sent" ? (
            <span className="text-small font-semibold text-link">
              {t("receiptSent")}
            </span>
          ) : null}
          <h1 className="font-display text-h1 text-text">{t("title")}</h1>
          <p className="mx-auto max-w-prose text-body text-text-2">
            {t.rich("lead", {
              phone: () => <bdi dir="ltr" className="font-price font-bold tabular-nums text-text">{displayPhone(order.phoneNumber)}</bdi>
            })}
          </p>
        </div>

        {transfer && order.receiptUpload === "failed" ? (
          <Alert tone="warning" className="w-full text-start">
            {t("receiptFailed")}
          </Alert>
        ) : null}

        {/* 4 Summary Stat Pills (Order #, Date, Total, Payment & Fulfillment) */}
        <div className="grid w-full grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
          <div className="flex flex-col items-center gap-1 rounded-2xl bg-surface-2/80 p-3.5 ring-1 ring-border/60">
            <span className="inline-flex items-center gap-1 text-caption font-medium text-text-3">
              <Hash className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {t("orderNumber")}
            </span>
            <bdi dir="ltr" className="max-w-full font-price text-caption font-bold text-link [overflow-wrap:anywhere] sm:text-body">{order.reference}</bdi>
          </div>

          <div className="flex flex-col items-center gap-1 rounded-2xl bg-surface-2/80 p-3.5 ring-1 ring-border/60">
            <span className="inline-flex items-center gap-1 text-caption font-medium text-text-3">
              <CalendarDays className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {t("dateLabel")}
            </span>
            <span className="text-small font-bold text-text">{placedDate}</span>
          </div>

          <div className="flex flex-col items-center gap-1 rounded-2xl bg-surface-2/80 p-3.5 ring-1 ring-border/60">
            <span className="text-caption font-medium text-text-3">{tds("total")}</span>
            <Price amount={order.total} size="sm" />
          </div>

          <div className="flex flex-col items-center gap-1 rounded-2xl bg-surface-2/80 p-3.5 ring-1 ring-border/60">
            <span className="inline-flex items-center gap-1 text-caption font-medium text-text-3">
              <CreditCard className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {t("paymentLabel")}
            </span>
            <span className="line-clamp-1 text-small font-bold text-text">{paymentLabel}</span>
            <span className="text-[11px] text-text-3">{fulfillmentLabel}</span>
          </div>
        </div>

        {/* Transfer notice when relevant */}
        {payByTransfer ? (
          <Alert tone="info" title={tp("transferTitle")} className="w-full text-start">
            <TransferInstructions text={transferInstructions} />
            {order.upfrontDue > 0 ? (
              <p className="mt-2 font-semibold text-text">
                {tds("dueNow")}: <Amount amount={order.upfrontDue} className="text-text" />
              </p>
            ) : null}
          </Alert>
        ) : null}

        {/* Itemized Order Details Table */}
        <div className="w-full overflow-hidden rounded-2xl border border-border/70 text-start">
          <div className="flex items-center justify-between border-b border-border/60 bg-surface-2/60 px-4 py-3">
            <h2 className="font-display text-h4 font-bold text-text">{tds("orderSummary")}</h2>
            <span className="rounded-full bg-primary-soft/80 px-2.5 py-0.5 font-price text-caption font-semibold text-link">
              {tds("items", { count: itemCount })}
            </span>
          </div>
          <ul className="divide-y divide-border/60 px-4">
            {order.items.map((item, index) => (
              <li key={`${item.code}-${index}`} className="flex items-center justify-between gap-4 py-3.5">
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <p dir="auto" className="w-full text-start text-body font-bold text-text">
                    <bdi>{item.name}</bdi>
                  </p>
                  {item.quantity > 1 ? <OfferDetails line={item} /> : item.offerUnitPrice != null ? (
                    <bdi className="text-caption font-medium text-success [overflow-wrap:anywhere]">{isAr ? item.offerTitleAr : item.offerTitleEn}</bdi>
                  ) : null}
                  <span className="inline-flex items-center rounded-full bg-surface-2 px-2.5 py-0.5 font-price text-caption font-semibold text-text-2">
                    {t("quantityLabel", { count: item.quantity })}
                  </span>
                </div>
                <Price amount={lineAfterOffer(item)} previousAmount={item.quantity === 1 ? previousLineAmount(item) : undefined} size="md" className="min-w-0 max-w-[45%] items-end [&>div]:justify-end" />
              </li>
            ))}
          </ul>
          <dl className="flex flex-col gap-2 border-t border-border/70 bg-surface-2/40 px-4 py-3.5 text-small">
            <div className="flex items-center justify-between">
              <dt className="text-text-2">{tds("subtotal")}</dt>
              <dd><Price amount={beforeCoupon(order)} size="sm" /></dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-text-2">{tds("shipping")}</dt>
              <dd>
                {delivery && order.deliveryFee > 0 ? (
                  <Price amount={order.deliveryFee} size="sm" />
                ) : (
                  <span className="font-semibold text-success">{tds("free")}</span>
                )}
              </dd>
            </div>
            {order.couponDiscount > 0 ? (
              <div className="flex items-center justify-between text-success">
                <dt>{tds("discount")}{order.couponCode ? ` (${order.couponCode})` : ""}</dt>
                <dd className="flex items-center gap-1 font-semibold">
                  <span>−</span>
                  <Price amount={order.couponDiscount} size="sm" />
                </dd>
              </div>
            ) : null}
            <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2.5">
              <dt className="text-h4 font-bold text-text">{tds("total")}</dt>
              <dd><Price amount={order.total} size="xl" /></dd>
            </div>
          </dl>
        </div>

        {/* Shipping Address Card when Delivery */}
        {delivery && addressParts.length > 0 ? (
          <div className="flex w-full items-start gap-3 rounded-2xl bg-surface-2/60 p-4 text-start ring-1 ring-border/60">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-link">
              <MapPin className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-small font-bold text-text">{t("deliveryAddress")}</h3>
              <p className="mt-0.5 text-small text-text-2">{order.customerName} · <bdi dir="ltr">{displayPhone(order.phoneNumber)}</bdi></p>
              <p className="mt-0.5 text-small text-text-2">{addressParts.join(" — ")}</p>
            </div>
          </div>
        ) : null}

        {/* Action Buttons */}
        <div className="flex w-full flex-wrap items-center justify-center gap-3 pt-2">
          <Button href={`/t/${order.trackingToken}`} size="lg" iconStart={Truck} className="min-h-[46px] rounded-xl px-6 shadow-sm">
            {t("track")}
          </Button>
          <OrderWhatsAppLink whatsApp={whatsApp} reference={order.reference} label={t("whatsApp")} size="lg" />
          <Button href="/products" variant="outline" size="lg" iconStart={ShoppingBag} className="min-h-[46px] rounded-xl px-5">
            {t("browse")}
          </Button>
        </div>
      </section>

      <NextSteps order={order} />

      {session.status === "signedIn" ? (
        <div className="flex justify-center">
          <Button href="/account/orders" variant="outline" className="rounded-xl">
            {t("myOrdersLabel")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
