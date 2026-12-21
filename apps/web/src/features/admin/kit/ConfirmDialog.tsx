"use client";

import { Check, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { Dialog } from "./Dialog";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body?: string;
  children?: ReactNode;
  /** The action's own verb ("احذف", "ألغي الطلب"); defaults to "confirm". */
  confirmLabel?: string;
  /** Red confirm button (with a bin icon) for deletes and cancellations. */
  danger?: boolean;
  /** Runs the action; the dialog stays open and busy until it settles, and closes on success. Show the failure with a toast. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

/** "Are you sure?" before an action that changes or removes data. */
export function ConfirmDialog({ open, title, body, children, confirmLabel, danger = false, onConfirm, onClose }: ConfirmDialogProps) {
  const t = useTranslations("admin.kit");
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      // The caller reports the failure; keep the dialog open to retry or cancel.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={title}>
      {body ? <p className="wrap-anywhere text-body text-text-2">{body}</p> : null}
      {children}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button variant={danger ? "danger" : "primary"} iconStart={danger ? Trash2 : Check} loading={busy} onClick={() => void confirm()}>
          {confirmLabel ?? t("confirm")}
        </Button>
      </div>
    </Dialog>
  );
}
