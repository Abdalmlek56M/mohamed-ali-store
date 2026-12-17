import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { PARTNERS_ENABLED } from "@/features/admin/partner-feature";
import { Partners } from "@/features/admin/partners/Partners";
import { routing } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "admin.partners" });
  return { title: t("title") };
}

export default async function AdminPartnersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!PARTNERS_ENABLED) {
    redirect(locale === "ar" ? "/ar/admin" : "/admin");
  }
  return <Partners />;
}
