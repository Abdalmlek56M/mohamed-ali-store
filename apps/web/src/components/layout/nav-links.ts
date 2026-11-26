export function categoryHref(slug: string): string {
  return `/products?category=${encodeURIComponent(slug)}`;
}

/** Header control (44px touch target, 10px radius, crisp hover). */
export const HEADER_ICON_BUTTON =
  "press flex h-11 min-w-11 items-center justify-center gap-2 rounded-sm text-fg transition-colors hover:bg-panel-raised hover:text-blue-text";

/** Outlined preference pill for Footer and Account (Theme & Language). */
export const STRIP_BUTTON =
  "press inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-sm border border-line-strong bg-panel px-3 text-xs font-bold text-fg transition-colors hover:border-blue hover:text-blue-text";
