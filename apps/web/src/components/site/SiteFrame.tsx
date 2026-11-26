import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Footer, type FooterColumn, type FooterContact } from "@/components/ds/Footer";
import type { SocialLink } from "@/components/ds/SocialIcon";
import { isCustomerWarrantyVisible } from "@/components/store/warranty-visibility-rules";
import { enabledPaymentMethods } from "@/components/ui/payment-marks-rules";
import { CartProvider } from "@/features/cart/cart-context";
import { MiniCart } from "@/features/cart/MiniCart";
import { CategoryTreeProvider } from "@/features/catalog/category-tree-context";
import { publishedPolicySlugs } from "@/features/policies/published-policies";
import { Platform, contactHref, displayPhone, findLink, whatsAppNumber, whatsAppUrl } from "@/lib/contact";
import { localizedName } from "@/lib/localized-name";
import { loadStorefront, type StorefrontData } from "@/lib/storefront";
import { BackToTop } from "../layout/BackToTop";
import { AddedToCartToast } from "./AddedToCartToast";
import { SiteHeader } from "./SiteHeader";
import { SitePaymentMarks } from "./SitePaymentMarks";
import { toSiteCategories } from "./site-nav-rules";

const FOOTER_CATEGORIES = 5;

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
export async function SiteFrame({ children }: { children: ReactNode }) {
  const [storefront, locale, t, tp, policies] = await Promise.all([
    loadStorefront(),
    getLocale(),
    getTranslations("site"),
    getTranslations("policies.kinds"),
    publishedPolicySlugs()
  ]);

  const brandNames = Object.fromEntries(storefront.brands.map((brand) => [brand.id, brand.name]));
  const phoneLink = findLink(storefront.contactLinks, Platform.Phone);
  const whatsAppDigits = whatsAppNumber(storefront.contactLinks);
  const phone = phoneLink ? { label: displayPhone(phoneLink.value), href: contactHref(phoneLink) } : undefined;
  const whatsapp = whatsAppDigits ? { label: t("topBar.whatsapp"), href: whatsAppUrl(whatsAppDigits) } : undefined;
  const social = socialLinks(storefront, t);
  const warrantyVisible = isCustomerWarrantyVisible(storefront.warrantyEnabled);

  const categories = toSiteCategories(storefront.categories, storefront.categoryTree, {
    name: (item) => localizedName(item, locale),
    newIn: (name) => t("nav.newIn", { name }),
    usedIn: (name) => t("nav.usedIn", { name })
  });

  const columns: FooterColumn[] = [
    {
      title: t("footer.shop"),
      links: [
        ...categories.slice(0, FOOTER_CATEGORIES).map((category) => ({ label: category.label, href: category.href })),
        { label: t("footer.allProducts"), href: "/products" },
        { label: t("nav.builds"), href: "/builds" },
        { label: t("nav.builder"), href: "/builder" }
      ]
    },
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

  const contacts: FooterContact[] = [
    ...(storefront.pickupAddress ? [{ kind: "address" as const, label: storefront.pickupAddress }] : []),
    ...(phone ? [{ kind: "phone" as const, ...phone }] : []),
    // Same number as the phone: show the word "WhatsApp" instead of repeating the digits.
    ...(whatsAppDigits ? [{ kind: "whatsapp" as const, label: phone && phone.label === displayPhone(whatsAppDigits) ? t("topBar.whatsapp") : displayPhone(whatsAppDigits), href: whatsAppUrl(whatsAppDigits) }] : []),
    ...(storefront.email ? [{ kind: "email" as const, label: storefront.email, href: `mailto:${storefront.email}` }] : []),
    ...(storefront.whatsAppHours ? [{ kind: "hours" as const, label: storefront.whatsAppHours }] : [])
  ];

  const payments = enabledPaymentMethods(storefront.payment);

  return (
    <CartProvider>
      <SiteHeader
        servicesEnabled={storefront.servicesEnabled}
        phone={phone}
        whatsapp={whatsapp}
        address={storefront.pickupAddress ? t("topBar.visitShop") : undefined}
        addressTitle={storefront.pickupAddress ?? undefined}
        addressHref="#site-footer"
        hours={storefront.whatsAppHours ?? undefined}
        social={social}
        englishEnabled={storefront.englishEnabled}
        categories={categories}
        menuCategories={storefront.categories}
      />
      <main className="min-w-0">
        <CategoryTreeProvider tree={storefront.categoryTree} brandNames={brandNames}>
          {children}
        </CategoryTreeProvider>
      </main>
      <Footer
        id="site-footer"
        logoHref="/"
        tagline={t("footer.tagline")}
        columns={columns}
        contactTitle={t("footer.contact")}
        contacts={contacts}
        social={social}
        payments={payments.length > 0 ? <SitePaymentMarks methods={payments} /> : undefined}
        year={new Date().getFullYear()}
      />
      <MiniCart freeShippingMinimum={storefront.checkout.freeShippingMinimum} warrantyVisible={warrantyVisible} />
      <AddedToCartToast />
      <BackToTop />
    </CartProvider>
  );
}
