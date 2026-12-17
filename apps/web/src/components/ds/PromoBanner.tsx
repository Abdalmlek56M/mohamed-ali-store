import { ArrowRight, Cpu, PcCase, Percent, Store, type LucideIcon } from "lucide-react";
import Image from "next/image";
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
  href: string;
  /** Banner photo; without it the end area shows the large `icon` instead. */
  imageSrc?: string;
  icon?: PromoIconKey;
}

const SIZES: Record<PromoBannerSize, { box: string; cut: string; title: string; image: string; icon: string }> = {
  sm: { box: "min-h-40 p-5", cut: "cut-corner", title: "text-h3 font-bold", image: "w-1/2", icon: "size-20" },
  md: { box: "min-h-56 p-6 md:p-8", cut: "cut-corner", title: "text-h2 font-bold", image: "w-3/5", icon: "size-32" },
  lg: { box: "min-h-76 p-6 md:min-h-96 md:p-12", cut: "cut-corner-lg", title: "text-display font-bold", image: "w-3/5", icon: "size-48" }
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
  /** Brand corner cut; off when a parent (the slider) already cuts. */
  cut?: boolean;
  className?: string;
}

/**
 * Title, one line and one button on the start side; the photo fills the end side and fades into the banner colour.
 * The top-end corner carries the brand cut.
 */
export function PromoBanner({ title, text, ctaLabel, href, imageSrc, icon = "builder", size = "md", tone = "navy", priority = false, className }: PromoBannerProps) {
  const scale = SIZES[size];
  const Icon = ICONS[icon];
  return (
    <div className={cx("group/banner relative flex items-center overflow-hidden rounded-lg shadow-xs transition-[transform,box-shadow] duration-300 ease-standard hover:shadow-md", TONES[tone], scale.box, className)}>
      <div className={cx("relative z-10 flex flex-col items-start gap-3.5 sm:w-3/5", imageSrc ? "w-3/5" : "w-full")}>
        <h3 className={cx("font-display text-balance leading-tight tracking-tight", scale.title)}>{title}</h3>
        {text && size !== "sm" ? <p className="max-w-prose text-body opacity-85">{text}</p> : null}
        <Button href={href} variant={tone === "navy" ? "primary" : "secondary"} size={size === "sm" ? "sm" : "md"} iconEnd={ArrowRight} flipIconEnd className="rounded-full shadow-xs">
          {ctaLabel}
        </Button>
      </div>
      {imageSrc ? (
        <div className={cx("pointer-events-none absolute inset-y-0 end-0 overflow-hidden", !imageSrc.endsWith(".png") && "fade-start", scale.image)}>
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(min-width: 1024px) 45vw, 60vw"
            priority={priority}
            className={cx(
              "transition-transform duration-500 ease-standard group-hover/banner:scale-105",
              imageSrc.endsWith(".png") ? "object-contain p-4" : "object-cover"
            )}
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
