"use client";

import { ChevronDown, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, Fragment, useContext, useState, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { AdminShortcuts } from "./AdminShortcuts";
import { BrandLogo } from "./BrandLogo";
import { Drawer } from "./Drawer";
import { IconButton } from "./IconButton";
import { cx, ICON_STROKE } from "./variants";

const ActivePageIcon = createContext<ReactNode>(<LayoutDashboard size={25} strokeWidth={ICON_STROKE} aria-hidden />);

/** Use the same icon as the current destination, including custom permission sets. */
export function AdminPageIcon() {
  return useContext(ActivePageIcon);
}

export interface AdminNavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  active?: boolean;
  /** Optional unread/pending count badge shown at the end of the row. */
  badge?: number;
  /** Optional section heading shown before the first item in a group. */
  group?: string;
}

interface AdminShellProps {
  nav: AdminNavItem[];
  preferenceKey?: string;
  /** Title of the current page, shown in the top bar. */
  title: string;
  brandHref: string;
  /** User menu, language, theme. */
  topEnd?: ReactNode;
  children: ReactNode;
  className?: string;
}

function NavList({ nav, collapsed, onNavigate }: { nav: AdminNavItem[]; collapsed: boolean; onNavigate?: () => void }) {
  const [sections, setSections] = useState<Record<string, boolean>>({});
  const activeGroup = nav.find((item) => item.active)?.group;
  const firstGroup = nav.find((item) => item.group)?.group;
  const counts = new Map<string, number>();
  for (const item of nav) {
    if (item.group && item.badge) counts.set(item.group, (counts.get(item.group) ?? 0) + item.badge);
  }
  return (
    <ul className="flex flex-col gap-1">
      {nav.map(({ id, label, href, icon: Icon, active, badge, group }, index) => {
        const prevGroup = index > 0 ? nav[index - 1]?.group : undefined;
        const showGroup = group !== undefined && group !== prevGroup;
        const opened = !group || (sections[group] ?? (nav.length <= 12 || group === (activeGroup ?? firstGroup)));
        const pending = group && !opened ? counts.get(group) : undefined;
        return (
          <Fragment key={id}>
            {showGroup ? (
              <li>
                {collapsed ? (
                  <div className="my-2.5 border-t border-border/70" />
                ) : (
                  <button type="button" aria-expanded={opened}
                    onClick={() => setSections((old) => ({ ...old, [group]: !opened }))}
                    className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-xl px-3.5 text-start text-small font-bold text-text transition-colors hover:bg-surface-2">
                    <span className="min-w-0 flex-1">{group}</span>
                    {pending ? <span className="rounded-full bg-primary-soft px-2 py-0.5 font-price text-caption text-link">{pending}</span> : null}
                    <ChevronDown aria-hidden="true" className={cx("size-4 transition-transform motion-reduce:transition-none", !opened && "-rotate-90 rtl:rotate-90")} />
                  </button>
                )}
              </li>
            ) : null}
            <li hidden={!collapsed && !opened}>
              <Link
                href={href}
                onClick={onNavigate}
                title={collapsed ? label : undefined}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "relative flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2 text-body transition-colors duration-150 ease-standard motion-reduce:transition-none",
                  active ? "bg-primary-soft font-semibold text-link ring-1 ring-inset ring-primary/20" : "font-medium text-text-2 hover:bg-surface-3/80 hover:text-text"
                )}
              >
                <Icon className="size-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span className={cx("min-w-0 flex-1 [overflow-wrap:anywhere]", collapsed && "sr-only")}>{label}</span>
                {badge && badge > 0 ? (
                  <span
                    className={cx(
                      "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 font-price text-caption font-bold text-on-primary",
                      collapsed && "absolute end-1 top-1 h-4 min-w-4 px-1 text-[10px]"
                    )}
                  >
                    {badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </Link>
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
}

/** Admin frame: collapsible side nav (a drawer on phones), a top bar and the page content. */
export function AdminShell({ nav, preferenceKey, title, brandHref, topEnd, children, className }: AdminShellProps) {
  const CurrentIcon = nav.find(item => item.active)?.icon ?? LayoutDashboard;
  const t = useTranslations("ds");
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className={cx("flex min-h-96 bg-bg text-text", className)}>
      <aside className={cx("hidden shrink-0 flex-col border-e border-border/70 bg-surface shadow-xs transition-[width] duration-200 ease-standard motion-reduce:transition-none xl:sticky xl:top-0 xl:flex xl:h-dvh", collapsed ? "w-16" : "w-64")}>
        <div className="flex h-15 items-center border-b border-border/70 px-3.5">
          <Link href={brandHref} className="rounded-xl text-text">
            <BrandLogo size="sm" showName={!collapsed} />
          </Link>
        </div>
        <nav aria-label={t("adminNavigation")} className="flex-1 overflow-y-auto p-2.5">
          {!collapsed && preferenceKey && <AdminShortcuts username={preferenceKey} nav={nav} />}
          <NavList key={nav.find((item) => item.active)?.group} nav={nav} collapsed={collapsed} />
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex h-15 items-center gap-3 border-b border-border/70 bg-surface px-3 shadow-2xs md:px-5">
          <span className="xl:hidden">
            <IconButton icon={Menu} size="sm" className="min-h-[44px] min-w-[44px]" label={t("openMenu")} onClick={() => setDrawerOpen(true)} />
          </span>
          <span className="hidden xl:inline-flex">
            <IconButton
              icon={collapsed ? PanelLeftOpen : PanelLeftClose}
              flipInRtl
              size="sm"
              label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
              aria-expanded={!collapsed}
              onClick={() => setCollapsed(!collapsed)}
            />
          </span>
          <p className="min-w-0 flex-1 truncate font-display text-h4 font-semibold text-text">{title}</p>
          {topEnd}
        </div>
        <main className="min-w-0 flex-1 p-4 md:p-6 lg:p-7">
          <ActivePageIcon value={<CurrentIcon size={25} strokeWidth={ICON_STROKE} aria-hidden />}>{children}</ActivePageIcon>
        </main>
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} side="start" title={t("menu")}>
        {drawerOpen && preferenceKey && <AdminShortcuts username={preferenceKey} nav={nav} onNavigate={() => setDrawerOpen(false)} />}
        <NavList nav={nav} collapsed={false} onNavigate={() => setDrawerOpen(false)} />
      </Drawer>
    </div>
  );
}
