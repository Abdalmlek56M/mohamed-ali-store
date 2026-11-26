import Image from "next/image";
import { ArrowEndIcon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";

export type BannerTone = "ink" | "blue" | "cyan" | "panel";
export type BannerSize = "hero" | "side" | "tile";

export interface PromoBannerProps {
  href: string;
  title: string;
  /** Small tag over the title ("خصم 15%", "جديد"). */
  kicker?: string;
  subtitle?: string;
  cta?: string;
  /** Background photo; the text sits over a gradient of the palette. */
  image: string;
  tone?: BannerTone;
  size?: BannerSize;
  priority?: boolean;
  className?: string;
}

const SIZES: Record<BannerSize, { box: string; title: string; text: string; cta: string; sizes: string }> = {
  hero: {
    box: "min-h-[240px] p-5 sm:min-h-[320px] md:p-8 lg:min-h-[420px] lg:p-12",
    title: "text-2xl sm:text-4xl lg:text-5xl",
    text: "max-w-[24rem] text-sm lg:text-base",
    cta: "h-10 px-4 text-[13px]",
    sizes: "(min-width: 1024px) 70vw, 100vw"
  },
  side: {
    box: "min-h-[170px] p-5 lg:h-full lg:p-6",
    title: "text-xl lg:text-2xl",
    text: "text-xs",
    cta: "h-10 px-4 text-[13px]",
    sizes: "(min-width: 1024px) 28vw, 100vw"
  },
  tile: {
    box: "min-h-[132px] p-3 sm:min-h-[140px] sm:p-4 md:min-h-[170px] md:p-5",
    title: "text-[15px] sm:text-lg md:text-xl",
    text: "text-xs",
    cta: "h-9 px-3 text-xs sm:h-10 sm:px-4 sm:text-[13px]",
    sizes: "(min-width: 1024px) 24vw, (min-width: 640px) 48vw, 100vw"
  }
};

/**
 * Banner with real text over a photo and a gradient of the palette (`brief.md §4`): the photo is tinted into the brand blues,
 * the text stays light in both themes, and the whole banner is one link with a hover zoom.
 */
export function PromoBanner({ href, title, kicker, subtitle, cta, image, tone = "ink", size = "tile", priority = false, className = "" }: PromoBannerProps) {
  const scale = SIZES[size];
  return (
    <Link
      href={href}
      data-tone={tone}
      className={`banner-art group relative isolate flex min-w-0 overflow-hidden rounded-md border border-line-strong text-start no-underline ${className}`}
    >
      <Image
        src={image}
        alt=""
        fill
        priority={priority}
        sizes={scale.sizes}
        className="-z-20 object-cover opacity-80 mix-blend-luminosity transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      />
      <span aria-hidden="true" className="banner-scrim absolute inset-0 -z-10" />
      <span className={`relative flex w-full min-w-0 flex-col items-start justify-center gap-2.5 ${scale.box}`}>
        {kicker ? <span className="tag-cut-cyan">{kicker}</span> : null}
        <span className={`block max-w-[85%] font-black leading-[1.15] text-white [text-wrap:balance] lg:max-w-[70%] ${scale.title}`}>{title}</span>
        {subtitle ? <span className={`block font-medium text-[#c9dcf0] ${scale.text}`}>{subtitle}</span> : null}
        {cta ? (
          <span className={`mt-1 inline-flex items-center gap-2 border-2 border-white/80 font-extrabold text-white ${scale.cta} transition-colors duration-150 group-hover:border-[#86dcff] group-hover:bg-[#86dcff] group-hover:text-[#03080f]`}>
            {cta}
            <ArrowEndIcon size={16} />
          </span>
        ) : null}
      </span>
    </Link>
  );
}
