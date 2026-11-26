"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Amount } from "@/components/ds/Amount";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { PAYMENT_ICONS } from "@/components/site/SitePaymentMarks";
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

/** The enabled payment methods as tiles with their marks, the deposit and advance-payment rules, and the transfer instructions. */
export function PaymentSection({ form, set, errors, payment, settings, pickupEnabled }: PaymentSectionProps) {
  const t = useTranslations("checkout.payment");
  const error = useFieldError(errors);
  const notes = upfrontNotes(settings, payment, pickupEnabled && form.fulfillment === "Pickup");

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
      {settings.transferInstructions && isTransfer(form.paymentMethod) ? (
        <Alert tone="info" title={t("transferTitle")}>
          <TransferInstructions text={settings.transferInstructions} />
        </Alert>
      ) : null}
    </CheckoutSection>
  );
}
