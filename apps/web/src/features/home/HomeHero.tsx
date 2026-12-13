import { getTranslations } from "next-intl/server";
import { BannerSlider, type BannerSlide } from "@/components/ds/BannerSlider";
import { PromoBanner, type PromoBannerTone } from "@/components/ds/PromoBanner";
import type { OfferSlideData } from "./home-rules";

export interface HeroBannerSlide {
  id: string;
  title: string;
  text?: string;
  ctaLabel?: string;
  href?: string;
  imageSrc?: string;
  tone?: PromoBannerTone;
}

/**
 * The top row: a slider combining admin-managed Hero banners + running offer slides (or a large "Build Your PC" banner
 * when there are none) and, on a wide screen, quick-entry banners beside it.
 */
export async function HomeHero({ slides, banners = [] }: { slides: OfferSlideData[]; banners?: HeroBannerSlide[] }) {
  const t = await getTranslations("home.hero");

  const bannerSlides: BannerSlide[] = banners.map((b) => ({
    id: `banner-${b.id}`,
    title: b.title,
    ...(b.text ? { text: b.text } : {}),
    ctaLabel: b.ctaLabel ?? t("viewOffer"),
    href: b.href ?? "/products",
    ...(b.imageSrc ? { imageSrc: b.imageSrc } : {}),
    ...(b.tone ? { tone: b.tone } : {}),
    icon: "offers"
  }));

  const offerSlides: BannerSlide[] = slides.map((slide) => ({
    id: slide.id,
    title: slide.title,
    ...(slide.text ? { text: slide.text } : {}),
    ctaLabel: t("viewOffer"),
    href: slide.href,
    ...(slide.imageSrc ? { imageSrc: slide.imageSrc } : {}),
    icon: "offers"
  }));

  const sliderSlides = [...bannerSlides, ...offerSlides];
  const hasOffers = sliderSlides.length > 0;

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
