import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { FeedbackForm } from "@/features/feedback/FeedbackForm";
import { routing } from "@/i18n/routing";
import { pageSeo } from "@/lib/seo/page-seo";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "feedback" });
  return { title: t("title"), ...(await pageSeo(locale, "/feedback")) };
}

export default async function FeedbackPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, tNav] = await Promise.all([getTranslations("feedback"), getTranslations("builds")]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: tNav("home"), href: "/" }, { label: t("title") }]} />
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-h1 text-text">{t("title")}</h1>
        <p className="text-body text-text-2">{t("lead")}</p>
      </header>
      <FeedbackForm />
    </div>
  );
}
