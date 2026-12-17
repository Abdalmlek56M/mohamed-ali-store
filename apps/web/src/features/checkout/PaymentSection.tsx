"use client";

import { Check, Copy, ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Amount } from "@/components/ds/Amount";
import { Button } from "@/components/ds/Button";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { ICON_STROKE } from "@/components/ds/variants";
import { PAYMENT_ICONS } from "@/components/site/SitePaymentMarks";
import { whatsAppUrl } from "@/lib/contact";
import type { CheckoutSettings, PaymentMethods } from "@/lib/storefront";
import { paymentOptions, upfrontNotes } from "./checkout-view-rules";
import { CheckoutSection, GroupError, useFieldError, type SectionProps } from "./form-parts";
import { isTransfer } from "./order-rules";
import { TransferInstructions } from "./TransferInstructions";

interface PaymentSectionProps extends SectionProps {
  payment: PaymentMethods;
  settings: CheckoutSettings;
  pickupEnabled: boolean;
  receiptFile?: File | null;
  onReceiptChange?: (file: File | null) => void;
}

/** The enabled payment methods as tiles with their marks, deposit rules, transfer account box, and optional receipt upload. */
export function PaymentSection({ form, set, errors, payment, settings, pickupEnabled, receiptFile = null, onReceiptChange }: PaymentSectionProps) {
  const t = useTranslations("checkout.payment");
  const locale = useLocale();
  const isAr = locale === "ar";
  const error = useFieldError(errors);
  const fileInputId = useId();
  const [copied, setCopied] = useState(false);
  const notes = upfrontNotes(settings, payment, pickupEnabled && form.fulfillment === "Pickup");
  const previewUrl = useMemo(() => (receiptFile ? URL.createObjectURL(receiptFile) : null), [receiptFile]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const selectedMethod: string | null = form.paymentMethod;
  const methodAccount =
    selectedMethod === "InstaPay"
      ? settings.instaPayAddress
      : selectedMethod === "Wallet"
        ? settings.walletNumber
        : selectedMethod === "BankTransfer"
          ? settings.bankTransferDetails
          : null;

  const methodInstructions =
    (selectedMethod === "InstaPay"
      ? settings.instaPayInstructions
      : selectedMethod === "Wallet"
        ? settings.walletInstructions
        : selectedMethod === "BankTransfer"
          ? settings.bankTransferInstructions
          : null) ?? settings.transferInstructions;

  const showTransferBox =
    isTransfer(selectedMethod) &&
    Boolean(methodAccount || methodInstructions || settings.transferScreenshotPhone);

  function copyAccount() {
    if (!methodAccount) return;
    void navigator.clipboard?.writeText(methodAccount).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <CheckoutSection number={3} title={t("title")}>
      {settings.transferInstructions ? (
        <div className="rounded-2xl border border-primary/20 bg-primary-soft/45 p-4 text-start shadow-2xs">
          <p className="mb-1.5 text-small font-bold text-link">
            {isAr ? "تعليمات وشروط الدفع" : "Payment Instructions & Terms"}
          </p>
          <TransferInstructions text={settings.transferInstructions} />
        </div>
      ) : null}
      <div role="radiogroup" aria-label={t("title")} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {paymentOptions(payment).map(({ method, mark }) => (
          <ChoiceTile
            key={method} name="paymentMethod" value={method} icon={PAYMENT_ICONS[mark]} title={t(`methods.${method}`)}
            checked={form.paymentMethod === method} onChange={() => set("paymentMethod", method)}
          />
        ))}
      </div>
      <GroupError>{error("paymentMethod")}</GroupError>
      {notes.length > 0 ? (
        <Alert tone="info">
          <ul className="flex list-disc flex-col gap-1 ps-4">
            {notes.map((note) => (
              <li key={note.key}>
                {note.key === "deposit"
                  ? t.rich("note.deposit", { threshold: () => <Amount amount={note.threshold} className="text-text" />, percent: String(note.percent) })
                  : note.key === "depositAll"
                    ? t("note.depositAll", { percent: String(note.percent) })
                    : t(`note.${note.key}`)}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {showTransferBox ? (
        <Alert tone="warning" title={t("transferTitle")}>
          <div className="flex flex-col gap-2.5">
            {methodAccount ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface px-3 py-2">
                <span dir="ltr" className="font-mono text-body font-bold text-text select-all">
                  {methodAccount}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={copyAccount}>
                  {copied ? <Check className="size-3.5" strokeWidth={ICON_STROKE} /> : <Copy className="size-3.5" strokeWidth={ICON_STROKE} />}
                  <span>{copied ? (isAr ? "تم النسخ" : "Copied") : (isAr ? "نسخ الرقم" : "Copy")}</span>
                </Button>
              </div>
            ) : null}
            {methodInstructions ? <TransferInstructions text={methodInstructions} /> : null}
            {settings.transferScreenshotPhone ? (
              <p className="m-0 text-small text-text-2">
                {isAr ? "أو يمكنك إرسال صورة الإيصال على واتساب: " : "Or send the receipt screenshot on WhatsApp: "}
                <a
                  href={whatsAppUrl(settings.transferScreenshotPhone, isAr ? "إيصال تحويل طلب جديد" : "New order transfer receipt")}
                  target="_blank"
                  rel="noreferrer"
                  dir="ltr"
                  className="font-mono font-bold text-link underline"
                >
                  {settings.transferScreenshotPhone}
                </a>
              </p>
            ) : null}
          </div>
        </Alert>
      ) : null}
      {isTransfer(selectedMethod) && onReceiptChange ? (
        <div className="animate-fade-in flex flex-col gap-3 rounded-2xl border border-primary/20 bg-primary-soft/35 p-4 sm:p-5">
          <div className="flex flex-col gap-0.5">
            <span className="text-body font-bold text-text">
              {isAr ? "إرفاق صورة إيصال التحويل" : "Attach transfer receipt screenshot"}
            </span>
            <span className="text-caption text-text-2">
              {isAr
                ? "ارفع صورة التحويل هنا ليراجعها فريق الإدارة والشحن مباشرة داخل طلبك."
                : "Upload your transfer screenshot here so our admin & shipping team can verify it directly on your order."}
            </span>
          </div>
          <label
            htmlFor={fileInputId}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/35 bg-surface px-4 py-6 text-center transition-[border-color,background-color] duration-200 ease-standard hover:border-primary hover:bg-primary-soft/30"
          >
            <span className="inline-flex size-11 items-center justify-center rounded-full bg-primary-soft text-link">
              <ImagePlus className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </span>
            <span className="text-body font-bold text-text">
              {receiptFile ? (isAr ? "تغيير صورة التحويل" : "Change transfer image") : (isAr ? "اضغط لرفع صورة التحويل" : "Click to upload transfer screenshot")}
            </span>
            <span className="text-caption text-text-3">JPG · PNG · WebP</span>
          </label>
          <input
            id={fileInputId}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => onReceiptChange(event.target.files?.[0] ?? null)}
          />
          {receiptFile && previewUrl ? (
            <div className="flex items-center gap-3 rounded-sm border border-border bg-surface p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="" className="size-16 rounded-xs object-cover" />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-small font-semibold text-text">{receiptFile.name}</p>
                <p className="m-0 text-caption text-text-3">{Math.max(1, Math.round(receiptFile.size / 1024))} KB</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => onReceiptChange(null)}>
                <Trash2 className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{isAr ? "إزالة" : "Remove"}</span>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </CheckoutSection>
  );
}
