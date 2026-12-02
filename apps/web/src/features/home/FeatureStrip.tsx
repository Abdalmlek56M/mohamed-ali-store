import { Banknote, Store, Truck, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FeatureItem } from "@/components/ds/FeatureItem";
import { activeFeatures, type FeatureFacts, type FeatureKey } from "./home-rules";

const ICONS: Record<Exclude<FeatureKey, "payment">, LucideIcon> = { delivery: Truck, pickup: Store, cash: Banknote };

/** Up to three true facts about the store (delivery, pickup, cash on delivery); a fact that is off is not shown. */
export function FeatureStrip({ facts }: { facts: FeatureFacts }) {
  const t = useTranslations("home.features");
  const features = activeFeatures(facts).filter((key): key is Exclude<FeatureKey, "payment"> => key !== "payment");
  if (features.length === 0) return null;

  return (
    <ul className="grid grid-cols-1 gap-4 rounded-md border border-border bg-surface p-4 sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col">
      {features.map((key) => (
        <li key={key}>
          <FeatureItem
            icon={ICONS[key]}
            title={t(`${key}.title`)}
            text={t(`${key}.text`)}
          />
        </li>
      ))}
    </ul>
  );
}
