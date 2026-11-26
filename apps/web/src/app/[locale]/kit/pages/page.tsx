import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { Footer } from "@/components/layout/Footer";
import { routing } from "@/i18n/routing";
import { buildDemoStorefront } from "./demo-data";
import { KitPagesPreview } from "./KitPagesPreview";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (process.env.NODE_ENV === "production") return {};
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "kitPages" });
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false }
  };
}

/**
 * Phase 0c owner design approval route (`/[locale]/kit/pages` — `docs/ui/brief.md §8`):
 * Renders Home, Catalog, and Product (in-stock & sold-out) as finished static designs inside the real Counter shell.
 */
export default async function KitPagesRoute({ params }: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const demoStorefront = buildDemoStorefront(locale);

  return (
    <Suspense fallback={null}>
      <KitPagesPreview storefront={demoStorefront} footer={<Footer storefront={demoStorefront} />} />
    </Suspense>
  );
}
