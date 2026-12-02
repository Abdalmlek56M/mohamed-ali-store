"use client";

import { CheckCircle2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ActionElement } from "./ActionElement";
import { ICON_STROKE } from "./variants";

export interface ToastAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface ToastItem {
  id: number;
  message: string;
  action?: ToastAction;
}

interface ToastProps {
  toast: ToastItem;
  onClose: (id: number) => void;
  /** Auto-hide delay in ms (design-system.md §6: 4 s). */
  duration?: number;
}

export function Toast({ toast, onClose, duration = 4000 }: ToastProps) {
  const t = useTranslations("ds");
  const { id } = toast;

  useEffect(() => {
    const timer = window.setTimeout(() => onClose(id), duration);
    return () => window.clearTimeout(timer);
  }, [id, duration, onClose]);

  return (
    <div className="pointer-events-auto flex items-center gap-3 rounded-md border border-on-secondary/15 bg-secondary py-2.5 ps-4 pe-2 text-body text-on-secondary shadow-lg animate-toast-in">
      <CheckCircle2 className="size-4 shrink-0 text-cyan" strokeWidth={ICON_STROKE} aria-hidden="true" />
      <p className="min-w-0 flex-1 font-medium">{toast.message}</p>
      {toast.action ? (
        <ActionElement
          href={toast.action.href}
          onClick={toast.action.onClick}
          className="shrink-0 rounded-xs text-body font-semibold text-cyan hover:underline"
        >
          {toast.action.label}
        </ActionElement>
      ) : null}
      <button
        type="button"
        onClick={() => onClose(id)}
        aria-label={t("close")}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm transition-colors duration-120 ease-standard hover:bg-on-secondary/15"
      >
        <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </button>
    </div>
  );
}
