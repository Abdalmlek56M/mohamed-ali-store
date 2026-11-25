import type { ButtonHTMLAttributes, ComponentType, ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/**
 * Storefront button primitive (`brief.md §2 & §6`):
 * - `primary`: brand blue (#1B8FFF) with dark ink text (#03080F — 6.16:1 AA contrast).
 * - `accent`: alias of `primary` kept for Phases 1–4 backward compatibility.
 * - `secondary`: crisp outlined panel surface (`border-line-strong`, outlines over shadows).
 * - `ghost`: quiet toolbar / row action.
 * - `danger`: destructive action.
 * - `whatsapp`: direct WhatsApp action.
 */
export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "whatsapp";
export type ButtonSize = "sm" | "md" | "lg";
export type ButtonIcon = ComponentType<{ size?: number }>;

const BASE =
  "press inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-sm font-bold select-none max-sm:min-h-11 " +
  "[transition:background-color_150ms_ease,border-color_150ms_ease,color_150ms_ease,transform_150ms_var(--ease-out)] " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue " +
  "disabled:cursor-not-allowed aria-disabled:pointer-events-none";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "btn-off border border-blue bg-blue text-on-blue hover:border-blue-hover hover:bg-blue-hover",
  accent: "btn-off border border-blue bg-blue text-on-blue hover:border-blue-hover hover:bg-blue-hover",
  secondary: "btn-off border border-line-strong bg-panel text-fg hover:border-blue hover:bg-panel-raised",
  ghost: "btn-off-quiet text-muted hover:bg-panel-raised hover:text-fg",
  danger: "btn-off border border-danger bg-danger text-on-danger hover:border-danger-hover hover:bg-danger-hover",
  whatsapp: "btn-off border border-whatsapp bg-whatsapp text-white hover:brightness-105"
};

const SIZES: Record<ButtonSize, { label: string; square: string; icon: number }> = {
  sm: { label: "h-9 px-3 text-[13px]", square: "size-9 max-sm:size-11", icon: 16 },
  md: { label: "h-11 px-4 text-sm", square: "size-11", icon: 18 },
  lg: { label: "h-12 px-5 text-[15px]", square: "size-12", icon: 20 }
};

/** Shared button classes for controls rendered as `<label>`, `<summary>`, or custom links. */
export function buttonClass({
  variant = "primary",
  size = "md",
  iconOnly = false
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
} = {}): string {
  return `${BASE} ${VARIANTS[variant]} ${iconOnly ? SIZES[size].square : SIZES[size].label}`;
}

export const buttonIconSize = (size: ButtonSize = "md") => SIZES[size].icon;

function BusyMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 animate-spin motion-reduce:animate-none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

type NativeButton = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">;

export interface ButtonProps extends NativeButton {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ButtonIcon;
  loading?: boolean;
  iconOnly?: boolean;
  label?: string;
  children?: ReactNode;
}

/** Action button; defaults to `type="button"`. */
export function Button({
  variant = "primary",
  size = "md",
  icon: Icon,
  loading = false,
  iconOnly = false,
  label,
  disabled,
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const iconSize = SIZES[size].icon;
  return (
    <button
      type={type}
      aria-label={iconOnly ? label : undefined}
      data-tip={iconOnly ? label : undefined}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${iconOnly ? "tip " : ""}${buttonClass({ variant, size, iconOnly })}${className ? ` ${className}` : ""}`}
      {...rest}
    >
      {loading ? <BusyMark size={iconSize} /> : Icon ? <Icon size={iconSize} /> : null}
      {iconOnly ? null : children}
    </button>
  );
}

export interface IconButtonProps extends NativeButton {
  icon: ButtonIcon;
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

/** Icon-only button with mandatory accessible `label` and desktop hover tooltip. */
export function IconButton({
  icon: Icon,
  label,
  variant = "ghost",
  size = "md",
  loading = false,
  disabled,
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  const iconSize = SIZES[size].icon;
  return (
    <button
      type={type}
      aria-label={label}
      data-tip={label}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`tip ${buttonClass({ variant, size, iconOnly: true })}${className ? ` ${className}` : ""}`}
      {...rest}
    >
      {loading ? <BusyMark size={iconSize} /> : <Icon size={iconSize} />}
    </button>
  );
}

export interface ButtonLinkProps {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ButtonIcon;
  iconOnly?: boolean;
  label?: string;
  external?: boolean;
  download?: boolean;
  prefetch?: boolean;
  className?: string;
  onClick?: () => void;
  children?: ReactNode;
}

/** Navigation link styled as a button. */
export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  icon: Icon,
  iconOnly = false,
  label,
  external = false,
  download = false,
  prefetch,
  className,
  onClick,
  children
}: ButtonLinkProps) {
  const iconSize = SIZES[size].icon;
  const classes = `${iconOnly ? "tip " : ""}${buttonClass({ variant, size, iconOnly })}${className ? ` ${className}` : ""}`;
  const body = (
    <>
      {Icon ? <Icon size={iconSize} /> : null}
      {iconOnly ? null : children}
    </>
  );
  if (external || download) {
    return (
      <a
        href={href}
        aria-label={iconOnly ? label : undefined}
        data-tip={iconOnly ? label : undefined}
        {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
        {...(download ? { download: true } : {})}
        onClick={onClick}
        className={classes}
      >
        {body}
      </a>
    );
  }
  return (
    <Link
      href={href}
      prefetch={prefetch}
      aria-label={iconOnly ? label : undefined}
      data-tip={iconOnly ? label : undefined}
      onClick={onClick}
      className={classes}
    >
      {body}
    </Link>
  );
}
