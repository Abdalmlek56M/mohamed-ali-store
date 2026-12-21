"use client";

import { OfferDetails } from "@/features/product/OfferDetails";
import { useLocale, useTranslations } from "next-intl";
import { ConditionBadge } from "@/components/ds/ConditionBadge";
import { formatDateTime, formatEgp } from "@/lib/format";
import { unitStatusKey } from "../inventory/inventory-rules";
import { methodKey } from "./order-labels";
import { eventPaymentAmount, orderEventKey, orderTimeline } from "./order-rules";
import type { Order, OrderUnit } from "./orders-api";
import { BoxIcon, CartIcon, ClockIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";
import { SectionCard } from "../kit/SectionCard";

/** The lines of the order rendered as clean, zero-overflow stacked cards inside the Order Drawer. */
export function OrderItems({ order, reviewIds }: { order: Order; reviewIds?: string[] }) {
  const t = useTranslations("admin.orders.detail.items");
  const locale = useLocale();
  return (
    <SectionCard title={t("title")} icon={CartIcon}>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {order.items.map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-2 rounded-xl border border-border/70 bg-surface-2/50 p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div dir="auto" className="break-words text-small font-bold text-text [unicode-bidi:isolate]">
                  {item.name}
                </div>
                <OfferDetails line={item} />
                {reviewIds?.includes(item.id) && (
                  <span className="mt-1 inline-block rounded-lg bg-warning-soft px-2 py-1 text-caption font-semibold text-warning">
                    {t("priceReview")}
                  </span>
                )}
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-caption text-text-3">
                  <span dir="ltr" className="font-mono font-semibold">{item.code}</span>
                  <span>·</span>
                  <span dir="ltr" className="font-price tabular-nums">
                    {item.quantity} × {formatEgp(item.unitPrice, locale)}
                  </span>
                </div>
              </div>
              <div className="shrink-0 text-end">
                <div className="whitespace-nowrap font-price text-small font-bold text-text tabular-nums">
                  {formatEgp(item.lineTotal, locale)}
                </div>
                {item.discountAmount > 0 ? (
                  <div className="whitespace-nowrap font-price text-[11px] font-semibold text-success tabular-nums">
                    -{formatEgp(item.discountAmount, locale)}
                  </div>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

/** The physical pieces reserved or sold for the order, as clean mobile-friendly unit cards. */
export function OrderUnits({
  units,
  onReturn
}: {
  units: readonly OrderUnit[];
  /** Present when the staff may open a return for this order: the button of each unit that can still be returned. */
  onReturn?: (unit: OrderUnit) => void;
}) {
  const t = useTranslations("admin.orders.detail.units");
  const serials = useTranslations("admin.serialReview");
  const statuses = useTranslations("admin.inventory.units.status");
  if (units.length === 0) return null;
  return (
    <SectionCard title={t("title")} icon={BoxIcon}>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {units.map((unit) => (
          <li
            key={unit.unitId}
            className="flex flex-col gap-2 rounded-xl border border-border/70 bg-surface-2/50 p-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div dir="auto" className="break-words text-small font-bold text-text [unicode-bidi:isolate]">
                  {unit.name}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span dir="ltr" className="font-mono text-caption font-semibold text-text-3">{unit.stockItemCode}</span>
                  {unit.condition === "New" || unit.condition === "Used" ? <ConditionBadge condition={unit.condition} /> : null}
                  {unit.serialState !== "Redacted" && unit.serialNumber ? (
                    <span dir="ltr" className="rounded-md bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text-2 ring-1 ring-border/70">
                      {serials("serial")} <bdi className="[overflow-wrap:anywhere]">{unit.serialNumber}</bdi>
                    </span>
                  ) : unit.serialState === "Redacted" ? <span className="text-caption text-text-2">{serials("hidden")}</span> : null}
                  {unit.missingSerialReason && <p className="m-0 basis-full text-caption text-text-2 [overflow-wrap:anywhere]">
                    {serials("reason")} · <bdi>{unit.missingSerialReason}</bdi>
                  </p>}
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-surface px-2.5 py-0.5 text-caption font-semibold text-text-2 ring-1 ring-border/70">
                {statuses(unitStatusKey(unit.status))}
              </span>
            </div>
            {onReturn ? (
              <div className="flex items-center justify-end border-t border-border/60 pt-2">
                {unit.hasReturn ? (
                  <span className="text-caption font-semibold text-text-3">{t("returned")}</span>
                ) : unit.status === "Sold" ? (
                  <Button size="sm" variant="secondary" onClick={() => onReturn(unit)}>{t("return")}</Button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

/** What happened to the order, newest first: a vertical line with one dot per event. */
export function OrderTimeline({ order }: { order: Order }) {
  const t = useTranslations("admin.orders");
  const locale = useLocale();
  const method = (value: string) => {
    const key = methodKey(value);
    return key ? t(`detail.timeline.eventMethods.${key}`) : value;
  };

  function label(event: Order["events"][number]): string {
    const key = orderEventKey(event);
    switch (key.key) {
      case "status": return t("detail.timeline.status", { status: t(`statuses.${key.status}`) });
      case "paymentStatus": return t("detail.timeline.paymentStatus", { status: t(`paymentStatuses.${key.status}`) });
      case "preDeliveryRefund": return t("refund.history");
      case "contactUpdated": return t("contactEdit.saved");
      case "payment": {
        const amount = eventPaymentAmount(key.amount);
        return t("detail.timeline.payment", { method: method(key.method), amount: amount === null ? key.amount ?? "" : formatEgp(amount, locale) });
      }
      case "other": return t("detail.timeline.other", { type: key.type });
      case "created": return t("detail.timeline.created");
      default: return t(`detail.timeline.${key.key}`);
    }
  }
  const showsNote = (event: Order["events"][number]) => {
    const { key } = orderEventKey(event);
    return Boolean(event.notes) && (key === "status" || key === "paymentStatus" || key === "other");
  };

  return (
    <SectionCard title={t("detail.timeline.title")} icon={ClockIcon}>
      {order.events.length === 0 ? <p className="m-0 text-small text-text-3">{t("detail.timeline.empty")}</p> : (
        <ol className="relative m-0 flex list-none flex-col gap-4 p-0 ps-5 before:absolute before:bottom-1 before:start-[6px] before:top-1 before:w-px before:bg-border">
          {orderTimeline(order.events).map((event, index) => (
            <li key={`${event.createdAtUtc}-${index}`} className="relative min-w-0">
              <span aria-hidden="true" className="absolute -start-[18px] top-1.5 size-2.5 rounded-full bg-primary ring-4 ring-surface" />
              <p className="m-0 text-small font-bold text-text">{label(event)}</p>
              {showsNote(event) ? <p dir="auto" className="m-0 mt-0.5 text-caption text-text-2 [unicode-bidi:isolate]">{event.notes}</p> : null}
              <p className="m-0 mt-0.5 text-caption text-text-3"><time dir="ltr" dateTime={event.createdAtUtc}>{formatDateTime(event.createdAtUtc, locale)}</time></p>
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  );
}
