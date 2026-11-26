"use client";

import { useEffect, useRef, type ComponentType } from "react";
import { Link, usePathname } from "@/i18n/navigation";

export interface AccountTabItem {
  key: string;
  href: string;
  label: string;
  icon?: ComponentType<{ size?: number }>;
  exact?: boolean;
}

/**
 * Horizontal top tabs for `/account` (`brief.md §4 & §5`):
 * Scrollable horizontally on phone, instant static bottom border on the active tab — NO side nav, NO sliding indicator.
 */
export function AccountTopTabs({ items, ariaLabel }: { items: readonly AccountTabItem[]; ariaLabel: string }) {
  const pathname = usePathname();
  const activeRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname]);

  return (
    <nav
      aria-label={ariaLabel}
      className="-mx-4 flex items-center gap-1 overflow-x-auto border-b border-line px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
    >
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            ref={active ? activeRef : undefined}
            aria-current={active ? "page" : undefined}
            className={`relative flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm font-bold transition-colors duration-150 ${
              active ? "border-blue text-fg" : "border-transparent text-muted hover:text-fg"
            }`}
          >
            {Icon ? (
              <span aria-hidden="true" className={active ? "text-blue-text" : "text-muted"}>
                <Icon size={16} />
              </span>
            ) : null}
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
