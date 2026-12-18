"use client";

import { Menu, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment, useState, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { BrandLogo } from "./BrandLogo";
import { Drawer } from "./Drawer";
import { IconButton } from "./IconButton";
import { cx, ICON_STROKE } from "./variants";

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
  /** Title of the current page, shown in the top bar. */
  title: string;
  brandHref: string;
  /** User menu, language, theme. */
  topEnd?: ReactNode;
  children: ReactNode;
  className?: string;
}

function NavList({ nav, collapsed, onNavigate }: { nav: AdminNavItem[]; collapsed: boolean; onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col gap-1">
      {nav.map(({ id, label, href, icon: Icon, active, badge, group }, index) => {
        const prevGroup = index > 0 ? nav[index - 1]?.group : undefined;
        const showGroup = group !== undefined && group !== prevGroup;
        return (
          <Fragment key={id}>
            {showGroup ? (
              <li aria-hidden="true">
                {collapsed ? (
                  <div className="my-2.5 border-t border-border/70" />
                ) : (
                  <div className={cx("px-3.5 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-text-3", index === 0 ? "pt-2" : "pt-5")}>
                    {group}
                  </div>
                )}
              </li>
            ) : null}
            <li>
              <Link
                href={href}
                onClick={onNavigate}
                title={collapsed ? label : undefined}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "relative flex min-h-[44px] items-center gap-3 rounded-full px-3.5 text-body transition-all duration-200 ease-standard md:min-h-0 md:h-10",
                  active ? "bg-primary-soft font-semibold text-link" : "font-medium text-text-2 hover:bg-surface-3/80 hover:text-text"
                )}
              >
                <Icon className="size-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span className={cx("min-w-0 flex-1 truncate", collapsed && "sr-only")}>{label}</span>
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
export function AdminShell({ nav, title, brandHref, topEnd, children, className }: AdminShellProps) {
  const t = useTranslations("ds");
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className={cx("flex min-h-96 bg-bg text-text", className)}>
      <aside className={cx("hidden shrink-0 flex-col border-e border-border/70 bg-surface shadow-xs transition-[width] duration-200 ease-standard motion-reduce:transition-none md:sticky md:top-0 md:flex md:h-dvh", collapsed ? "w-16" : "w-64")}>
        <div className="flex h-15 items-center border-b border-border/70 px-3.5">
          <Link href={brandHref} className="rounded-xl text-text">
            <BrandLogo size="sm" showName={!collapsed} />
          </Link>
        </div>
        <nav aria-label={t("adminNavigation")} className="flex-1 overflow-y-auto p-2.5">
          <NavList nav={nav} collapsed={collapsed} />
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex h-15 items-center gap-3 border-b border-border/70 bg-surface px-3 shadow-2xs md:px-5">
          <span className="md:hidden">
            <IconButton icon={Menu} size="sm" className="min-h-[44px] min-w-[44px]" label={t("openMenu")} onClick={() => setDrawerOpen(true)} />
          </span>
          <span className="hidden md:inline-flex">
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
        <main className="flex-1 p-4 md:p-6 lg:p-7">{children}</main>
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} side="start" title={t("menu")}>
        <NavList nav={nav} collapsed={false} onNavigate={() => setDrawerOpen(false)} />
      </Drawer>
    </div>
  );
}
