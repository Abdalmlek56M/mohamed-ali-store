import { Cpu, HelpCircle, MessageCircle, Monitor, ShieldCheck, Truck, Wallet, Wrench, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Accordion } from "@/components/ds/Accordion";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { ICON_STROKE } from "@/components/ds/variants";
import { JsonLd } from "@/components/seo/JsonLd";
import { loadFaqPage } from "@/features/faq/load-faq-page";
import { routing } from "@/i18n/routing";
import { fillTemplate, NEW_TAB, whatsAppNumber, whatsAppUrl } from "@/lib/contact";
import { pageSeo } from "@/lib/seo/page-seo";
import { faqJsonLd } from "@/lib/seo/structured-data";
import { loadStorefront } from "@/lib/storefront";
import { isCustomerWarrantyVisible } from "@/lib/warranty-visibility-rules";

interface Props {
  params: Promise<{ locale: string }>;
}

/** The group's mark: a loose keyword match on the owner's topic, falling back to HelpCircle. */
function topicIcon(topic: string | null): LucideIcon {
  const text = (topic ?? "").toLowerCase();
  if (/شحن|توصيل|delivery|shipping/.test(text)) return Truck;
  if (/ضمان|warranty|إرجاع|استرجاع|return/.test(text)) return ShieldCheck;
  if (/دفع|سعر|payment|price|تقسيط/.test(text)) return Wallet;
  if (/كارت|شاشة|gpu|graphics|monitor/.test(text)) return Monitor;
  if (/معالج|بورد|رام|تجميع|pc|cpu|build/.test(text)) return Wrench;
  if (/قطع|parts|accessor/.test(text)) return Cpu;
  return HelpCircle;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "faq" });
  return { title: t("title"), ...(await pageSeo(locale, "/faq")) };
}

export default async function FaqPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, tNav, storefront] = await Promise.all([getTranslations("faq"), getTranslations("builds"), loadStorefront()]);
  const warrantyVisible = isCustomerWarrantyVisible(storefront.warrantyEnabled);
  const groups = await loadFaqPage(locale === "en", warrantyVisible);
  const number = whatsAppNumber(storefront.contactLinks);
  const text = fillTemplate(storefront.whatsAppTemplates.general, {}) || t("moreMessage");

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: tNav("home"), href: "/" }, { label: t("title") }]} />
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-h1 text-text">{t("title")}</h1>
        <p className="text-body text-text-2">{t("subtitle")}</p>
      </header>

      {groups.length > 0 ? <JsonLd data={faqJsonLd(groups.flatMap((group) => group.entries))} /> : null}

      {groups.length === 0 ? (
        <div className="rounded-md border border-border bg-surface">
          <EmptyState icon={HelpCircle} title={t("empty")} />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => {
            const Icon = topicIcon(group.topic);
            return (
              <section key={group.topic ?? ""} className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5 sm:p-6">
                <div className="flex items-center gap-2.5">
                  <Icon className="size-5 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <h2 className="font-display text-h3 text-text">{group.topic ?? t("other")}</h2>
                </div>
                <Accordion
                  items={group.entries.map((entry) => ({
                    id: entry.id,
                    title: entry.question,
                    content: (
                      <div className="flex flex-col gap-3">
                        <p className="whitespace-pre-line leading-relaxed">{entry.answer}</p>
                        {entry.embedUrl ? (
                          <div className="aspect-video w-full overflow-hidden rounded-sm border border-border bg-surface-2">
                            <iframe
                              src={entry.embedUrl}
                              title={t("video", { question: entry.question })}
                              loading="lazy"
                              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                              className="h-full w-full border-0"
                            />
                          </div>
                        ) : null}
                      </div>
                    )
                  }))}
                />
              </section>
            );
          })}
        </div>
      )}

      {number ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-surface p-5 sm:p-6">
          <p className="font-display text-h3 text-text">{t("moreTitle")}</p>
          <Button href={whatsAppUrl(number, text)} {...NEW_TAB} variant="whatsapp" iconStart={MessageCircle}>
            {t("moreLink")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
