import { ChevronDown } from "lucide-react";
import { useId, type SelectHTMLAttributes } from "react";
import { FieldShell, fieldDescribedBy } from "./FieldShell";
import { CONTROL_BASE, CONTROL_HEIGHT, cx, ICON_STROKE, NATIVE_CONTROL_STATE, type Size } from "./variants";

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  label: string;
  hideLabel?: boolean;
  helper?: string;
  error?: string;
  size?: Size;
  wrapperClassName?: string;
}

const SELECT_PADDING: Record<Size, string> = {
  sm: "py-1 leading-[1.35]",
  md: "py-2 leading-[1.4]",
  lg: "py-3 leading-[1.4]"
};

/** Native select, styled. Pass `<option>` elements as children. */
export function Select({ label, hideLabel, helper, error, size = "md", wrapperClassName, id: idProp, className, required, children, ...rest }: SelectProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <FieldShell id={id} label={label} hideLabel={hideLabel} helper={helper} error={error} required={required} className={wrapperClassName}>
      <div className="relative">
        <select
          {...rest}
          id={id}
          data-ds-select=""
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={fieldDescribedBy(id, helper, error)}
          style={{ appearance: "none", WebkitAppearance: "none", MozAppearance: "none", backgroundImage: "none", ...rest.style }}
          className={cx(CONTROL_BASE, NATIVE_CONTROL_STATE, CONTROL_HEIGHT[size], SELECT_PADDING[size], "appearance-none bg-none ps-3.5 pe-10", className)}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute end-3 top-1/2 size-5 -translate-y-1/2 text-text-3"
          strokeWidth={ICON_STROKE}
          aria-hidden="true"
        />
      </div>
    </FieldShell>
  );
}
