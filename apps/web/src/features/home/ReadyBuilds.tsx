import { getTranslations } from "next-intl/server";
import { DealCard } from "@/components/ds/DealCard";
import { ProductRail } from "@/components/ds/ProductRail";
import { PromoBanner } from "@/components/ds/PromoBanner";
import type { ReadyBuildCard } from "./home-rules";

/** "Ready Builds": a rail of complete PCs (photo, main parts, price) and, under it, the "Build Your PC" banner. */
export async function ReadyBuilds({ builds }: { builds: readonly ReadyBuildCard[] }) {
  const t = await getTranslations("home.builds");

  return (
    <section className="flex flex-col gap-6">
      {builds.length > 0 ? (
        <ProductRail
          title={t("title")}
          href="/builds"
          itemClassName="w-72 sm:w-80"
          items={builds.map((build) => (
            <DealCard
              key={build.id}
              className="h-full"
              deal={{
                id: build.id,
                title: build.title,
                href: build.href,
                ...(build.imageSrc ? { imageSrc: build.imageSrc } : {}),
                parts: build.parts,
                partCount: build.partCount,
                price: build.price,
                badge: t("badge"),
                ctaLabel: t("view")
              }}
            />
          ))}
        />
      ) : null}
      <PromoBanner size="md" tone="brand" icon="builder" title={t("promo.title")} text={t("promo.text")} ctaLabel={t("promo.cta")} href="/builder" />
    </section>
  );
}
