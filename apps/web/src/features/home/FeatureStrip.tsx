import { Banknote, Store, Truck, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { activeFeatures, type FeatureFacts, type FeatureKey } from "./home-rules";

const ICONS: Record<Exclude<FeatureKey, "payment">, LucideIcon> = { delivery: Truck, pickup: Store, cash: Banknote };

/** Up to three true facts about the store rendered as modern elevated cards with hover lift. */
export function FeatureStrip({ facts }: { facts: FeatureFacts }) {
  const t = useTranslations("home.features");
  const features = activeFeatures(facts).filter((key): key is Exclude<FeatureKey, "payment"> => key !== "payment");
  if (features.length === 0) return null;

  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col">
      {features.map((key) => {
        const Icon = ICONS[key];
        return (
          <li
            key={key}
            className="group/feat flex items-start gap-4 rounded-md border border-border bg-surface p-5 shadow-xs transition-[transform,border-color,box-shadow] duration-200 ease-standard hover:-translate-y-1 hover:border-primary/50 hover:shadow-md"
          >
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-md bg-primary-soft text-link transition-colors duration-200 ease-standard group-hover/feat:bg-primary group-hover/feat:text-on-primary">
              <Icon className="size-6 transition-transform duration-200 group-hover/feat:scale-110" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-body font-bold text-text">{t(`${key}.title`)}</span>
              <span className="text-small text-text-2">{t(`${key}.text`)}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
