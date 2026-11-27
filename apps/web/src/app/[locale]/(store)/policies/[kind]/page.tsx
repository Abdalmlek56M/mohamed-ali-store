import { ListTree, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { ICON_STROKE } from "@/components/ds/variants";
import { loadPolicy } from "@/features/policies/load-policy";
import { POLICY_KINDS, policyApiKind, policyDescription, policyHeadings } from "@/features/policies/policy-body";
import { PolicyBody } from "@/features/policies/PolicyBody";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { fillTemplate, NEW_TAB, whatsAppNumber, whatsAppUrl } from "@/lib/contact";
import { formatDate } from "@/lib/format";
import { pageSeo } from "@/lib/seo/page-seo";
import { loadStorefront } from "@/lib/storefront";
import { isCustomerWarrantyVisible } from "@/lib/warranty-visibility-rules";

interface Props {
  params: Promise<{ locale: string; kind: string }>;
}

function localized(locale: string, ar: string, en: string): string {
  return locale === "en" && en ? en : ar;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, kind } = await params;
  const apiKind = policyApiKind(kind);
  if (!hasLocale(routing.locales, locale) || !apiKind) return {};
  const policy = await loadPolicy(apiKind);
  if (!policy) return {};
  const description = policyDescription(localized(locale, policy.bodyAr, policy.bodyEn));
  return { title: localized(locale, policy.titleAr, policy.titleEn), ...(description ? { description } : {}), ...(await pageSeo(locale, `/policies/${kind}`)) };
}

export default async function PolicyPage({ params }: Props) {
  const { locale, kind } = await params;
  const apiKind = policyApiKind(kind);
  if (!hasLocale(routing.locales, locale) || !apiKind) notFound();
  setRequestLocale(locale);
  const [policy, storefront, t, tNav] = await Promise.all([
    loadPolicy(apiKind),
    loadStorefront(),
    getTranslations("policies"),
    getTranslations("builds")
  ]);
  if (!policy) notFound();
  const warrantyVisible = isCustomerWarrantyVisible(storefront.warrantyEnabled);
  const visibleKinds = POLICY_KINDS.filter((item) => item.slug !== "warranty" || warrantyVisible);
  const title = localized(locale, policy.titleAr, policy.titleEn);
  const body = localized(locale, policy.bodyAr, policy.bodyEn);
  const headings = policyHeadings(body);
  const number = whatsAppNumber(storefront.contactLinks);
  const helpText = fillTemplate(storefront.whatsAppTemplates.general, {}) || t("helpMessage", { policy: title });

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: tNav("home"), href: "/" }, { label: t("title") }, { label: title }]} />
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-h1 text-text">{title}</h1>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-text-3">
          {policy.publishedAtUtc ? <span>{t("updated", { date: formatDate(policy.publishedAtUtc, locale) })}</span> : null}
          {policy.publishedAtUtc ? <span aria-hidden="true">·</span> : null}
          <span>{t("version", { version: policy.versionNumber })}</span>
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
        <nav aria-label={t("navLabel")} className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          {headings.length > 0 ? (
            <div className="hidden flex-col gap-2 rounded-md border border-border bg-surface p-4 lg:flex">
              <div className="flex items-center gap-2 text-small font-semibold text-text">
                <ListTree className="size-4 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{t("toc")}</span>
              </div>
              <ul className="flex flex-col gap-1 text-small">
                {headings.map((heading) => (
                  <li key={heading.id}>
                    <a
                      href={`#${heading.id}`}
                      className="flex min-h-8 items-center rounded-sm px-2 text-text-2 transition-colors duration-120 ease-standard hover:bg-surface-2 hover:text-text"
                    >
                      {heading.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <ul className="flex flex-row flex-wrap gap-2 lg:flex-col lg:gap-1">
            {visibleKinds.map((item) => {
              const active = item.slug === kind;
              return (
                <li key={item.slug}>
                  <Link
                    href={`/policies/${item.slug}`}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-10 items-center rounded-sm border px-3 text-body transition-colors duration-120 ease-standard ${
                      active
                        ? "border-primary/30 bg-primary-soft font-semibold text-link"
                        : "border-border bg-surface text-text-2 hover:border-border-strong hover:bg-surface-2 hover:text-text"
                    }`}
                  >
                    {t(`kinds.${item.slug}`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-6">
          <article className="min-w-0 rounded-md border border-border bg-surface p-5 sm:p-8">
            <div className="max-w-[72ch]">
              <PolicyBody body={body} />
            </div>
          </article>

          {number ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-surface p-5 sm:p-6">
              <p className="font-display text-h3 text-text">{t("helpTitle")}</p>
              <Button href={whatsAppUrl(number, helpText)} {...NEW_TAB} variant="whatsapp" iconStart={MessageCircle}>
                {t("helpLink")}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
