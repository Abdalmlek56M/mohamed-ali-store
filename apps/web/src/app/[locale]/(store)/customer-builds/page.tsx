import { Cpu, Monitor } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Alert } from "@/components/ds/Alert";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { PAGE_ICON, PAGE_SURFACE, cx } from "@/components/ds/variants";
import { EmptyState } from "@/components/ds/EmptyState";
import { Pagination } from "@/components/ds/Pagination";
import { CommunityBuildCard } from "@/features/community/CommunityBuildCard";
import { COMMUNITY_PAGE_SIZE, loadCommunityBuilds } from "@/features/community/load-community";
import { routing } from "@/i18n/routing";
import { pageSeo } from "@/lib/seo/page-seo";
import { loadStorefront } from "@/lib/storefront";

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale) || !(await loadStorefront()).buildSharingEnabled) return {};
  const t = await getTranslations({ locale, namespace: "communityBuilds" });
  return { title: t("title"), ...(await pageSeo(locale, "/customer-builds")) };
}

/** The page number in the address; anything that is not a whole number from 1 up is the first page. */
function pageOf(value: string | string[] | undefined): number {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

export default async function CustomerBuildsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // Build sharing is switched off in settings (default): the page does not exist for customers.
  if (!(await loadStorefront()).buildSharingEnabled) notFound();
  const [t, tNav] = await Promise.all([getTranslations("communityBuilds"), getTranslations("builds")]);
  const page = pageOf((await searchParams).page);
  const result = await loadCommunityBuilds(page);

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: tNav("home"), href: "/" }, { label: t("title") }]} />
      <header className={cx(PAGE_SURFACE, "flex flex-wrap items-center justify-between gap-4 p-4 sm:p-6")}>
        <div className="flex flex-col gap-2">
          <h1 className="flex items-center gap-3 font-display text-h1 font-bold text-text">
            <span className={PAGE_ICON}><Cpu className="size-6" aria-hidden="true" /></span>
            {t("title")}
          </h1>
          <p className="text-body text-text-2">{t("subtitle")}</p>
        </div>
        {result?.items.length !== 0 ? (
          <Button href="/builder" variant="primary" iconStart={Cpu}>
            {t("startOwn")}
          </Button>
        ) : null}
      </header>

      {result === null ? (
        <Alert tone="danger">{t("loadFailed")}</Alert>
      ) : result.items.length === 0 ? (
        <div className="rounded-md border border-border bg-surface">
          <EmptyState
            icon={Monitor}
            title={t("empty.title")}
            description={t("empty.body")}
            action={
              <Button href="/builder" variant="primary" iconStart={Cpu}>
                {t("startOwn")}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {result.items.map((build) => (
              <li key={build.token} className="flex">
                <CommunityBuildCard build={build} />
              </li>
            ))}
          </ul>
          {result.total > COMMUNITY_PAGE_SIZE ? (
            <Pagination
              page={result.page}
              pageSize={COMMUNITY_PAGE_SIZE}
              total={result.total}
              hrefFor={(next) => (next > 1 ? `/customer-builds?page=${next}` : "/customer-builds")}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
