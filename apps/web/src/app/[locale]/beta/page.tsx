import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { BetaAccess } from "./BetaAccess";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "privateBeta" });
  return { title: t("label"), description: t("description"), robots: { index: false, follow: false }, openGraph: null, twitter: null };
}

// Separate from the store layout. No catalog, cart or storefront data should be rendered here.
export default async function BetaPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <BetaAccess />;
}
