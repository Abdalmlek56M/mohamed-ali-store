"use client";

import { ChevronDown, Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { NavCategory, NavLinkItem } from "./bar-types";
import { MegaMenu } from "./MegaMenu";
import { usePopover } from "./use-popover";
import { BAR_CONTAINER, cx, ICON_STROKE } from "./variants";

interface NavBarProps {
  categories: NavCategory[];
  links: NavLinkItem[];
  className?: string;
}

/** Centered modern navigation bar: "All Categories" trigger + icon-paired quick links centered cleanly. */
export function NavBar({ categories, links, className }: NavBarProps) {
  const t = useTranslations("ds");
  const { open, setOpen, rootRef, panelId } = usePopover();

  return (
    <div ref={rootRef} className={cx("relative border-b border-border bg-surface text-text shadow-xs dark:bg-surface-2", className)}>
      <nav aria-label={t("mainNavigation")} className={cx(BAR_CONTAINER, "flex h-13 items-center justify-center gap-3")}>
        <div className="relative flex items-center">
          <button
            type="button"
            aria-expanded={open}
            aria-haspopup="true"
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-sm bg-primary px-4 text-small font-semibold text-on-primary shadow-xs transition-[background-color,box-shadow] duration-250 ease-standard hover:bg-primary-hover hover:shadow-sm"
          >
            <Menu className="size-4.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {t("allCategories")}
            <ChevronDown className={cx("size-4 transition-transform duration-300 ease-standard", open && "rotate-180")} strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
          {open ? (
            <div
              id={panelId}
              className="absolute start-0 top-full z-50 mt-2 animate-pop"
            >
              <MegaMenu categories={categories} onNavigate={() => setOpen(false)} />
            </div>
          ) : null}
        </div>
        <ul className="no-scrollbar flex min-w-0 items-center justify-center gap-1 overflow-x-auto">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <li key={link.href + link.label} className="flex">
                <Link
                  href={link.href}
                  aria-current={link.active ? "page" : undefined}
                  className={cx(
                    "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-sm px-3.5 text-body font-medium transition-[background-color,color] duration-250 ease-standard",
                    link.active
                      ? "bg-primary-soft font-semibold text-link"
                      : "text-text-2 hover:bg-surface-2 hover:text-text"
                  )}
                >
                  {Icon ? <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
                  <span>{link.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
