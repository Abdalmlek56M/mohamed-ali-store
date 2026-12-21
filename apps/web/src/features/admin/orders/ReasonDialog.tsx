"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { TextAreaField } from "@/features/admin/kit/TextAreaField";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { CheckIcon, TrashIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";

interface ReasonDialogProps {
  open: boolean;
  title: string;
  body?: string;
  /** The text field's label. */
  label: string;
  /** The server's name for the field, so its error shows under it. */
  field: string;
  maxLength: number;
  /** Disables the confirm button until the text is acceptable (the server still decides). */
  valid?: (text: string) => boolean;
  confirmLabel: string;
  danger?: boolean;
  success: string;
  onConfirm: (text: string, headers: Record<string, string>) => Promise<void>;
  onClose: () => void;
}

/** A confirmation that also asks for a short text (a cancel note, a waiver or blacklist reason). */
export function ReasonDialog({ open, title, body, label, field, maxLength, valid = () => true, confirmLabel, danger = false, success, onConfirm, onClose }: ReasonDialogProps) {
  const t = useTranslations("admin.kit");
  const submit = useSubmit();
  const [text, setText] = useState("");

  async function confirm() {
    await submit.run(async (headers) => {
      await onConfirm(text.trim(), headers);
      setText("");
      onClose();
    }, success);
  }

  return (
    <Dialog open={open} onClose={onClose} title={title}>
      {body ? <p className="m-0 text-sm text-text-3">{body}</p> : null}
      <TextAreaField label={label} name={field} value={text} onChange={setText} maxLength={maxLength} error={submit.errors.fields[field]} />
      <FormMessage message={submit.errors.general} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
        <Button variant={danger ? "danger" : "primary"} icon={danger ? TrashIcon : CheckIcon} loading={submit.busy} disabled={!valid(text)} onClick={() => void confirm()}>
          {confirmLabel}
        </Button>
      </div>
      {submit.dialog}
    </Dialog>
  );
}
