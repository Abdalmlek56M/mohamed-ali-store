import { getTranslations } from "next-intl/server";
import { BannerSlider, type BannerSlide } from "@/components/ds/BannerSlider";
import { PromoBanner, type PromoBannerTone } from "@/components/ds/PromoBanner";
import { bannerVisual } from "../admin/banners/banner-rules";
import { heroQuickLinks, type OfferSlideData } from "./home-rules";

export interface HeroBannerSlide {
  id: string;
  title: string;
  text?: string;
  ctaLabel?: string;
  href?: string;
  imageSrc?: string;
  mobileImageSrc?: string;
  focalX?: number;
  focalY?: number;
  mobileFocalX?: number;
  mobileFocalY?: number;
  displayMode?: "cover" | "contain";
  overlayStrength?: "none" | "auto" | "strong";
  tone?: PromoBannerTone;
}

export type HeroLayoutMode = "split" | "fullSlider" | "static" | "collage";
export type MobileHeroLayoutMode = "inherit" | "fullSlider" | "static";

/**
 * The top row of the storefront, supporting 4 desktop layouts + optional mobile hero layout override:
 * - "split": main rotating slider (2/3) + 2 quick-entry / side promo cards beside it (1/3)
 * - "fullSlider": full-width rotating slider
 * - "static": single full-width fixed hero banner (no auto-rotation)
 * - "collage": multi-card showcase grid (main featured banner + 2–3 side banners)
 */
export async function HomeHero({
  slides,
  banners = [],
  sideBanners = [],
  layout = "fullSlider",
  mobileLayout = "inherit"
}: {
  slides: OfferSlideData[];
  banners?: HeroBannerSlide[];
  sideBanners?: HeroBannerSlide[];
  layout?: HeroLayoutMode;
  mobileLayout?: MobileHeroLayoutMode;
}) {
  const t = await getTranslations("home.hero");

  const toSlide = (b: HeroBannerSlide): BannerSlide => ({
    id: `banner-${b.id}`,
    title: b.title,
    ...(b.text ? { text: b.text } : {}),
    ctaLabel: b.ctaLabel ?? t(b.href === "/builder" ? "builder.cta" : "details"),
    href: b.href ?? null,
    ...bannerVisual(b.href, b.imageSrc ?? b.mobileImageSrc),
    ...(b.imageSrc ? { imageSrc: b.imageSrc } : {}),
    ...(b.mobileImageSrc ? { mobileImageSrc: b.mobileImageSrc } : {}),
    ...(b.focalX !== undefined ? { focalX: b.focalX } : {}),
    ...(b.focalY !== undefined ? { focalY: b.focalY } : {}),
    ...(b.mobileFocalX !== undefined ? { mobileFocalX: b.mobileFocalX } : {}),
    ...(b.mobileFocalY !== undefined ? { mobileFocalY: b.mobileFocalY } : {}),
    ...(b.displayMode ? { displayMode: b.displayMode } : {}),
    ...(b.overlayStrength ? { overlayStrength: b.overlayStrength } : {}),
    ...(b.tone ? { tone: b.tone } : {}),
    icon: "offers"
  });

  const bannerSlides: BannerSlide[] = banners.map(toSlide);
  const sideSlides: BannerSlide[] = sideBanners.slice(0, 2).map(toSlide);

  const offerSlides: BannerSlide[] = slides.map((slide) => ({
    id: slide.id,
    title: slide.title,
    ...(slide.text ? { text: slide.text } : {}),
    ctaLabel: t("viewOffer"),
    href: slide.href,
    ...(slide.imageSrc ? { imageSrc: slide.imageSrc, isArtwork: false } : {}),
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

  const renderMode = (mode: HeroLayoutMode) => {
    if (mode === "fullSlider") {
      return (
        <section aria-label={t("label")} className="w-full">
          {hasOffers ? <BannerSlider slides={sliderSlides} label={t("sliderLabel")} className="h-full" /> : fallbackBuilderBanner}
        </section>
      );
    }

    if (mode === "static") {
      const lead = sliderSlides[0];
      return (
        <section aria-label={t("label")} className="w-full">
          {lead ? (
            <PromoBanner
              {...lead}
              size="lg"
              tone={lead.tone ?? "navy"}
              icon={lead.icon ?? "offers"}
              ctaLabel={lead.ctaLabel ?? t("viewOffer")}
              priority
              className="h-full"
            />
          ) : (
            fallbackBuilderBanner
          )}
        </section>
      );
    }

    if (mode === "collage" && sliderSlides.length >= 2) {
      const featured = sliderSlides.slice(0, 4);
      const gridClass =
        featured.length === 2
          ? "grid gap-4 md:grid-cols-2"
          : "grid gap-4 md:grid-cols-2 lg:grid-cols-4";
      return (
        <section aria-label={t("label")} className={gridClass}>
          {featured.map((slide, idx) => (
            <div
              key={slide.id}
              className={featured.length === 3 && idx === 0 ? "md:col-span-2 lg:col-span-2" : undefined}
            >
              <PromoBanner
                {...slide}
                size={featured.length === 3 && idx === 0 ? "lg" : "sm"}
                tone={slide.tone ?? (idx === 0 ? "navy" : idx % 2 === 1 ? "brand" : "light")}
                icon={slide.icon ?? "offers"}
                ctaLabel={slide.ctaLabel ?? t("viewOffer")}
                priority={idx === 0}
                className="h-full"
              />
            </div>
          ))}
        </section>
      );
    }

    const quickLinks = heroQuickLinks(sliderSlides);
    const hasSideCards = sideSlides.length > 0 || quickLinks.length > 0;
    return (
      <section aria-label={t("label")} className="grid gap-4 lg:grid-cols-3">
        <div className={hasSideCards ? "lg:col-span-2" : "lg:col-span-3"}>
          {hasOffers ? <BannerSlider slides={sliderSlides} label={t("sliderLabel")} className="h-full" /> : fallbackBuilderBanner}
        </div>
        {sideSlides.length > 0 ? (
          <div className={sideSlides.length === 2 ? "grid auto-rows-fr gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1" : "grid"}>
            {sideSlides.map((slide) => (
              <PromoBanner key={slide.id} {...slide} size="sm" className="h-full" />
            ))}
          </div>
        ) : quickLinks.length ? (
          <div className={quickLinks.length === 2 ? "grid auto-rows-fr gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1" : "grid"}>
            {quickLinks.map((link, index) => (
              <PromoBanner
                key={link.key}
                size="sm"
                tone={index === 0 ? "brand" : "light"}
                icon={link.icon}
                imageSrc={link.image}
                title={t(`${link.key}.title`)}
                ctaLabel={t(`${link.key}.cta`)}
                href={link.href}
                className="h-full"
              />
            ))}
          </div>
        ) : null}
      </section>
    );
  };

  if (mobileLayout !== "inherit" && mobileLayout !== layout) {
    return (
      <>
        <div className="md:hidden">{renderMode(mobileLayout)}</div>
        <div className="hidden md:block">{renderMode(layout)}</div>
      </>
    );
  }
  return renderMode(layout);
}
