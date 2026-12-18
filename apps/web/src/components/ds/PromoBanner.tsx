import { ArrowRight, Cpu, PcCase, Percent, Store, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { Button } from "./Button";
import { cx, ICON_STROKE } from "./variants";

export type PromoBannerSize = "sm" | "md" | "lg";
export type PromoBannerTone = "navy" | "brand" | "light";

/** Large icon of a banner without a photo. A key (not a component) so a server page can hand it to the client slider. */
export type PromoIconKey = "builder" | "builds" | "offers" | "shop";

const ICONS: Record<PromoIconKey, LucideIcon> = { builder: Cpu, builds: PcCase, offers: Percent, shop: Store };

export interface PromoBannerData {
  title: string;
  text?: string;
  ctaLabel: string;
  href: string | null;
  /** Banner photo; full-bleed uploaded banners render cleanly without dark overlays, while `.png` hardware cutouts float beside text. */
  imageSrc?: string;
  /** Set true when `imageSrc` is a full-bleed banner artwork (even if PNG), false for hardware cutouts. */
  isArtwork?: boolean;
  icon?: PromoIconKey;
}

const SIZES: Record<PromoBannerSize, { box: string; title: string; image: string; icon: string }> = {
  sm: { box: "min-h-40 p-5", title: "text-h3 font-bold", image: "w-1/2", icon: "size-20" },
  md: { box: "min-h-56 p-6 md:p-8", title: "text-h2 font-bold", image: "w-3/5", icon: "size-32" },
  lg: { box: "min-h-64 p-5 sm:p-8 md:min-h-96 md:p-12", title: "text-h2 sm:text-display font-bold", image: "w-2/5 sm:w-[46%]", icon: "size-48" }
};

const TONES: Record<PromoBannerTone, string> = {
  navy: "bg-bar text-on-bar",
  brand: "bg-primary-soft/80 text-text",
  light: "bg-surface text-text shadow-xs"
};

interface PromoBannerProps extends PromoBannerData {
  size?: PromoBannerSize;
  tone?: PromoBannerTone;
  /** First banner of the page: loads the photo eagerly. */
  priority?: boolean;
  /** Kept optional for backwards compatibility. */
  cut?: boolean;
  className?: string;
}

/**
 * Full-bleed cinema image banner (when owner uploads a designed ad image) OR soft brand-tinted promo banner with floating PNG cutout.
 */
export function PromoBanner({ title, text, ctaLabel, href, imageSrc, isArtwork, icon = "builder", size = "md", tone = "navy", priority = false, className }: PromoBannerProps) {
  const scale = SIZES[size];
  const Icon = ICONS[icon];
  const isFullArtwork = Boolean(imageSrc && (isArtwork ?? (!imageSrc.endsWith(".png") && !imageSrc.startsWith("/images/categories/"))));

  // Owner-uploaded banner artwork: show the full clean image at wide cinema proportions with zero forced dark gradient covering it.
  if (isFullArtwork && imageSrc) {
    const frame = cx(
      "relative block w-full overflow-hidden rounded-2xl bg-surface-2 shadow-xs sm:rounded-3xl",
      size === "lg" ? "aspect-[16/9] sm:aspect-[21/9]" : "aspect-[16/7]",
      className
    );
    const artwork = (
      <Image
        src={imageSrc}
        alt={title}
        fill
        priority={priority}
        sizes={size === "lg" ? "100vw" : "(min-width: 1024px) 50vw, 100vw"}
        className="object-contain"
      />
    );
    return href ? (
      <Link href={href} aria-label={ctaLabel ? `${title} · ${ctaLabel}` : title} className={frame}>
        {artwork}
      </Link>
    ) : <div className={frame}>{artwork}</div>;
  }

  return (
    <div className={cx("group/banner relative flex items-center overflow-hidden rounded-2xl shadow-xs transition-[transform,box-shadow] duration-300 ease-standard hover:shadow-md sm:rounded-3xl", TONES[tone], scale.box, className)}>
      <div className={cx("relative z-10 flex flex-col items-start gap-3.5 [overflow-wrap:anywhere]", imageSrc ? "w-3/5 pe-2 sm:w-[54%]" : "w-full sm:w-3/4")}>
        <h3 className={cx("font-display text-balance leading-tight tracking-tight", scale.title)}>{title}</h3>
        {text ? <p className="max-w-prose text-body opacity-85">{text}</p> : null}
        {href ? (
          <Button href={href} variant={tone === "navy" ? "primary" : "secondary"} size={size === "sm" ? "sm" : "md"} iconEnd={ArrowRight} flipIconEnd className="min-h-[44px] rounded-full shadow-xs">
            {ctaLabel}
          </Button>
        ) : null}
      </div>
      {imageSrc ? (
        <div className={cx("pointer-events-none absolute inset-y-0 end-0 overflow-hidden", size === "sm" ? "w-2/5 sm:w-[46%]" : scale.image)}>
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(min-width: 1024px) 45vw, 60vw"
            priority={priority}
            className="object-contain p-1.5 transition-transform duration-500 ease-standard motion-reduce:transition-none group-hover/banner:scale-105 sm:p-4"
          />
        </div>
      ) : (
        <div aria-hidden="true" className={cx("absolute inset-y-0 end-0 hidden items-center justify-center opacity-15 transition-transform duration-500 ease-standard group-hover/banner:scale-105 sm:flex", scale.image)}>
          <Icon className={scale.icon} strokeWidth={ICON_STROKE} />
        </div>
      )}
    </div>
  );
}
