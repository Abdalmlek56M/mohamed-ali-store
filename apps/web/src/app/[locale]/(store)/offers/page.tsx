import { Percent, Tag } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge } from "@/components/ds/Badge";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { ProductCard } from "@/components/ds/ProductCard";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { offerLineHref, runningOffers } from "@/features/home/home-rules";
import { loadOffers } from "@/features/home/load-home";
import { routing } from "@/i18n/routing";
import { mediaUrl } from "@/lib/media";
import { openGraphBase, pageSeo } from "@/lib/seo/page-seo";
import { localizedPath } from "@/lib/seo/urls";

interface Props {
  params: Promise<{ locale: string }>;
}

const CARD_SIZES = "(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 46vw";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "offers" });
  return {
    title: t("title"),
    description: t("description"),
    ...(await pageSeo(locale, "/offers")),
    openGraph: { ...openGraphBase(locale), title: t("title"), description: t("description"), url: localizedPath(locale, "/offers") }
  };
}

export default async function OffersPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [t, rawOffers] = await Promise.all([getTranslations("offers"), loadOffers()]);
  const offers = runningOffers(rawOffers, new Date());
  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-8 pt-4 pb-16 md:gap-10 md:pt-6")}>
      <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("title") }]} />

      <header className="flex flex-col gap-2 border-b border-border pb-6">
        {offers.length > 0 ? (
          <div className="flex items-center gap-2 text-sale">
            <Percent className="size-5" aria-hidden="true" />
            <span className="text-overline font-semibold uppercase">{t("eyebrow")}</span>
          </div>
        ) : null}
        <h1 className="font-display text-h2 text-text md:text-h1">{t("title")}</h1>
        {offers.length > 0 ? <p className="max-w-2xl text-body text-text-2">{t("subtitle")}</p> : null}
      </header>

      {offers.length === 0 ? (
        <EmptyState
          className="rounded-md border border-border bg-surface"
          icon={Tag}
          title={t("empty.title")}
          description={t("empty.body")}
          action={
            <Button href="/products" size="md">
              {t("empty.browse")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-10">
          {offers.map((offer) => {
            const title = (locale === "ar" ? offer.titleAr : offer.titleEn)?.trim() || offer.titleAr || offer.titleEn;
            const desc = (locale === "ar" ? offer.descriptionAr : offer.descriptionEn)?.trim() || null;
            const sortedItems = [...offer.items].sort((a, b) => a.sortOrder - b.sortOrder);
            return (
              <section key={offer.id} className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 shadow-xs md:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div className="flex flex-col gap-1">
                    <h2 dir="auto" className="font-display text-h3 text-text md:text-h2">
                      <bdi>{title}</bdi>
                    </h2>
                    {desc ? (
                      <p dir="auto" className="text-body text-text-2">
                        <bdi>{desc}</bdi>
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="sale">{t("itemCount", { count: sortedItems.length })}</Badge>
                    {offer.endsAtUtc ? (
                      <Badge tone="warning">{t("endsOn", { date: formatDate(offer.endsAtUtc) })}</Badge>
                    ) : null}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 md:gap-4">
                  {sortedItems.map((line) => {
                    const href = offerLineHref(line);
                    return (
                      <ProductCard
                        key={`${offer.id}-${line.productId}`}
                        product={{
                          id: `${offer.id}-${line.productId}`,
                          name: line.productName,
                          href,
                          ...(line.thumbnailStorageKey ? { imageSrc: mediaUrl(line.thumbnailStorageKey) } : {}),
                          price: line.offerPrice,
                          ...(line.basePrice > line.offerPrice ? { previousPrice: line.basePrice } : {}),
                          cta: { href, label: t("viewItem") }
                        }}
                        sizes={CARD_SIZES}
                        className="h-full"
                      />
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
