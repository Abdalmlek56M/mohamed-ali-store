import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BuilderApp } from "@/features/builder/BuilderApp";
import { QuickStart } from "@/features/builder/QuickStart";
import { parseBuilderParams } from "@/features/builder/builder-state";
import { specNameMap } from "@/features/builder/issue-text";
import { loadSlots } from "@/features/builder/load-slots";
import { localizeSlots } from "@/features/builder/slot-names";
import { loadBuilds } from "@/features/builds/load-builds";
import { isCustomerWarrantyVisible } from "@/components/store/warranty-visibility-rules";
import { Alert } from "@/components/ds/Alert";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { routing } from "@/i18n/routing";
import { whatsAppNumber } from "@/lib/contact";
import { loadStorefront } from "@/lib/storefront";
import { pageSeo } from "@/lib/seo/page-seo";

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "builder" });
  return { title: t("title"), ...(await pageSeo(locale, "/builder")) };
}

export default async function BuilderPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("builder");
  const requested = parseBuilderParams(await searchParams);
  const [rawSlots, builds, storefront] = await Promise.all([loadSlots(), loadBuilds({ usage: null, budget: null }), loadStorefront()]);
  // Saved builds do not exist while build sharing is off: a `saved` link opens the plain builder and never asks the API.
  const start = storefront.buildSharingEnabled ? requested : { ...requested, saved: null };
  const slots = rawSlots ? localizeSlots(rawSlots, storefront.categoryTree, locale) : null;

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-5 pt-6 pb-28 md:pt-8 lg:pb-8")}>
      <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("title") }]} />
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-h1 text-text">{t("title")}</h1>
          <p className="max-w-prose text-body text-text-2">{t("subtitle")}</p>
        </div>
        {builds ? <QuickStart builds={builds} /> : null}
      </div>
      {slots === null ? (
        <Alert tone="danger">{t("loadFailed")}</Alert>
      ) : (
        <BuilderApp
          start={start}
          slots={slots}
          specNames={specNameMap(storefront.categoryTree)}
          whatsApp={{ number: whatsAppNumber(storefront.contactLinks), template: storefront.whatsAppTemplates.build }}
          domain={storefront.domain}
          warrantyVisible={isCustomerWarrantyVisible(storefront.warrantyEnabled)}
          buildSharingEnabled={storefront.buildSharingEnabled}
        />
      )}
    </div>
  );
}
