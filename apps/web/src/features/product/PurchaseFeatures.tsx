import { Banknote, Store, Truck, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FeatureItem } from "@/components/ds/FeatureItem";
import type { FeatureFacts } from "@/features/home/home-rules";
import { purchaseFeatures } from "./product-rules";

const ICONS = { delivery: Truck, pickup: Store, cash: Banknote } satisfies Record<string, LucideIcon>;

/** The true store facts under the purchase box (delivery, pickup, cash on delivery); a fact that is off is not shown. Never warranty. */
export function PurchaseFeatures({ facts }: { facts: FeatureFacts }) {
  const t = useTranslations("home.features");
  const keys = purchaseFeatures(facts);
  if (keys.length === 0) return null;

  return (
    <ul className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface p-3 sm:grid-cols-3">
      {keys.map((key) => (
        <li key={key}>
          <FeatureItem size="sm" icon={ICONS[key]} title={t(`${key}.title`)} text={t(`${key}.text`)} />
        </li>
      ))}
    </ul>
  );
}
