import { useLocale, useTranslations } from "next-intl";

export interface LogoProps {
  /** Overall pixel width (legacy callers pass `width`, new callers can use `size`). */
  width?: number;
  size?: "sm" | "md" | "lg";
  /** `mark`: monitor icon only; `horizontal`: icon + wordmark; `mono`: single-colour for B&W A4 print. */
  variant?: "horizontal" | "mark" | "mono";
  className?: string;
}

const SIZE_CLASSES = {
  sm: { svg: "size-7", text: "text-[15px]" },
  md: { svg: "size-8 md:size-9", text: "text-base md:text-[18px]" },
  lg: { svg: "size-10 md:size-11", text: "text-lg md:text-[21px]" }
} as const;

/**
 * The store mark from `brand/logo-mark.svg` & `brand/logo-full.svg`:
 * a thick-outlined monitor with the two-colour 45° M strokes (#1B8FFF + #86DCFF), paired with the wordmark.
 */
export function Logo({ width, size = "md", variant = "horizontal", className = "" }: LogoProps) {
  const t = useTranslations("meta");
  const locale = useLocale();
  const mono = variant === "mono";
  const primaryStroke = mono ? "currentColor" : "#1B8FFF";
  const accentStroke = mono ? "currentColor" : "#86DCFF";

  const customMarkPx = width !== undefined ? (variant === "mark" ? width : Math.max(26, Math.round(width * 0.3))) : undefined;
  const customTitlePx = width !== undefined ? Math.max(14, Math.round(width * 0.145)) : undefined;
  const scale = SIZE_CLASSES[size];

  const mark = (
    <svg
      width={customMarkPx}
      height={customMarkPx}
      viewBox="235 175 500 500"
      aria-hidden="true"
      className={`shrink-0${customMarkPx === undefined ? ` ${scale.svg}` : ""}`}
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <rect x="262" y="212" width="446" height="336" rx="40" stroke={primaryStroke} strokeWidth="26" />
        <path d="M330 335V500M340 335L468 440M478 332L560 264" stroke={primaryStroke} strokeWidth="34" />
        <path d="M442 495L612 330L626 336V500M502 500L578 432" stroke={accentStroke} strokeWidth="34" />
      </g>
      <path d="M478 548h22v66h-22zM362 614h252l26 32H336z" fill={primaryStroke} />
    </svg>
  );

  if (variant === "mark") {
    return <span className={`${className || "inline-flex"} shrink-0 items-center`}>{mark}</span>;
  }

  return (
    <span className={`${className || "inline-flex"} shrink-0 items-center gap-2 leading-none`}>
      {mark}
      <span
        className={`${locale === "en" ? "font-black uppercase tracking-tight" : "font-extrabold"}${customTitlePx === undefined ? ` ${scale.text}` : ""}`}
        style={customTitlePx !== undefined ? { fontSize: customTitlePx } : undefined}
      >
        {locale === "en" ? "MOHAMED ALI" : t("shortName")}
      </span>
    </span>
  );
}
