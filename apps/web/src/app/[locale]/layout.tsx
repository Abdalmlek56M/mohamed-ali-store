import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Plus_Jakarta_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { storefrontMessages } from "@/i18n/message-rules";
import type { ReactNode } from "react";
import { Analytics } from "@/components/analytics/Analytics";
import { THEME_COOKIE, THEME_INIT_SCRIPT, parseTheme } from "@/lib/theme-script";
import { localeDirection, routing } from "@/i18n/routing";
import { BRAND_NAME } from "@/lib/seo/brand";
import { openGraphBase } from "@/lib/seo/page-seo";
import { siteOrigin } from "@/lib/seo/urls";
import "../globals.css";

/** Modern geometric Latin & figures face (Plus Jakarta Sans). */
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap"
});

/** Display & tabular price face sharing Plus Jakarta Sans (no Arial fallback so Arabic labels like ج.م fall directly into IBM Plex Sans Arabic). */
const jakartaDisplay = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-montserrat",
  adjustFontFallback: false,
  display: "swap"
});

/** Clean modern Arabic face (IBM Plex Sans Arabic) paired with Plus Jakarta Sans. */
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-kufi",
  display: "swap"
});

/** `viewportFit: "cover"` lets sticky bars pad themselves with the safe-area insets (notch, home bar). */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#03080F" },
    { media: "(prefers-color-scheme: light)", color: "#F4F6F9" }
  ],
  viewportFit: "cover"
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    metadataBase: new URL(siteOrigin()),
    title: { default: t("title"), template: `%s · ${BRAND_NAME}` },
    description: t("description"),
    openGraph: openGraphBase(locale),
    twitter: { card: "summary_large_image" }
  };
}

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [jar, messages] = await Promise.all([cookies(), getMessages()]);
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);

  return (
    <html
      lang={locale}
      dir={localeDirection[locale]}
      data-theme={theme}
      className={`${jakarta.variable} ${jakartaDisplay.variable} ${plexArabic.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider messages={storefrontMessages(messages)}>{children}</NextIntlClientProvider>
        <Analytics />
      </body>
    </html>
  );
}
