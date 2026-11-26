import { Banknote, CreditCard, Landmark, Wallet, Zap, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import type { PaymentMethodKey } from "@/components/ui/payment-marks-rules";

const ICONS: Record<PaymentMethodKey, LucideIcon> = { cash: Banknote, instaPay: Zap, wallet: Wallet, bankTransfer: Landmark, card: CreditCard };

/** One mark (icon and short name) per accepted payment method, on a light surface. */
export function PaymentMarkChips({ methods }: { methods: readonly PaymentMethodKey[] }) {
  const t = useTranslations("paymentMarks");
  return (
    <ul className="mt-1 flex flex-wrap gap-1.5">
      {methods.map((method) => {
        const Icon = ICONS[method];
        return (
          <li key={method} className="inline-flex h-6 items-center gap-1 rounded-xs border border-border bg-surface-2 px-1.5 text-caption text-text-2">
            <Icon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {t(method)}
          </li>
        );
      })}
    </ul>
  );
}
