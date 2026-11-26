"use client";

import { useState } from "react";
import { Button, IconButton, type ButtonIcon, type ButtonVariant } from "./Button";

export interface InlineConfirmProps {
  label: string;
  questionLabel: string;
  yesLabel: string;
  noLabel: string;
  onConfirm: () => void;
  busy?: boolean;
  icon?: ButtonIcon;
  iconOnly?: boolean;
  variant?: ButtonVariant;
  confirmVariant?: "primary" | "danger";
  className?: string;
}

/**
 * Low-risk inline confirmation (`brief.md §4.1`):
 * Clicking turns the action row in place into `"متأكد؟ نعم / لا"` — zero modal dialog.
 */
export function InlineConfirm({
  label,
  questionLabel,
  yesLabel,
  noLabel,
  onConfirm,
  busy = false,
  icon,
  iconOnly = false,
  variant = "secondary",
  confirmVariant = "primary",
  className = ""
}: InlineConfirmProps) {
  const [asking, setAsking] = useState(false);

  if (asking) {
    return (
      <span
        role="group"
        aria-label={questionLabel}
        onKeyDown={(event) => {
          if (event.key === "Escape") setAsking(false);
        }}
        className={`fade-instant inline-flex min-h-10 items-center gap-2 rounded-sm border-2 border-blue bg-panel-raised px-2.5 py-1 text-xs font-extrabold text-fg ${className}`}
      >
        <span>{questionLabel}</span>
        <Button
          size="sm"
          variant={confirmVariant}
          loading={busy}
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {yesLabel}
        </Button>
        <Button size="sm" variant="tertiary" disabled={busy} onClick={() => setAsking(false)}>
          {noLabel}
        </Button>
      </span>
    );
  }

  if (iconOnly && icon) {
    return <IconButton icon={icon} label={label} variant={variant} size="sm" onClick={() => setAsking(true)} className={className} />;
  }

  return (
    <Button variant={variant} size="sm" icon={icon} onClick={() => setAsking(true)} className={className}>
      {label}
    </Button>
  );
}
