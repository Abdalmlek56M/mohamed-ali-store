import { BRAND_DESCRIPTOR, BRAND_TITLE } from "@/lib/seo/brand";
import { useTranslations } from "next-intl";
import { cx } from "./variants";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  /** `false` shows the mark only. */
  showName?: boolean;
  /** Single-colour monochrome mark for B&W A4 printouts and ink-saving invoices. */
  mono?: boolean;
  className?: string;
}

const MARK: Record<NonNullable<BrandLogoProps["size"]>, string> = { sm: "size-8", md: "size-10", lg: "size-12" };
const NAME: Record<NonNullable<BrandLogoProps["size"]>, string> = { sm: "text-h4", md: "text-h3", lg: "text-h2" };

/** The store mark (monitor with the two-colour M) and wordmark. The store name is never translated. */
export function BrandLogo({ size = "md", showName = true, mono = false, className }: BrandLogoProps) {
  const t = useTranslations("ds");
  return (
    <span className={cx("inline-flex shrink-0 items-center gap-2.5 text-current", className)}>
      <svg viewBox="235 175 500 500" role={showName ? undefined : "img"} aria-label={showName ? undefined : t("storeName")} aria-hidden={showName || undefined} className={cx("shrink-0", MARK[size])}>
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="262" y="212" width="446" height="336" rx="40" className={mono ? "stroke-current" : "stroke-brand-500"} strokeWidth="26" />
          <path d="M330 335V500M340 335L468 440M478 332L560 264" className={mono ? "stroke-current" : "stroke-brand-500"} strokeWidth="34" />
          <path d="M442 495L612 330L626 336V500M502 500L578 432" className={mono ? "stroke-current" : "stroke-cyan"} strokeWidth="34" />
        </g>
        <path d="M478 548h22v66h-22zM362 614h252l26 32H336z" className={mono ? "fill-current" : "fill-brand-500"} />
      </svg>
      {showName ? (
        <span lang="en" dir="ltr" className="flex flex-col leading-none">
          <span className={cx("font-display font-extrabold uppercase tracking-tight", NAME[size])}>{BRAND_TITLE}</span>
          <span className="mt-1 text-overline font-semibold uppercase tracking-widest opacity-70">{BRAND_DESCRIPTOR}</span>
        </span>
      ) : null}
    </span>
  );
}
