import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BuildViewBeacon } from "@/features/builder/BuildViewBeacon";
import { BuildVisibilityControl } from "@/features/builder/BuildVisibilityControl";
import { SharedBuildParts } from "@/features/builder/SharedBuildParts";
import { SharedBuildSummary } from "@/features/builder/SharedBuildSummary";
import { isSavedToken } from "@/features/builder/builder-state";
import { specNameMap } from "@/features/builder/issue-text";
import { loadSharedBuild } from "@/features/builder/load-shared-build";
import { parseVisibility } from "@/features/builder/build-visibility";
import { loadSlots } from "@/features/builder/load-slots";
import { localizeSlots } from "@/features/builder/slot-names";
import { BuildReactions } from "@/features/community/BuildReactions";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { isCustomerWarrantyVisible } from "@/lib/warranty-visibility-rules";
import { routing } from "@/i18n/routing";
import { siteUrl, whatsAppNumber } from "@/lib/contact";
import { loadStorefront } from "@/lib/storefront";
import { parseUsage } from "@/lib/usage";

interface Props {
  params: Promise<{ locale: string; token: string }>;
}

/** A shared build is one person's link, not a page to find in search. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, token } = await params;
  if (!hasLocale(routing.locales, locale) || !isSavedToken(token) || !(await loadStorefront()).buildSharingEnabled) return {};
  const t = await getTranslations({ locale, namespace: "sharedBuild" });
  const build = await loadSharedBuild(token);
  return { title: build?.name ?? t("untitled"), robots: { index: false, follow: false } };
}

export default async function SharedBuildPage({ params }: Props) {
  const { locale, token } = await params;
  if (!hasLocale(routing.locales, locale) || !isSavedToken(token)) notFound();
  setRequestLocale(locale);
  const storefront = await loadStorefront();
  // Build sharing is switched off in settings (default): shared builds do not exist for customers.
  if (!storefront.buildSharingEnabled) notFound();
  const build = await loadSharedBuild(token);
  if (!build) notFound();
  const [t, tu, rawSlots] = await Promise.all([getTranslations("sharedBuild"), getTranslations("usage"), loadSlots()]);
  const slots = rawSlots ? localizeSlots(rawSlots, storefront.categoryTree, locale) : [];
  const slotNames = Object.fromEntries(slots.map((entry) => [entry.slot, entry.name]));
  const usage = parseUsage(build.usage);
  const evaluation = build.evaluation;
  const visibility = parseVisibility(build.visibility);

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:py-8")}>
      {visibility !== "Private" && !build.isOwner ? <BuildViewBeacon token={token} /> : null}
      <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("builder"), href: "/builder" }, { label: build.name ?? t("untitled") }]} />
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 dir="auto" className="font-display text-h1 text-text">
            <bdi>{build.name ?? t("untitled")}</bdi>
          </h1>
          {build.authorName ? <p className="text-body text-text-2">{t("by", { name: build.authorName })}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {usage ? <Badge tone="brand">{tu(usage)}</Badge> : null}
          {visibility !== "Private" ? <BuildReactions token={token} initial={build.reactions} /> : null}
        </div>
      </div>
      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
          {evaluation.missingCodes.length > 0 ? <Alert tone="warning">{t("missing")}</Alert> : null}
          <SharedBuildParts priceOption={evaluation.priceOption} parts={evaluation.parts} slotNames={slotNames} warrantyVisible={isCustomerWarrantyVisible(storefront.warrantyEnabled)} />
          {build.isOwner ? (
            <section aria-labelledby="shared-build-visibility" className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
              <h2 id="shared-build-visibility" className="font-display text-h4 text-text">
                {t("visibilityTitle")}
              </h2>
              <BuildVisibilityControl token={token} visibility={visibility} moderation={build.moderation ?? null} />
            </section>
          ) : null}
        </div>
        <SharedBuildSummary
          token={token}
          evaluation={evaluation}
          slotNames={slotNames}
          specNames={specNameMap(storefront.categoryTree, locale)}
          whatsApp={{ number: whatsAppNumber(storefront.contactLinks), template: storefront.whatsAppTemplates.build }}
          pageUrl={siteUrl(storefront.domain, `/b/${token}`)}
          canSave={!build.isOwner}
        />
      </div>
    </div>
  );
}
