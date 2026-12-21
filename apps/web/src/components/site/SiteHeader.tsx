"use client";

import { BadgeCheck, Cpu, Heart, MessageCircle, MessageSquarePlus, Monitor, Percent, Phone, RefreshCw, ShieldCheck, Tag, User } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import type { BarContact, NavCategory, NavLinkItem } from "@/components/ds/bar-types";
import { IconButton } from "@/components/ds/IconButton";
import { FeedbackNotice } from "@/features/feedback/FeedbackNotice";
import { MainHeader } from "@/components/ds/MainHeader";
import { MobileHeader } from "@/components/ds/MobileHeader";
import { NavBar } from "@/components/ds/NavBar";
import type { SocialLink } from "@/components/ds/SocialIcon";
import { TopBar } from "@/components/ds/TopBar";
import { BAR_CONTAINER, cx, ICON_STROKE } from "@/components/ds/variants";
import type { HeaderLayout, HeaderNavKey } from "@/lib/storefront-layout";
import { useSession } from "@/features/auth/use-session";
import { useCart } from "@/features/cart/cart-context";
import { opensMiniCart } from "@/features/cart/cart-view-rules";
import { favouriteStore } from "@/features/favourites/favourite-store";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { Link, usePathname } from "@/i18n/navigation";
import type { MenuCategory } from "@/lib/storefront";
import { CATEGORY_LUCIDE } from "./category-lucide";
import { SiteBarControls } from "./SiteBarControls";
import { SiteSearch } from "./SiteSearch";
import { isNavLinkActive, type SiteCategory } from "./site-nav-rules";

export interface SiteHeaderProps {
  phone?: BarContact;
  whatsapp?: BarContact;
  address?: string;
  addressTitle?: string;
  addressHref?: string;
  hours?: string;
  social: SocialLink[];
  /** Both languages are on: the language switch is shown. */
  englishEnabled: boolean;
  /** Shows "Sell Your Device" (the services offer switch). */
  servicesEnabled: boolean;
  /** Shows public Warranty Lookup link in the main nav when enabled. */
  warrantyEnabled?: boolean;
  categories: SiteCategory[];
  /** The menu categories, for matching typed text in the search. */
  menuCategories: MenuCategory[];
  /** Header layout preferences from Storefront Customizer. */
  headerLayout?: HeaderLayout;
}

const MENU_ROW = "flex h-11 items-center gap-3 rounded-sm px-2 text-body font-medium text-text hover:bg-surface-3";

/** Everything above the page: top bar, header and nav bar from lg up; one compact header with a menu drawer below. */
export function SiteHeader({ phone, whatsapp, address, addressTitle, addressHref, hours, social, englishEnabled, servicesEnabled, warrantyEnabled = false, categories, menuCategories, headerLayout }: SiteHeaderProps) {
  const t = useTranslations("site");
  const locale = useLocale();
  const pathname = usePathname();
  const params = useSearchParams();
  const session = useSession();
  const cart = useCart();
  const hearts = useSyncExternalStore(favouriteStore.subscribe, favouriteStore.getSnapshot, favouriteStore.getServerSnapshot);

  const signedIn = session.status === "signedIn";
  const linkCatalog: Record<HeaderNavKey, NavLinkItem | null> = {
    builds: { label: t("nav.builds"), href: "/builds", icon: Monitor },
    builder: { label: t("nav.builder"), href: "/builder", icon: Cpu, featured: true },
    new: { label: t("nav.new"), href: "/products?condition=New", icon: BadgeCheck },
    used: { label: t("nav.used"), href: "/products?condition=Used", icon: RefreshCw },
    offers: { label: t("nav.offers"), href: "/offers", icon: Percent },
    warranty: warrantyEnabled ? { label: t("footer.warranty"), href: "/warranty", icon: ShieldCheck } : null,
    sell: servicesEnabled ? { label: t("nav.sell"), href: "/services#sell", icon: Tag } : null
  };
  const orderedKeys = headerLayout?.navLinks ?? (Object.keys(linkCatalog) as HeaderNavKey[]).map((key) => ({ key, visible: true }));
  const links: NavLinkItem[] = orderedKeys
    .filter((entry) => entry.visible)
    .map((entry) => linkCatalog[entry.key])
    .filter((item): item is NavLinkItem => item !== null)
    .map((link) => ({ ...link, active: isNavLinkActive(link.href, pathname, params) }));

  const showTopBar = headerLayout?.showTopBar ?? true;
  const stickyHeader = headerLayout?.stickyHeader ?? true;
  const announcement = headerLayout?.showAnnouncement
    ? (locale === "ar" ? (headerLayout.announcementTextAr || headerLayout.announcementTextEn) : (headerLayout.announcementTextEn || headerLayout.announcementTextAr))
    : null;

  const navCategories: NavCategory[] = categories.map(({ iconKey, ...category }) => ({ ...category, icon: CATEGORY_LUCIDE[iconKey] }));
  const account = { href: signedIn ? "/account" : "/login", label: signedIn ? t("header.myAccount") : t("header.signIn") };
  const cartEntry = { href: "/cart", label: t("header.cart"), count: cart.count };

  return (
    <>
      {announcement ? (
        <div role="status" className="bg-primary text-center text-small font-semibold text-on-primary">
          <div className={cx(BAR_CONTAINER, "py-1.5")}>{announcement}</div>
        </div>
      ) : null}
      {showTopBar ? (
        <TopBar
          phone={phone}
          whatsapp={whatsapp}
          address={address}
          addressTitle={addressTitle}
          addressHref={addressHref}
          hours={hours}
          social={social}
          endSlot={<SiteBarControls englishEnabled={englishEnabled} variant="bar" />}
          className="hidden lg:block"
        />
      ) : null}
      <MainHeader
        logoHref="/"
        searchPlaceholder={t("search.placeholder")}
        searchField={<SiteSearch categories={[]} menuCategories={menuCategories} />}
        actions={<><IconButton href="/feedback" label={t("footer.feedback")} icon={MessageSquarePlus} tooltipSide="bottom" /><NotificationBell /></>}
        account={account}
        wishlist={{ href: "/account/favourites", label: t("header.wishlist"), count: hearts.length }}
        cart={{ ...cartEntry, total: cart.subtotal, onOpen: opensMiniCart(pathname, true) ? cart.open : undefined }}
        sticky={stickyHeader}
        className="hidden lg:block"
      />
      <NavBar categories={navCategories} links={links} className="hidden lg:block" />

      <MobileHeader
        logoHref="/"
        searchPlaceholder={t("search.placeholder")}
        searchField={<SiteSearch categories={[]} menuCategories={menuCategories} />}
        actions={<NotificationBell />}
        cart={cartEntry}
        categories={navCategories}
        links={links}
        menuExtra={(close) => (
          <ul className="mt-4 flex flex-col border-t border-border pt-4">
              <li>
                <Link href={account.href} onClick={close} className={MENU_ROW}>
                  <User className="size-5 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  {account.label}
                </Link>
              </li>
              <li>
                <Link href="/account/favourites" onClick={close} className={MENU_ROW}>
                  <Heart className="size-5 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span className="flex-1">{t("header.wishlist")}</span>
                  {hearts.length > 0 ? <span className="font-price text-small tabular-nums text-text-2">{hearts.length}</span> : null}
                </Link>
              </li>
              {phone ? (
                <li>
                  <a href={phone.href} className={MENU_ROW}>
                    <Phone className="size-5 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    <span dir="ltr">{phone.label}</span>
                  </a>
                </li>
              ) : null}
              {whatsapp ? (
                <li>
                  <a href={whatsapp.href} target="_blank" rel="noopener" className={MENU_ROW}>
                    <MessageCircle className="size-5 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    <span dir="ltr">{whatsapp.label}</span>
                  </a>
                </li>
              ) : null}
          </ul>
        )}
        menuFooter={(close) => (
          <div className="flex w-full flex-col gap-1">
            <Link href="/feedback" onClick={close} className={MENU_ROW}>
              <MessageSquarePlus className="size-5 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {t("footer.feedback")}
            </Link>
            <SiteBarControls englishEnabled={englishEnabled} variant="menu" onNavigate={close} />
          </div>
        )}
        className="lg:hidden"
      />
      {pathname === "/" && !announcement && <FeedbackNotice />}
    </>
  );
}
