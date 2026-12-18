import type { ButtonHTMLAttributes, ComponentType, ReactNode } from "react";

/**
 * The admin button set, backed by design system semantic tokens.
 * - primary: main action of a form or screen (brand blue).
 * - secondary: other actions (outlined surface).
 * - danger: deletes, cancellations, resets (red).
 * - dangerGhost: subtle destructive row action.
 * - ghost: quiet actions inside rows and toolbars.
 */
export type ButtonVariant = "primary" | "secondary" | "danger" | "dangerGhost" | "ghost";
export type ButtonSize = "md" | "sm";
export type ButtonIcon = ComponentType<{ size?: number }>;

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold select-none " +
  "transition-all duration-200 ease-standard active:scale-[0.98] " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus " +
  "disabled:cursor-not-allowed aria-disabled:pointer-events-none";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary shadow-2xs hover:bg-primary-hover disabled:bg-surface-3 disabled:text-text-3 disabled:shadow-none",
  secondary: "border border-border-strong/80 bg-surface text-text shadow-2xs hover:border-text-3 hover:bg-surface-2 disabled:border-border disabled:bg-surface-2 disabled:text-text-3 disabled:shadow-none",
  danger: "bg-danger text-on-status shadow-2xs hover:bg-danger/90 disabled:bg-surface-3 disabled:text-text-3 disabled:shadow-none",
  dangerGhost: "border border-danger/35 bg-danger-soft/45 text-danger hover:border-danger hover:bg-danger-soft disabled:border-border disabled:bg-surface-2 disabled:text-text-3",
  ghost: "text-text-2 hover:bg-surface-3 hover:text-text disabled:text-text-3"
};

const SIZES: Record<ButtonSize, { label: string; square: string; icon: number }> = {
  md: { label: "min-h-[44px] md:min-h-0 md:h-10 px-4 text-body", square: "size-11 md:size-10", icon: 18 },
  sm: { label: "min-h-[40px] md:min-h-0 md:h-8 px-3 text-small", square: "size-10 md:size-8", icon: 16 }
};

/** The classes of a button-looking control (for a `Link`, a file `label` or a `summary`). */
export function buttonClass({ variant = "secondary", size = "md", iconOnly = false }: { variant?: ButtonVariant; size?: ButtonSize; iconOnly?: boolean } = {}): string {
  return `${BASE} ${VARIANTS[variant]} ${iconOnly ? SIZES[size].square : SIZES[size].label}`;
}

/** The icon size that matches a button size, for links built with `buttonClass`. */
export const buttonIconSize = (size: ButtonSize = "md") => SIZES[size].icon;

function Spinner({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 animate-spin motion-reduce:animate-none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

type NativeButton = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">;

interface ButtonProps extends NativeButton {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ButtonIcon;
  /** Shows a spinner in place of the icon and disables the button while an action runs. */
  loading?: boolean;
  children: ReactNode;
}

/** An admin action: icon + label. Defaults to `type="button"`, so only a real submit says `type="submit"`. */
export function Button({ variant = "secondary", size = "md", icon: Icon, loading = false, disabled, className, type = "button", children, ...rest }: ButtonProps) {
  const iconSize = SIZES[size].icon;
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${buttonClass({ variant, size })}${className ? ` ${className}` : ""}`}
      {...rest}
    >
      {loading ? <Spinner size={iconSize} /> : Icon ? <Icon size={iconSize} /> : null}
      <span>{children}</span>
    </button>
  );
}

interface IconButtonProps extends NativeButton {
  icon: ButtonIcon;
  /** Read by screen readers and shown as the hover tip. */
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

/** An icon-only admin action, with its label as `aria-label` and hover title. */
export function IconButton({ icon: Icon, label, variant = "ghost", size = "md", loading = false, disabled, className, type = "button", ...rest }: IconButtonProps) {
  const iconSize = SIZES[size].icon;
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${buttonClass({ variant, size, iconOnly: true })}${className ? ` ${className}` : ""}`}
      {...rest}
    >
      {loading ? <Spinner size={iconSize} /> : <Icon size={iconSize} />}
    </button>
  );
}
