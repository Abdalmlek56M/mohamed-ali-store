"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { UserIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import { AccountLink } from "@/features/auth/AccountLink";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { Link } from "@/i18n/navigation";
import type { StorefrontData } from "@/lib/storefront";
import { CartTotalLink } from "./CartTotalLink";
import { HEADER_ICON_BUTTON } from "./nav-links";
import { SearchForm } from "./SearchForm";

const SHRINK_SCROLL_PX = 24;

function subscribeScroll(onChange: () => void): () => void {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

const readScrolled = () => window.scrollY > SHRINK_SCROLL_PX;
const readScrolledServer = () => false;

/**
 * Counter Header (`brief.md §4`):
 * - Desktop ≥ 1024px (`lg`): Strictly ONE line — Logo, wide Search field, Account, and Cart as a total in EGP. Zero dropdown menus.
 * - Phone `< 1024px`: Shrinks to the Search field alone after the first scroll (`scrollY > 24`).
 */
export function Header({ storefront }: { storefront: StorefrontData }) {
  const t = useTranslations("header");
  const scrolled = useSyncExternalStore(subscribeScroll, readScrolled, readScrolledServer);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-panel text-fg">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 lg:h-14 lg:flex-nowrap lg:gap-x-6 lg:px-6 lg:py-0">
        <div
          className={`order-1 flex w-full items-center justify-between lg:w-auto lg:justify-start ${
            scrolled ? "hidden lg:flex" : "flex"
          }`}
        >
          <Link href="/" aria-label={t("home")} className="flex shrink-0 text-fg">
            <Logo size="sm" />
          </Link>
          <div className="flex items-center lg:hidden">
            <NotificationBell />
          </div>
        </div>

        <div className="order-2 w-full min-w-0 lg:mx-auto lg:max-w-[640px] lg:flex-1">
          <SearchForm categories={storefront.categories} />
        </div>

        <div className="order-3 hidden shrink-0 items-center gap-2 lg:flex">
          <NotificationBell />
          <AccountLink ariaLabel={t("account")} className={`${HEADER_ICON_BUTTON} px-2.5`}>
            <UserIcon size={18} />
            <span className="text-xs font-bold">{t("account")}</span>
          </AccountLink>
          <CartTotalLink />
        </div>
      </div>
    </header>
  );
}
