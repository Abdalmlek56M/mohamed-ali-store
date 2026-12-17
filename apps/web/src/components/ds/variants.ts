/** Tiny class helpers shared by the design-system components (no dependency). */
export type ClassValue = string | false | null | undefined;

/** Joins class names, skipping falsy values. */
export function cx(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}

export type Size = "sm" | "md" | "lg";

/** Icon stroke width of the whole set (DESIGN_STANDARD.md §1). */
export const ICON_STROKE = 1.6;

/** Control heights: sm 32, md 40, lg 48. */
export const CONTROL_HEIGHT: Record<Size, string> = { sm: "h-8", md: "h-10", lg: "h-12" };

/** Shared box of every text-like form control (input shell, select, textarea). Border colour comes from the state classes. */
export const CONTROL_BASE =
  "w-full rounded-sm border bg-surface text-body text-text shadow-xs transition-[border-color,box-shadow,background-color] duration-150 ease-standard placeholder:text-text-3";

/** State classes for native controls (select, textarea): hover, disabled, error. */
export const NATIVE_CONTROL_STATE =
  "border-border-strong hover:border-text-3 disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-3 disabled:text-text-3 aria-[invalid=true]:border-danger aria-[invalid=true]:hover:border-danger";

/** Focus ring for a wrapper whose inner control owns the focus. */
export const WRAPPER_FOCUS =
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus";

/** Unified generous widescreen container for Hero banners so the whole store aligns cleanly edge-to-edge. */
export const HERO_CONTAINER = "mx-auto w-full max-w-[1640px] px-4 sm:px-6 lg:px-8";

/** Unified generous widescreen content container for header, product cards, categories, brands, and page sections. */
export const BAR_CONTAINER = "mx-auto w-full max-w-[1640px] px-4 sm:px-6 lg:px-8";
