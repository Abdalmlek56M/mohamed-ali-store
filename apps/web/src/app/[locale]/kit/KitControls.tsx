"use client";

import { Languages, Moon, Sun } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { setTheme, useTheme } from "@/components/layout/use-theme";
import { usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

/** Theme toggle and a link to the same page in the other language, for the reviewer. */
export function KitControls() {
  const t = useTranslations("kit");
  const theme = useTheme();
  const locale = useLocale();
  const pathname = usePathname();
  const other: Locale = locale === "ar" ? "en" : "ar";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" iconStart={theme === "dark" ? Sun : Moon} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
        {theme === "dark" ? t("themeLight") : t("themeDark")}
      </Button>
      <Button variant="outline" iconStart={Languages} href={pathname} locale={other} hrefLang={other} lang={other}>
        {t("language")}
      </Button>
    </div>
  );
}
