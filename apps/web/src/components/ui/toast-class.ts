export const TOAST_REGION_CLASS =
  "pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] bottom-auto z-[60] mx-auto flex w-[min(420px,calc(100vw-2rem))] flex-col gap-2";

export const TOAST_CARD_CLASS =
  "pointer-events-auto flex w-full items-start gap-3 rounded-md border border-line-strong border-s-[3px] bg-panel px-4 py-3.5 text-fg";

export type ToastTone = "success" | "error" | "info";

export const TOAST_TONE_CLASS: Record<ToastTone, { edge: string; icon: string }> = {
  success: { edge: "border-s-success", icon: "bg-success-soft text-success" },
  error: { edge: "border-s-danger", icon: "bg-danger-soft text-danger-text" },
  info: { edge: "border-s-blue", icon: "bg-blue-soft text-blue-text" }
};
