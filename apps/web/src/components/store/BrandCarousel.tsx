import Image from "next/image";
import { ScrollRail } from "@/components/ui/ScrollRail";
import { Link } from "@/i18n/navigation";
import { mediaUrl } from "@/lib/media";
import { SectionHeader } from "./SectionHeader";

export interface BrandCarouselItem {
  slug: string;
  name: string;
  href: string;
  logoStorageKey?: string | null;
  logoUrl?: string | null;
}

export interface BrandCarouselProps {
  title: string;
  id?: string;
  brands: readonly BrandCarouselItem[];
  previousLabel: string;
  nextLabel: string;
  className?: string;
}

const ITEM_CLASS =
  "w-[calc((100%-0.75rem)/2.4)] sm:w-[calc((100%-2.25rem)/4)] md:w-[calc((100%-4rem)/5)] lg:w-[calc((100%-6rem)/7)] xl:w-[calc((100%-8rem)/9)]";

/** Brands rail: the logo from the API on a neutral tile, or the brand name set in bold Montserrat when there is no logo. */
export function BrandCarousel({ title, id, brands, previousLabel, nextLabel, className = "" }: BrandCarouselProps) {
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-4 ${className}`}>
      <SectionHeader id={id} title={title} />
      <ScrollRail label={title} previousLabel={previousLabel} nextLabel={nextLabel} itemClassName={ITEM_CLASS}>
        {brands.map((brand) => {
          const logo = brand.logoUrl ?? (brand.logoStorageKey ? mediaUrl(brand.logoStorageKey) : null);
          return (
            <Link
              key={brand.slug}
              href={brand.href}
              aria-label={brand.name}
              className={`flex h-20 items-center justify-center rounded-md border border-line px-3 no-underline transition-colors duration-150 hover:border-blue ${logo ? "photo-frame" : "bg-panel"}`}
            >
              {logo ? (
                <span className="relative block h-full w-full">
                  <Image src={logo} alt="" fill sizes="160px" className="object-contain p-3" />
                </span>
              ) : (
                <span dir="ltr" className="price-num truncate text-sm font-black uppercase tracking-wider text-fg">
                  {brand.name}
                </span>
              )}
            </Link>
          );
        })}
      </ScrollRail>
    </section>
  );
}
