"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CountBadge } from "@/components/ui/CountBadge";
import { CartIcon, CpuIcon, GridIcon, HomeIcon, UserIcon } from "@/components/ui/icons";
import { useSession } from "@/features/auth/use-session";
import { useCart } from "@/features/cart/cart-context";
import { Link, usePathname } from "@/i18n/navigation";
import type { MenuCategory } from "@/lib/storefront";
import { CategoriesScreen } from "./CategoriesScreen";

/**
 * Mobile & tablet `< 1024px` (`lg:hidden`) bottom tab bar (`brief.md §4`):
 * الرئيسية · الأقسام (full-screen list) · البيلدر · السلة (`/cart` page) · حسابي.
 */
export function BottomTabBar({ categories }: { categories: readonly MenuCategory[] }) {
  const t = useTranslations("bottomNav");
  const tCart = useTranslations("cart");
  const pathname = usePathname();
  const { count } = useCart();
  const session = useSession();
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  const signedIn = session.status === "signedIn";
  const isHome = pathname === "/";
  const isCategories = categoriesOpen || pathname.startsWith("/products") || pathname.startsWith("/p/");
  const isBuilder = pathname.startsWith("/builder") || pathname.startsWith("/b/");
  const isCart = pathname.startsWith("/cart") || pathname.startsWith("/checkout");
  const isAccount = pathname.startsWith("/account") || pathname.startsWith("/login");

  const tabClass = (active: boolean) =>
    `relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 border-t-2 px-1 text-[11px] leading-none transition-colors duration-150 ${
      active ? "border-blue font-extrabold text-fg" : "border-transparent font-semibold text-muted hover:text-fg"
    }`;

  const iconWrap = (active: boolean) => `relative flex items-center justify-center ${active ? "text-blue-text" : "text-muted"}`;

  return (
    <>
      <nav
        aria-label={t("label")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto flex max-w-[640px] items-stretch">
          <Link href="/" aria-current={isHome ? "page" : undefined} className={tabClass(isHome)}>
            <span aria-hidden="true" className={iconWrap(isHome)}>
              <HomeIcon size={20} />
            </span>
            <span className="truncate">{t("home")}</span>
          </Link>

          <button
            type="button"
            aria-expanded={categoriesOpen}
            aria-haspopup="dialog"
            onClick={() => setCategoriesOpen(true)}
            className={tabClass(isCategories)}
          >
            <span aria-hidden="true" className={iconWrap(isCategories)}>
              <GridIcon size={20} />
            </span>
            <span className="truncate">{t("categories")}</span>
          </button>

          <Link href="/builder" aria-current={isBuilder ? "page" : undefined} className={tabClass(isBuilder)}>
            <span aria-hidden="true" className={iconWrap(isBuilder)}>
              <CpuIcon size={20} />
            </span>
            <span className="truncate">{t("builder")}</span>
          </Link>

          <Link
            href="/cart"
            aria-current={isCart ? "page" : undefined}
            aria-label={tCart("buttonAria", { count })}
            className={tabClass(isCart)}
          >
            <span className={`${iconWrap(isCart)} px-2`}>
              <CartIcon size={20} />
              {count > 0 ? <CountBadge key={count} className="!-top-1.5 !-end-1">{count > 99 ? "99+" : count}</CountBadge> : null}
            </span>
            <span className="truncate">{t("cart")}</span>
          </Link>

          <Link
            href={signedIn ? "/account" : "/login"}
            aria-current={isAccount ? "page" : undefined}
            className={tabClass(isAccount)}
          >
            <span className={iconWrap(isAccount)}>
              <UserIcon size={20} />
              {signedIn ? <span aria-hidden="true" className="absolute -end-1 -top-0.5 size-2 rounded-[2px] bg-blue" /> : null}
            </span>
            <span className="truncate">{t("account")}</span>
          </Link>
        </div>
      </nav>

      <CategoriesScreen open={categoriesOpen} onClose={() => setCategoriesOpen(false)} categories={categories} />
    </>
  );
}
