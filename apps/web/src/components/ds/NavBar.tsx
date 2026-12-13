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

/** 48 px navy bar: "All Categories" opens the cascading category menu, then the quick links. Esc and an outside press close it. */
export function NavBar({ categories, links, className }: NavBarProps) {
  const t = useTranslations("ds");
  const { open, setOpen, rootRef, panelId } = usePopover();

  return (
    <div ref={rootRef} className={cx("relative border-b border-border bg-bar text-on-bar dark:bg-surface-2 dark:text-text", className)}>
      <nav aria-label={t("mainNavigation")} className={cx(BAR_CONTAINER, "flex h-12 items-stretch gap-2")}>
        <div className="relative flex items-center">
          <button
            type="button"
            aria-expanded={open}
            aria-haspopup="true"
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-sm bg-primary px-4 text-small font-semibold text-on-primary transition-colors duration-120 ease-standard hover:bg-primary-hover"
          >
            <Menu className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {t("allCategories")}
            <ChevronDown className={cx("size-4 transition-transform duration-200 ease-standard", open && "rotate-180")} strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
          {open ? (
            <div
              id={panelId}
              className="absolute start-0 top-full z-50 mt-1 animate-pop"
            >
              <MegaMenu categories={categories} onNavigate={() => setOpen(false)} />
            </div>
          ) : null}
        </div>
        <ul className="no-scrollbar flex min-w-0 items-stretch overflow-x-auto">
          {links.map((link) => (
            <li key={link.href + link.label} className="flex">
              <Link
                href={link.href}
                aria-current={link.active ? "page" : undefined}
                className={cx(
                  "inline-flex items-center whitespace-nowrap border-b-2 px-3 text-body font-medium transition-colors duration-120 ease-standard hover:text-cyan",
                  link.active ? "border-cyan text-cyan" : "border-transparent"
                )}
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
