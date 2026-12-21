"use client";

import { Ban, ExternalLink, MoreHorizontal, PhoneOff } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { Link } from "@/i18n/navigation";
import { whatsAppUrl } from "@/lib/contact";
import { buttonClass } from "../kit/Button";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { toFormErrors } from "../kit/form-errors";
import { useToast } from "../kit/Toast";
import { usePermissions } from "../use-permissions";
import { ReasonDialog } from "./ReasonDialog";
import { blacklistOrderCustomer, markCustomerUnreachable, setOrderStatus } from "./orders-api";
import { canCancel, canMarkUnreachable, orderWhatsAppNumber } from "./order-rules";
import { useOrderAction, type OrderActionProps } from "./use-order-action";

const MENU_ITEM =
  "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-start text-sm font-medium text-text " +
  "transition-colors duration-120 ease-standard hover:bg-surface-2";

/**
 * Secondary & risk actions menu for an order drawer:
 * keeps the header and status card uncluttered by grouping Open Tracking, Mark Unreachable,
 * Add to Blacklist, and Cancel Order inside one accessible menu.
 */
export function OrderMoreMenu(props: OrderActionProps & { onBlacklistChanged: () => void }) {
  const { order, onBlacklistChanged } = props;
  const t = useTranslations("admin.orders");
  const kit = useTranslations("admin.kit");
  const toast = useToast();
  const { has } = usePermissions();
  const { apply } = useOrderAction(props);

  const [open, setOpen] = useState(false);
  const [confirmUnreachable, setConfirmUnreachable] = useState(false);
  const [blacklisting, setBlacklisting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const approve = has("Sales.ApproveOrder");
  const showUnreachable = approve && order.paymentStatus !== "Refunded" && canMarkUnreachable(order);
  const showBlacklist = approve && !order.isBlacklisted;
  const showCancel = approve && canCancel(order);
  const whatsApp = orderWhatsAppNumber(order);

  const close = useCallback((focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) trigger.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (root.current && event.target instanceof Node && !root.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    const items = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[current < 0 ? 0 : (current + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length]?.focus();
    }
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }

  async function runUnreachable() {
    const chat = whatsApp ? window.open("", "_blank") : null;
    try {
      await apply(() => markCustomerUnreachable(order.id, order.rowVersion));
    } catch (error) {
      chat?.close();
      toast(toFormErrors(error, kit("failed")).general ?? kit("failed"), "error");
      throw error;
    }
    toast(t("actions.unreachable.done"));
    if (chat && whatsApp) {
      chat.opener = null;
      chat.location.href = whatsAppUrl(whatsApp, t("actions.unreachable.whatsappText", { name: order.customerName, reference: order.reference }));
    }
  }

  return (
    <>
      <div ref={root} className="relative" onKeyDown={onKeyDown} onBlur={onBlur}>
        <button
          ref={trigger}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen((current) => !current)}
          className={buttonClass({ variant: "secondary", size: "sm" })}
        >
          <MoreHorizontal className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{t("detail.moreActions")}</span>
        </button>

        {open ? (
          <div
            ref={menu}
            id={menuId}
            role="menu"
            aria-label={t("detail.moreActions")}
            className="absolute end-0 top-full z-40 mt-1.5 flex w-56 flex-col gap-0.5 rounded-xl border border-border bg-surface p-1.5 text-text shadow-md"
          >
            <Link
              href={`/t/${order.trackingToken}`}
              target="_blank"
              role="menuitem"
              onClick={() => close(false)}
              className={MENU_ITEM}
            >
              <ExternalLink className="size-4 text-text-2" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{t("detail.tracking.open")}</span>
            </Link>

            {showUnreachable ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close(false);
                  setConfirmUnreachable(true);
                }}
                className={MENU_ITEM}
              >
                <PhoneOff className="size-4 text-text-2" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{t("actions.unreachable.button")}</span>
              </button>
            ) : null}

            {showBlacklist ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close(false);
                  setBlacklisting(true);
                }}
                className={MENU_ITEM}
              >
                <Ban className="size-4 text-warning" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{t("actions.blacklistAdd.button")}</span>
              </button>
            ) : null}

            {showCancel ? (
              <>
                <div role="separator" className="my-1 h-px bg-border" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close(false);
                    setCancelling(true);
                  }}
                  className={`${MENU_ITEM} text-danger hover:bg-danger-soft`}
                >
                  <Ban className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span>{t("actions.cancel.button")}</span>
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {showUnreachable ? (
        <ConfirmDialog
          open={confirmUnreachable}
          title={t("actions.unreachable.title")}
          body={order.customerEmail ? t("actions.unreachable.bodyWithEmail") : t("actions.unreachable.bodyNoEmail")}
          confirmLabel={t("actions.unreachable.confirm")}
          onConfirm={runUnreachable}
          onClose={() => setConfirmUnreachable(false)}
        />
      ) : null}

      {showBlacklist ? (
        <ReasonDialog
          open={blacklisting}
          title={t("actions.blacklistAdd.title")}
          body={t("actions.blacklistAdd.body")}
          label={t("actions.blacklistAdd.reason")}
          field="reason"
          maxLength={500}
          valid={(reason) => reason.trim().length > 0}
          confirmLabel={t("actions.blacklistAdd.confirm")}
          danger
          success={t("actions.blacklistAdd.done")}
          onClose={() => setBlacklisting(false)}
          onConfirm={async (reason) => {
            await blacklistOrderCustomer(order.id, reason);
            onBlacklistChanged();
          }}
        />
      ) : null}

      {showCancel ? (
        <ReasonDialog
          open={cancelling}
          title={t("actions.cancel.title")}
          body={t(order.status === "Shipped" ? "refund.shipped" : "actions.cancel.body")}
          label={t("actions.cancel.notes")}
          field="notes"
          maxLength={500}
          confirmLabel={t("actions.cancel.confirm")}
          danger
          success={t(order.status === "Shipped" ? "refund.inspection" : "actions.cancel.done")}
          onClose={() => setCancelling(false)}
          onConfirm={(text) => apply(() => setOrderStatus(order.id, "Cancelled", text || null, order.rowVersion))}
        />
      ) : null}
    </>
  );
}
