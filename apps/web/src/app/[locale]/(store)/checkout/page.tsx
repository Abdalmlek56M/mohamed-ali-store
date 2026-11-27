import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Alert } from "@/components/ds/Alert";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Stepper } from "@/components/ds/Stepper";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { isCustomerWarrantyVisible } from "@/components/store/warranty-visibility-rules";
import { CheckoutForm } from "@/features/checkout/CheckoutForm";
import { loadShippingRates } from "@/features/checkout/load-shipping-rates";
import { routing } from "@/i18n/routing";
import { loadStorefront } from "@/lib/storefront";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "checkout" });
  return { title: t("title"), robots: { index: false } };
}

export default async function CheckoutPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("checkout");
  const [storefront, rates] = await Promise.all([loadStorefront(), loadShippingRates()]);

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:py-8")}>
      <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("steps.cart"), href: "/cart" }, { label: t("title") }]} />
      <h1 className="font-display text-h1 text-text">{t("title")}</h1>
      <Stepper className="max-w-xl" current={1} steps={[{ label: t("steps.cart") }, { label: t("steps.checkout") }, { label: t("steps.confirmation") }]} />
      {rates ? (
        <CheckoutForm
          settings={storefront.checkout}
          payment={storefront.payment}
          pickupEnabled={rates.pickupEnabled}
          pickupAddress={rates.pickupAddress}
          governorates={rates.governorates}
          warrantyVisible={isCustomerWarrantyVisible(storefront.warrantyEnabled)}
        />
      ) : (
        <Alert tone="danger">{t("loadFailed")}</Alert>
      )}
    </div>
  );
}
