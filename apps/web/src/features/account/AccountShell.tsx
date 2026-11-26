"use client";

import { useEffect, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { LocaleSwitch } from "@/components/layout/LocaleSwitch";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { AccountTopTabs, type AccountTabItem } from "@/components/store/AccountTopTabs";
import { BoxIcon, CaseIcon, DocumentIcon, GridIcon, HeartIcon, InboxIcon, LogoutIcon, MapPinIcon, ShieldIcon, UserIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/PageHeader";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { loginHref } from "@/features/auth/auth-rules";
import { signOut } from "@/features/auth/session-store";
import { useSession } from "@/features/auth/use-session";
import { usePathname, useRouter } from "@/i18n/navigation";
import { ACCOUNT_NAV } from "./account-labels";
import { ConfirmButton } from "./ConfirmButton";

const NAV_ICONS = {
  orders: BoxIcon,
  favourites: HeartIcon,
  warranties: ShieldIcon,
  invoices: DocumentIcon,
  requests: InboxIcon,
  builds: CaseIcon,
  addresses: MapPinIcon,
  profile: UserIcon
} as const;

/**
 * Account shell (`brief.md §4 & §8`):
 * Horizontal top tabs (`AccountTopTabs`) starting with Overview (`/account`) — NO side navigation column, NO sliding indicator.
 */
export function AccountShell({ children, englishEnabled = false }: { children: ReactNode; englishEnabled?: boolean }) {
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

  const tabs: AccountTabItem[] = [
    { key: "overview", href: "/account", label: t("overviewTab"), icon: GridIcon, exact: true },
    ...ACCOUNT_NAV.map((item) => ({
      key: item.key,
      href: item.href,
      label: t(`nav.${item.key}`),
      icon: NAV_ICONS[item.key]
    }))
  ];

  return (
    <section className="shell flex flex-col gap-5 pb-16">
      <PageHeader
        contained={false}
        title={user ? t("greeting", { name: user.fullName || user.email }) : <span aria-hidden="true" className="inline-block h-8 w-56 animate-pulse rounded-sm bg-panel-raised" />}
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
