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

export type HeroLayoutMode = "split" | "fullSlider" | "static" | "collage";

/**
 * The top row of the storefront, supporting 4 admin-configurable layouts (UI-07):
 * - "split": main rotating slider (2/3) + 2 quick-entry cards beside it (1/3)
 * - "fullSlider": full-width rotating slider (5–6+ banners/offers, Al-Betar style)
 * - "static": single full-width fixed hero banner (no auto-rotation)
 * - "collage": multi-card showcase grid (main featured banner + 2–3 side banners)
 */
export async function HomeHero({
  slides,
  banners = [],
  layout = "fullSlider"
}: {
  slides: OfferSlideData[];
  banners?: HeroBannerSlide[];
  layout?: HeroLayoutMode;
}) {
  const t = await getTranslations("home.hero");

  const bannerSlides: BannerSlide[] = banners.map((b) => ({
    id: `banner-${b.id}`,
    title: b.title,
    ...(b.text ? { text: b.text } : {}),
    ctaLabel: b.ctaLabel ?? t("viewOffer"),
    href: b.href ?? "/products",
    ...(b.imageSrc ? { imageSrc: b.imageSrc, isArtwork: true } : {}),
    ...(b.tone ? { tone: b.tone } : {}),
    icon: "offers"
  }));

  const offerSlides: BannerSlide[] = slides.map((slide) => ({
    id: slide.id,
    title: slide.title,
    ...(slide.text ? { text: slide.text } : {}),
    ctaLabel: t("viewOffer"),
    href: slide.href,
    ...(slide.imageSrc ? { imageSrc: slide.imageSrc, isArtwork: true } : {}),
    icon: "offers"
  }));

  const sliderSlides = [...bannerSlides, ...offerSlides];
  const hasOffers = sliderSlides.length > 0;

  const fallbackBuilderBanner = (
    <PromoBanner
      size="lg"
      tone="brand"
      icon="builder"
      imageSrc="/images/categories/motherboard-v2.png"
      title={t("builder.title")}
      text={t("builder.text")}
      ctaLabel={t("builder.cta")}
      href="/builder"
      priority
      className="h-full"
    />
  );

  // Mode 1: Full-width rotating slider (Al-Betar style — 5–6+ slides)
  if (layout === "fullSlider") {
    return (
      <section aria-label={t("label")} className="w-full">
        {hasOffers ? <BannerSlider slides={sliderSlides} label={t("sliderLabel")} className="h-full" /> : fallbackBuilderBanner}
      </section>
    );
  }

  // Mode 2: Static single full-width hero banner (first active banner or fallback)
  if (layout === "static") {
    const lead = sliderSlides[0];
    return (
      <section aria-label={t("label")} className="w-full">
        {lead ? (
          <PromoBanner
            size="lg"
            tone={lead.tone ?? "navy"}
            icon={lead.icon ?? "offers"}
            title={lead.title}
            {...(lead.text ? { text: lead.text } : {})}
            ctaLabel={lead.ctaLabel ?? t("viewOffer")}
            href={lead.href ?? "/products"}
            {...(lead.imageSrc ? { imageSrc: lead.imageSrc, isArtwork: lead.isArtwork } : {})}
            priority
            className="h-full"
          />
        ) : (
          fallbackBuilderBanner
        )}
      </section>
    );
  }

  // Mode 3: Multi-card collage grid (2, 3, or 4 banners balanced with zero orphan cells)
  if (layout === "collage" && sliderSlides.length >= 2) {
    const featured = sliderSlides.slice(0, 4);
    const gridClass =
      featured.length === 2
        ? "grid gap-4 md:grid-cols-2"
        : featured.length === 3
          ? "grid gap-4 md:grid-cols-2 lg:grid-cols-4"
          : "grid gap-4 md:grid-cols-2 lg:grid-cols-4";
    return (
      <section aria-label={t("label")} className={gridClass}>
        {featured.map((slide, idx) => (
          <div
            key={slide.id}
            className={featured.length === 3 && idx === 0 ? "md:col-span-2 lg:col-span-2" : undefined}
          >
            <PromoBanner
              size={featured.length === 3 && idx === 0 ? "lg" : "sm"}
              tone={slide.tone ?? (idx === 0 ? "navy" : idx % 2 === 1 ? "brand" : "light")}
              icon={slide.icon ?? "offers"}
              title={slide.title}
              {...(slide.text ? { text: slide.text } : {})}
              ctaLabel={slide.ctaLabel ?? t("viewOffer")}
              href={slide.href ?? "/products"}
              {...(slide.imageSrc ? { imageSrc: slide.imageSrc, isArtwork: slide.isArtwork } : {})}
              priority={idx === 0}
              className="h-full"
            />
          </div>
        ))}
      </section>
    );
  }

  // Mode 4 (Default): Split hero (2/3 rotating slider + 1/3 two stacked quick-entry cards)
  return (
    <section aria-label={t("label")} className="grid gap-4 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {hasOffers ? <BannerSlider slides={sliderSlides} label={t("sliderLabel")} className="h-full" /> : fallbackBuilderBanner}
      </div>
      <div className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1">
        {hasOffers ? (
          <PromoBanner
            size="sm"
            tone="brand"
            icon="builder"
            imageSrc="/images/categories/motherboard-v2.png"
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
            imageSrc="/images/categories/gpu-v2.png"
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
          imageSrc="/images/categories/case-v3.png"
          title={t("builds.title")}
          ctaLabel={t("builds.cta")}
          href="/builds"
          className="h-full"
        />
      </div>
    </section>
  );
}
