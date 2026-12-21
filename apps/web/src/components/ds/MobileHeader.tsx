"use client";

import { ArrowRight, Menu, Search, ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEventHandler, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { Accordion } from "./Accordion";
import type { HeaderCounter, NavCategory, NavLinkItem } from "./bar-types";
import { BrandLogo } from "./BrandLogo";
import { Drawer } from "./Drawer";
import { IconButton } from "./IconButton";
import { SearchField } from "./SearchField";
import { cx, ICON_STROKE } from "./variants";

type MenuSlot = ReactNode | ((close: () => void) => ReactNode);

interface MobileHeaderProps {
  logoHref: string;
  searchPlaceholder: string;
  /** Replaces the plain search field in the row under the header (live suggestions). */
  searchField?: ReactNode;
  /** Extra icon buttons before the cart (notifications). */
  actions?: ReactNode;
  searchAction?: string;
  onSearch?: FormEventHandler<HTMLFormElement>;
  cart: HeaderCounter;
  categories: NavCategory[];
  links: NavLinkItem[];
  /** Account and contact entries under the categories; receives the function that closes the menu. */
  menuExtra?: MenuSlot;
  /** Language and theme controls at the bottom of the menu. */
  menuFooter?: MenuSlot;
  className?: string;
}

/** Phone header: menu, logo, search toggle, cart. The menu is a rich drawer with featured builder CTA, icon tiles, and categorized hardware links. */
export function MobileHeader({ logoHref, searchPlaceholder, searchField, actions, searchAction, onSearch, cart, categories, links, menuExtra, menuFooter, className }: MobileHeaderProps) {
  const t = useTranslations("ds");
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const close = () => setMenuOpen(false);
  const slot = (value: MenuSlot) => (typeof value === "function" ? value(close) : value);

  const featuredLinks = links.filter((link) => link.featured);
  const regularLinks = links.filter((link) => !link.featured);

  return (
    <header className={cx("sticky top-0 z-40 border-b border-border bg-surface", className)}>
      <div className="flex h-14 items-center gap-1 px-2">
        <IconButton icon={Menu} label={t("openMenu")} onClick={() => setMenuOpen(true)} />
        <Link href={logoHref} className="@container/brand flex min-w-0 flex-1 justify-center rounded-sm text-text">
          <BrandLogo size="sm" className="@max-[10rem]/brand:[&>svg]:hidden" />
        </Link>
        <IconButton icon={Search} label={t("search")} aria-expanded={searchOpen} onClick={() => setSearchOpen(!searchOpen)} />
        {actions}
        <IconButton icon={ShoppingCart} label={cart.label} href={cart.href} count={cart.count} />
      </div>
      {searchOpen ? (
        <div className="border-t border-border p-3">
          {searchField ?? <SearchField placeholder={searchPlaceholder} action={searchAction} onSubmit={onSearch} />}
        </div>
      ) : null}

      <Drawer open={menuOpen} onClose={close} side="start" title={t("menu")} footer={slot(menuFooter)}>
        {featuredLinks.length > 0 ? (
          <div className="mb-3 flex flex-col gap-2">
            {featuredLinks.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.href + link.label}
                  href={link.href}
                  onClick={close}
                  aria-current={link.active ? "page" : undefined}
                  className="group flex items-center gap-3 rounded-md bg-bar px-3.5 py-3 text-on-bar transition-colors duration-120 ease-standard hover:bg-bar/90"
                >
                  {Icon ? (
                    <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary text-on-primary">
                      <Icon className="size-5" strokeWidth={ICON_STROKE} />
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1 font-display text-h4 font-bold">{link.label}</span>
                  <ArrowRight
                    className="size-4 shrink-0 text-on-bar/80 transition-transform duration-120 group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                    strokeWidth={ICON_STROKE}
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        ) : null}

        {regularLinks.length > 0 ? (
          <ul className="mb-5 grid grid-cols-2 gap-2">
            {regularLinks.map((link) => {
              const Icon = link.icon;
              return (
                <li key={link.href + link.label}>
                  <Link
                    href={link.href}
                    onClick={close}
                    aria-current={link.active ? "page" : undefined}
                    className={cx(
                      "flex h-full items-center gap-2.5 rounded-md border px-3 py-2.5 text-small font-semibold transition-colors duration-120 ease-standard",
                      link.active
                        ? "border-primary bg-primary-soft text-link"
                        : "border-border bg-surface-2 text-text hover:border-primary/40 hover:bg-surface-3"
                    )}
                  >
                    {Icon ? (
                      <span
                        aria-hidden="true"
                        className={cx(
                          "inline-flex size-8 shrink-0 items-center justify-center rounded-xs",
                          link.active ? "bg-primary text-on-primary" : "bg-surface text-link"
                        )}
                      >
                        <Icon className="size-4" strokeWidth={ICON_STROKE} />
                      </span>
                    ) : null}
                    <span className="min-w-0 flex-1 leading-tight">{link.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}

        <p className="mb-1.5 px-1 text-overline uppercase text-text-3">{t("categories")}</p>
        <Accordion
          name="mobile-menu-categories"
          items={categories.map((category) => ({
            id: category.id,
            title: category.label,
            icon: category.icon,
            content: (
              <ul className="flex flex-col ps-10">
                <li>
                  <Link href={category.href} onClick={close} className="flex h-10 items-center px-2 font-semibold text-link">
                    {t("viewAll")}
                  </Link>
                </li>
                {category.children?.map((child) => (
                  <li key={child.href + child.label}>
                    <Link href={child.href} onClick={close} className="flex h-10 items-center px-2 text-text-2 hover:text-link">
                      {child.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )
          }))}
        />
        {slot(menuExtra)}
      </Drawer>
    </header>
  );
}
