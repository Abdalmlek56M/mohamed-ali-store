"use client";

import { useCallback, useRef, useState } from "react";
import type { ToastAction, ToastItem } from "./Toast";

/** State for a `ToastRegion`: `show` adds a toast, `dismiss` removes one (the toast calls it after 4 s). */
export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const show = useCallback((message: string, action?: ToastAction) => {
    const id = nextId.current++;
    setToasts((current) => [...current, { id, message, action }]);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  return { toasts, show, dismiss };
}
