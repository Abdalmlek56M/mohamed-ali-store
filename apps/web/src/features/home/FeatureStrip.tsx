import { Banknote, Store, Truck, Wallet, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FeatureItem } from "@/components/ds/FeatureItem";
import type { PaymentMethodKey } from "@/components/ui/payment-marks-rules";
import { activeFeatures, type FeatureFacts, type FeatureKey } from "./home-rules";
import { PaymentMarkChips } from "./PaymentMarkChips";

const ICONS: Record<FeatureKey, LucideIcon> = { delivery: Truck, pickup: Store, cash: Banknote, payment: Wallet };

/** Up to four true facts about the store (delivery, pickup, cash on delivery, ways to pay); a fact that is off is not shown. */
export function FeatureStrip({ facts, payments }: { facts: FeatureFacts; payments: readonly PaymentMethodKey[] }) {
  const t = useTranslations("home.features");
  const features = activeFeatures(facts);
  if (features.length === 0) return null;

  return (
    <ul className="grid grid-cols-1 gap-4 rounded-md border border-border bg-surface p-4 sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col">
      {features.map((key) => (
        <li key={key}>
          <FeatureItem
            icon={ICONS[key]}
            title={t(`${key}.title`)}
            text={key === "pickup" ? (facts.pickupAddress ?? t("pickup.text")) : key === "payment" ? undefined : t(`${key}.text`)}
          >
            {key === "payment" ? <PaymentMarkChips methods={payments} /> : null}
          </FeatureItem>
        </li>
      ))}
    </ul>
  );
}
