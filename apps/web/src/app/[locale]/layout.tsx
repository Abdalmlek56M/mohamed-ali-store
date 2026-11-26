import type { Metadata, Viewport } from "next";
import { Inter, Montserrat, Noto_Kufi_Arabic } from "next/font/google";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { Analytics } from "@/components/analytics/Analytics";
import { THEME_COOKIE, THEME_INIT_SCRIPT, parseTheme } from "@/components/layout/theme-script";
import { localeDirection, routing } from "@/i18n/routing";
import { BRAND_NAME } from "@/lib/seo/brand";
import { openGraphBase } from "@/lib/seo/page-seo";
import { siteOrigin } from "@/lib/seo/urls";
import "../globals.css";
import "../blueprint.css";

/** Latin UI and body text. */
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

/** The logo face: headings, banner titles and prices. */
const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-montserrat",
  display: "swap"
});

/** Arabic face; on Arabic pages it leads the stack (Latin model names included), see `--stack-*` in globals.css. */
const notoKufi = Noto_Kufi_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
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
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html
      lang={locale}
      dir={localeDirection[locale]}
      data-theme={theme}
      className={`${inter.variable} ${montserrat.variable} ${notoKufi.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <Analytics />
      </body>
    </html>
  );
}
