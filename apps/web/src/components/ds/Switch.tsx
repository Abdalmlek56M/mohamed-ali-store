import { useId, type InputHTMLAttributes } from "react";
import { cx } from "./variants";

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label: string;
  helper?: string;
}

export function Switch({ label, helper, id: idProp, className, ...rest }: SwitchProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <label
      htmlFor={id}
      className={cx(
        "inline-flex cursor-pointer items-start gap-3 text-body text-text has-[:disabled]:cursor-not-allowed has-[:disabled]:text-text-3",
        className
      )}
    >
      <span className="relative mt-px inline-flex h-6 w-11 shrink-0">
        <input {...rest} id={id} type="checkbox" role="switch" className="peer sr-only" />
        <span className="absolute inset-0 rounded-full bg-border-strong transition-colors duration-120 ease-standard peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:bg-surface-3 peer-disabled:peer-checked:bg-text-3" />
        <span className="absolute start-0.5 top-0.5 size-5 rounded-full bg-on-primary shadow-sm transition-transform duration-120 ease-standard peer-checked:translate-x-5 rtl:peer-checked:-translate-x-5" />
      </span>
      <span className="flex flex-col">
        {label}
        {helper ? <span className="text-caption text-text-3">{helper}</span> : null}
      </span>
    </label>
  );
}
