import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["ar", "en"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  // pageSeo selects public languages and canonical paths. Proxy headers would advertise disabled languages.
  alternateLinks: false,
  // English first: the browser language never redirects; Arabic lives under /ar through the language switch.
  localeDetection: false
});

export type Locale = (typeof routing.locales)[number];

export const localeDirection: Record<Locale, "rtl" | "ltr"> = { ar: "rtl", en: "ltr" };
