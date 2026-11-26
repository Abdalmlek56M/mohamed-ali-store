"use client";

import { useLocale, useTranslations } from "next-intl";
import { GlobeIcon } from "@/components/ui/icons";
import { Link, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { STRIP_BUTTON } from "./nav-links";

const ROW =
  "press flex min-h-11 w-full items-center gap-2.5 rounded-sm border border-line-strong bg-panel px-3 text-sm font-bold text-fg transition-colors hover:border-blue hover:text-blue-text";

/** Language switch preserving current pathname (shown in Footer and Account only when `englishEnabled` is true). */
export function LocaleSwitch({
  className = "",
  fullWidth = false,
  preserveQuery
}: {
  className?: string;
  fullWidth?: boolean;
  preserveQuery?: string;
}) {
  const t = useTranslations("locale");
  const locale = useLocale();
  const pathname = usePathname();
  const target: Locale = locale === "en" ? "ar" : "en";
  const label = t("switchLabel");
  const aria = target === "ar" ? t("arabicAria") : t("englishAria");
  const classes = fullWidth ? ROW : STRIP_BUTTON;
  const href = preserveQuery ? `${pathname}?${preserveQuery}` : pathname;

  return (
    <Link
      href={href}
      locale={target}
      hrefLang={target}
      lang={target}
      aria-label={aria}
      data-tip={aria}
      className={`tip ${classes}${className ? ` ${className}` : ""}`}
    >
      <GlobeIcon size={16} />
      <span className={target === "en" ? "font-extrabold tracking-wide" : "font-bold"}>{label}</span>
    </Link>
  );
}
