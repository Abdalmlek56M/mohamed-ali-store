import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PackageSearch } from "lucide-react";
import { Alert } from "@/components/ds/Alert";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Pagination } from "@/components/ds/Pagination";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { isCustomerWarrantyVisible } from "@/components/store/warranty-visibility-rules";
import { AskUsBanner } from "@/features/builds/AskUsBanner";
import { BuildCard } from "@/features/builds/BuildCard";
import { BuildsToolbar } from "@/features/builds/BuildsToolbar";
import { activeBuildFilters, buildsHref, parseBuildsParams } from "@/features/builds/build-query";
import { BUILDS_PAGE_SIZE, listBuilds } from "@/features/builds/builds-list-rules";
import { BUILDS_GRID_CLASS } from "@/features/builds/builds-layout";
import { loadBuilds } from "@/features/builds/load-builds";
import { CatalogResults } from "@/features/catalog/CatalogResults";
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
  const t = await getTranslations({ locale, namespace: "builds" });
  return { title: t("title"), ...(await pageSeo(locale, "/builds")) };
}

export default async function BuildsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("builds");
  const state = parseBuildsParams(await searchParams);
  const [loaded, storefront] = await Promise.all([loadBuilds(state), loadStorefront()]);
  const list = loaded === null ? null : listBuilds(loaded, state);
  const filtered = activeBuildFilters(state).length > 0;
  const warrantyVisible = isCustomerWarrantyVisible(storefront.warrantyEnabled);

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:py-8")}>
      <header className="flex flex-col gap-2">
        <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("title") }]} />
        <h1 className="font-display text-h2 text-text md:text-h1">{t("title")}</h1>
        <p className="max-w-prose text-body text-text-2">{t("intro")}</p>
      </header>
      <BuildsToolbar state={state} />
      <CatalogResults>
        {list === null ? (
          <Alert tone="danger">{t("loadFailed")}</Alert>
        ) : list.items.length === 0 ? (
          <EmptyState
            icon={PackageSearch}
            title={filtered ? t("empty.title") : t("empty.noneTitle")}
            description={filtered ? t("empty.body") : t("empty.noneBody")}
            action={
              filtered ? (
                <Button href="/builds" variant="outline">
                  {t("empty.clear")}
                </Button>
              ) : undefined
            }
            className="rounded-md border border-border bg-surface"
          />
        ) : (
          <>
            <p className="text-body text-text-2">
              <span className="font-price">{list.total}</span> {t("count", { count: list.total })}
            </p>
            <ul className={BUILDS_GRID_CLASS}>
              {list.items.map((build) => (
                <li key={build.code}>
                  <BuildCard build={build} warrantyVisible={warrantyVisible} className="h-full" />
                </li>
              ))}
            </ul>
            {list.total > BUILDS_PAGE_SIZE ? (
              <Pagination page={list.page} pageSize={BUILDS_PAGE_SIZE} total={list.total} hrefFor={(page) => buildsHref(state, { page })} />
            ) : null}
          </>
        )}
      </CatalogResults>
      <AskUsBanner number={whatsAppNumber(storefront.contactLinks)} template={storefront.whatsAppTemplates.general} />
    </div>
  );
}
