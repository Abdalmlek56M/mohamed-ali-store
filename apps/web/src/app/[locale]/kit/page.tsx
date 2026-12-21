import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { KitShowcase } from "./KitShowcase";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (process.env.NODE_ENV === "production") return {};
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "kit" });
  return {
    title: t("title"),
    robots: { index: false, follow: false }
  };
}

/** Hidden `/[locale]/kit` page: dev-only, `noindex`, shows every design-system component and state (docs/ui/design-system.md §6–§7). */
export default async function KitPage({ params }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <NextIntlClientProvider><KitShowcase /></NextIntlClientProvider>;
}
