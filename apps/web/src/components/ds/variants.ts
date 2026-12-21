/** Tiny class helpers shared by the design-system components (no dependency). */
export type ClassValue = string | false | null | undefined;

/** Joins class names, skipping falsy values. */
export function cx(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}

export type Size = "sm" | "md" | "lg";

/** Icon stroke width of the whole set (DESIGN_STANDARD.md §1). */
export const ICON_STROKE = 1.6;

/** Shared page identity. Keep controls free to wrap independently of the title. */
export const PAGE_SURFACE = "rounded-2xl border border-primary/15 bg-linear-to-br from-primary-soft to-surface";
export const PAGE_ICON = "grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-on-primary shadow-xs sm:size-13";

/** Shared interaction styles for storefront and admin actions, including keyboard and reduced motion. */
export const ACTION_BASE =
  "relative inline-flex max-w-full shrink-0 select-none items-center justify-center gap-2 whitespace-normal rounded-xl text-center font-semibold [overflow-wrap:anywhere] transition-[background-color,border-color,color,box-shadow,scale] duration-150 ease-standard motion-safe:active:not-disabled:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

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
