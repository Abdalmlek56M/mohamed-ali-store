import type { ComponentProps, HTMLAttributes } from "react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

type LinkHref = ComponentProps<typeof Link>["href"];

export interface ActionElementProps extends HTMLAttributes<HTMLElement> {
  /** When set, renders the locale-aware link instead of a button. */
  href?: LinkHref;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  busy?: boolean;
  /** Link to the same page in another language. */
  locale?: Locale;
  target?: string;
  rel?: string;
  hrefLang?: string;
}

/** The one element behind Button and IconButton: a locale-aware link when given `href`, else a button. */
export function ActionElement({ href, type = "button", disabled, busy, ...rest }: ActionElementProps) {
  if (href !== undefined) {
    return (
      <Link
        href={href}
        aria-disabled={disabled || undefined}
        aria-busy={busy || undefined}
        tabIndex={disabled ? -1 : undefined}
        {...rest}
      />
    );
  }
  return <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} {...rest} />;
}
