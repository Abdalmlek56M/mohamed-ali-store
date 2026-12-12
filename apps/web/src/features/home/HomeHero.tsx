import { getTranslations } from "next-intl/server";
import { BannerSlider, type BannerSlide } from "@/components/ds/BannerSlider";
import { PromoBanner } from "@/components/ds/PromoBanner";
import type { OfferSlideData } from "./home-rules";

/**
 * The top row: a slider with one slide per running offer (a large "Build Your PC" banner when there are none) and, on a wide
 * screen, banners beside it.
 */
export async function HomeHero({ slides }: { slides: OfferSlideData[] }) {
  const t = await getTranslations("home.hero");
  const hasOffers = slides.length > 0;

  const sliderSlides: BannerSlide[] = slides.map((slide) => ({
    id: slide.id,
    title: slide.title,
    ...(slide.text ? { text: slide.text } : {}),
    ctaLabel: t("viewOffer"),
    href: slide.href,
    ...(slide.imageSrc ? { imageSrc: slide.imageSrc } : {}),
    icon: "offers"
  }));

  return (
    <section aria-label={t("label")} className="grid gap-4 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {hasOffers ? (
          <BannerSlider slides={sliderSlides} label={t("sliderLabel")} className="h-full" />
        ) : (
          <PromoBanner
            size="lg"
            tone="navy"
            icon="builder"
            title={t("builder.title")}
            text={t("builder.text")}
            ctaLabel={t("builder.cta")}
            href="/builder"
            priority
            className="h-full"
          />
        )}
      </div>
      <div className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1">
        {hasOffers ? (
          <PromoBanner
            size="sm"
            tone="brand"
            icon="builder"
            title={t("builder.title")}
            ctaLabel={t("builder.cta")}
            href="/builder"
            className="h-full"
          />
        ) : (
          <PromoBanner
            size="sm"
            tone="brand"
            icon="shop"
            title={t("used.title")}
            ctaLabel={t("used.cta")}
            href="/products?condition=Used"
            className="h-full"
          />
        )}
        <PromoBanner
          size="sm"
          tone="light"
          icon="builds"
          title={t("builds.title")}
          ctaLabel={t("builds.cta")}
          href="/builds"
          className="h-full"
        />
      </div>
    </section>
  );
}
