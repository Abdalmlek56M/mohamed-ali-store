import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { UserIcon } from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import { AccountLink } from "@/features/auth/AccountLink";
import { CartButton } from "@/features/cart/CartButton";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import type { StorefrontData } from "@/lib/storefront";
import { CategoriesMenu } from "./CategoriesMenu";
import { HEADER_ICON_BUTTON, HEADER_ICON_CLUSTER, NAV_LINKS } from "./nav-links";
import { SearchForm } from "./SearchForm";

/**
 * Sticky slim header (`brief.md §4` + owner mobile spec):
 * - Mobile (`< md`, down to 360px): Row 1 = Logo + NotificationBell only; Row 2 = full-width SearchForm.
 *   Navigation, Cart, and Account sit in `BottomTabBar`; Theme & Language live in Footer and Account.
 * - Desktop (`md:+`): Single row with Logo, Categories two-column panel (+ direct nav links at `xl`), always-visible SearchForm, Notifications, Account, and Cart.
 */
export function Header({ storefront }: { storefront: StorefrontData }) {
  const t = useTranslations("header");

  return (
    <header className="site-header sticky top-0 z-40 border-b border-line bg-panel text-fg">
      <div className="shell flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 md:min-h-16 md:flex-nowrap md:gap-x-5 md:py-2.5">
        <Link href="/" aria-label={t("home")} className="press order-1 flex shrink-0 text-fg">
          <Logo size="sm" className="md:hidden" />
          <Logo size="md" className="hidden md:inline-flex" />
        </Link>

        <nav aria-label={t("navLabel")} className="hidden items-center gap-1 md:order-2 md:flex">
          <CategoriesMenu categories={storefront.categories} />
          <div className="hidden items-center gap-0.5 xl:flex">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.key}
                href={link.href}
                className={`press flex min-h-11 items-center whitespace-nowrap rounded-sm px-3 text-sm font-bold transition-colors hover:bg-panel-raised ${
                  link.emphasis ? "text-blue-text" : "text-fg"
                }`}
              >
                {t(link.key)}
              </Link>
            ))}
          </div>
        </nav>

        <div className="order-3 w-full min-w-0 md:order-3 md:ms-auto md:w-auto md:max-w-[460px] md:flex-1">
          <SearchForm categories={storefront.categories} />
        </div>

        <div className={`order-2 ms-auto shrink-0 md:order-4 md:ms-0 ${HEADER_ICON_CLUSTER}`}>
          <NotificationBell />
          <AccountLink ariaLabel={t("account")} className={`${HEADER_ICON_BUTTON} hidden md:flex xl:px-3`}>
            <UserIcon />
            <span className="hidden text-sm font-bold xl:inline">{t("account")}</span>
          </AccountLink>
          <div className="hidden md:flex">
            <CartButton />
          </div>
        </div>
      </div>
    </header>
  );
}
