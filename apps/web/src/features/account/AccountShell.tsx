"use client";

import { ClipboardList, Cpu, FileText, Heart, LogOut, MapPin, Package, Settings, ShieldCheck, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ds/Avatar";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { Skeleton } from "@/components/ds/Skeleton";
import { Tabs } from "@/components/ds/Tabs";
import { BAR_CONTAINER, cx, ICON_STROKE } from "@/components/ds/variants";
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
 * The account frame: breadcrumbs, greeting with the avatar, sign out, then a side navigation from `lg` and scrollable tabs on phones.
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
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (session.status === "signedOut") router.replace(loginHref(pathname));
  }, [session.status, router, pathname]);

  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname]);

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
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-md border border-border bg-surface p-4 shadow-xs">
        {user ? (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={name} size="lg" imageSrc={user.avatarStorageKey ? mediaUrl(user.avatarStorageKey) : undefined} />
            <div className="flex min-w-0 flex-col">
              <h1 className="truncate font-display text-h2 text-text">{t("greeting", { name })}</h1>
              {user.fullName ? <p dir="ltr" className="truncate text-start text-small text-text-3">{user.email}</p> : null}
            </div>
          </div>
        ) : (
          <Skeleton variant="block" className="h-12 w-64" />
        )}
        {user ? (
          <Button variant="outline" size="sm" iconStart={LogOut} onClick={() => void leave()}>
            {t("signOut")}
          </Button>
        ) : null}
      </header>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-8">
        <div ref={tabsRef} className="min-w-0 lg:hidden">
          <Tabs
            label={t("navLabel")}
            value={active?.href ?? ""}
            onValueChange={(href) => router.push(href)}
            items={items.map((item) => ({ value: item.href, label: t(`nav.${item.key}`) }))}
          />
        </div>
        <nav aria-label={t("navLabel")} className="hidden w-64 shrink-0 rounded-md border border-border bg-surface p-2 lg:sticky lg:top-24 lg:block">
          <ul className="flex flex-col gap-1">
            {items.map((item) => {
              const Icon = NAV_ICONS[item.key];
              const current = item === active;
              return (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cx(
                      "flex h-10 items-center gap-3 rounded-sm px-3 text-body font-medium transition-colors duration-120 ease-standard",
                      current ? "bg-primary-soft text-link" : "text-text-2 hover:bg-surface-3 hover:text-text"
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
