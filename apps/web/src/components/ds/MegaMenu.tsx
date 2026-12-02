"use client";

import { ChevronRight } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { Link } from "@/i18n/navigation";
import type { NavCategory } from "./bar-types";
import { PromoBanner, type PromoBannerData } from "./PromoBanner";
import { cx, ICON_STROKE } from "./variants";

interface MegaMenuProps {
  categories: NavCategory[];
  /** One promo on the end side. */
  featured?: PromoBannerData;
  /** Called when a link is followed, so the nav bar can close the panel. */
  onNavigate?: () => void;
}

/** Category list on the start side; sub-categories and a featured promo on the other. */
export function MegaMenu({ categories, featured, onNavigate }: MegaMenuProps) {
  const [activeId, setActiveId] = useState(categories[0]?.id);
  const active = categories.find((category) => category.id === activeId) ?? categories[0];

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const links = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("a"));
    const index = links.indexOf(document.activeElement as HTMLElement);
    const next = links[(index + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length];
    event.preventDefault();
    next?.focus();
  }

  return (
    <div className="flex">
      <ul onKeyDown={onKeyDown} className="w-56 shrink-0 border-e border-border py-2 pe-2">
        {categories.map((category) => {
          const Icon = category.icon;
          return (
            <li key={category.id}>
              <Link
                href={category.href}
                onClick={onNavigate}
                onMouseEnter={() => setActiveId(category.id)}
                onFocus={() => setActiveId(category.id)}
                aria-current={category.id === active?.id ? "true" : undefined}
                className={cx(
                  "flex h-9 items-center gap-2.5 rounded-sm px-2.5 text-small transition-colors duration-120 ease-standard",
                  category.id === active?.id ? "bg-primary-soft font-semibold text-link" : "text-text hover:bg-surface-3"
                )}
              >
                {Icon ? <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
                <span className="min-w-0 flex-1 truncate">{category.label}</span>
                <ChevronRight className="size-4 shrink-0 text-text-3 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
      {active ? (
        <div className="flex min-w-0 flex-1 gap-6 p-4">
          <div className="min-w-0 flex-1">
            <Link href={active.href} onClick={onNavigate} className="font-display text-h4 text-text hover:text-link">
              {active.label}
            </Link>
            {active.children?.length ? (
              <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
                {active.children.map((child) => (
                  <li key={child.href + child.label}>
                    <Link href={child.href} onClick={onNavigate} className="text-body text-text-2 hover:text-link hover:underline">
                      {child.label}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          {featured ? <PromoBanner {...featured} size="sm" tone="navy" className="hidden w-80 shrink-0 xl:flex" /> : null}
        </div>
      ) : null}
    </div>
  );
}
