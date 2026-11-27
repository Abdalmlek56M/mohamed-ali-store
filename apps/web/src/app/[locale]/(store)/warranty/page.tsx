import { MessageCircle, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Alert } from "@/components/ds/Alert";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { lookupWarranty } from "@/features/warranty/load-warranty";
import { parseLookupQuery } from "@/features/warranty/warranty-query";
import { WarrantyResults } from "@/features/warranty/WarrantyResults";
import { WarrantySearchForm } from "@/features/warranty/WarrantySearchForm";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { fillTemplate, NEW_TAB, whatsAppNumber, whatsAppUrl } from "@/lib/contact";
import { pageSeo } from "@/lib/seo/page-seo";
import { loadStorefront } from "@/lib/storefront";
import { isCustomerWarrantyVisible } from "@/lib/warranty-visibility-rules";

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "warranty" });
  const query = parseLookupQuery((await searchParams).q);
  const seo = await pageSeo(locale, "/warranty");
  return query ? { title: t("title"), ...seo, robots: { index: false } } : { title: t("title"), ...seo };
}

export default async function WarrantyPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, tNav, storefront] = await Promise.all([getTranslations("warranty"), getTranslations("builds"), loadStorefront()]);
  if (!isCustomerWarrantyVisible(storefront.warrantyEnabled)) notFound();
  const query = parseLookupQuery((await searchParams).q);
  const lookup = query ? await lookupWarranty(query) : null;
  const number = whatsAppNumber(storefront.contactLinks);
  const helpText = fillTemplate(storefront.whatsAppTemplates.general, {}) || t("helpMessage");

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: tNav("home"), href: "/" }, { label: t("title") }]} />
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-h1 text-text">{t("title")}</h1>
        <p className="text-body text-text-2">{t("subtitle")}</p>
        <p className="text-small text-text-3">
          {t.rich("accountNote", {
            link: (chunks) => (
              <Link href="/account/warranties" className="font-semibold text-link underline">
                {chunks}
              </Link>
            )
          })}
        </p>
      </header>

      <WarrantySearchForm key={query} initial={query} resultFor={query || undefined} />

      {lookup === null ? null : lookup.status === "ok" ? (
        <div className="flex flex-col gap-4" aria-live="polite">
          {lookup.items.length === 0 ? (
            <div className="rounded-md border border-border bg-surface">
              <EmptyState icon={ShieldCheck} title={t("empty")} />
            </div>
          ) : (
            <WarrantyResults items={lookup.items} whatsApp={{ number, template: storefront.whatsAppTemplates.warranty }} />
          )}
        </div>
      ) : (
        <Alert tone="danger">{t(lookup.status)}</Alert>
      )}

      <div className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5 sm:p-6">
        <h2 className="font-display text-h3 text-text">{t("stickerNote")}</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button href="/policies/warranty" variant="outline">
            {t("policy")}
          </Button>
          {number ? (
            <Button href={whatsAppUrl(number, helpText)} {...NEW_TAB} variant="whatsapp" iconStart={MessageCircle}>
              {t("helpLink")}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
