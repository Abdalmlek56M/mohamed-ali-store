"use client";

import { Heart, ShoppingCart, User } from "lucide-react";
import { useEffect, useState, type FormEventHandler, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { ActionElement } from "./ActionElement";
import type { HeaderCounter } from "./bar-types";
import { BrandLogo } from "./BrandLogo";
import { IconButton } from "./IconButton";
import { Price } from "./Price";
import { SearchField, type SearchCategory } from "./SearchField";
import { BAR_CONTAINER, cx, ICON_STROKE } from "./variants";

interface MainHeaderProps {
  logoHref: string;
  searchPlaceholder: string;
  /** Replaces the plain search field (live suggestions). */
  searchField?: ReactNode;
  /** Extra controls before the account button (notifications). */
  actions?: ReactNode;
  searchCategories?: SearchCategory[];
  searchAction?: string;
  onSearch?: FormEventHandler<HTMLFormElement>;
  account: HeaderCounter;
  wishlist: HeaderCounter;
  /** `onOpen` makes the cart a button (mini cart) instead of a link to `href`. */
  cart: HeaderCounter & { total?: number; onOpen?: () => void };
  /** Forces the compact (56 px) state; leave unset to compact after scrolling. */
  compact?: boolean;
  /** Sticks the header to the top on scroll (default true). */
  sticky?: boolean;
  className?: string;
}

/** 76 px sticky header: logo, big search, account, wishlist and cart. Compacts to 56 px on scroll. */
export function MainHeader({ logoHref, searchPlaceholder, searchField, actions, searchCategories, searchAction, onSearch, account, wishlist, cart, compact, sticky = true, className }: MainHeaderProps) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled((current) => (current ? window.scrollY > 24 : window.scrollY > 96));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const small = compact ?? scrolled;

  return (
    <header className={cx(sticky ? "sticky top-0 z-40" : "relative z-30", "border-b border-border bg-surface transition-shadow duration-200 ease-standard", small && sticky && "shadow-sm", className)}>
      <div className={cx(BAR_CONTAINER, "flex items-center justify-between gap-6 transition-[height] duration-200 ease-standard", small ? "h-14" : "h-19")}>
        <Link href={logoHref} className="shrink-0 rounded-sm text-text">
          <BrandLogo size={small ? "sm" : "md"} />
        </Link>
        {searchField ? (
          <div className="min-w-0 max-w-2xl flex-1">{searchField}</div>
        ) : (
          <SearchField
            placeholder={searchPlaceholder}
            categories={searchCategories}
            action={searchAction}
            onSubmit={onSearch}
            className="max-w-2xl flex-1"
          />
        )}
        <div className="ms-auto flex shrink-0 items-center gap-1.5">
          {actions}
          <IconButton icon={User} label={account.label} href={account.href} />
          <IconButton icon={Heart} label={wishlist.label} href={wishlist.href} count={wishlist.count} />
          <ActionElement
            href={cart.onOpen ? undefined : cart.href}
            onClick={cart.onOpen}
            className="relative ms-1 inline-flex h-10 items-center gap-2 rounded-sm px-2 text-text transition-colors duration-120 ease-standard hover:bg-surface-3"
          >
            <span className="relative">
              <ShoppingCart className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {cart.count ? (
                <span aria-hidden="true" className="absolute -end-2 -top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 font-price text-caption font-semibold text-on-primary">
                  {cart.count > 99 ? "99+" : cart.count}
                </span>
              ) : null}
            </span>
            <span className="hidden flex-col xl:flex">
              <span className="text-caption text-text-3">{cart.label}</span>
              {cart.total !== undefined ? <Price amount={cart.total} size="sm" /> : null}
            </span>
            <span className="sr-only xl:hidden">{cart.label}</span>
          </ActionElement>
        </div>
      </div>
    </header>
  );
}
