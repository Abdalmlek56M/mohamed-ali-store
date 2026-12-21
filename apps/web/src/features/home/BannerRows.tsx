import { PromoBanner } from "@/components/ds/PromoBanner";
import { planBannerRows, rowGrid } from "@/lib/banner-row-rules";
import { stripBannerGridClass, type HomepageLayout } from "@/lib/storefront-layout";
import { bannerVisual } from "../admin/banners/banner-rules";
import type { HeroBannerSlide } from "./HomeHero";
import { ReverseMobileRow } from "./ReverseMobileRow";

export function BannerRows({ homepage, banners, details, builder }: {
  homepage: HomepageLayout;
  banners: HeroBannerSlide[];
  details: string;
  builder: string;
}) {
  const { groups, remaining } = planBannerRows(homepage.bannerRows, banners);
  function render(b: HeroBannerSlide) {
    return (
      <div key={b.id} className="min-w-0">
        <PromoBanner
          size="sm" placement="strip" tone={b.tone} title={b.title}
          {...(b.text ? { text: b.text } : {})}
          ctaLabel={b.ctaLabel ?? (b.href === "/builder" ? builder : details)}
          href={b.href ?? null}
          {...bannerVisual(b.href, b.imageSrc, b.mobileImageSrc)}
          focalX={b.focalX} focalY={b.focalY} mobileFocalX={b.mobileFocalX} mobileFocalY={b.mobileFocalY}
          displayMode={b.displayMode} overlayStrength={b.overlayStrength}
          icon="offers" className="h-full"
        />
      </div>
    );
  }

  return (
    <section className="grid min-w-0 gap-4">
      {groups.map(group => (
        <div key={group.items[0]!.id} data-banner-row={group.layout}
          className={`grid min-w-0 gap-4 ${rowGrid(group.layout)}`}>
          {group.reverseMobile ? <ReverseMobileRow>{group.items.map(render)}</ReverseMobileRow> : group.items.map(render)}
        </div>
      ))}
      {remaining.length > 0 && (
        <div className={stripBannerGridClass(remaining.length, homepage.stripColumnsDesktop, homepage.stripColumnsMobile)}>
          {remaining.map(render)}
        </div>
      )}
    </section>
  );
}
