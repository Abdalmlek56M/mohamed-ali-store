import type { LucideIcon } from "lucide-react";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

export interface ChoiceTileProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size" | "title"> {
  type?: "radio" | "checkbox";
  title: string;
  description?: string;
  icon?: LucideIcon;
  /** End-side content: a price, a mark. */
  trailing?: ReactNode;
}

/** Silky UpToDate-inspired radio/checkbox card with custom indicator dot and soft brand ring glow when selected. */
export function ChoiceTile({ type = "radio", title, description, icon: Icon, trailing, id: idProp, className, ...rest }: ChoiceTileProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <label
      htmlFor={id}
      className={cx(
        "group/choice flex cursor-pointer items-center gap-3.5 rounded-md border border-border bg-surface px-4 py-3.5 transition-[border-color,background-color,box-shadow] duration-300 ease-standard hover:border-border-strong",
        "has-[:checked]:border-primary has-[:checked]:bg-primary-soft/50 has-[:checked]:ring-4 has-[:checked]:ring-primary/15",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:border-border has-[:disabled]:bg-surface-3 has-[:disabled]:text-text-3",
        className
      )}
    >
      <input {...rest} id={id} type={type} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={cx(
          "inline-flex size-5 shrink-0 items-center justify-center border-2 border-border-strong bg-surface transition-[border-color,background-color] duration-200 ease-standard",
          type === "radio" ? "rounded-full" : "rounded-xs",
          "peer-checked:border-primary peer-checked:bg-primary"
        )}
      >
        <span className="size-2 scale-0 rounded-full bg-on-primary transition-transform duration-200 ease-standard peer-checked:scale-100 group-has-[:checked]/choice:scale-100" />
      </span>
      {Icon ? <Icon className="size-5 shrink-0 text-text-2" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-body font-semibold text-text peer-disabled:text-text-3">{title}</span>
        {description ? <span className="text-small text-text-3">{description}</span> : null}
      </span>
      {trailing ? <span className="shrink-0 text-body font-semibold text-link">{trailing}</span> : null}
    </label>
  );
}
