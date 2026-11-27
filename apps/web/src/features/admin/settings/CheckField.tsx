"use client";

import { Switch } from "@/components/ds/Switch";

interface CheckFieldProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  disabled?: boolean;
}

/** A labelled toggle switch with an optional helper line of what it changes. */
export function CheckField({ label, checked, onChange, hint, disabled = false }: CheckFieldProps) {
  return (
    <div className="py-1.5">
      <Switch
        label={label}
        helper={hint}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </div>
  );
}
