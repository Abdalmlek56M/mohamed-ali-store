"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, IconButton, type ButtonIcon } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineConfirm } from "@/components/ui/InlineConfirm";

interface ConfirmButtonProps {
  label: string;
  icon: ButtonIcon;
  onConfirm: () => void;
  busy?: boolean;
  iconOnly?: boolean;
  /** When true, opens the plain centred destructive `ConfirmDialog`; otherwise confirms inline (`"متأكد؟ نعم / لا"`). */
  destructive?: boolean;
  className?: string;
}

/**
 * Account action confirmation (`brief.md §4.1`):
 * - Low-risk actions (sign out, device sign out, unlink) confirm inline (`"متأكد؟ نعم / لا"`).
 * - Destructive actions (`destructive={true}`) open `ConfirmDialog` (title + one sentence + two buttons, no icon art).
 */
export function ConfirmButton({
  label,
  icon,
  onConfirm,
  busy = false,
  iconOnly = false,
  destructive = false,
  className = ""
}: ConfirmButtonProps) {
  const t = useTranslations("account.state");
  const [open, setOpen] = useState(false);

  if (!destructive) {
    return (
      <InlineConfirm
        label={label}
        icon={icon}
        iconOnly={iconOnly}
        busy={busy}
        questionLabel={t("sureShort")}
        yesLabel={t("yes")}
        noLabel={t("no")}
        onConfirm={onConfirm}
        className={className}
      />
    );
  }

  return (
    <>
      {iconOnly ? (
        <IconButton
          icon={icon}
          label={label}
          variant="secondary"
          size="sm"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={`text-danger-text hover:border-danger ${className}`}
        />
      ) : (
        <Button
          variant="secondary"
          size="sm"
          icon={icon}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={`text-danger-text hover:border-danger ${className}`}
        >
          {label}
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        body={t("sure")}
        confirmLabel={t("confirm")}
        cancelLabel={t("cancel")}
        busy={busy}
        onConfirm={() => {
          setOpen(false);
          onConfirm();
        }}
      />
    </>
  );
}
