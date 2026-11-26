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

/** A radio (or checkbox) card for delivery, payment and sell mode. Selected = 2 px primary border. */
export function ChoiceTile({ type = "radio", title, description, icon: Icon, trailing, id: idProp, className, ...rest }: ChoiceTileProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <label
      htmlFor={id}
      className={cx(
        "flex cursor-pointer items-center gap-3 rounded-md border border-border-strong bg-surface p-3 transition-colors duration-120 ease-standard hover:border-text-3",
        "has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:checked]:ring-1 has-[:checked]:ring-primary",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:border-border has-[:disabled]:bg-surface-3 has-[:disabled]:text-text-3",
        className
      )}
    >
      <input {...rest} id={id} type={type} className="peer sr-only" />
      {Icon ? <Icon className="size-6 shrink-0 text-text-2" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-semibold text-text peer-disabled:text-text-3">{title}</span>
        {description ? <span className="text-small text-text-3">{description}</span> : null}
      </span>
      {trailing ? <span className="shrink-0 text-body font-semibold text-text">{trailing}</span> : null}
    </label>
  );
}
