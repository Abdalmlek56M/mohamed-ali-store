import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { RemoteScannerPage } from "@/features/scanner/RemoteScannerPage";
import { routing } from "@/i18n/routing";

export const metadata: Metadata = {
  title: "Mobile Barcode Scanner",
  robots: { index: false, follow: false }
};

export default async function ScanBridgeRoute({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return <RemoteScannerPage token={token} />;
}
