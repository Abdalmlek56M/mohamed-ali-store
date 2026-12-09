"use client";

import { CircleCheck, PackageSearch, ShoppingBag } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Amount } from "@/components/ds/Amount";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { OrderSummary } from "@/components/ds/OrderSummary";
import { Price } from "@/components/ds/Price";
import { Skeleton } from "@/components/ds/Skeleton";
import { ICON_STROKE } from "@/components/ds/variants";
import { useSession } from "@/features/auth/use-session";
import { OrderWhatsAppLink, type OrderWhatsApp } from "@/features/tracking/OrderWhatsAppLink";
import { displayPhone } from "@/lib/contact";
import { formatEgp } from "@/lib/format";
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
    <section aria-labelledby="next-steps-title" className="rounded-md border border-border bg-surface p-4 md:p-5">
      <h2 id="next-steps-title" className="mb-4 font-display text-h3 text-text">{t("title")}</h2>
      <ol className="flex flex-col">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="relative flex items-start gap-3 pb-5 last:pb-0 after:absolute after:start-4 after:top-9 after:bottom-1 after:w-px after:-translate-x-1/2 after:bg-border-strong last:after:hidden rtl:after:translate-x-1/2"
          >
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary font-price text-small font-semibold tabular-nums text-on-secondary">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="flex flex-col pt-0.5">
              <span className="text-body font-semibold text-text">{step.title}</span>
              <span className="text-body text-text-2">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What was ordered and what it comes to: the items by name (never their codes), then the same amounts the checkout showed. */
function Summary({ order }: { order: PlacedOrder }) {
  const t = useTranslations("orderSuccess");
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const delivery = order.fulfillmentMethod === "Delivery";

  return (
    <OrderSummary
      itemCount={count}
      subtotal={order.subtotal}
      shipping={delivery ? order.deliveryFee : 0}
      discount={order.couponDiscount > 0 ? order.couponDiscount : undefined}
      total={order.total}
      dueNow={order.upfrontDue}
    >
      <ul className="flex flex-col gap-2">
        {order.items.map((item) => (
          <li key={`${item.code}-${item.name}`} className="flex items-baseline justify-between gap-3">
            <span dir="auto" className="min-w-0 text-small text-text">
              <bdi>{item.name}</bdi>
              {item.quantity > 1 ? <span className="ms-1 font-price tabular-nums text-text-3">× {item.quantity}</span> : null}
            </span>
            <Price amount={item.lineTotal} size="sm" className="shrink-0 items-end text-end" />
          </li>
        ))}
      </ul>
      {order.couponCode && order.couponDiscount > 0 ? <p className="text-caption text-text-3">{t("couponUsed", { code: order.couponCode })}</p> : null}
    </OrderSummary>
  );
}

/** The confirmation after checkout, read from the order the checkout stored in this tab. */
export function OrderSuccess({ whatsApp, transferInstructions }: { whatsApp: OrderWhatsApp; transferInstructions: string | null }) {
  const t = useTranslations("orderSuccess");
  const tp = useTranslations("checkout.payment");
  const session = useSession();
  const mounted = useMounted();

  if (!mounted) return <Skeleton variant="block" className="h-96 w-full rounded-md" />;
  const order = readLastOrder();

  if (!order) {
    return (
      <EmptyState
        className="rounded-md border border-border bg-surface"
        icon={PackageSearch}
        title={t("missing")}
        description={t("missingHint")}
        action={<Button href="/products" iconStart={ShoppingBag}>{t("browse")}</Button>}
      />
    );
  }

  const payByTransfer = transferInstructions !== null && isTransfer(order.paymentMethod);

  return (
    <div className="flex flex-col gap-6">
      <section className="relative flex flex-col items-center gap-4 overflow-hidden rounded-lg bg-secondary px-4 py-8 text-center text-on-secondary shadow-lg md:px-8 md:py-10">
        <span className="inline-flex size-16 items-center justify-center rounded-full bg-success text-on-success">
          <CircleCheck className="size-9" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-h1">{t("title")}</h1>
          <p className="mx-auto max-w-prose text-body-lg text-on-bar">
            {t.rich("lead", { phone: () => <bdi dir="ltr" className="font-price font-semibold tabular-nums text-on-secondary">{displayPhone(order.phoneNumber)}</bdi> })}
          </p>
        </div>
        <div className="flex w-full max-w-sm flex-col items-center gap-0.5 border-y border-dashed border-on-bar-2/50 py-4">
          <span className="text-overline uppercase text-on-bar">{t("orderNumber")}</span>
          <bdi dir="ltr" className="font-price text-price-xl tabular-nums tracking-wider">{order.reference}</bdi>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button href={`/t/${order.trackingToken}`} size="lg">{t("track")}</Button>
          <OrderWhatsAppLink whatsApp={whatsApp} reference={order.reference} label={t("whatsApp")} size="lg" />
        </div>
      </section>
      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
          {payByTransfer ? (
            <Alert tone="info" title={tp("transferTitle")}>
              {order.upfrontDue > 0 ? <p className="mb-1">{t.rich("dueNow", { amount: () => <Amount amount={order.upfrontDue} className="text-text" /> })}</p> : null}
              <TransferInstructions text={transferInstructions} />
            </Alert>
          ) : null}
          <NextSteps order={order} />
          {session.status === "signedOut" ? (
            <Alert tone="info" action={<Button href="/login?next=/account" variant="outline" size="sm">{t("createAccount")}</Button>}>
              {t("accountHint")}
            </Alert>
          ) : null}
        </div>
        <div className="w-full lg:w-96 lg:shrink-0">
          <Summary order={order} />
        </div>
      </div>
    </div>
  );
}
