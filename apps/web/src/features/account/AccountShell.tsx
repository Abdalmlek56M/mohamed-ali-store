"use client";

import { ClipboardList, Cpu, FileText, Heart, LogOut, MapPin, Package, Settings, ShieldCheck, type LucideIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ds/Avatar";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { Skeleton } from "@/components/ds/Skeleton";
import { BAR_CONTAINER, cx, ICON_STROKE, PAGE_SURFACE } from "@/components/ds/variants";
import { filterCustomerWarrantyNav } from "@/lib/warranty-visibility-rules";
import { loginHref } from "@/features/auth/auth-rules";
import { signOut } from "@/features/auth/session-store";
import { useSession } from "@/features/auth/use-session";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { mediaUrl } from "@/lib/media";
import { ACCOUNT_NAV, filterBuildSharingNav, isActiveNav, type AccountNavItem } from "./account-labels";

const NAV_ICONS: Record<AccountNavItem["key"], LucideIcon> = {
  orders: Package,
  favourites: Heart,
  warranties: ShieldCheck,
  invoices: FileText,
  requests: ClipboardList,
  builds: Cpu,
  addresses: MapPin,
  profile: Settings
};

const ORDER_PAGE = "/account/orders/";

/**
 * The account links form a phone grid and a desktop sidebar.
 * Warranties are left out while `warrantyEnabled` is false and My Builds while `buildSharingEnabled` is false; signed-out visitors go to sign-in.
 */
export function AccountShell({
  children,
  warrantyEnabled = false,
  buildSharingEnabled = false
}: {
  children: ReactNode;
  warrantyEnabled?: boolean;
  buildSharingEnabled?: boolean;
}) {
  const t = useTranslations("account");
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session.status === "signedOut") router.replace(loginHref(pathname));
  }, [session.status, router, pathname]);

  async function leave() {
    await signOut();
    router.replace("/");
  }

  const user = session.status === "signedIn" ? session.user : null;
  const items = filterBuildSharingNav(filterCustomerWarrantyNav(ACCOUNT_NAV, warrantyEnabled), buildSharingEnabled);
  const active = items.find((item) => isActiveNav(item.href, pathname));
  const name = user ? user.fullName || user.email : "";

  const crumbs: BreadcrumbItem[] = [{ label: t("home"), href: "/" }];
  if (pathname.startsWith(ORDER_PAGE)) {
    crumbs.push({ label: t("title"), href: "/account" }, { label: t("order.crumb") });
  } else if (active && active.href !== "/account") {
    crumbs.push({ label: t("title"), href: "/account" }, { label: t(`nav.${active.key}`) });
  } else {
    crumbs.push({ label: t("title") });
  }

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:gap-6 md:py-8")}>
      <Breadcrumbs items={crumbs} />
      <header className={cx(PAGE_SURFACE, "flex items-center justify-between gap-2 p-3 sm:gap-4 sm:p-5")}>
        {user ? (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={name} size="lg" imageSrc={user.avatarStorageKey ? mediaUrl(user.avatarStorageKey) : undefined} />
            <div className="flex min-w-0 flex-col">
              <h1 className="line-clamp-2 font-display text-h3 font-bold text-text [overflow-wrap:anywhere] sm:text-h2">{t("greeting", { name })}</h1>
              {user.fullName ? <p dir="ltr" className="truncate text-start text-small text-text-3">{user.email}</p> : null}
            </div>
          </div>
        ) : (
          <Skeleton variant="block" className="h-12 w-64" />
        )}
        {user ? (
          <Button variant="outline" aria-label={t("signOut")} title={t("signOut")} className="min-h-11 max-sm:size-11 max-sm:p-0" iconStart={LogOut} onClick={() => void leave()}>
            <span className="hidden sm:inline">{t("signOut")}</span>
          </Button>
        ) : null}
      </header>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-8">
        <nav aria-label={t("navLabel")} className="min-w-0 shrink-0 rounded-2xl border border-border bg-surface p-1.5 lg:sticky lg:top-24 lg:w-64 lg:p-2">
          <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
            {items.map((item) => {
              const Icon = NAV_ICONS[item.key];
              const current = item === active;
              return (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cx(
                      "flex h-full min-h-11 items-center gap-2 rounded-xl px-2 py-2 text-small font-medium transition-colors duration-150 ease-standard [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none lg:gap-3 lg:px-3 lg:text-body",
                      current ? "bg-primary-soft font-bold text-link ring-1 ring-inset ring-primary/25" : "text-text-2 hover:bg-surface-3 hover:text-text"
                    )}
                  >
                    <Icon className="size-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    {t(`nav.${item.key}`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="min-w-0 flex-1">{user ? children : <Skeleton variant="block" className="h-64 w-full rounded-md" />}</div>
      </div>
    </div>
  );
}
