import { useId, type TextareaHTMLAttributes } from "react";
import { FieldShell, fieldDescribedBy } from "./FieldShell";
import { CONTROL_BASE, cx, NATIVE_CONTROL_STATE } from "./variants";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hideLabel?: boolean;
  helper?: string;
  error?: string;
  wrapperClassName?: string;
}

export function Textarea({ label, hideLabel, helper, error, wrapperClassName, id: idProp, className, required, rows = 4, ...rest }: TextareaProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <FieldShell id={id} label={label} hideLabel={hideLabel} helper={helper} error={error} required={required} className={wrapperClassName}>
      <textarea
        {...rest}
        id={id}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={fieldDescribedBy(id, helper, error)}
        className={cx(CONTROL_BASE, NATIVE_CONTROL_STATE, "min-h-24 resize-y px-3 py-2", className)}
      />
    </FieldShell>
  );
}
