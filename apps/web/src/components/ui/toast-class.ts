/**
 * Counter bottom toast region & bar classes (`brief.md §4.1`):
 * One line in a bar at the bottom (full width on phone, `bottom-start` on desktop),
 * a coloured stripe at the `start` edge for the state, NO icon, gone after 3 s (`3000ms`).
 */
export const TOAST_DURATION_MS = 3000;

export const TOAST_REGION_CLASS =
  "pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] flex flex-col gap-2 lg:inset-x-auto lg:bottom-6 lg:start-6 lg:w-[min(460px,calc(100vw-3rem))]";

export const TOAST_CARD_CLASS =
  "pointer-events-auto flex min-h-11 w-full items-center justify-between gap-3 rounded-sm border-2 border-line-strong border-s-4 bg-panel px-3.5 py-2 text-sm text-fg";

export type ToastTone = "success" | "error" | "info";

export const TOAST_TONE_CLASS: Record<ToastTone, { edge: string; icon: string }> = {
  success: { edge: "border-s-success", icon: "" },
  error: { edge: "border-s-danger", icon: "" },
  info: { edge: "border-s-blue", icon: "" }
};
