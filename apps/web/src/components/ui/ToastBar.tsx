"use client";

import { useEffect, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { TOAST_CARD_CLASS, TOAST_DURATION_MS, TOAST_REGION_CLASS, type ToastTone } from "./toast-class";

export type CounterToastTone = ToastTone | "warning" | "deal";

const STRIPE_EDGE: Record<CounterToastTone, string> = {
  success: "border-s-success",
  error: "border-s-danger",
  info: "border-s-blue",
  warning: "border-s-warning",
  deal: "border-s-cyan"
};

export interface ToastBarProps {
  open: boolean;
  message: ReactNode;
  tone?: CounterToastTone;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  onDismiss: () => void;
  durationMs?: number;
  /** Render inline inside `/kit` showcase without fixed positioning. */
  inlinePreview?: boolean;
}

/**
 * Single-line bottom toast bar (`brief.md §4.1`):
 * Full width on phone, `bottom-start` on desktop, coloured `start` stripe, NO icon,
 * auto-dismisses after 3 s, one optional action (`"تراجع"`, `"عرض السلة"`).
 */
export function ToastBar({
  open,
  message,
  tone = "info",
  actionLabel,
  actionHref,
  onAction,
  onDismiss,
  durationMs = TOAST_DURATION_MS,
  inlinePreview = false
}: ToastBarProps) {
  useEffect(() => {
    if (!open || inlinePreview || durationMs <= 0) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [open, inlinePreview, durationMs, onDismiss]);

  const bar = open ? (
    <div className={`toast-in ${TOAST_CARD_CLASS} ${STRIPE_EDGE[tone]}`}>
      <span className="min-w-0 flex-1 truncate font-medium">{message}</span>
      {actionLabel && actionHref ? (
        <Link
          href={actionHref}
          onClick={() => {
            onAction?.();
            onDismiss();
          }}
          className="shrink-0 font-extrabold text-blue-text decoration-2 underline-offset-4 hover:underline"
        >
          {actionLabel}
        </Link>
      ) : actionLabel && onAction ? (
        <button
          type="button"
          onClick={() => {
            onAction();
            onDismiss();
          }}
          className="shrink-0 font-extrabold text-blue-text decoration-2 underline-offset-4 hover:underline"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  ) : null;

  if (inlinePreview) {
    return <div role="status">{bar}</div>;
  }

  return (
    <div role="status" aria-live="polite" className={TOAST_REGION_CLASS}>
      {bar}
    </div>
  );
}
