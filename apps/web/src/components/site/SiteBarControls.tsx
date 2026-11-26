"use client";

import { Languages, Moon, Sun } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { ICON_STROKE } from "@/components/ds/variants";
import { Link, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { setTheme, useTheme } from "../layout/use-theme";

const BAR_BUTTON = "inline-flex items-center gap-1 rounded-xs transition-colors duration-120 ease-standard hover:text-cyan";

interface SiteBarControlsProps {
  /** Language switch is shown only when both languages are on. */
  englishEnabled: boolean;
  /** `bar` is text links for the thin top bar; `menu` is buttons for the phone menu (they receive `onNavigate`). */
  variant: "bar" | "menu";
  onNavigate?: () => void;
}

/** Language and theme controls. */
export function SiteBarControls({ englishEnabled, variant, onNavigate }: SiteBarControlsProps) {
  const t = useTranslations("site.controls");
  const theme = useTheme();
  const locale = useLocale();
  const pathname = usePathname();
  const other: Locale = locale === "ar" ? "en" : "ar";
  const ThemeIcon = theme === "dark" ? Sun : Moon;
  const themeLabel = theme === "dark" ? t("lightTheme") : t("darkTheme");
  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");

  if (variant === "menu") {
    return (
      <>
        <Button variant="outline" size="sm" iconStart={ThemeIcon} onClick={toggleTheme}>
          {themeLabel}
        </Button>
        {englishEnabled ? (
          <Button variant="outline" size="sm" iconStart={Languages} href={pathname} locale={other} hrefLang={other} lang={other} onClick={onNavigate}>
            {t("language")}
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <div className="flex items-center gap-4">
      {englishEnabled ? (
        <Link href={pathname} locale={other} hrefLang={other} lang={other} className={BAR_BUTTON}>
          <Languages className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          {t("language")}
        </Link>
      ) : null}
      <button type="button" onClick={toggleTheme} className={BAR_BUTTON}>
        <ThemeIcon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        {themeLabel}
      </button>
    </div>
  );
}
