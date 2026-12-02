"use client";

import { ChevronRight } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { Link } from "@/i18n/navigation";
import type { NavCategory } from "./bar-types";
import { cx, ICON_STROKE } from "./variants";

interface MegaMenuProps {
  categories: NavCategory[];
  /** Called when a link is followed, so the nav bar can close the panel. */
  onNavigate?: () => void;
}

/** Compact cascading flyout menu: hovering or focusing a category pops out only its own subcategories beside it. */
export function MegaMenu({ categories, onNavigate }: MegaMenuProps) {
  const [activeId, setActiveId] = useState<string | undefined>(undefined);

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const links = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(":scope > li > a"));
    const index = links.indexOf(document.activeElement as HTMLElement);
    const next = links[(index + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length];
    event.preventDefault();
    next?.focus();
  }

  return (
    <ul
      onKeyDown={onKeyDown}
      onMouseLeave={() => setActiveId(undefined)}
      className="w-60 rounded-md border border-border bg-surface p-1.5 text-text shadow-lg"
    >
      {categories.map((category) => {
        const Icon = category.icon;
        const hasChildren = Boolean(category.children?.length);
        const isActive = activeId === category.id;
        return (
          <li
            key={category.id}
            onMouseEnter={() => setActiveId(category.id)}
            className="relative"
          >
            <Link
              href={category.href}
              onClick={onNavigate}
              onFocus={() => setActiveId(category.id)}
              aria-current={isActive ? "true" : undefined}
              className={cx(
                "flex h-9 items-center gap-2.5 rounded-sm px-2.5 text-small transition-colors duration-120 ease-standard",
                isActive ? "bg-primary-soft font-semibold text-link" : "text-text hover:bg-surface-3"
              )}
            >
              {Icon ? <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
              <span className="min-w-0 flex-1 truncate">{category.label}</span>
              {hasChildren ? (
                <ChevronRight className="size-4 shrink-0 text-text-3 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
              ) : null}
            </Link>
            {isActive && hasChildren ? (
              <div className="absolute start-full top-0 z-50 ps-1.5">
                <ul className="w-52 rounded-md border border-border bg-surface p-1.5 shadow-lg">
                  {category.children!.map((child) => (
                    <li key={child.href + child.label}>
                      <Link
                        href={child.href}
                        onClick={onNavigate}
                        className="flex h-9 items-center rounded-sm px-2.5 text-small text-text-2 transition-colors duration-120 ease-standard hover:bg-primary-soft hover:text-link"
                      >
                        <span className="truncate">{child.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
