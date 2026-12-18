"use client";

import { Clock, ClipboardCheck, Package, UserRound } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { Link, getPathname } from "@/i18n/navigation";
import { whatsAppUrl } from "@/lib/contact";
import { formatDateTime, formatEgp, joinValues } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { OrderStatusBadge, PaymentStatusBadge } from "./OrderBadges";
import { OrderItems, OrderTimeline, OrderUnits } from "./OrderBody";
import { OrderBlacklistAction } from "./OrderBlacklistAction";
import { OrderCustomer, OrderDelivery, OrderMoney } from "./OrderCustomer";
import { OrderFulfillmentActions } from "./OrderFulfillmentActions";
import { OrderPaymentActions } from "./OrderPaymentActions";
import { OrderStatusActions } from "./OrderStatusActions";
import { OrderTransferReceiptCard } from "./OrderTransferReceiptCard";
import { fetchShippingRates } from "../customers/customers-api";
import { fetchMoneyAccounts } from "../expenses/expenses-api";
import { LoadingCard } from "../kit/LoadState";
import { SectionCard } from "../kit/SectionCard";
import { usePermissions } from "../use-permissions";
import { OpenReturnDialog } from "../aftersales/OpenReturnDialog";
import { fetchOrder, type Order, type OrderUnit } from "./orders-api";
import { OrderUnreachableAction } from "./OrderUnreachableAction";
import { canSetPaymentStatus, canTakePayment, canWaivePayment, hasShipping, holdsReservation, nextStatus, orderTrail, orderWhatsAppNumber } from "./order-rules";
import { CheckIcon, CloseIcon, CopyIcon, ExternalIcon, GearIcon, RefreshIcon, TruckIcon, WalletIcon, WhatsAppIcon } from "@/components/ui/icons";
import { cardClass } from "@/components/ui/Card";
import { Button, buttonClass, buttonIconSize } from "../kit/Button";

type DetailTab = "actions" | "items" | "customer" | "timeline";

function Trail({ order }: { order: Order }) {
  const t = useTranslations("admin.orders");
  const steps = orderTrail(order);
  const current = steps.findIndex((step) => step === order.status);
  const next = nextStatus(order);
  if (order.status === "Cancelled") return <p role="status" className="m-0 rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-bold text-danger">{t("detail.cancelled")}</p>;
  return (
    <ol aria-label={t("detail.trailLabel")} className="m-0 grid list-none grid-cols-2 gap-1.5 p-0 sm:grid-cols-3">
      {steps.map((step, index) => (
        <li
          key={step}
          aria-current={index === current ? "step" : undefined}
          className={cx(
            "min-w-0 rounded-xl border px-2.5 py-2 text-center text-xs font-bold transition-colors",
            index === current
              ? "border-primary bg-primary text-on-primary shadow-2xs"
              : step === next
                ? "border-primary/60 bg-primary-soft text-link"
                : index < current
                  ? "border-transparent bg-primary-soft/60 text-link"
                  : "border-transparent bg-surface-2 text-text-3"
          )}
        >
          {t(`statuses.${step}`)}
        </li>
      ))}
    </ol>
  );
}

function Tracking({ token }: { token: string }) {
  const t = useTranslations("admin.orders.detail.tracking");
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const path = getPathname({ href: `/t/${token}`, locale });
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <>
      <Button icon={copied ? CheckIcon : CopyIcon} onClick={() => void copy()}>{copied ? t("copied") : t("copy")}</Button>
      <Link href={`/t/${token}`} target="_blank" className={buttonClass()}><ExternalIcon size={buttonIconSize()} />{t("open")}</Link>
    </>
  );
}

/**
 * Modern 2026 Tabbed Order Drawer:
 * - Compact pinned summary header (order #, badges, total, quick WhatsApp & tracking link).
 * - 4 clear segmented tabs (Actions · Items & Units · Customer & Delivery · Timeline) replacing the 11-card vertical stack.
 */
export function OrderDetail({ id, onClose, onChanged, onBlacklistChanged }: { id: string; onClose: () => void; onChanged: () => void; onBlacklistChanged: () => void }) {
  const t = useTranslations("admin.orders");
  const locale = useLocale();
  const isAr = locale === "ar";
  const { has } = usePermissions();
  const canSeeAccounts = has("Finance.ViewVaults");
  const load = useCallback(
    () => Promise.all([fetchOrder(id), fetchShippingRates(), canSeeAccounts ? fetchMoneyAccounts().catch(() => null) : Promise.resolve(null)])
      .then(([detail, rates, accounts]) => ({ ...detail, governorates: rates.governorates, accounts })),
    [id, canSeeAccounts]
  );
  const { state, reload } = useLoad(load, "orders");
  const [updated, setUpdated] = useState<Order | null>(null);
  const [returning, setReturning] = useState<OrderUnit | null>(null);
  const [tab, setTab] = useState<DetailTab>("actions");

  if (state.status === "loading") {
    return <LoadingCard className="h-64" label={t("loading")} />;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className={cardClass({ className: "items-start gap-3" })}>
        <p className="m-0 font-bold">{t("detail.failed")}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={RefreshIcon} onClick={reload}>{t("detail.retry")}</Button>
          <Button icon={CloseIcon} onClick={onClose}>{t("close")}</Button>
        </div>
      </div>
    );
  }

  const order = updated && updated.rowVersion > state.data.order.rowVersion ? updated : state.data.order;
  const actionProps = {
    order,
    accounts: state.data.accounts?.filter((account) => account.isActive) ?? null,
    onUpdated: (next: Order) => {
      setUpdated(next);
      onChanged();
    },
    onStale: () => {
      setUpdated(null);
      reload();
    }
  };
  const formKey = order.rowVersion;
  const payment = has("Finance.VerifyPayment") && (canTakePayment(order) || canSetPaymentStatus(order) || canWaivePayment(order));
  const whatsApp = orderWhatsAppNumber(order);
  const canReturn = has("Sales.ProcessReturn") && (order.status === "Delivered" || order.status === "Completed");
  const fulfillment = has("Sales.ApproveOrder") && (holdsReservation(order) || hasShipping(order));
  const receiptPending = Boolean(order.hasTransferReceipt && (order.transferReceiptStatus ?? "Pending") === "Pending");

  const tabs: { id: DetailTab; label: string; icon: typeof ClipboardCheck; badge?: string | number; alert?: boolean }[] = [
    { id: "actions", label: isAr ? "الإجراءات" : "Actions", icon: ClipboardCheck, alert: receiptPending },
    { id: "items", label: isAr ? "القطع" : "Items", icon: Package, badge: order.items.length },
    { id: "customer", label: isAr ? "العميل" : "Customer", icon: UserRound },
    { id: "timeline", label: isAr ? "السجل" : "Timeline", icon: Clock }
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Compact pinned order summary card */}
      <header className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-surface-2/65 p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span dir="ltr" className="font-mono text-[15px] font-bold text-text">#{order.reference}</span>
              <OrderStatusBadge status={order.status} />
              <PaymentStatusBadge status={order.paymentStatus} />
            </div>
            <span className="text-xs text-text-3">
              {joinValues([order.customerName, t(`channels.${order.channel === "Store" ? "Store" : "Online"}`), formatDateTime(order.createdAtUtc, locale)], locale)}
            </span>
          </div>
          <span className="font-price text-base font-bold tabular-nums text-text">
            {formatEgp(order.total, locale)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
          {whatsApp ? (
            <a href={whatsAppUrl(whatsApp)} target="_blank" rel="noreferrer" className={buttonClass({ variant: "primary" })}>
              <WhatsAppIcon size={buttonIconSize()} />
              {t("actions.whatsapp")}
            </a>
          ) : null}
          <Tracking token={order.trackingToken} />
        </div>
      </header>

      {/* Urgent alerts always visible above tabs */}
      {order.isBlacklisted ? <p role="status" className="m-0 rounded-xl border border-danger/40 bg-danger-soft/50 px-3.5 py-2.5 text-sm font-bold text-danger">{t("detail.blacklistWarning")}</p> : null}
      {order.reservationExpiredAtUtc ? <p role="status" className="m-0 rounded-xl border border-primary/40 bg-primary-soft/50 px-3.5 py-2.5 text-sm font-bold text-link">{t("detail.reservationExpired")}</p> : null}

      {/* 4-tab segmented navigation */}
      <div role="tablist" aria-label={t("detail.heading")} className="grid grid-cols-2 gap-1 sm:grid-cols-4 rounded-2xl bg-surface-2 p-1 ring-1 ring-border/70">
        {tabs.map(({ id: tabId, label, icon: Icon, badge, alert }) => {
          const active = tab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tabId)}
              className={cx(
                "relative inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-bold transition-all duration-150",
                active ? "bg-surface text-link shadow-xs ring-1 ring-border/60" : "text-text-2 hover:text-text"
              )}
            >
              <Icon className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{label}</span>
              {badge !== undefined ? (
                <span dir="ltr" className={cx("rounded-full px-1.5 py-0.5 font-price text-[10px] leading-none tabular-nums", active ? "bg-primary-soft text-link" : "bg-surface text-text-3")}>
                  {badge}
                </span>
              ) : null}
              {alert ? (
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-warning" />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Actions (Status, Receipt Review, Payment, Fulfillment) */}
      {tab === "actions" ? (
        <div className="flex flex-col gap-3.5">
          <SectionCard title={t("statusCard.title")} icon={CheckIcon}>
            <Trail order={order} />
            <OrderStatusActions {...actionProps} />
          </SectionCard>
          <OrderTransferReceiptCard
            key={`receipt-${formKey}`}
            order={order}
            canReview={has("Finance.VerifyPayment") || has("Sales.ApproveOrder")}
            onUpdated={actionProps.onUpdated}
            onStale={actionProps.onStale}
          />
          {payment ? (
            <SectionCard title={t("payment.title")} icon={WalletIcon}>
              <OrderPaymentActions key={`payment-${formKey}`} {...actionProps} />
            </SectionCard>
          ) : null}
          {fulfillment ? (
            <SectionCard title={t("fulfillmentCard.title")} icon={TruckIcon}>
              <OrderFulfillmentActions key={`fulfillment-${formKey}`} {...actionProps} />
            </SectionCard>
          ) : null}
        </div>
      ) : null}

      {/* Tab 2: Items, Assigned Serials & Money Breakdown */}
      {tab === "items" ? (
        <div className="flex flex-col gap-3.5">
          <OrderItems order={order} />
          <OrderUnits units={state.data.units} onReturn={canReturn ? setReturning : undefined} />
          <OrderMoney order={order} />
        </div>
      ) : null}

      {/* Tab 3: Customer, Delivery & Risk Actions */}
      {tab === "customer" ? (
        <div className="flex flex-col gap-3.5">
          <OrderCustomer order={order} governorates={state.data.governorates} />
          <OrderDelivery order={order} />
          <SectionCard title={t("moreCard.title")} icon={GearIcon}>
            <div className="flex flex-wrap items-center gap-2">
              <OrderUnreachableAction {...actionProps} />
            </div>
            <OrderBlacklistAction order={order} onAdded={onBlacklistChanged} />
          </SectionCard>
        </div>
      ) : null}

      {/* Tab 4: Chronological Audit Timeline */}
      {tab === "timeline" ? (
        <div className="flex flex-col gap-3.5">
          <OrderTimeline order={order} />
        </div>
      ) : null}

      {returning ? <OpenReturnDialog orderId={order.id} unit={returning} onClose={() => setReturning(null)} onDone={reload} /> : null}
    </div>
  );
}
