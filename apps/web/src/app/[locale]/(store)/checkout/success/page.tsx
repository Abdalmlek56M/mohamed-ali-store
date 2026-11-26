import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Stepper } from "@/components/ds/Stepper";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { OrderSuccess } from "@/features/checkout/OrderSuccess";
import { routing } from "@/i18n/routing";
import { whatsAppNumber } from "@/lib/contact";
import { loadStorefront } from "@/lib/storefront";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "orderSuccess" });
  return { title: t("pageTitle"), robots: { index: false } };
}

export default async function OrderSuccessPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [storefront, t] = await Promise.all([loadStorefront(), getTranslations("checkout.steps")]);

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:py-8")}>
      <Stepper className="max-w-xl" current={2} steps={[{ label: t("cart") }, { label: t("checkout") }, { label: t("confirmation") }]} />
      <OrderSuccess
        whatsApp={{ number: whatsAppNumber(storefront.contactLinks), template: storefront.whatsAppTemplates.order }}
        transferInstructions={storefront.checkout.transferInstructions}
      />
    </div>
  );
}
