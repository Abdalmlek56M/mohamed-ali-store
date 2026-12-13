import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isCustomerWarrantyVisible } from "@/lib/warranty-visibility-rules";
import { CartPage } from "@/features/cart/CartPage";
import { routing } from "@/i18n/routing";
import { whatsAppNumber } from "@/lib/contact";
import { loadStorefront } from "@/lib/storefront";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "cart" });
  return { title: t("title"), robots: { index: false } };
}

export default async function CartRoute({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const storefront = await loadStorefront();

  return (
    <CartPage
      whatsAppNumber={whatsAppNumber(storefront.contactLinks)}
      freeShippingMinimum={storefront.checkout.freeShippingMinimum}
      warrantyVisible={isCustomerWarrantyVisible(storefront.warrantyEnabled)}
      priceLabels={storefront.priceLabels}
    />
  );
}
