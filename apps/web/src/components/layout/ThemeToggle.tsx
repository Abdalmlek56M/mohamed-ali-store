"use client";

import { useTranslations } from "next-intl";
import { MoonIcon, SunIcon } from "@/components/ui/icons";
import { HEADER_ICON_BUTTON, STRIP_BUTTON } from "./nav-links";
import { setTheme, useTheme } from "./use-theme";

/**
 * Switches between dark and light themes (`brief.md §6`).
 * Used with `showLabel` in the Footer and Account page; icon-only variant remains available where needed.
 */
export function ThemeToggle({
  className = "",
  strip = true,
  showLabel = false
}: {
  className?: string;
  strip?: boolean;
  showLabel?: boolean;
}) {
  const t = useTranslations("header");
  const theme = useTheme();
  const nextLabel = theme === "dark" ? t("lightMode") : t("darkMode");

  return (
    <button
      type="button"
      aria-label={nextLabel}
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className={`${strip || showLabel ? STRIP_BUTTON : HEADER_ICON_BUTTON}${className ? ` ${className}` : ""}`}
    >
      {theme === "dark" ? <SunIcon size={16} /> : <MoonIcon size={16} />}
      {showLabel ? <span>{nextLabel}</span> : null}
    </button>
  );
}
