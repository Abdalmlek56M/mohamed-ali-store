"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ChevronDownIcon, MenuIcon, UserIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import { AccountLink } from "@/features/auth/AccountLink";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { Link } from "@/i18n/navigation";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import type { StorefrontData } from "@/lib/storefront";
import { CartTotalLink } from "./CartTotalLink";
import { MegaMenu } from "./MegaMenu";
import { MobileMenu } from "./MobileMenu";
import { NAV_LINKS, categoryHref } from "./nav-links";
import { SearchForm } from "./SearchForm";
import { shopContacts } from "./shop-contacts";
import { TopBar } from "./TopBar";
import { WishlistLink } from "./WishlistLink";

const STICKY_AFTER_PX = 160;
const PHONE_SHRINK_AFTER_PX = 24;
const HOVER_CLOSE_MS = 180;

function subscribeScroll(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

const readStickyScrolled = () => window.scrollY > STICKY_AFTER_PX;
const readPhoneScrolled = () => window.scrollY > PHONE_SHRINK_AFTER_PX;
const readFalse = () => false;

export interface HeaderProps {
  storefront: StorefrontData & { mapUrl?: string | null };
  /** Where a category link goes (the approval pages point it at their own screens). */
  getCategoryHref?: (slug: string) => string;
  allProductsHref?: string;
}

/**
 * Store header (`brief.md §4`). Desktop, three layers: top bar (contact, social, language, theme) → main header (logo, large search with
 * a category select, wishlist, account, cart) → nav bar (all-categories mega menu and quick links) that stays on top while scrolling
 * and then also carries the logo, a compact search and the cart. Phone: menu button, logo, cart, search under it, side drawer.
 */
export function Header({ storefront, getCategoryHref = categoryHref, allProductsHref = "/products" }: HeaderProps) {
  const t = useTranslations("header");
  const stickyScrolled = useSyncExternalStore(subscribeScroll, readStickyScrolled, readFalse);
  const phoneScrolled = useSyncExternalStore(subscribeScroll, readPhoneScrolled, readFalse);
  const [megaOpen, setMegaOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const contacts = shopContacts(storefront);
  const bundlesHref = NAV_LINKS.find((link) => link.key === "bundles")?.href ?? "/";

  useDismiss(navRef, megaOpen, () => setMegaOpen(false));

  function openOnHover(pointerType: string) {
    if (pointerType !== "mouse") return;
    window.clearTimeout(hoverTimer.current);
    setMegaOpen(true);
  }

  function closeOnLeave(pointerType: string) {
    if (pointerType !== "mouse") return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setMegaOpen(false), HOVER_CLOSE_MS);
  }

  return (
    <>
      <header className="hidden lg:block">
        <TopBar contacts={contacts} englishEnabled={storefront.englishEnabled} />
        <div className="border-b border-line bg-panel">
          <div className="shell flex h-[4.75rem] items-center gap-8">
            <Link href="/" aria-label={t("home")} className="flex shrink-0 text-fg no-underline">
              <Logo size="lg" />
            </Link>
            <div className="min-w-0 max-w-[56rem] flex-1">
              <SearchForm categories={storefront.categories} id="header-search" />
            </div>
            <div className="ms-auto flex shrink-0 items-center gap-1">
              <NotificationBell />
              <WishlistLink />
              <AccountLink
                ariaLabel={t("account")}
                className="flex h-11 items-center gap-2 rounded-sm px-2.5 text-fg no-underline transition-colors duration-150 hover:bg-panel-raised hover:text-blue-text"
              >
                <UserIcon size={22} />
                <span className="text-[13px] font-extrabold">{t("account")}</span>
              </AccountLink>
              <CartTotalLink />
            </div>
          </div>
        </div>
      </header>

      <div
        ref={navRef}
        onPointerLeave={(event) => closeOnLeave(event.pointerType)}
        className="sticky top-0 z-40 hidden border-b border-line-strong bg-chrome text-on-carbon lg:block"
      >
        <nav aria-label={t("navLabel")} className="shell flex h-12 items-center gap-1">
          {stickyScrolled ? (
            <Link href="/" aria-label={t("home")} className="fade-instant me-3 flex shrink-0 text-on-carbon no-underline">
              <Logo size="sm" variant="mark" />
            </Link>
          ) : null}

          <button
            type="button"
            aria-expanded={megaOpen}
            aria-haspopup="true"
            onPointerEnter={(event) => openOnHover(event.pointerType)}
            onClick={(event) => (event.detail === 0 ? setMegaOpen((open) => !open) : setMegaOpen(true))}
            className="me-3 flex h-12 shrink-0 items-center gap-2.5 bg-blue px-5 text-sm font-extrabold text-on-blue transition-colors duration-150 hover:bg-blue-hover"
          >
            <MenuIcon size={20} />
            {t("allCategories")}
            <span aria-hidden="true" className={`flex transition-transform duration-150 ${megaOpen ? "rotate-180" : ""}`}>
              <ChevronDownIcon size={15} />
            </span>
          </button>

          <ul className={`m-0 list-none items-center gap-0.5 p-0 ${stickyScrolled ? "hidden xl:flex" : "flex"}`}>
            {NAV_LINKS.map((link) => (
              <li key={link.key}>
                <Link
                  href={link.href}
                  className={`flex h-12 items-center whitespace-nowrap px-3.5 text-[13px] font-extrabold no-underline transition-colors duration-150 hover:bg-white/10 ${
                    link.emphasis ? "text-[#86dcff]" : "text-on-carbon"
                  }`}
                >
                  {t(`nav.${link.key}`)}
                </Link>
              </li>
            ))}
          </ul>

          {stickyScrolled ? (
            <div className="fade-instant ms-auto flex min-w-0 flex-1 items-center gap-2 ps-4 xl:max-w-[30rem] xl:flex-none">
              <div className="min-w-0 flex-1">
                <SearchForm categories={storefront.categories} id="sticky-search" withCategorySelect={false} />
              </div>
              <CartTotalLink iconOnly />
            </div>
          ) : null}
        </nav>

        {megaOpen ? (
          <MegaMenu
            categories={storefront.categories}
            getCategoryHref={getCategoryHref}
            allProductsHref={allProductsHref}
            bundlesHref={bundlesHref}
            onNavigate={() => setMegaOpen(false)}
          />
        ) : null}
      </div>

      <div className="sticky top-0 z-40 border-b border-line bg-panel text-fg lg:hidden">
        <div className="flex flex-col gap-2 px-3 py-2">
          <div className={`items-center gap-1 ${phoneScrolled ? "hidden" : "flex"}`}>
            <button
              type="button"
              aria-label={t("openMenu")}
              aria-haspopup="dialog"
              onClick={() => setDrawerOpen(true)}
              className="flex size-11 shrink-0 items-center justify-center rounded-sm text-fg transition-colors duration-150 hover:bg-panel-raised"
            >
              <MenuIcon size={24} />
            </button>
            <Link href="/" aria-label={t("home")} className="flex min-w-0 shrink-0 text-fg no-underline">
              <Logo size="sm" />
            </Link>
            <div className="ms-auto flex items-center">
              <NotificationBell />
              <WishlistLink />
              <CartTotalLink iconOnly />
            </div>
          </div>
          <SearchForm categories={storefront.categories} id="phone-search" withCategorySelect={false} />
        </div>
      </div>

      <MobileMenu
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        storefront={storefront}
        getCategoryHref={getCategoryHref}
        allProductsHref={allProductsHref}
      />
    </>
  );
}
