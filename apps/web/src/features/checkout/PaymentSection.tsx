"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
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
}

/** The enabled payment methods as tiles with their marks, deposit rules, and per-method transfer account/alert box. */
export function PaymentSection({ form, set, errors, payment, settings, pickupEnabled }: PaymentSectionProps) {
  const t = useTranslations("checkout.payment");
  const locale = useLocale();
  const isAr = locale === "ar";
  const error = useFieldError(errors);
  const [copied, setCopied] = useState(false);
  const notes = upfrontNotes(settings, payment, pickupEnabled && form.fulfillment === "Pickup");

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
                {isAr ? "بعد التحويل، أرسل صورة إيصال التحويل على واتساب: " : "After transferring, send the payment screenshot on WhatsApp: "}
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
    </CheckoutSection>
  );
}
