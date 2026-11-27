"use client";

import { useEffect, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { LocaleSwitch } from "@/components/layout/LocaleSwitch";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { AccountTopTabs, type AccountTabItem } from "@/components/store/AccountTopTabs";
import { filterCustomerWarrantyNav } from "@/components/store/warranty-visibility-rules";
import { LogoutIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/PageHeader";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { loginHref } from "@/features/auth/auth-rules";
import { signOut } from "@/features/auth/session-store";
import { useSession } from "@/features/auth/use-session";
import { usePathname, useRouter } from "@/i18n/navigation";
import { ACCOUNT_NAV, filterBuildSharingNav } from "./account-labels";
import { ConfirmButton } from "./ConfirmButton";

/**
 * Account shell (`brief.md §4 & §4.1`):
 * Horizontal top text tabs (`AccountTopTabs`) starting with Overview (`/account`) — NO side navigation, NO sliding indicator.
 * Hides the Warranties tab while `warrantyEnabled` is false and the My Builds tab while `buildSharingEnabled` is false.
 */
export function AccountShell({
  children,
  englishEnabled = false,
  warrantyEnabled = false,
  buildSharingEnabled = false
}: {
  children: ReactNode;
  englishEnabled?: boolean;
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
  const visibleNav = filterBuildSharingNav(filterCustomerWarrantyNav(ACCOUNT_NAV, warrantyEnabled), buildSharingEnabled);

  const tabs: AccountTabItem[] = [
    { key: "overview", href: "/account", label: t("overviewTab"), exact: true },
    ...visibleNav.map((item) => ({
      key: item.key,
      href: item.href,
      label: t(`nav.${item.key}`)
    }))
  ];

  return (
    <section className="shell flex flex-col gap-5 pb-16">
      <PageHeader
        contained={false}
        title={
          user ? (
            t("greeting", { name: user.fullName || user.email })
          ) : (
            <span aria-hidden="true" className="inline-block h-8 w-56 animate-pulse rounded-sm bg-panel-raised" />
          )
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle showLabel />
            {englishEnabled ? <LocaleSwitch /> : null}
            {user ? <ConfirmButton iconOnly label={t("signOut")} icon={LogoutIcon} onConfirm={() => void leave()} /> : null}
          </div>
        }
        below={<AccountTopTabs items={tabs} ariaLabel={t("navLabel")} />}
      />
      <div className="min-w-0">{user ? children : <SkeletonRows rows={3} />}</div>
    </section>
  );
}
