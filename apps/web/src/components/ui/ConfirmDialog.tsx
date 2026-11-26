"use client";

import { useEffect, useRef } from "react";
import { Button } from "./Button";

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
}

/**
 * Destructive action confirmation (`brief.md §4.1`):
 * A plain centred `<dialog>` (`12 px` surface radius, `2 px` border),
 * title + one clear sentence + two rectangular 44 px buttons — NO icon art.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  cancelLabel,
  busy = false
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      data-sheet="center"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      className="fixed m-auto h-fit w-[min(420px,calc(100vw-32px))] max-w-none overflow-hidden rounded-md border-2 border-line-strong bg-panel p-0 text-fg backdrop:bg-black/70"
    >
      {open ? (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-1.5">
            <h2 className="m-0 type-section-title text-fg">{title}</h2>
            <p className="m-0 text-sm leading-6 text-muted">{body}</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              {cancelLabel}
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
