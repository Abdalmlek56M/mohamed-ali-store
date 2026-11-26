import { getTranslations } from "next-intl/server";
import { SectionHeader } from "@/components/ds/SectionHeader";
import { ArrivalTabs, type ArrivalTab } from "./ArrivalTabs";
import { StoreProductCard } from "@/features/catalog/StoreProductCard";
import type { ItemCardModel } from "@/features/catalog/item-card-rules";

function Grid({ models }: { models: readonly ItemCardModel[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
      {models.map((model) => (
        <li key={model.code}>
          <StoreProductCard model={model} />
        </li>
      ))}
    </ul>
  );
}

/** "New Arrivals": the newest items in a grid, with All / New / Used tabs (a tab with nothing in it is left out). */
export async function NewArrivals({ all, fresh, used }: { all: readonly ItemCardModel[]; fresh: readonly ItemCardModel[]; used: readonly ItemCardModel[] }) {
  if (all.length === 0) return null;
  const t = await getTranslations("home.latest");
  const tabs: ArrivalTab[] = [
    { value: "all", label: t("all"), content: <Grid models={all} /> },
    ...(fresh.length > 0 ? [{ value: "new", label: t("new"), content: <Grid models={fresh} /> }] : []),
    ...(used.length > 0 ? [{ value: "used", label: t("used"), content: <Grid models={used} /> }] : [])
  ];

  return (
    <section className="flex flex-col gap-4">
      <SectionHeader title={t("title")} href="/products" />
      <ArrivalTabs tabs={tabs} label={t("group")} />
    </section>
  );
}
