import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

/** Ids of the helper and error lines, for `aria-describedby` on the control. */
export function fieldDescribedBy(id: string, helper?: string, error?: string): string | undefined {
  const ids = [error ? `${id}-error` : null, helper ? `${id}-helper` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

interface FieldShellProps {
  id: string;
  label: string;
  hideLabel?: boolean;
  helper?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

/** Label above, control, then the helper or error line (error wins). */
export function FieldShell({ id, label, hideLabel = false, helper, error, required = false, className, children }: FieldShellProps) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className={cx("text-small font-medium text-text-2", hideLabel && "sr-only")}>
        {label}
        {required ? (
          <span aria-hidden="true" className="ms-0.5 text-danger">
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1 text-caption text-danger">
          <CircleAlert className="mt-px size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
          {error}
        </p>
      ) : helper ? (
        <p id={`${id}-helper`} className="text-caption text-text-3">
          {helper}
        </p>
      ) : null}
    </div>
  );
}
