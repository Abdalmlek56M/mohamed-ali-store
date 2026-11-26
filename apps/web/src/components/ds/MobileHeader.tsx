"use client";

import { Menu, Search, ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEventHandler, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { Accordion } from "./Accordion";
import type { HeaderCounter, NavCategory, NavLinkItem } from "./bar-types";
import { BrandLogo } from "./BrandLogo";
import { Drawer } from "./Drawer";
import { IconButton } from "./IconButton";
import { SearchField } from "./SearchField";
import { cx } from "./variants";

interface MobileHeaderProps {
  logoHref: string;
  searchPlaceholder: string;
  searchAction?: string;
  onSearch?: FormEventHandler<HTMLFormElement>;
  cart: HeaderCounter;
  categories: NavCategory[];
  links: NavLinkItem[];
  /** Language and theme controls at the bottom of the menu. */
  menuFooter?: ReactNode;
  className?: string;
}

/** Phone header: menu, logo, search toggle, cart. The menu is a drawer with the categories and quick links. */
export function MobileHeader({ logoHref, searchPlaceholder, searchAction, onSearch, cart, categories, links, menuFooter, className }: MobileHeaderProps) {
  const t = useTranslations("ds");
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const close = () => setMenuOpen(false);

  return (
    <header className={cx("sticky top-0 z-40 border-b border-border bg-surface", className)}>
      <div className="flex h-14 items-center gap-1 px-2">
        <IconButton icon={Menu} label={t("openMenu")} onClick={() => setMenuOpen(true)} />
        <Link href={logoHref} className="flex flex-1 justify-center rounded-sm text-text">
          <BrandLogo size="sm" />
        </Link>
        <IconButton icon={Search} label={t("search")} aria-expanded={searchOpen} onClick={() => setSearchOpen(!searchOpen)} />
        <IconButton icon={ShoppingCart} label={cart.label} href={cart.href} count={cart.count} />
      </div>
      {searchOpen ? (
        <div className="border-t border-border p-3">
          <SearchField placeholder={searchPlaceholder} action={searchAction} onSubmit={onSearch} />
        </div>
      ) : null}

      <Drawer open={menuOpen} onClose={close} side="start" title={t("menu")} footer={menuFooter}>
        <ul className="mb-4 flex flex-col">
          {links.map((link) => (
            <li key={link.href + link.label}>
              <Link
                href={link.href}
                onClick={close}
                aria-current={link.active ? "page" : undefined}
                className={cx("flex h-11 items-center rounded-sm px-2 text-body font-medium hover:bg-surface-3", link.active ? "text-link" : "text-text")}
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mb-1 px-2 text-overline uppercase text-text-3">{t("categories")}</p>
        <Accordion
          name="mobile-menu-categories"
          items={categories.map((category) => ({
            id: category.id,
            title: category.label,
            content: (
              <ul className="flex flex-col">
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
      </Drawer>
    </header>
  );
}
