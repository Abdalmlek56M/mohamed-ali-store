import { Package, Route, ReceiptText } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Price } from "@/components/ds/Price";
import { BAR_CONTAINER, PAGE_SURFACE, cx, ICON_STROKE } from "@/components/ds/variants";
import { isOpenOrder, orderBadgeTone } from "@/features/account/order-view-rules";
import { OrderProgress } from "./OrderProgress";
import { OrderFact, OrderFacts, OrderSection } from "./OrderSection";
import { OrderWhatsAppLink, type OrderWhatsApp } from "./OrderWhatsAppLink";
import { RatingForm } from "./RatingForm";
import { TransferReceiptCard } from "./TransferReceiptCard";
import { orderStatusKey } from "./tracking-steps";

/**
 * What the tracking link shows: status, progress, delivery details (the phone only masked), items and the rating. Long after delivery the API
 * sends `detailsHidden` and the page keeps only the status and the progress.
 */
export function TrackingOrder({ view, token, whatsApp }: { view: Schemas["TrackingView"]; token: string; whatsApp: OrderWhatsApp }) {
  const t = useTranslations("tracking");
  const tStatus = useTranslations("orderStatus");
  const status = orderStatusKey(view.status);
  const open = isOpenOrder(view.status);

  return (
    <div className={cx(BAR_CONTAINER, "py-6 md:py-8")}>
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("title") }]} />
        <header className={cx(PAGE_SURFACE, "flex min-w-0 flex-col gap-2 p-4 sm:p-5")}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <bdi dir="ltr" className="font-price text-h4 tabular-nums text-text-2">{view.reference}</bdi>
            <Badge tone={orderBadgeTone(view.status)}>{tStatus(status)}</Badge>
          </div>
          <h1 className="font-display text-h1 font-bold text-text">{t(`headings.${status}`)}</h1>
          {open && view.deliveryTime ? <p className="text-body-lg text-text-2">{t("expected", { time: view.deliveryTime })}</p> : null}
        </header>

        <OrderSection heading="h2" icon={Route} title={t("timeline")}>
          <OrderProgress status={view.status} fulfillmentMethod={view.fulfillmentMethod} timeline={view.timeline} />
        </OrderSection>

        {view.detailsHidden ? (
          <Alert tone="info" title={t("expiredTitle")} action={<OrderWhatsAppLink whatsApp={whatsApp} reference={view.reference} label={t("ask")} size="sm" />}>
            {t("expired")}
          </Alert>
        ) : (
          <>
            <section aria-labelledby="tracking-items-title" className="rounded-md border border-border bg-surface px-4 py-4 md:px-5 md:py-5">
              <h2 id="tracking-items-title" className="font-display text-h3 font-bold text-text">{t("items")}</h2>
              <ul className="mt-2 divide-y divide-border">
                {view.items.map((item, index) => (
                  <li key={`${index}-${item.name}`} className="flex items-center gap-3 py-3">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-surface-2 text-text-3">
                      <Package className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    </span>
                    <span dir="auto" className="min-w-0 flex-1 text-body text-text">
                      <bdi>{item.name}</bdi>
                    </span>
                    <span className="shrink-0 font-price text-small tabular-nums text-text-2">× {item.quantity}</span>
                  </li>
                ))}
              </ul>
            </section>

            <OrderSection heading="h2" icon={ReceiptText} title={t("details")}>
              <OrderFacts>
                {view.maskedPhone ? (
                  <OrderFact label={t("phone")}>
                    <bdi dir="ltr" className="font-price tabular-nums">{view.maskedPhone}</bdi>
                  </OrderFact>
                ) : null}
                {view.area ? <OrderFact label={t("address")}><span dir="auto">{view.area}</span></OrderFact> : null}
                {view.courierName ? <OrderFact label={t("courier")}>{view.courierName}</OrderFact> : null}
                {view.waybillNumber ? (
                  <OrderFact label={t("waybill")}>
                    <bdi dir="ltr" className="font-price tabular-nums">{view.waybillNumber}</bdi>
                  </OrderFact>
                ) : null}
                <OrderFact label={t("total")}><Price amount={view.total} size="sm" /></OrderFact>
                {open && view.remaining > 0 ? <OrderFact label={t("remaining")}><Price amount={view.remaining} size="sm" /></OrderFact> : null}
                {open && view.upfrontDue > 0 ? <OrderFact label={t("upfrontDue")}><Price amount={view.upfrontDue} size="sm" /></OrderFact> : null}
              </OrderFacts>
              <OrderWhatsAppLink whatsApp={whatsApp} reference={view.reference} label={t("ask")} className="self-start" />
            </OrderSection>

            <TransferReceiptCard
              token={token}
              open={open}
              initial={{
                hasTransferReceipt: view.hasTransferReceipt,
                transferReceiptStatus: view.transferReceiptStatus,
                transferReceiptReviewNote: view.transferReceiptReviewNote
              }}
            />
            <RatingForm token={token} canRate={view.canRate} score={view.satisfactionScore} />
          </>
        )}
        <p className="text-center text-caption text-text-3">{t("privateNote")}</p>
      </div>
    </div>
  );
}
