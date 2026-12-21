"use client";

import { CheckCircle2, Clock, ImagePlus, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { ICON_STROKE } from "@/components/ds/variants";
import { uploadOrderTransferReceipt } from "@/features/checkout/upload-receipt";
import { OrderSection } from "./OrderSection";

interface TransferReceiptCardProps {
  token: string;
  open: boolean;
  initial: Pick<Schemas["TrackingView"], "hasTransferReceipt" | "transferReceiptStatus" | "transferReceiptReviewNote">;
}

/** Shows the transfer receipt review status on `/t/[token]` and lets the customer upload or re-upload a receipt screenshot. */
export function TransferReceiptCard({ token, open, initial }: TransferReceiptCardProps) {
  const t = useTranslations("trackingReceipt");
  const inputId = useId();
  const [state, setState] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = state.transferReceiptStatus ?? (state.hasTransferReceipt ? "Pending" : null);
  const canUpload = open && status !== "Approved";

  if (!state.hasTransferReceipt && !canUpload) return null;

  async function onPick(file: File | null) {
    if (!file) return;
    setUploading(true);
    setError(null);
    const updated = await uploadOrderTransferReceipt(token, file);
    setUploading(false);
    if (!updated) {
      setError(t("failed"));
      return;
    }
    setState({
      hasTransferReceipt: updated.hasTransferReceipt,
      transferReceiptStatus: updated.transferReceiptStatus,
      transferReceiptReviewNote: updated.transferReceiptReviewNote
    });
  }

  return (
    <OrderSection heading="h2" icon={ImagePlus} title={t("title")}>
      <div className="flex flex-col gap-3">
        {status === "Approved" ? (
          <div className="flex items-center gap-2">
            <Badge tone="success" icon={CheckCircle2}>
              {t("approved")}
            </Badge>
          </div>
        ) : status === "Rejected" ? (
          <Alert tone="danger" title={t("rejected")}>
            {state.transferReceiptReviewNote || (canUpload ? t("retry") : null)}
          </Alert>
        ) : status === "Pending" ? (
          <div className="flex items-center gap-2">
            <Badge tone="warning" icon={Clock}>
              {t("pending")}
            </Badge>
          </div>
        ) : (
          <p className="m-0 text-small text-text-2">
            {t("hint")}
          </p>
        )}

        {error ? (
          <p role="alert" className="m-0 flex items-center gap-1.5 text-small text-danger">
            <XCircle className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{error}</span>
          </p>
        ) : null}

        {canUpload ? (
          <div className="flex w-fit max-w-full items-center gap-3 rounded-xl focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus">
            <label
              htmlFor={inputId}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2 text-small font-bold text-on-primary shadow-xs transition-colors duration-200 ease-standard hover:bg-primary-hover"
            >
              <ImagePlus className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>
                {uploading ? t("uploading") : state.hasTransferReceipt ? t("replace") : t("upload")}
              </span>
            </label>
            <input
              id={inputId}
              type="file"
              accept="image/*"
              disabled={uploading}
              className="sr-only"
              onChange={(event) => {
                void onPick(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
          </div>
        ) : null}
      </div>
    </OrderSection>
  );
}
