"use client";

import { useTranslations } from "next-intl";
import { Toast, type ToastItem } from "./Toast";

interface ToastRegionProps {
  toasts: ToastItem[];
  onClose: (id: number) => void;
}

/** Bottom-end stack of toasts; announces new ones politely. Pair with `useToasts`. */
export function ToastRegion({ toasts, onClose }: ToastRegionProps) {
  const t = useTranslations("ds");
  return (
    <div
      role="region"
      aria-live="polite"
      aria-label={t("notifications")}
      className="pointer-events-none fixed inset-x-4 bottom-4 z-80 flex flex-col items-stretch gap-2 sm:inset-x-auto sm:end-4 sm:w-96"
    >
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} onClose={onClose} />
      ))}
    </div>
  );
}
