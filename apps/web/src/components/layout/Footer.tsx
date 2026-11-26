import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { isCustomerWarrantyVisible } from "@/components/store/warranty-visibility-rules";
import { ClockIcon, ExternalIcon, MailIcon, MapPinIcon, PhoneIcon, WhatsAppIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import { PaymentMarks } from "@/components/ui/PaymentMarks";
import { enabledPaymentMethods } from "@/components/ui/payment-marks-rules";
import { publishedPolicySlugs } from "@/features/policies/published-policies";
import { Link } from "@/i18n/navigation";
import { NEW_TAB, contactLinkProps, displayPhone } from "@/lib/contact";
import { localizedName } from "@/lib/localized-name";
import type { StorefrontData } from "@/lib/storefront";
import { categoryHref } from "./nav-links";
import { PlatformIcon } from "./PlatformIcon";
import { shopContacts } from "./shop-contacts";

const COLUMN_LINK = "text-sm text-muted no-underline decoration-2 underline-offset-4 transition-colors duration-150 hover:text-fg hover:underline";
const FOOTER_CATEGORY_LIMIT = 8;

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <nav aria-label={title} className="flex min-w-0 flex-col gap-4">
      <h2 className="m-0 type-section-title flex items-center gap-2 text-fg">
        <span aria-hidden="true" className="h-4 w-1 -skew-x-[22deg] bg-blue rtl:skew-x-[22deg]" />
        {title}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">{children}</ul>
    </nav>
  );
}

/**
 * Commercial footer (`brief.md §4`): logo and one line about the shop with the social icons, columns of links (categories, customer
 * service, policies, my account), a contact block from settings, the enabled payment marks, and a bottom bar with the copyright
 * and the credit line "Developed by 3bdalmlek" (new tab, `rel="noopener"`). Warranty links stay hidden while the flag is off.
 */
export async function Footer({ storefront }: { storefront: StorefrontData & { mapUrl?: string | null } }) {
  const [locale, t, tp, tm, policies] = await Promise.all([
    getLocale(),
    getTranslations("footer"),
    getTranslations("policies.kinds"),
    getTranslations("paymentMarks"),
    publishedPolicySlugs()
  ]);

  const contacts = shopContacts(storefront);
  const warrantyVisible = isCustomerWarrantyVisible(storefront.warrantyEnabled);
  const activePayments = enabledPaymentMethods(storefront.payment);
  const visiblePolicies = warrantyVisible ? policies : policies.filter((slug) => slug !== "warranty");
  const { whatsApp, phone, social, address, hours, mapHref } = contacts;

  return (
    <footer className="mt-14 border-t-2 border-blue bg-panel text-muted">
      <div className="shell grid grid-cols-2 gap-x-8 gap-y-10 py-12 md:grid-cols-3 xl:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_1.5fr]">
        <div className="col-span-2 flex min-w-0 flex-col gap-4 md:col-span-3 xl:col-span-1">
          <Link href="/" aria-label={storefront.storeName} className="flex w-fit text-fg no-underline">
            <Logo size="lg" />
          </Link>
          <p className="m-0 max-w-sm text-sm leading-6">{t("tagline")}</p>
          {social.length > 0 ? (
            <ul aria-label={t("socialLabel")} className="m-0 flex list-none flex-wrap gap-2 p-0">
              {social.map((link) => (
                <li key={link.platform}>
                  <a
                    {...contactLinkProps(link)}
                    aria-label={t(`platforms.${link.platform as "Facebook"}`)}
                    className="flex size-10 items-center justify-center rounded-sm border-2 border-line-strong bg-panel-raised text-fg transition-colors duration-150 hover:border-blue hover:text-blue-text"
                  >
                    <PlatformIcon platform={link.platform} size={18} />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <Column title={t("shop.title")}>
          {storefront.categories.slice(0, FOOTER_CATEGORY_LIMIT).map((category) => (
            <li key={category.slug}>
              <Link href={categoryHref(category.slug)} className={COLUMN_LINK}>
                {localizedName(category, locale)}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/products" className={`${COLUMN_LINK} font-bold text-blue-text`}>
              {t("allProducts")}
            </Link>
          </li>
        </Column>

        <Column title={t("support.title")}>
          <li><Link href="/services" className={COLUMN_LINK}>{t("support.services")}</Link></li>
          <li><Link href="/builds" className={COLUMN_LINK}>{t("shop.builds")}</Link></li>
          <li><Link href="/builder" className={COLUMN_LINK}>{t("shop.builder")}</Link></li>
          <li><Link href="/customer-builds" className={COLUMN_LINK}>{t("shop.customerBuilds")}</Link></li>
          <li><Link href="/faq" className={COLUMN_LINK}>{t("faq")}</Link></li>
          <li><Link href="/feedback" className={COLUMN_LINK}>{t("feedback")}</Link></li>
        </Column>

        {visiblePolicies.length > 0 || warrantyVisible ? (
          <Column title={t("policiesTitle")}>
            {visiblePolicies.map((slug) => (
              <li key={slug}>
                <Link href={`/policies/${slug}`} className={COLUMN_LINK}>
                  {tp(slug)}
                </Link>
              </li>
            ))}
            {warrantyVisible ? (
              <li>
                <Link href="/warranty" className={COLUMN_LINK}>
                  {t("warrantyLookup")}
                </Link>
              </li>
            ) : null}
          </Column>
        ) : null}

        <Column title={t("account.title")}>
          <li><Link href="/account" className={COLUMN_LINK}>{t("account.overview")}</Link></li>
          <li><Link href="/account/favourites" className={COLUMN_LINK}>{t("account.favourites")}</Link></li>
          <li><Link href="/account/builds" className={COLUMN_LINK}>{t("account.builds")}</Link></li>
          <li><Link href="/cart" className={COLUMN_LINK}>{t("account.cart")}</Link></li>
        </Column>

        <div className="col-span-2 flex min-w-0 flex-col gap-4 md:col-span-2 xl:col-span-1">
          <h2 className="m-0 type-section-title flex items-center gap-2 text-fg">
            <span aria-hidden="true" className="h-4 w-1 -skew-x-[22deg] bg-blue rtl:skew-x-[22deg]" />
            {t("contact")}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-3 p-0 text-sm">
            {address ? (
              <li className="flex items-start gap-2.5">
                <span aria-hidden="true" className="mt-0.5 text-blue-text"><MapPinIcon size={16} /></span>
                <span className="min-w-0 flex-1 leading-6">{address}</span>
              </li>
            ) : null}
            {mapHref ? (
              <li>
                <a href={mapHref} {...NEW_TAB} className="inline-flex items-center gap-1.5 font-bold text-blue-text no-underline decoration-2 underline-offset-4 hover:underline">
                  {t("map")}
                  <ExternalIcon size={14} />
                </a>
              </li>
            ) : null}
            {hours ? (
              <li className="flex items-center gap-2.5">
                <span aria-hidden="true" className="text-blue-text"><ClockIcon size={16} /></span>
                <span>{hours}</span>
              </li>
            ) : null}
            {whatsApp ? (
              <li>
                <a {...contactLinkProps(whatsApp)} className="inline-flex items-center gap-2.5 font-bold text-fg no-underline transition-colors duration-150 hover:text-whatsapp">
                  <span aria-hidden="true" className="text-whatsapp"><WhatsAppIcon size={16} /></span>
                  <span dir="ltr" className="price-num">{displayPhone(whatsApp.value)}</span>
                </a>
              </li>
            ) : null}
            {phone ? (
              <li>
                <a {...contactLinkProps(phone)} className="inline-flex items-center gap-2.5 font-bold text-fg no-underline transition-colors duration-150 hover:text-blue-text">
                  <span aria-hidden="true" className="text-blue-text"><PhoneIcon size={16} /></span>
                  <span dir="ltr" className="price-num">{displayPhone(phone.value)}</span>
                </a>
              </li>
            ) : null}
            {storefront.email ? (
              <li>
                <a href={`mailto:${storefront.email}`} className="inline-flex items-center gap-2.5 text-muted no-underline transition-colors duration-150 hover:text-fg">
                  <span aria-hidden="true" className="text-blue-text"><MailIcon size={16} /></span>
                  <span dir="ltr" className="price-num">{storefront.email}</span>
                </a>
              </li>
            ) : null}
          </ul>
        </div>
      </div>

      {activePayments.length > 0 ? (
        <div className="border-t border-line">
          <div className="shell flex flex-wrap items-center justify-between gap-3 py-5">
            <span className="text-xs font-bold text-muted">{tm("label")}</span>
            <PaymentMarks methods={activePayments} label={tm("label")} />
          </div>
        </div>
      ) : null}

      <div className="border-t border-line bg-canvas">
        <div className="shell flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-xs lg:pb-4">
          <span>{t("copyright", { year: new Date().getFullYear() })}</span>
          <a
            href="https://www.facebook.com/3bdalmlekz"
            target="_blank"
            rel="noopener"
            dir="ltr"
            className="price-num font-bold text-muted no-underline decoration-2 underline-offset-4 transition-colors duration-150 hover:text-blue-text hover:underline"
          >
            Developed by 3bdalmlek
          </a>
        </div>
      </div>
    </footer>
  );
}
