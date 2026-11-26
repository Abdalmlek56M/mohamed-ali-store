import { useId, type InputHTMLAttributes } from "react";
import { cx } from "./variants";

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label: string;
  helper?: string;
}

export function Radio({ label, helper, id: idProp, className, ...rest }: RadioProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <label
      htmlFor={id}
      className={cx(
        "inline-flex cursor-pointer items-start gap-2.5 text-body text-text has-[:disabled]:cursor-not-allowed has-[:disabled]:text-text-3",
        className
      )}
    >
      <span className="relative mt-0.5 inline-flex size-5 shrink-0">
        <input
          {...rest}
          id={id}
          type="radio"
          className="peer size-5 cursor-pointer appearance-none rounded-full border border-border-strong bg-surface transition-colors duration-120 ease-standard hover:border-text-3 checked:border-primary checked:bg-primary disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-3 disabled:checked:bg-text-3"
        />
        <span className="pointer-events-none absolute inset-0 m-auto size-2 rounded-full bg-on-primary opacity-0 peer-checked:opacity-100" />
      </span>
      <span className="flex flex-col">
        {label}
        {helper ? <span className="text-caption text-text-3">{helper}</span> : null}
      </span>
    </label>
  );
}
