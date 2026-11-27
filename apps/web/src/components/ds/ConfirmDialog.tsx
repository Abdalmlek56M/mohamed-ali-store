"use client";

import { useTranslations } from "next-intl";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  /** Verb on the confirm button ("Delete", "Sign Out"). */
  confirmLabel: string;
  /** `danger` (default) for deleting or signing out; `primary` for a harmless yes. */
  tone?: "danger" | "primary";
  busy?: boolean;
}

/** A yes / no question before an action that cannot be taken back: title, one sentence, Cancel and the verb. */
export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel, tone = "danger", busy = false }: ConfirmDialogProps) {
  const t = useTranslations("ds");
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button variant={tone} loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
