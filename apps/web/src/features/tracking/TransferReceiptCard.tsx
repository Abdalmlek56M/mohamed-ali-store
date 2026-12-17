"use client";

import { CheckCircle2, Clock, ImagePlus, XCircle } from "lucide-react";
import { useLocale } from "next-intl";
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
  const locale = useLocale();
  const isAr = locale === "ar";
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
      setError(isAr ? "تعذّر رفع الإيصال. تأكد أن الملف صورة وحاول مجدداً." : "Could not upload the receipt. Make sure the file is a valid image and try again.");
      return;
    }
    setState({
      hasTransferReceipt: updated.hasTransferReceipt,
      transferReceiptStatus: updated.transferReceiptStatus,
      transferReceiptReviewNote: updated.transferReceiptReviewNote
    });
  }

  return (
    <OrderSection title={isAr ? "إيصال التحويل" : "Transfer receipt"}>
      <div className="flex flex-col gap-3">
        {status === "Approved" ? (
          <div className="flex items-center gap-2">
            <Badge tone="success" icon={CheckCircle2}>
              {isAr ? "تم اعتماد الإيصال" : "Receipt approved"}
            </Badge>
          </div>
        ) : status === "Rejected" ? (
          <Alert tone="danger" title={isAr ? "تم رفض الإيصال — يرجى إعادة الرفع" : "Receipt rejected — please re-upload"}>
            {state.transferReceiptReviewNote || (isAr ? "يرجى إرفاق صورة أوضح لإيصال التحويل." : "Please attach a clearer transfer receipt image.")}
          </Alert>
        ) : status === "Pending" ? (
          <div className="flex items-center gap-2">
            <Badge tone="warning" icon={Clock}>
              {isAr ? "تم إرسال الإيصال — قيد مراجعة الإدارة والشحن" : "Receipt uploaded — pending admin & shipping review"}
            </Badge>
          </div>
        ) : (
          <p className="m-0 text-small text-text-2">
            {isAr
              ? "إذا قمت بالتحويل عبر InstaPay أو المحفظة أو تحويل بنكي، ارفع صورة الإيصال هنا ليتم مراجعتها وتأكيد طلبك بسرعة."
              : "If you paid via InstaPay, e-wallet, or bank transfer, upload your receipt screenshot here for fast review."}
          </p>
        )}

        {error ? (
          <p role="alert" className="m-0 flex items-center gap-1.5 text-small text-danger-text">
            <XCircle className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{error}</span>
          </p>
        ) : null}

        {canUpload ? (
          <div className="flex items-center gap-3">
            <label
              htmlFor={inputId}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 text-small font-bold text-on-primary shadow-xs transition-colors duration-200 ease-standard hover:bg-primary-hover"
            >
              <ImagePlus className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>
                {uploading
                  ? (isAr ? "جاري الرفع..." : "Uploading...")
                  : state.hasTransferReceipt
                    ? (isAr ? "رفع إيصال جديد" : "Upload new receipt")
                    : (isAr ? "إرفاق صورة إيصال التحويل" : "Upload transfer receipt")}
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
