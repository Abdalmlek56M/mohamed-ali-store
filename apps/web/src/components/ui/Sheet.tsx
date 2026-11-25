"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { IconButton } from "./Button";
import { CloseIcon } from "./icons";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  /**
   * `start` / `end`: side drawer on desktop, bottom sheet on mobile unless `fullHeight` is true.
   * `bottom`: bottom sheet on all viewports.
   * `center`: centred modal dialog.
   */
  edge?: "start" | "end" | "bottom" | "center";
  fullHeight?: boolean;
  wide?: boolean;
  /** Optional standard sheet header with title and close button. */
  title?: ReactNode;
  closeLabel?: string;
  children: ReactNode;
}

/**
 * Native `<dialog>` sheet (`brief.md §4 & §6`):
 * focus trap, Escape dismiss, backdrop click dismiss, safe-area inset, and crisp border outline (`--line`).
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
    ? `inset-y-0 h-full max-h-none ${wide ? "w-full" : "w-[min(340px,90vw)]"} ${edge === "end" ? "end-0 start-auto border-s" : "start-0 end-auto border-e"}`
    : "inset-x-0 bottom-0 top-auto h-auto max-h-[88dvh] w-full rounded-t-lg border-t pb-[env(safe-area-inset-bottom)]";

  const desktop = bottomOnly
    ? "md:mx-auto md:max-w-[560px]"
    : `md:inset-y-0 md:h-full md:max-h-none ${wide ? "md:w-[min(760px,92vw)]" : "md:w-[420px]"} md:rounded-none md:border-t-0 md:pb-0 ${edge === "end" ? "md:end-0 md:start-auto md:border-s" : "md:start-0 md:end-auto md:border-e"}`;

  const placement = centered
    ? `m-auto h-fit max-h-[88dvh] rounded-lg border ${wide ? "w-[min(760px,calc(100vw-32px))]" : "w-[min(440px,calc(100vw-32px))]"}`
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
      className={`fixed max-w-none overflow-hidden overscroll-contain border-line bg-panel p-0 text-fg backdrop:bg-black/65 ${placement}`}
    >
      {open ? (
        title !== undefined ? (
          <div className="flex h-full max-h-[inherit] flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
              <h2 className="m-0 type-section-title">{title}</h2>
              <IconButton icon={CloseIcon} label={closeLabel} variant="secondary" size="sm" onClick={onClose} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </div>
        ) : (
          children
        )
      ) : null}
    </dialog>
  );
}
