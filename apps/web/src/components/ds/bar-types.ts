import type { LucideIcon } from "lucide-react";

/** A category in the mega menu and the phone menu. */
export interface NavCategory {
  id: string;
  label: string;
  href: string;
  icon?: LucideIcon;
  children?: { label: string; href: string }[];
}

/** A quick link on the nav bar (Offers, Bundles, Ready Builds...). */
export interface NavLinkItem {
  label: string;
  href: string;
  active?: boolean;
  icon?: LucideIcon;
  /** Highlighted as a featured CTA card at the top of the mobile menu drawer. */
  featured?: boolean;
}

/** A contact line: shown as a link when `href` is given. */
export interface BarContact {
  label: string;
  href?: string;
}

/** Account, wishlist and cart entries of the header. */
export interface HeaderCounter {
  href: string;
  label: string;
  count?: number;
}
