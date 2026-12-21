"use client";

import { Check, Clock, ClipboardCheck, Package, UserRound } from "lucide-react";
import { useCallback, useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { getPathname } from "@/i18n/navigation";
import { whatsAppUrl } from "@/lib/contact";
import { formatDateTime } from "@/lib/format";
import { OrderBalance } from "./OrderBalance";
import { useLoad } from "@/lib/hooks/use-load";
import { OrderStatusBadge, PaymentStatusBadge } from "./OrderBadges";
import { OrderItems, OrderTimeline, OrderUnits } from "./OrderBody";
import { OrderCustomer, OrderDelivery, OrderMoney } from "./OrderCustomer";
import { EditOrderContact } from "./EditOrderContact";
import { governorateName } from "../customers/customer-rules";
import { OrderFulfillmentActions } from "./OrderFulfillmentActions";
import { OrderMoreMenu } from "./OrderMoreMenu";
import { OrderPaymentActions } from "./OrderPaymentActions";
import { PreDeliveryRefund } from "./PreDeliveryRefund";
import { PickupCash } from "./PickupCash";
import { canCollectPickupCash } from "./order-rules";
import { useSession } from "@/features/auth/use-session";
import { OrderStatusActions } from "./OrderStatusActions";
import { OrderTransferReceiptCard } from "./OrderTransferReceiptCard";
import { fetchShippingRates } from "../customers/customers-api";
import { fetchMoneyAccounts } from "../expenses/expenses-api";
import { LoadingCard } from "../kit/LoadState";
import { SectionCard } from "../kit/SectionCard";
import { usePermissions } from "../use-permissions";
import { OpenReturnDialog } from "../aftersales/OpenReturnDialog";
import { fetchOrder, type Order, type OrderUnit } from "./orders-api";
import { canRefundBeforeDelivery, canSetPaymentStatus, canTakePayment, canWaiveDeposit, canWaivePayment, hasShipping, holdsReservation, netCollected, orderTrail, orderWhatsAppNumber, primaryOrderAction } from "./order-rules";
import { CheckIcon, CloseIcon, CopyIcon, RefreshIcon, TruckIcon, WalletIcon, WhatsAppIcon } from "@/components/ds/icons";
import { cardClass } from "@/components/ds/Card";
import { Button, IconButton } from "../kit/Button";

type DetailTab = "actions" | "items" | "customer" | "timeline";

function Trail({ order }: { order: Order }) {
  const t = useTranslations("admin.orders");
  const steps = orderTrail(order);
  const current = steps.findIndex((step) => step === order.status);
  if (order.status === "Cancelled") return <p role="status" className="m-0 rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-bold text-danger">{t("detail.cancelled")}</p>;
  return (
    <ol aria-label={t("detail.trailLabel")} className="m-0 flex list-none flex-col gap-0 rounded-2xl bg-surface-2/60 px-3 py-2 sm:flex-row sm:px-1 sm:py-3">
      {steps.map((step, index) => (
        <li
          key={step}
          aria-current={index === current ? "step" : undefined}
          className={cx(
            "relative flex min-w-0 flex-1 items-center gap-2 py-1 text-caption sm:flex-col sm:px-1 sm:text-center",
            index === current ? "font-bold text-link" : "font-medium text-text-2"
          )}
        >
          {index < steps.length - 1 && <span aria-hidden className={cx(
            "absolute start-3 top-6 h-4 w-px sm:start-1/2 sm:top-4 sm:h-px sm:w-full",
            index < current ? "bg-primary" : "bg-border-strong"
          )} />}
          <span aria-hidden className={cx(
            "relative grid size-6 shrink-0 place-items-center rounded-full border font-price text-caption",
            index === current ? "border-primary bg-primary text-on-primary shadow-xs" :
              index < current ? "border-primary/30 bg-primary-soft text-link" : "border-border-strong bg-surface"
          )}>{index < current ? <Check className="size-3.5" /> : index + 1}</span>
          <span className="[overflow-wrap:anywhere]">{t(`statuses.${step}`)}</span>
        </li>
      ))}
    </ol>
  );
}

function CopyTrackingButton({ token }: { token: string }) {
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
    <IconButton variant="secondary" className="size-11" icon={copied ? CheckIcon : CopyIcon}
      label={copied ? t("copied") : t("copy")} onClick={() => void copy()} />
  );
}

/**
 * Tabbed Order Drawer:
 * - Compact pinned summary header (order #, badges, total, calm WhatsApp + Copy Tracking + More menu).
 * - Single highlighted primary next action computed via `primaryOrderAction` (never competing primary buttons).
 * - 4 clear segmented tabs (Actions · Items · Customer · Timeline).
 */
export function OrderDetail({ id, onClose, onChanged, onBlacklistChanged }: { id: string; onClose: () => void; onChanged: () => void; onBlacklistChanged: () => void }) {
  const t = useTranslations("admin.orders");
  const locale = useLocale();
  const { has } = usePermissions();
  const canSeeAccounts = has("Finance.ViewVaults");
  const session = useSession();
  const owner = session.status === "signedIn" && session.user.roles.includes("Owner");
  const load = useCallback(
    () => Promise.all([fetchOrder(id), fetchShippingRates(), canSeeAccounts ? fetchMoneyAccounts().catch(() => null) : Promise.resolve(null)])
      .then(([detail, rates, accounts]) => ({ ...detail, governorates: rates.governorates, accounts })),
    [id, canSeeAccounts]
  );
  const { state, reload } = useLoad(load, "orders");
  const [updated, setUpdated] = useState<Order | null>(null);
  const [returning, setReturning] = useState<OrderUnit | null>(null);
  const [tab, setTab] = useState<DetailTab>("actions");
  const panelId = useId();
  const [conflict, setConflict] = useState<string[] | null>(null);
  const [statusNote, setStatusNote] = useState<{ status: Order["status"]; text: string } | null>(null);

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
  const priceReview = order.status === "New" && order.channel === "Online" ? conflict : null;
  const actionProps = {
    order,
    accounts: state.data.accounts?.filter((account) => account.isActive) ?? null,
    onUpdated: (next: Order) => {
      if (next.status !== "New") setConflict(null);
      if (next.status !== order.status) setStatusNote(null);
      setUpdated(next);
      onChanged();
    },
    onStale: () => {
      setUpdated(null);
      reload();
    }
  };
  const formKey = order.rowVersion;
  const cashOnly = !has("Finance.VerifyPayment") && canCollectPickupCash(order, has("Sales.CollectPickupCash"));
  const payment = (has("Finance.VerifyPayment") && (canTakePayment(order) || canSetPaymentStatus(order)))
    || (owner && (canWaivePayment(order) || canWaiveDeposit(order)));
  const whatsApp = orderWhatsAppNumber(order);
  const canReturn = has("Sales.ProcessReturn") && (order.status === "Delivered" || order.status === "Completed");
  const refundable = canRefundBeforeDelivery(order);
  const refunded = order.paymentStatus === "Refunded";
  const refundSection = (refundable && has("Finance.Disburse")) || !!order.preDeliveryRefunds?.length;
  const fulfillment = !refunded && has("Sales.ApproveOrder") && (holdsReservation(order) || hasShipping(order));
  const receiptPending = Boolean(order.hasTransferReceipt && (order.transferReceiptStatus ?? "Pending") === "Pending");
  const primary = primaryOrderAction(order, {
    approve: has("Sales.ApproveOrder"),
    complete: has("Sales.CompleteOrder"),
    verifyPayment: has("Finance.VerifyPayment")
  });

  const tabs: { id: DetailTab; label: string; icon: typeof ClipboardCheck; badge?: string | number; alert?: boolean }[] = [
    { id: "actions", label: t("detail.tabs.actions"), icon: ClipboardCheck, alert: receiptPending },
    { id: "items", label: t("detail.tabs.items"), icon: Package, badge: order.items.length },
    { id: "customer", label: t("detail.tabs.customer"), icon: UserRound },
    { id: "timeline", label: t("detail.tabs.timeline"), icon: Clock }
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-3 rounded-2xl bg-surface p-3.5 shadow-xs ring-1 ring-border/70">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <bdi dir="ltr" className="font-price text-h3 font-bold tabular-nums text-text [overflow-wrap:anywhere]">{order.reference}</bdi>
          <div className="flex flex-wrap items-center gap-1.5">
            <OrderStatusBadge status={order.status} />
            <PaymentStatusBadge status={order.paymentStatus} />
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <UserRound className="size-9 shrink-0 rounded-xl bg-surface-2 p-2 text-link" strokeWidth={ICON_STROKE} aria-hidden />
          <div className="min-w-0">
            <strong className="text-body text-text [overflow-wrap:anywhere]"><bdi>{order.customerName}</bdi></strong>
            <div className="flex flex-wrap items-center gap-x-2 text-caption text-text-2">
              <span>{t(`channels.${order.channel === "Store" ? "Store" : "Online"}`)}</span>
              <bdi>{formatDateTime(order.createdAtUtc, locale)}</bdi>
            </div>
          </div>
        </div>
        <OrderBalance order={order} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {whatsApp ? (
              <a href={whatsAppUrl(whatsApp)} target="_blank" rel="noreferrer" title={t("actions.whatsapp")} aria-label={t("actions.whatsapp")}
                className="grid size-11 place-items-center rounded-xl border border-border-strong/80 bg-surface text-success shadow-2xs transition-colors hover:bg-success-soft focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none">
                <WhatsAppIcon size={20} />
              </a>
            ) : null}
            <CopyTrackingButton token={order.trackingToken} />
          </div>
          <OrderMoreMenu {...actionProps} onBlacklistChanged={onBlacklistChanged} />
        </div>
      </header>

      {/* Urgent alerts always visible above tabs */}
      {priceReview && (
        <div role="alert" className="rounded-xl border border-warning/40 bg-warning-soft p-3.5 text-small text-text">
          <p className="font-semibold">{t("detail.priceConflict")}</p>
          <p className="mt-1">{t("detail.priceConflictHelp")}</p>
          {priceReview.length > 0 && tab !== "items" && (
            <Button className="mt-2" onClick={() => setTab("items")}>{t("detail.reviewItems")}</Button>
          )}
        </div>
      )}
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
              id={`${panelId}-${tabId}`}
              tabIndex={active ? 0 : -1}
              aria-controls={panelId}
              aria-selected={active}
              onKeyDown={(event) => {
                const index = tabs.findIndex(item => item.id === tabId);
                const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
                const columns = window.matchMedia("(min-width: 40rem)").matches ? 4 : 2;
                const offsets: Record<string, number> = {
                  ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1,
                  Home: -index, End: tabs.length - index - 1
                };
                if (columns === 2) Object.assign(offsets, { ArrowUp: -2, ArrowDown: 2 });
                const offset = offsets[event.key];
                if (offset === undefined) return;
                event.preventDefault();
                const target = tabs[(index + offset + tabs.length) % tabs.length]!;
                setTab(target.id);
                document.getElementById(`${panelId}-${target.id}`)?.focus();
              }}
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

      <div id={panelId} role="tabpanel" aria-labelledby={`${panelId}-${tab}`} tabIndex={0} className="min-w-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-focus">
        {/* Tab 1: Actions (Status, Receipt Review, Payment, Fulfillment) */}
        {tab === "actions" ? (
          <div className="flex flex-col gap-3.5">
            <SectionCard title={t("statusCard.title")} icon={CheckIcon}>
              <Trail order={order} />
              {refunded && !["Completed", "Cancelled", "Delivered"].includes(order.status) ? (
                <p role="status" className="m-0 rounded-xl bg-primary-soft p-3 text-small font-semibold">
                  {t(has("Sales.ApproveOrder") ? "refund.cancelOnly" : "refund.cancelPending")}
                </p>
              ) : has("Sales.ApproveOrder") && (refundable || (order.status === "Delivered" && netCollected(order) > 0)) ? (
                <p className="m-0 text-small text-text-2">{t(refundable ? "refund.before" : "refund.returns")}</p>
              ) : null}
              <OrderStatusActions {...actionProps} isPrimary={primary === "advance" || primary === "complete"} showCancel={false}
                note={statusNote?.status === order.status ? statusNote.text : ""}
                onNoteChange={text => setStatusNote({ status: order.status, text })}
                onConfirmationConflict={ids => {
                  setConflict(ids);
                  actionProps.onStale();
                }}
              />
            </SectionCard>
            <OrderTransferReceiptCard
              key={`receipt-${formKey}`}
              order={order}
              canReview={has("Finance.VerifyPayment") || has("Sales.ApproveOrder")}
              onUpdated={actionProps.onUpdated}
              onStale={actionProps.onStale}
            />
            {payment || refundSection || cashOnly ? (
              <SectionCard title={t("payment.title")} icon={WalletIcon}>
                {cashOnly && <PickupCash key={`cash-${order.id}-${formKey}`} {...actionProps} />}
                {payment && <OrderPaymentActions key={`payment-${order.id}-${formKey}`} {...actionProps} owner={owner} isPrimary={primary === "recordPayment"} />}
                {refundSection && <PreDeliveryRefund key={`refund-${order.id}-${formKey}`} {...actionProps} />}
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
            <OrderItems order={order} reviewIds={priceReview ?? undefined} />
            <OrderUnits units={state.data.units} onReturn={canReturn ? setReturning : undefined} />
            <OrderMoney order={order} />
          </div>
        ) : null}

        {/* Tab 3: Customer & Delivery */}
        {tab === "customer" ? (
          <div className="flex flex-col gap-3.5">
            <EditOrderContact key={order.id} {...actionProps}
              governorate={order.address?.governorate ? governorateName(state.data.governorates, order.address.governorate) ?? order.address.governorate : ""} />
            <OrderCustomer order={order} governorates={state.data.governorates} />
            <OrderDelivery order={order} />
          </div>
        ) : null}

        {/* Tab 4: Chronological Audit Timeline */}
        {tab === "timeline" ? (
          <div className="flex flex-col gap-3.5">
            <OrderTimeline order={order} />
          </div>
        ) : null}

      </div>
      {returning ? <OpenReturnDialog orderId={order.id} unit={returning} onClose={() => setReturning(null)} onDone={reload} /> : null}
    </div>
  );
}
