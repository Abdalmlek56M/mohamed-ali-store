"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ds/Badge";
import { formatDateTime } from "@/lib/format";
import { CheckIcon, CloseIcon, ExternalIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";
import { Dialog } from "../kit/Dialog";
import { TextField } from "../kit/TextField";
import { paymentOpen } from "./order-rules";
import { SectionCard } from "../kit/SectionCard";
import { orderTransferReceiptUrl, reviewOrderTransferReceipt, type Order } from "./orders-api";
import { useOrderAction } from "./use-order-action";

interface OrderTransferReceiptCardProps {
  order: Order;
  canReview: boolean;
  onUpdated: (order: Order) => void;
  onStale: () => void;
}

/** Shows the customer's uploaded transfer receipt inside the Admin/Shipping order drawer with Approve & Reject actions. */
export function OrderTransferReceiptCard({ order, canReview, onUpdated, onStale }: OrderTransferReceiptCardProps) {
  const locale = useLocale();
  const t = useTranslations("admin.orders.payment.receipt");
  const [note, setNote] = useState(order.transferReceiptReviewNote ?? "");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const { run, submit } = useOrderAction({ onUpdated, onStale });
  const busy = submit.busy;
  const error = submit.errors.general ?? Object.values(submit.errors.fields).flat()[0] ?? null;

  if (!order.hasTransferReceipt) return null;

  const status = order.transferReceiptStatus ?? "Pending";
  const receiptSrc = `${orderTransferReceiptUrl(order.id)}?v=${order.rowVersion}`;
  const tone = status === "Approved" ? "success" : status === "Rejected" ? "danger" : "warning";
  const statusLabel = t(status === "Approved" ? "approved" : status === "Rejected" ? "rejected" : "pending");

  return (
    <SectionCard title={t("title")} icon={ExternalIcon}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone={tone}>{statusLabel}</Badge>
          {order.transferReceiptUploadedAtUtc ? (
            <span className="text-xs text-text-3">
              {t("uploaded", { date: formatDateTime(order.transferReceiptUploadedAtUtc, locale) })}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={t("expand")}
          onClick={() => setLightboxOpen(true)}
          className="group relative flex max-h-64 w-full items-center justify-center overflow-hidden rounded-md border border-border bg-surface-2 p-2 transition-colors hover:border-primary"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={receiptSrc}
            alt={t("title")}
            className="max-h-60 w-auto rounded-xs object-contain"
          />
        </button>

        {order.transferReceiptReviewNote ? (
          <p className="m-0 rounded-sm bg-surface-2 px-3 py-2 text-xs text-text-2">
            <strong>{t("note")}</strong> <bdi>{order.transferReceiptReviewNote}</bdi>
          </p>
        ) : null}

        {error ? <p role="alert" className="m-0 text-xs font-bold text-danger">{error}</p> : null}

        {canReview && paymentOpen(order) ? (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <TextField name="receiptNote" label={t("note")} value={note} onChange={setNote} maxLength={300} />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon={CheckIcon}
                disabled={busy}
                onClick={() => void run(
                  () => reviewOrderTransferReceipt(order.id, true, note.trim() || null, order.rowVersion),
                  t("approvedDone")
                )}
              >
                {t("approve")}
              </Button>
              <Button
                variant="danger"
                icon={CloseIcon}
                disabled={busy}
                onClick={() => void run(
                  () => reviewOrderTransferReceipt(order.id, false, note.trim() || null, order.rowVersion),
                  t("rejectedDone")
                )}
              >
                {t("reject")}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {lightboxOpen ? (
        <Dialog open wide title={t("title")} onClose={() => setLightboxOpen(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={receiptSrc} alt={t("title")} className="max-h-[75dvh] w-auto object-contain" />
        </Dialog>
      ) : null}
    </SectionCard>
  );
}
