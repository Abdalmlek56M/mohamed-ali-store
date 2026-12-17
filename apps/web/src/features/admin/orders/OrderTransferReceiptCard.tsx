"use client";

import { useLocale } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ds/Badge";
import { formatDateTime } from "@/lib/format";
import { CheckIcon, CloseIcon, ExternalIcon } from "@/components/ui/icons";
import { Button } from "../kit/Button";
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
  const isAr = locale === "ar";
  const [note, setNote] = useState(order.transferReceiptReviewNote ?? "");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const { run, submit } = useOrderAction({ onUpdated, onStale });
  const busy = submit.busy;
  const error = submit.errors.general ?? Object.values(submit.errors.fields).flat()[0] ?? null;

  if (!order.hasTransferReceipt) return null;

  const status = order.transferReceiptStatus ?? "Pending";
  const receiptSrc = `${orderTransferReceiptUrl(order.id)}?v=${order.rowVersion}`;
  const tone = status === "Approved" ? "success" : status === "Rejected" ? "danger" : "warning";
  const statusLabel =
    status === "Approved"
      ? (isAr ? "تم اعتماد الإيصال" : "Approved")
      : status === "Rejected"
        ? (isAr ? "مرفوض" : "Rejected")
        : (isAr ? "قيد المراجعة" : "Pending review");

  return (
    <SectionCard title={isAr ? "إيصال التحويل" : "Transfer receipt"} icon={ExternalIcon}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone={tone}>{statusLabel}</Badge>
          {order.transferReceiptUploadedAtUtc ? (
            <span className="text-xs text-text-3">
              {isAr ? "تم الرفع:" : "Uploaded:"} {formatDateTime(order.transferReceiptUploadedAtUtc, locale)}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="group relative flex max-h-64 w-full items-center justify-center overflow-hidden rounded-md border border-border bg-surface-2 p-2 transition-colors hover:border-primary"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={receiptSrc}
            alt={isAr ? "إيصال التحويل" : "Transfer receipt"}
            className="max-h-60 w-auto rounded-xs object-contain"
          />
        </button>

        {order.transferReceiptReviewNote ? (
          <p className="m-0 rounded-sm bg-surface-2 px-3 py-2 text-xs text-text-2">
            <strong>{isAr ? "ملاحظة المراجعة:" : "Review note:"}</strong> {order.transferReceiptReviewNote}
          </p>
        ) : null}

        {error ? <p role="alert" className="m-0 text-xs font-bold text-error-text">{error}</p> : null}

        {canReview ? (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={isAr ? "ملاحظة المراجعة (مطلوبة عند الرفض أو اختيارية عند الاعتماد)..." : "Review note (optional on approve, helpful on reject)..."}
              className="h-9 w-full rounded-control border border-border bg-surface px-3 text-sm text-text placeholder:text-text-3"
              maxLength={300}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                icon={CheckIcon}
                disabled={busy}
                onClick={() => void run(
                  () => reviewOrderTransferReceipt(order.id, true, note.trim() || null, order.rowVersion),
                  isAr ? "تم اعتماد الإيصال." : "Transfer receipt approved."
                )}
              >
                {isAr ? "اعتماد الإيصال" : "Approve receipt"}
              </Button>
              <Button
                variant="danger"
                icon={CloseIcon}
                disabled={busy}
                onClick={() => void run(
                  () => reviewOrderTransferReceipt(order.id, false, note.trim() || null, order.rowVersion),
                  isAr ? "تم رفض الإيصال." : "Transfer receipt rejected."
                )}
              >
                {isAr ? "رفض الإيصال" : "Reject receipt"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {lightboxOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxOpen(false)}
        >
          <div className="relative max-h-[90dvh] max-w-4xl overflow-auto rounded-lg bg-surface p-3 shadow-lg" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex justify-end">
              <Button icon={CloseIcon} onClick={() => setLightboxOpen(false)}>{isAr ? "إغلاق" : "Close"}</Button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={receiptSrc} alt={isAr ? "إيصال التحويل" : "Transfer receipt"} className="max-h-[80dvh] w-auto object-contain" />
          </div>
        </div>
      ) : null}
    </SectionCard>
  );
}
