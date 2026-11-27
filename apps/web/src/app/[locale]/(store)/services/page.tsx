import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { SellTradeForm } from "@/features/services/SellTradeForm";
import { ServiceCard } from "@/features/services/ServiceCard";
import { SERVICES } from "@/features/services/services-data";
import { routing } from "@/i18n/routing";
import { whatsAppNumber } from "@/lib/contact";
import { pageSeo } from "@/lib/seo/page-seo";
import { loadStorefront } from "@/lib/storefront";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale) || !(await loadStorefront()).servicesEnabled) return {};
  const t = await getTranslations({ locale, namespace: "services" });
  return { title: t("title"), ...(await pageSeo(locale, "/services")) };
}

export default async function ServicesPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const storefront = await loadStorefront();
  // The services offer is switched off in settings (default): the page does not exist for customers.
  if (!storefront.servicesEnabled) notFound();
  const [t, tNav] = await Promise.all([getTranslations("services"), getTranslations("builds")]);
  const whatsApp = { number: whatsAppNumber(storefront.contactLinks), template: storefront.whatsAppTemplates.general };

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-6">
        <Breadcrumbs items={[{ label: tNav("home"), href: "/" }, { label: t("title") }]} />
        <header className="flex flex-col gap-2">
          <h1 className="font-display text-h1 text-text">
            {t("hero.line1")}
            <br />
            {t("hero.line2")}
          </h1>
          <p className="max-w-prose text-body text-text-2">{t("hero.body")}</p>
        </header>
      </div>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {SERVICES.map((service) => (
          <ServiceCard key={service.id} service={service} whatsApp={whatsApp} />
        ))}
      </section>

      <section id="sell" className="scroll-mt-24 border-t border-border pt-10">
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12">
          <div className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6">
            <span className="text-overline text-link">{t("sell.eyebrow")}</span>
            <h2 className="font-display text-h2 text-text">{t("sell.title")}</h2>
            <p className="text-body text-text-2">{t("sell.body")}</p>
            <ol className="flex flex-col gap-2.5 text-small text-text-2">
              {([1, 2, 3, 4] as const).map((step) => (
                <li key={step} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-3 font-price text-caption font-bold text-text"
                  >
                    {step}
                  </span>
                  <span>{t(`sell.steps.${step}`)}</span>
                </li>
              ))}
            </ol>
          </div>
          <SellTradeForm />
        </div>
      </section>
    </div>
  );
}
