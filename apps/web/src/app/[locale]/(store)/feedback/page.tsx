import { MessagesSquare } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { ICON_STROKE, PAGE_ICON, PAGE_SURFACE } from "@/components/ds/variants";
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
      <header className={`${PAGE_SURFACE} flex items-start gap-3 p-4 sm:p-6`}>
        <span className={PAGE_ICON}><MessagesSquare className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" /></span>
        <div className="min-w-0 space-y-2">
          <h1 className="font-display text-h1 font-bold text-text">{t("title")}</h1>
          <p className="text-body text-text-2">{t("lead")}</p>
        </div>
      </header>
      <FeedbackForm />
    </div>
  );
}
