import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Logo } from "@/components/ui/Logo";
import { MailIcon, PhoneIcon, WhatsAppIcon } from "@/components/ui/icons";
import { PaymentMarks } from "@/components/ui/PaymentMarks";
import { enabledPaymentMethods } from "@/components/ui/payment-marks-rules";
import { publishedPolicySlugs } from "@/features/policies/published-policies";
import { Platform, SOCIAL_PLATFORMS, contactLinkProps, displayPhone, distinctPhone, findLink } from "@/lib/contact";
import type { StorefrontData } from "@/lib/storefront";
import { LocaleSwitch } from "./LocaleSwitch";
import { PlatformIcon } from "./PlatformIcon";
import { ThemeToggle } from "./ThemeToggle";

const linkClass = "flex min-h-11 items-center text-sm text-muted transition-colors hover:text-fg md:min-h-9";
const headingClass = "m-0 text-xs font-extrabold tracking-wide text-fg";
const contactRow = "group flex min-h-11 items-start gap-3 text-sm text-muted transition-colors hover:text-fg";
const contactIcon =
  "flex size-9 shrink-0 items-center justify-center rounded-sm border border-line-strong bg-panel-raised text-fg transition-colors group-hover:border-blue group-hover:text-blue-text";
const contactLabel = "text-xs leading-5 text-muted";
const contactValue = "block min-w-0 truncate text-sm font-bold text-fg";

/**
 * Storefront footer (`brief.md §2, §4, §6` + owner rules):
 * - Every phone, social link, hours, and address comes strictly from `storefront` API settings (never hardcoded).
 * - Payment marks display only the payment methods enabled in `storefront.payment`.
 * - Houses the ThemeToggle and LocaleSwitch (when `englishEnabled` is true).
 * - Reserves bottom safe-area clearance for the mobile BottomTabBar.
 */
export async function Footer({ storefront }: { storefront: StorefrontData }) {
  const [t, tp, th, tm, policies] = await Promise.all([
    getTranslations("footer"),
    getTranslations("policies.kinds"),
    getTranslations("header"),
    getTranslations("paymentMarks"),
    publishedPolicySlugs()
  ]);

  const social = storefront.contactLinks.filter(
    (l) => l.showOnSite && l.platform !== Platform.WhatsApp && (SOCIAL_PLATFORMS as readonly string[]).includes(l.platform)
  );
  const whatsApp = findLink(storefront.contactLinks, Platform.WhatsApp);
  const phone = distinctPhone(storefront.contactLinks);
  const activePayments = enabledPaymentMethods(storefront.payment);
  const hasContact = Boolean(whatsApp || phone || storefront.email || storefront.whatsAppHours || storefront.pickupAddress);

  const shop = [
    { href: "/products", label: t("allProducts") },
    { href: "/products?condition=New", label: t("shop.new") },
    { href: "/products?condition=Used", label: t("shop.used") },
    { href: "/builds", label: t("shop.builds") },
    { href: "/builder", label: t("shop.builder") },
    { href: "/customer-builds", label: t("shop.customerBuilds") },
    { href: "/services", label: th("services") }
  ];

  const help = [
    ...policies.map((slug) => ({ href: `/policies/${slug}`, label: tp(slug) })),
    { href: "/warranty", label: t("warrantyLookup") },
    { href: "/faq", label: t("faq") },
    { href: "/feedback", label: t("feedback") }
  ];

  return (
    <footer className="mt-16 border-t border-line bg-panel text-muted">
      <div className="shell">
        <div aria-hidden="true" className="diagonal-divider -mt-px" />
      </div>

      <div className={`shell grid grid-cols-2 gap-x-6 gap-y-10 pb-10 pt-12 ${hasContact ? "lg:grid-cols-[1.4fr_1fr_1fr_1.3fr]" : "lg:grid-cols-[1.5fr_1fr_1fr]"} lg:gap-12`}>
        <div className="col-span-2 flex flex-col gap-4 lg:col-span-1">
          <Link href="/" aria-label="Mohamed Ali" className="flex self-start text-fg">
            <Logo size="md" />
          </Link>
          <p className="m-0 max-w-[34ch] text-sm leading-7 text-muted">{t("tagline")}</p>
          {social.length > 0 ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {social.map((link) => (
                <a
                  key={link.platform}
                  {...contactLinkProps(link)}
                  aria-label={t(`platforms.${link.platform as (typeof SOCIAL_PLATFORMS)[number]}`)}
                  className="press flex size-11 items-center justify-center rounded-sm border border-line-strong bg-panel-raised text-fg transition-colors hover:border-blue hover:text-blue-text"
                >
                  <PlatformIcon platform={link.platform} />
                </a>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <ThemeToggle showLabel />
            {storefront.englishEnabled ? <LocaleSwitch /> : null}
          </div>
        </div>

        <nav aria-labelledby="footer-shop" className="flex flex-col gap-1">
          <h2 id="footer-shop" className={`${headingClass} mb-2`}>
            {t("shop.title")}
          </h2>
          {shop.map((item) => (
            <Link key={item.href} href={item.href} className={linkClass}>
              {item.label}
            </Link>
          ))}
        </nav>

        <nav aria-labelledby="footer-help" className="flex flex-col gap-1">
          <h2 id="footer-help" className={`${headingClass} mb-2`}>
            {t("help")}
          </h2>
          {help.map((item) => (
            <Link key={item.href} href={item.href} className={linkClass}>
              {item.label}
            </Link>
          ))}
        </nav>

        {hasContact ? (
          <div className="col-span-2 flex flex-col gap-1 lg:col-span-1">
            <h2 className={`${headingClass} mb-2`}>{t("contact")}</h2>
            <dl className="m-0 flex flex-col gap-1.5">
              {whatsApp ? (
                <div>
                  <dt className="sr-only">{t("platforms.WhatsApp")}</dt>
                  <dd className="m-0">
                    <a {...contactLinkProps(whatsApp)} className={contactRow}>
                      <span className={contactIcon}>
                        <WhatsAppIcon size={18} />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className={contactLabel}>{t("platforms.WhatsApp")}</span>
                        <span dir="ltr" className={`${contactValue} price-num text-start`}>
                          {displayPhone(whatsApp.value)}
                        </span>
                      </span>
                    </a>
                  </dd>
                </div>
              ) : null}
              {phone ? (
                <div>
                  <dt className="sr-only">{t("phone")}</dt>
                  <dd className="m-0">
                    <a {...contactLinkProps(phone)} className={contactRow}>
                      <span className={contactIcon}>
                        <PhoneIcon size={18} />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className={contactLabel}>{t("phone")}</span>
                        <span dir="ltr" className={`${contactValue} price-num text-start`}>
                          {displayPhone(phone.value)}
                        </span>
                      </span>
                    </a>
                  </dd>
                </div>
              ) : null}
              {storefront.email ? (
                <div>
                  <dt className="sr-only">{t("email")}</dt>
                  <dd className="m-0">
                    <a href={`mailto:${storefront.email}`} className={contactRow}>
                      <span className={contactIcon}>
                        <MailIcon size={18} />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className={contactLabel}>{t("email")}</span>
                        <span dir="ltr" title={storefront.email} className={`${contactValue} price-num text-start [overflow-wrap:normal]`}>
                          {storefront.email}
                        </span>
                      </span>
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
            {storefront.whatsAppHours ? <p className="m-0 mt-2 text-xs leading-6 text-muted">{storefront.whatsAppHours}</p> : null}
            {storefront.pickupAddress ? <p className="m-0 text-xs leading-6 text-muted">{storefront.pickupAddress}</p> : null}
          </div>
        ) : null}
      </div>

      <div className="shell">
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pb-[calc(4.75rem+env(safe-area-inset-bottom))] pt-5 text-xs md:pb-8">
          <div className="flex flex-wrap items-center gap-3">
            <span>{t("copyright", { year: new Date().getFullYear() })}</span>
            {storefront.domain ? <span className="ltr-text text-xs text-fg">{storefront.domain}</span> : null}
          </div>
          <PaymentMarks methods={activePayments} label={tm("label")} />
        </div>
      </div>
    </footer>
  );
}
