"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import { IconButton } from "./IconButton";
import { useModalDialog } from "./use-modal-dialog";
import { cx } from "./variants";

const SIDES = {
  start: "me-auto ms-0 border-e animate-from-start",
  end: "ms-auto me-0 border-s animate-from-end"
} as const;

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  /** Let a form confirm unsaved changes before Escape closes its native dialog. */
  guardEscape?: boolean;
  title: string;
  /** Edge it slides from: `start` is the left in English and the right in Arabic. */
  side?: keyof typeof SIDES;
  /** Wider panel (576 px) for admin detail and edit forms. */
  wide?: boolean;
  footer?: ReactNode;
  children?: ReactNode;
}

/** Side panel on a native modal `<dialog>`: phone menu, filters, mini cart, admin detail sheets. */
export function Drawer({ open, onClose, guardEscape, title, side = "end", wide = false, footer, children }: DrawerProps) {
  const t = useTranslations("ds");
  const titleId = useId();
  const dialogProps = useModalDialog(open, onClose);

  return (
    <dialog
      {...dialogProps}
      onCancel={guardEscape ? (event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      } : undefined}
      aria-labelledby={titleId}
      className={cx(
        "m-0 h-dvh max-h-none max-w-full flex-col border-border bg-surface p-0 text-text shadow-lg backdrop:bg-scrim open:flex",
        wide ? "w-[36rem]" : "w-96",
        SIDES[side]
      )}
    >
      <div className="flex items-center gap-3 border-b border-border p-4">
        <h2 id={titleId} className="min-w-0 flex-1 truncate font-display text-h4 text-text">
          {title}
        </h2>
        <IconButton icon={X} label={t("close")} size="md" className="size-11" tooltipSide="bottom" onClick={onClose} />
      </div>
      <div className="flex-1 overflow-y-auto p-4">{children}</div>
      {footer ? <div className="flex flex-wrap gap-2 border-t border-border bg-surface-2 p-4">{footer}</div> : null}
    </dialog>
  );
}
