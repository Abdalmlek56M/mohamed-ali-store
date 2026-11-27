import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/ds/BrandLogo";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { LoginFlow } from "@/features/auth/LoginFlow";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("title"), robots: { index: false } };
}

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("header");
  const { next } = await searchParams;

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col items-center justify-center gap-6 py-10 md:py-16")}>
      <Link href="/" aria-label={t("home")} className="rounded-sm text-text">
        <BrandLogo size="lg" />
      </Link>
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-5 shadow-sm sm:p-8">
        <LoginFlow next={Array.isArray(next) ? next[0] : next} />
      </div>
    </div>
  );
}
