import { getTranslations } from "next-intl/server";
import { ClockIcon, ExternalIcon, MailIcon, MapPinIcon, PhoneIcon, WhatsAppIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import { PaymentMarks } from "@/components/ui/PaymentMarks";
import { enabledPaymentMethods } from "@/components/ui/payment-marks-rules";
import { publishedPolicySlugs } from "@/features/policies/published-policies";
import { Link } from "@/i18n/navigation";
import { NEW_TAB, Platform, SOCIAL_PLATFORMS, contactLinkProps, displayPhone, distinctPhone, findLink } from "@/lib/contact";
import type { StorefrontData } from "@/lib/storefront";
import { LocaleSwitch } from "./LocaleSwitch";
import { PlatformIcon } from "./PlatformIcon";
import { ThemeToggle } from "./ThemeToggle";

type StorefrontWithOptionalMap = StorefrontData & { mapUrl?: string | null };

/**
 * Compact single-strip Counter Footer (Phase 0b owner spec):
 * - No multi-column link directory.
 * - Strip 1: Store facts strictly from settings (address, hours, WhatsApp/phone, map link if configured, social icons) + active PaymentMarks.
 * - Strip 2: Small policy/FAQ/warranty links + Theme & Language switches.
 */
export async function Footer({ storefront }: { storefront: StorefrontData }) {
  const [t, tp, tm, policies] = await Promise.all([
    getTranslations("footer"),
    getTranslations("policies.kinds"),
    getTranslations("paymentMarks"),
    publishedPolicySlugs()
  ]);

  const extended = storefront as StorefrontWithOptionalMap;
  const social = storefront.contactLinks.filter(
    (l) => l.showOnSite && l.platform !== Platform.WhatsApp && (SOCIAL_PLATFORMS as readonly string[]).includes(l.platform)
  );
  const whatsApp = findLink(storefront.contactLinks, Platform.WhatsApp);
  const phone = distinctPhone(storefront.contactLinks);
  const mapContact = findLink(storefront.contactLinks, "Map") ?? findLink(storefront.contactLinks, "Location");
  const mapHref = extended.mapUrl?.trim() || mapContact?.value?.trim() || null;
  const activePayments = enabledPaymentMethods(storefront.payment);

  const smallLinks = [
    ...policies.map((slug) => ({ href: `/policies/${slug}`, label: tp(slug) })),
    { href: "/warranty", label: t("warrantyLookup") },
    { href: "/faq", label: t("faq") },
    { href: "/feedback", label: t("feedback") }
  ];

  return (
    <footer className="mt-12 border-t border-line bg-panel text-muted">
      <div className="shell flex flex-col gap-3 py-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-5">
        {/* Strip 1: Store facts from settings + active payment marks */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-fg">
            <Link href="/" aria-label="Mohamed Ali" className="shrink-0 text-fg">
              <Logo size="sm" />
            </Link>

            {storefront.pickupAddress ? (
              <span className="inline-flex items-center gap-1.5 text-muted">
                <span aria-hidden="true" className="text-blue-text"><MapPinIcon size={14} /></span>
                <span>{storefront.pickupAddress}</span>
              </span>
            ) : null}

            {mapHref ? (
              <a
                href={mapHref}
                {...NEW_TAB}
                className="inline-flex items-center gap-1 font-bold text-blue-text transition-colors duration-150 hover:underline"
              >
                <span>{t("map")}</span>
                <ExternalIcon size={13} />
              </a>
            ) : null}

            {storefront.whatsAppHours ? (
              <span className="inline-flex items-center gap-1.5 text-muted">
                <span aria-hidden="true" className="text-blue-text"><ClockIcon size={14} /></span>
                <span>{storefront.whatsAppHours}</span>
              </span>
            ) : null}

            {whatsApp ? (
              <a
                {...contactLinkProps(whatsApp)}
                className="inline-flex items-center gap-1.5 font-bold text-fg transition-colors duration-150 hover:text-whatsapp"
              >
                <span aria-hidden="true" className="text-whatsapp"><WhatsAppIcon size={15} /></span>
                <span dir="ltr" className="price-num">{displayPhone(whatsApp.value)}</span>
              </a>
            ) : null}

            {phone ? (
              <a
                {...contactLinkProps(phone)}
                className="inline-flex items-center gap-1.5 font-bold text-fg transition-colors duration-150 hover:text-blue-text"
              >
                <span aria-hidden="true" className="text-blue-text"><PhoneIcon size={14} /></span>
                <span dir="ltr" className="price-num">{displayPhone(phone.value)}</span>
              </a>
            ) : null}

            {storefront.email ? (
              <a
                href={`mailto:${storefront.email}`}
                className="inline-flex items-center gap-1.5 text-muted transition-colors duration-150 hover:text-fg"
              >
                <MailIcon size={14} />
                <span dir="ltr" className="price-num">{storefront.email}</span>
              </a>
            ) : null}

            {social.length > 0 ? (
              <span className="inline-flex items-center gap-1">
                {social.map((link) => (
                  <a
                    key={link.platform}
                    {...contactLinkProps(link)}
                    aria-label={t(`platforms.${link.platform as (typeof SOCIAL_PLATFORMS)[number]}`)}
                    className="inline-flex size-8 items-center justify-center rounded-sm border border-line bg-panel-raised text-fg transition-colors duration-150 hover:border-blue hover:text-blue-text"
                  >
                    <PlatformIcon platform={link.platform} size={15} />
                  </a>
                ))}
              </span>
            ) : null}
          </div>

          <PaymentMarks methods={activePayments} label={tm("label")} />
        </div>

        {/* Strip 2: Small policy & FAQ line + Theme & Language switches */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {smallLinks.map((item) => (
              <Link key={item.href} href={item.href} className="text-muted transition-colors duration-150 hover:text-fg">
                {item.label}
              </Link>
            ))}
            <span className="text-muted/80">{t("copyright", { year: new Date().getFullYear() })}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle showLabel />
            {storefront.englishEnabled ? <LocaleSwitch /> : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
