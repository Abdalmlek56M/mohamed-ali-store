"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** A wider dialog for previews and tables. */
  wide?: boolean;
}

/** A centred native modal `<dialog>` with explicit close button and mobile-safe scroll area; closes on Escape or backdrop click. */
export function Dialog({ open, onClose, title, children, wide = false }: DialogProps) {
  const t = useTranslations("ds");
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={(event) => {
        // React also delivers the close event of a nested mobile picker here.
        if (event.target === event.currentTarget && open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`m-auto max-h-[calc(100dvh-24px)] ${wide ? "w-[min(780px,calc(100vw-24px))]" : "w-[min(460px,calc(100vw-24px))]"} overflow-y-auto rounded-2xl bg-surface p-0 text-text shadow-xl ring-1 ring-border/70 backdrop:bg-scrim`}
    >
      {open ? (
        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-3">
            <h2 id={titleId} className="min-w-0 wrap-anywhere font-display text-h3 font-semibold text-text">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("close")}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-surface-2 text-text-2 transition-colors hover:border-border-strong hover:bg-surface-3 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
