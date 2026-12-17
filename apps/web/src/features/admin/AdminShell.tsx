"use client";

import {
  Award,
  Banknote,
  Boxes,
  Building2,
  ClipboardCheck,
  Cpu,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Globe,
  Handshake,
  HelpCircle,
  History,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  Monitor,
  Receipt,
  ScanBarcode,
  ScrollText,
  Search,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Store,
  Tag,
  Ticket,
  Truck,
  Undo2,
  UserCog,
  Users,
  Vault,
  type LucideIcon
} from "lucide-react";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AdminShell as DsAdminShell, type AdminNavItem } from "@/components/ds/AdminShell";
import { Alert } from "@/components/ds/Alert";
import { QuickCreate } from "./QuickCreate";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { IconButton } from "@/components/ds/IconButton";
import { Spinner } from "@/components/ds/Spinner";
import { loginHref } from "@/features/auth/auth-rules";
import { signOut } from "@/features/auth/session-store";
import { useSession } from "@/features/auth/use-session";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { persistLocalePreference } from "@/lib/locale-preference";
import { setTheme, useTheme } from "@/lib/use-theme";
import { ADMIN_HOME, CASHIER_HOME, areaFor, canOpen, firstAreaHref, isCashierOnly, isStaff, visibleNav, type AdminAreaKey } from "./admin-nav";
import { AdminUserMenu } from "./AdminUserMenu";
import { useAdminBadges } from "./badges/use-admin-badges";
import { nextDensity } from "./kit/density-rules";
import { ToastProvider } from "./kit/Toast";
import { useDensity } from "./kit/use-density";
import { CommandPalette } from "./palette/CommandPalette";
import { isPaletteShortcut, type PaletteCommand } from "./palette/palette-rules";

const AREA_ICONS: Record<AdminAreaKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  pos: ScanBarcode,
  orders: ShoppingBag,
  warranties: ShieldCheck,
  returns: Undo2,
  customers: Users,
  offers: Tag,
  coupons: Ticket,
  inventory: Boxes,
  stocktake: ClipboardCheck,
  builds: Cpu,
  purchases: Truck,
  suppliers: Building2,
  stockImport: FileSpreadsheet,
  categories: FolderTree,
  brands: Award,
  partners: Handshake,
  expenses: Receipt,
  payroll: Banknote,
  accounts: Vault,
  requests: Inbox,
  banners: ImageIcon,
  articles: FileText,
  faq: HelpCircle,
  policies: ScrollText,
  customerBuilds: Monitor,
  users: UserCog,
  audit: History,
  system: Settings2,
  settings: Sliders
};

function Blank() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center bg-bg">
      <Spinner size="lg" />
    </div>
  );
}

/** A full message in place of a page: no admin access at all, or not this area. */
function Forbidden({ withStoreLink }: { withStoreLink: boolean }) {
  const t = useTranslations("admin.shell.forbidden");
  return (
    <Alert
      tone="danger"
      title={t("title")}
      action={
        withStoreLink ? (
          <Button href="/" variant="outline" size="sm">
            {t("store")}
          </Button>
        ) : undefined
      }
    >
      {t("body")}
    </Alert>
  );
}

/**
 * The frame of every admin page: signed-out visitors go to sign-in, customers get a 403, built-in cashiers redirect
 * to `/cashier`, staff get the ds AdminShell sidebar of the areas their permissions open.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const t = useTranslations("admin.shell");
  const tNav = useTranslations("admin.nav");
  const tPalette = useTranslations("admin.palette");
  const locale = useLocale();
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const theme = useTheme();

  const user = session.status === "signedIn" ? session.user : null;
  const permissions = user?.permissions ?? [];
  const roles = user?.roles ?? [];
  const area = areaFor(pathname);
  const allowed = area === null || canOpen(area, permissions);
  const sawBadges = permissions.includes("Sales.ViewOrders") || permissions.includes("Requests.View");
  const badges = useAdminBadges(user && sawBadges ? user.username : null, area?.key ?? null);
  const cashierRedirect = user && isCashierOnly(roles, permissions) ? CASHIER_HOME : null;
  const landing = cashierRedirect ?? (user && pathname === ADMIN_HOME && !allowed ? firstAreaHref(permissions) : null);
  const [density, setDensity] = useDensity(user?.username ?? "");

  // Ctrl+K opens and closes the command palette from anywhere in the admin.
  useEffect(() => {
    const toggle = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      setPaletteOpen((open) => !open);
    };
    window.addEventListener("keydown", toggle);
    return () => window.removeEventListener("keydown", toggle);
  }, []);

  useEffect(() => {
    if (session.status === "signedOut") router.replace(loginHref(pathname));
  }, [session.status, router, pathname]);

  useEffect(() => {
    if (landing) router.replace(landing);
  }, [landing, router]);

  function runCommand(command: PaletteCommand) {
    if (command === "toggleTheme") setTheme(theme === "dark" ? "light" : "dark");
    else setDensity(nextDensity(density));
  }

  async function leave() {
    await signOut();
    router.replace("/");
  }

  if (!user || landing) return <Blank />;
  if (!isStaff(permissions)) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <Forbidden withStoreLink />
      </main>
    );
  }

  const navItems: AdminNavItem[] = visibleNav(permissions).flatMap((group) =>
    group.areas.map((item) => ({
      id: item.key,
      label: tNav(`areas.${item.key}`),
      href: item.href,
      icon: AREA_ICONS[item.key],
      active: area?.key === item.key,
      badge: (item.key === "orders" ? badges.orders : item.key === "requests" ? badges.requests : undefined) ?? undefined,
      group: group.key === "home" ? undefined : tNav(`groups.${group.key}`)
    }))
  );

  const pageTitle = area ? tNav(`areas.${area.key}`) : t("title");

  return (
    <ToastProvider>
      <ConfirmDialog
        open={confirmingLeave}
        title={t("signOutConfirm.title")}
        description={t("signOutConfirm.body")}
        confirmLabel={t("signOutConfirm.action")}
        tone="danger"
        onConfirm={leave}
        onClose={() => setConfirmingLeave(false)}
      />
      <CommandPalette open={paletteOpen} permissions={permissions} onClose={() => setPaletteOpen(false)} onCommand={runCommand} />

      <div data-density={density} className="min-h-dvh [--row-py:0.625rem] data-[density=compact]:[--row-py:0.25rem]">
        <DsAdminShell
          nav={navItems}
          title={pageTitle}
          brandHref={ADMIN_HOME}
          className="min-h-dvh"
          topEnd={
            <div className="flex shrink-0 items-center gap-1.5">
              {permissions.includes("Sales.ViewOrders") && (badges.orders ?? 0) > 0 ? (
                <Link
                  href="/admin/orders"
                  aria-label={`${tNav("areas.orders")} (${badges.orders})`}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-surface px-2 py-1.5 text-caption font-medium text-text transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <ShoppingBag className="size-4 shrink-0 text-link" aria-hidden="true" />
                  <span className="hidden xl:inline">{tNav("areas.orders")}</span>
                  <span className="rounded-xs bg-primary px-1.5 py-0.5 font-price text-[11px] font-bold leading-none text-on-primary tabular-nums">
                    {badges.orders}
                  </span>
                </Link>
              ) : null}
              {permissions.includes("Requests.View") && (badges.requests ?? 0) > 0 ? (
                <Link
                  href="/admin/requests"
                  aria-label={`${tNav("areas.requests")} (${badges.requests})`}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-surface px-2 py-1.5 text-caption font-medium text-text transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Inbox className="size-4 shrink-0 text-link" aria-hidden="true" />
                  <span className="hidden xl:inline">{tNav("areas.requests")}</span>
                  <span className="rounded-xs bg-primary px-1.5 py-0.5 font-price text-[11px] font-bold leading-none text-on-primary tabular-nums">
                    {badges.requests}
                  </span>
                </Link>
              ) : null}
              <QuickCreate permissions={permissions} />
              <IconButton
                icon={Search}
                size="sm"
                variant="ghost"
                label={tPalette("open")}
                onClick={() => setPaletteOpen(true)}
              />
              {permissions.includes("Sales.CreatePOS") ? (
                <>
                  <span className="hidden xl:inline-flex">
                    <Button href={CASHIER_HOME} variant="outline" size="sm" iconStart={ScanBarcode}>
                      {tNav("areas.pos")}
                    </Button>
                  </span>
                  <span className="hidden sm:inline-flex xl:hidden">
                    <IconButton icon={ScanBarcode} size="sm" variant="ghost" href={CASHIER_HOME} label={tNav("areas.pos")} />
                  </span>
                </>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                iconStart={Globe}
                onClick={() => {
                  const nextLocale = locale === "ar" ? "en" : "ar";
                  persistLocalePreference(nextLocale);
                  router.replace(pathname, { locale: nextLocale });
                }}
              >
                <span className="font-sans font-semibold">{locale === "ar" ? "EN" : "عربي"}</span>
              </Button>
              <span className="hidden xl:inline-flex">
                <Button href="/" variant="outline" size="sm" iconStart={Store}>
                  {t("forbidden.store")}
                </Button>
              </span>
              <span className="inline-flex xl:hidden">
                <IconButton
                  icon={Store}
                  size="sm"
                  variant="ghost"
                  href="/"
                  label={t("forbidden.store")}
                />
              </span>
              <AdminUserMenu user={user} onSignOut={() => setConfirmingLeave(true)} />
            </div>
          }
        >
          <div className="flex min-w-0 flex-col gap-5">
            {allowed ? <Suspense fallback={null}>{children}</Suspense> : <Forbidden withStoreLink={false} />}
          </div>
        </DsAdminShell>
      </div>
    </ToastProvider>
  );
}
