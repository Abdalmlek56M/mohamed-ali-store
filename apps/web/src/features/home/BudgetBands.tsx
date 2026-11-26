import { Wallet } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { RangeTile } from "@/components/ds/RangeTile";
import { SectionHeader } from "@/components/ds/SectionHeader";
import { formatAmount } from "@/lib/format";
import { BUDGET_BANDS, budgetHref, type BudgetBand } from "./home-rules";

/** "Shop by Budget": four price bands, each opening the catalog with that price range. */
export async function BudgetBands() {
  const [t, td] = await Promise.all([getTranslations("home.budget"), getTranslations("ds")]);
  const money = (amount: number) => `${formatAmount(amount)} ${td("currency")}`;
  const label = ({ min, max }: BudgetBand) =>
    min === null && max !== null ? t("under", { amount: money(max) }) : min !== null && max !== null ? t("range", { min: formatAmount(min), max: money(max) }) : t("over", { amount: money(min ?? 0) });

  return (
    <section className="flex flex-col gap-4">
      <SectionHeader title={t("title")} />
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-4">
        {BUDGET_BANDS.map((band) => (
          <li key={band.id}>
            <RangeTile label={label(band)} caption={t("view")} href={budgetHref(band)} icon={Wallet} className="h-full" />
          </li>
        ))}
      </ul>
    </section>
  );
}
