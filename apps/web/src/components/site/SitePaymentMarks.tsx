import { Banknote, CreditCard, Landmark, Wallet, Zap, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import type { PaymentMethodKey } from "../ui/payment-marks-rules";

/** One icon per payment mark; the checkout tiles use the same marks as the footer. */
export const PAYMENT_ICONS: Record<PaymentMethodKey, LucideIcon> = {
  cash: Banknote,
  instaPay: Zap,
  wallet: Wallet,
  bankTransfer: Landmark,
  card: CreditCard
};

/** One mark per enabled payment method (icon and short name, never a sentence); renders list items for the footer's marks row. */
export function SitePaymentMarks({ methods }: { methods: readonly PaymentMethodKey[] }) {
  const t = useTranslations("paymentMarks");
  return (
    <>
      {methods.map((method) => {
        const Icon = PAYMENT_ICONS[method];
        return (
          <span key={method} className="inline-flex h-8 items-center gap-1.5 rounded-xs border border-on-bar-2/30 px-2 text-caption text-on-bar-2">
            <Icon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {t(method)}
          </span>
        );
      })}
    </>
  );
}
