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
 * Horizontal top text tabs for `/account` (`brief.md §4 & §4.1`):
 * Scrollable horizontally on phone, static 45° diagonal marker under the active tab — nothing slides.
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
        return (
          <Link
            key={item.href}
            href={item.href}
            ref={active ? activeRef : undefined}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center whitespace-nowrap px-3.5 text-sm font-extrabold no-underline transition-colors duration-150 ${
              active ? "tab-diagonal-active text-fg" : "text-muted hover:text-fg"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
