import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { Button } from "./Button";
import { cx } from "./variants";

export type PromoBannerSize = "sm" | "md" | "lg";
export type PromoBannerTone = "navy" | "brand" | "light";

export interface PromoBannerData {
  title: string;
  text?: string;
  ctaLabel: string;
  href: string;
  imageSrc: string;
}

const SIZES: Record<PromoBannerSize, { box: string; title: string; image: string }> = {
  sm: { box: "min-h-36 p-4", title: "text-h3", image: "w-2/5" },
  md: { box: "min-h-52 p-6", title: "text-h2", image: "w-1/2" },
  lg: { box: "min-h-72 p-6 md:p-10", title: "text-display", image: "w-1/2" }
};

const TONES: Record<PromoBannerTone, string> = {
  navy: "bg-bar text-on-bar",
  brand: "bg-primary text-on-primary",
  light: "border border-border bg-primary-soft text-text"
};

interface PromoBannerProps extends PromoBannerData {
  size?: PromoBannerSize;
  tone?: PromoBannerTone;
  /** First banner of the page: loads the photo eagerly. */
  priority?: boolean;
  className?: string;
}

/** Image on one side, title, one line and one button on the other. */
export function PromoBanner({ title, text, ctaLabel, href, imageSrc, size = "md", tone = "navy", priority = false, className }: PromoBannerProps) {
  const scale = SIZES[size];
  return (
    <div className={cx("relative flex items-center overflow-hidden rounded-lg", TONES[tone], scale.box, className)}>
      <div className="relative z-10 flex w-3/5 flex-col items-start gap-3 sm:w-1/2">
        <h3 className={cx("font-display text-balance", scale.title)}>{title}</h3>
        {text && size !== "sm" ? <p className="max-w-prose text-body opacity-90">{text}</p> : null}
        <Button href={href} variant={tone === "brand" ? "secondary" : "primary"} size={size === "sm" ? "sm" : "md"} iconEnd={ArrowRight} flipIconEnd>
          {ctaLabel}
        </Button>
      </div>
      <div className={cx("absolute inset-y-0 end-0", scale.image)}>
        <Image src={imageSrc} alt="" fill sizes="(min-width: 1024px) 40vw, 50vw" priority={priority} className="object-contain p-4" />
      </div>
    </div>
  );
}
