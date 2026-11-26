"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import { IconButton } from "./IconButton";
import { useModalDialog } from "./use-modal-dialog";
import { cx } from "./variants";

const WIDTH = { sm: "max-w-sm", md: "max-w-md", lg: "max-w-2xl" } as const;

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: keyof typeof WIDTH;
  /** Footer buttons, laid out at the end. */
  footer?: ReactNode;
  children?: ReactNode;
}

/** Native modal dialog: focus is trapped by the browser; Esc and a click on the backdrop close it. */
export function Dialog({ open, onClose, title, description, size = "md", footer, children }: DialogProps) {
  const t = useTranslations("ds");
  const titleId = useId();
  const descriptionId = useId();
  const dialogProps = useModalDialog(open, onClose);

  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className="m-0 h-full max-h-none w-full max-w-none items-center justify-center bg-transparent p-4 text-text backdrop:bg-scrim open:flex open:animate-fade-in"
    >
      <div className={cx("flex max-h-full w-full flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-lg", WIDTH[size])}>
        <div className="flex items-start gap-3 p-4 pb-2">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-h4 text-text">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-body text-text-2">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton icon={X} label={t("close")} size="sm" tooltipSide="bottom" onClick={onClose} />
        </div>
        {children ? <div className="overflow-y-auto px-4 py-2 text-body text-text-2">{children}</div> : null}
        {footer ? <div className="mt-2 flex flex-wrap justify-end gap-2 border-t border-border bg-surface-2 p-4">{footer}</div> : null}
      </div>
    </dialog>
  );
}
