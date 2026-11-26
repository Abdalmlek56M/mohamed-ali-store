import type { ButtonHTMLAttributes, ComponentType, ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/**
 * Storefront Counter button primitive (`brief.md §4.1`):
 * - Rectangular, 6 px radius (`rounded-sm`), 44 px high (`h-11`).
 * - `primary` (and alias `accent`): solid `--blue`, dark `--on-blue` text, icon AFTER the label.
 * - `secondary`: 2 px outline (`border-2`, echoing the monitor frame of the brand mark).
 * - `tertiary` (and alias `ghost`): plain text with an underline on hover, no background box.
 * - `danger`: 2 px danger frame + solid fill.
 * - `whatsapp`: direct WhatsApp action.
 * - `IconButton` / `iconOnly`: 40 px squares (`size-10`).
 */
export type ButtonVariant = "primary" | "accent" | "secondary" | "tertiary" | "ghost" | "danger" | "whatsapp";
export type ButtonSize = "sm" | "md" | "lg";
export type ButtonIcon = ComponentType<{ size?: number }>;

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-sm font-extrabold select-none " +
  "[transition:background-color_140ms_ease,border-color_140ms_ease,color_140ms_ease] " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue " +
  "disabled:cursor-not-allowed aria-disabled:pointer-events-none";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "btn-off border-2 border-blue bg-blue text-on-blue hover:border-blue-hover hover:bg-blue-hover",
  accent: "btn-off border-2 border-blue bg-blue text-on-blue hover:border-blue-hover hover:bg-blue-hover",
  secondary: "btn-off border-2 border-line-strong bg-panel text-fg hover:border-blue hover:bg-panel-raised",
  tertiary: "btn-off-quiet bg-transparent px-1.5 text-fg decoration-2 underline-offset-4 hover:text-blue-text hover:underline",
  ghost: "btn-off-quiet bg-transparent px-2 text-muted decoration-2 underline-offset-4 hover:text-fg hover:underline",
  danger: "btn-off border-2 border-danger bg-danger text-on-danger hover:border-danger-hover hover:bg-danger-hover",
  whatsapp: "btn-off border-2 border-whatsapp bg-whatsapp text-white hover:brightness-105"
};

const SIZES: Record<ButtonSize, { label: string; square: string; icon: number }> = {
  sm: { label: "h-9 max-sm:min-h-10 px-3 text-[13px]", square: "size-9 max-sm:size-10", icon: 16 },
  md: { label: "h-11 px-4 text-sm", square: "size-10", icon: 18 },
  lg: { label: "h-11 px-5 text-[15px]", square: "size-10", icon: 19 }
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
  const sizing = iconOnly
    ? `${SIZES[size].square} !px-0 hover:no-underline`
    : variant === "tertiary" || variant === "ghost"
      ? size === "sm"
        ? "h-9 max-sm:min-h-10 text-[13px]"
        : "h-11 text-sm"
      : SIZES[size].label;
  return `${BASE} ${VARIANTS[variant]} ${sizing}`;
}

export const buttonIconSize = (size: ButtonSize = "md") => SIZES[size].icon;

function BusyMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 animate-spin motion-reduce:animate-none">
      <circle cx={size / 2 < 9 ? 12 : 12} cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function renderButtonContent({
  icon: Icon,
  iconSize,
  loading,
  iconOnly,
  children
}: {
  icon?: ButtonIcon;
  iconSize: number;
  loading: boolean;
  iconOnly: boolean;
  children?: ReactNode;
}) {
  const glyph = loading ? <BusyMark size={iconSize} /> : Icon ? <Icon size={iconSize} /> : null;
  if (iconOnly) return glyph;
  return (
    <>
      {children}
      {glyph}
    </>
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

/** Action button (`brief.md §4.1`): rectangular 6 px radius, 44 px height, icon AFTER the label. */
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
      {renderButtonContent({ icon: Icon, iconSize, loading, iconOnly, children })}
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

/** 40 px square icon button (`brief.md §4.1`) with mandatory accessible `label` and desktop hover tooltip. */
export function IconButton({
  icon: Icon,
  label,
  variant = "secondary",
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

/** Link styled identically to `Button` (icon after label). */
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
  const classes = `${iconOnly ? "tip " : ""}${buttonClass({ variant, size, iconOnly })} no-underline${className ? ` ${className}` : ""}`;
  const body = renderButtonContent({ icon: Icon, iconSize, loading: false, iconOnly, children });

  if (external || download) {
    return (
      <a
        href={href}
        aria-label={iconOnly ? label : undefined}
        data-tip={iconOnly ? label : undefined}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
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
