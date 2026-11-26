"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { IconButton } from "./Button";
import { CloseIcon } from "./icons";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  /**
   * Default (`end`): bottom sheet on phone (`20 px` top radius), full-height `end`-side panel on desktop (`brief.md §4.1`).
   * `start`: start-side panel on desktop, bottom sheet on phone unless `fullHeight` is true.
   * `bottom`: bottom sheet on all viewports.
   * `center`: plain centred dialog (`12 px` radius).
   */
  edge?: "start" | "end" | "bottom" | "center";
  fullHeight?: boolean;
  wide?: boolean;
  /** Standard sheet header with title and 40 px square close button. */
  title?: ReactNode;
  closeLabel?: string;
  /** Optional fixed action row at the bottom (`brief.md §4.1`). */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Native `<dialog>` Sheet (`brief.md §4.1`):
 * Bottom sheet on phone (`rounded-t-lg` = `20 px`), `end`-side full-height panel on desktop,
 * header with title and 40 px square close button, and optional fixed action row at the bottom.
 */
export function Sheet({
  open,
  onClose,
  label,
  edge = "end",
  fullHeight = false,
  wide = false,
  title,
  closeLabel = "Close",
  footer,
  children
}: SheetProps) {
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

  const centered = edge === "center";
  const bottomOnly = edge === "bottom";

  const mobile = fullHeight
    ? `inset-y-0 h-full max-h-none ${wide ? "w-full" : "w-[min(360px,92vw)]"} ${edge === "end" ? "end-0 start-auto border-s-2" : "start-0 end-auto border-e-2"}`
    : "inset-x-0 bottom-0 top-auto h-auto max-h-[88dvh] w-full rounded-t-lg border-t-2 pb-[env(safe-area-inset-bottom)]";

  const desktop = bottomOnly
    ? "md:mx-auto md:max-w-[560px]"
    : `md:inset-y-0 md:h-full md:max-h-none ${wide ? "md:w-[min(760px,92vw)]" : "md:w-[420px]"} md:rounded-none md:border-t-0 md:pb-0 ${edge === "end" ? "md:end-0 md:start-auto md:border-s-2" : "md:start-0 md:end-auto md:border-e-2"}`;

  const placement = centered
    ? `m-auto h-fit max-h-[88dvh] rounded-md border-2 ${wide ? "w-[min(760px,calc(100vw-32px))]" : "w-[min(440px,calc(100vw-32px))]"}`
    : `m-0 ${mobile} ${desktop}`;

  return (
    <dialog
      ref={ref}
      aria-label={label}
      data-sheet={centered ? "center" : fullHeight ? "side" : "bottom"}
      data-edge={edge}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`fixed max-w-none overflow-hidden overscroll-contain border-line-strong bg-panel p-0 text-fg backdrop:bg-black/70 ${placement}`}
    >
      {open ? (
        title !== undefined || footer !== undefined ? (
          <div className="flex h-full max-h-[inherit] flex-col">
            {title !== undefined ? (
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
                <h2 className="m-0 type-section-title">{title}</h2>
                <IconButton icon={CloseIcon} label={closeLabel} variant="secondary" size="md" onClick={onClose} />
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
            {footer !== undefined ? (
              <div className="shrink-0 border-t border-line bg-panel px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3">
                {footer}
              </div>
            ) : null}
          </div>
        ) : (
          children
        )
      ) : null}
    </dialog>
  );
}
