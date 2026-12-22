import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { unwrap } from "@mas/api-client";
import { Footer, type FooterColumn, type FooterContact } from "@/components/ds/Footer";
import type { SocialLink } from "@/components/ds/SocialIcon";
import { isCustomerWarrantyVisible } from "@/lib/warranty-visibility-rules";
import { CartProvider } from "@/features/cart/cart-context";
import { MiniCart } from "@/features/cart/MiniCart";
import { publishedPolicySlugs } from "@/features/policies/published-policies";
import { createServerApi } from "@/lib/api/server";
import { Platform, contactHref, displayPhone, findLink, whatsAppNumber, whatsAppUrl } from "@/lib/contact";
import { localizedName } from "@/lib/localized-name";
import { enabledPaymentMethods } from "@/lib/payment-marks-rules";
import { loadStorefront, type StorefrontData } from "@/lib/storefront";
import { BackToTop } from "./BackToTop";
import { AddedToCartToast } from "./AddedToCartToast";
import { MaintenanceGate } from "./MaintenanceScreen";
import { SiteHeader } from "./SiteHeader";
import { SitePaymentMarks } from "./SitePaymentMarks";
import { toSiteCategories } from "./site-nav-rules";

type Translate = Awaited<ReturnType<typeof getTranslations>>;

/** Facebook and Instagram links the owner chose to show on the site (the design system has no other brand marks). */
function socialLinks(storefront: StorefrontData, t: Translate): SocialLink[] {
  return storefront.contactLinks.flatMap((link): SocialLink[] => {
    if (!link.showOnSite) return [];
    if (link.platform === Platform.Facebook) return [{ kind: "facebook", href: contactHref(link), label: t("social.facebook") }];
    if (link.platform === Platform.Instagram) return [{ kind: "instagram", href: contactHref(link), label: t("social.instagram") }];
    return [];
  });
}

/** Storefront frame: providers, the bars above the page, the footer, the "added to cart" toast. */
export async function SiteFrame({ children, previewLayout }: { children: ReactNode; previewLayout?: StorefrontData["layout"] }) {
  const [published, locale, t, tp, policies] = await Promise.all([
    loadStorefront(),
    getLocale(),
    getTranslations("site"),
    getTranslations("policies.kinds"),
    publishedPolicySlugs()
  ]);

  const storefront = previewLayout ? { ...published, layout: previewLayout } : published;
  const phoneLink = findLink(storefront.contactLinks, Platform.Phone);
  const whatsAppDigits = whatsAppNumber(storefront.contactLinks);
  const phone = phoneLink ? { label: displayPhone(phoneLink.value), href: contactHref(phoneLink) } : undefined;
  const whatsapp = whatsAppDigits ? { label: t("topBar.whatsapp"), href: whatsAppUrl(whatsAppDigits) } : undefined;
  const social = socialLinks(storefront, t);
  const warrantyVisible = isCustomerWarrantyVisible(storefront.warrantyEnabled);
  const payments = enabledPaymentMethods(storefront.payment);

  const categories = toSiteCategories(storefront.categories, storefront.categoryTree, {
    name: (item) => localizedName(item, locale),
    newIn: (name) => t("nav.newIn", { name }),
    usedIn: (name) => t("nav.usedIn", { name })
  });

  const columns: FooterColumn[] = [
    {
      title: t("footer.service"),
      links: [
        ...(whatsapp ? [{ label: t("footer.contactWhatsApp"), href: whatsapp.href }] : []),
        { label: t("footer.faq"), href: "/faq" },
        ...(storefront.servicesEnabled ? [{ label: t("footer.services"), href: "/services" }] : []),
        { label: t("footer.feedback"), href: "/feedback" },
        ...(warrantyVisible ? [{ label: t("footer.warranty"), href: "/warranty" }] : [])
      ]
    },
    {
      title: t("footer.policies"),
      links: policies
        .filter((slug) => warrantyVisible || slug !== "warranty")
        .map((slug) => ({ label: tp(slug), href: `/policies/${slug}` }))
    },
    {
      title: t("footer.account"),
      links: [
        { label: t("header.myAccount"), href: "/account" },
        { label: t("header.wishlist"), href: "/account/favourites" },
        { label: t("header.cart"), href: "/cart" }
      ]
    }
  ].filter((column) => column.links.length > 0);

  const mapHref = storefront.pickupAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(storefront.pickupAddress)}`
    : undefined;

  const contacts: FooterContact[] = [
    ...(storefront.pickupAddress ? [{ kind: "address" as const, label: storefront.pickupAddress, href: mapHref }] : []),
    ...(phone ? [{ kind: "phone" as const, ...phone }] : []),
    // Same number as the phone: show the word "WhatsApp" instead of repeating the digits.
    ...(whatsAppDigits ? [{ kind: "whatsapp" as const, label: phone && phone.label === displayPhone(whatsAppDigits) ? t("topBar.whatsapp") : displayPhone(whatsAppDigits), href: whatsAppUrl(whatsAppDigits) }] : []),
    ...(storefront.email ? [{ kind: "email" as const, label: storefront.email, href: `mailto:${storefront.email}` }] : []),
    ...(storefront.whatsAppHours ? [{ kind: "hours" as const, label: storefront.whatsAppHours }] : [])
  ];

  // When maintenance mode is active, check whether the signed-in user holds preview permission (Owner / Admin / Tester).
  let canBypassMaintenance = false;
  let canManageSettings = false;
  if (storefront.maintenance.enabled) {
    try {
      const cookie = (await headers()).get("cookie") ?? undefined;
      if (cookie) {
        const me = await unwrap(createServerApi({ fresh: true, cookie }).GET("/api/v1/identity/me"));
        const perms = me?.permissions ?? [];
        canManageSettings = perms.includes("System.StoreSettings");
        canBypassMaintenance = perms.includes("Storefront.PreviewMaintenance") || me?.roles.includes("Owner") === true;
      }
    } catch {
      canBypassMaintenance = false;
    }
  }

  const footerLayout = storefront.layout.footer;
  const footerTagline =
    (locale === "ar"
      ? (footerLayout.taglineAr || footerLayout.taglineEn)
      : (footerLayout.taglineEn || footerLayout.taglineAr)) ?? t("footer.tagline");

  return (
    <MaintenanceGate
      maintenance={storefront.maintenance}
      canBypass={canBypassMaintenance}
      canManageSettings={canManageSettings}
      englishEnabled={storefront.englishEnabled}
      contact={{
        phone,
        whatsapp,
        address: storefront.pickupAddress ?? undefined,
        mapHref,
        hours: storefront.whatsAppHours ?? undefined
      }}
    >
      <CartProvider>
        <div className="flex min-h-dvh flex-col">
          <SiteHeader
            servicesEnabled={storefront.servicesEnabled}
            warrantyEnabled={warrantyVisible}
            phone={phone}
            whatsapp={whatsapp}
            address={storefront.pickupAddress ? t("topBar.visitShop") : undefined}
            addressTitle={storefront.pickupAddress ?? undefined}
            addressHref={mapHref ?? "#site-footer"}
            hours={storefront.whatsAppHours ?? undefined}
            social={social}
            englishEnabled={storefront.englishEnabled}
            categories={categories}
            menuCategories={storefront.categories}
            headerLayout={storefront.layout.header}
          />
          <main className="min-w-0 flex-1">
            {children}
          </main>
          <Footer
            id="site-footer"
            logoHref="/"
            tagline={footerTagline}
            columns={columns}
            contactTitle={t("footer.contact")}
            contacts={footerLayout.showContactBlock ? contacts : []}
            social={footerLayout.showSocialLinks ? social : []}
            payments={footerLayout.showPaymentMarks && payments.length > 0 ? <SitePaymentMarks methods={payments} /> : undefined}
            year={new Date().getFullYear()}
          />
        </div>
        <MiniCart freeShippingMinimum={storefront.checkout.freeShippingMinimum} warrantyVisible={warrantyVisible} />
        <AddedToCartToast />
        <BackToTop />
      </CartProvider>
    </MaintenanceGate>
  );
}
