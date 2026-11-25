import { useLocale, useTranslations } from "next-intl";

export interface LogoProps {
  /** Overall pixel width (legacy callers pass `width`, new callers can use `size`). */
  width?: number;
  size?: "sm" | "md" | "lg";
  /** `mark`: monitor icon only; `horizontal`: icon + wordmark; `mono`: single-colour for B&W A4 print. */
  variant?: "horizontal" | "mark" | "mono";
  className?: string;
}

const SIZE_WIDTHS = { sm: 96, md: 124, lg: 152 } as const;

/**
 * The store mark from `brand/logo-mark.svg` & `brand/logo-full.svg`:
 * a thick-outlined monitor with the two-colour 45° M strokes (#1B8FFF + #86DCFF), paired with the wordmark.
 */
export function Logo({ width, size = "md", variant = "horizontal", className = "" }: LogoProps) {
  const t = useTranslations("meta");
  const locale = useLocale();
  const baseWidth = width ?? SIZE_WIDTHS[size];
  const markSize = variant === "mark" ? baseWidth : Math.max(28, Math.round(baseWidth * 0.3));
  const titleSize = Math.max(15, Math.round(baseWidth * 0.145));
  const mono = variant === "mono";
  const primaryStroke = mono ? "currentColor" : "#1B8FFF";
  const accentStroke = mono ? "currentColor" : "#86DCFF";

  const mark = (
    <svg width={markSize} height={markSize} viewBox="235 175 500 500" aria-hidden="true" className="shrink-0">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <rect x="262" y="212" width="446" height="336" rx="40" stroke={primaryStroke} strokeWidth="26" />
        <path d="M330 335V500M340 335L468 440M478 332L560 264" stroke={primaryStroke} strokeWidth="34" />
        <path d="M442 495L612 330L626 336V500M502 500L578 432" stroke={accentStroke} strokeWidth="34" />
      </g>
      <path d="M478 548h22v66h-22zM362 614h252l26 32H336z" fill={primaryStroke} />
    </svg>
  );

  if (variant === "mark") {
    return <span className={`inline-flex shrink-0 items-center ${className}`}>{mark}</span>;
  }

  return (
    <span className={`inline-flex shrink-0 items-center gap-2.5 leading-none ${className}`}>
      {mark}
      <span
        className={locale === "en" ? "font-black uppercase tracking-tight" : "font-extrabold"}
        style={{ fontSize: titleSize }}
      >
        {locale === "en" ? "MOHAMED ALI" : t("shortName")}
      </span>
    </span>
  );
}
