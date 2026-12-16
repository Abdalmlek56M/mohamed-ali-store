import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ActionElement, type ActionElementProps } from "./ActionElement";
import { Spinner } from "./Spinner";
import { cx, ICON_STROKE, type Size } from "./variants";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "link" | "whatsapp";

const BASE =
  "relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-sm font-semibold transition-[transform,background-color,border-color,box-shadow,color] duration-150 ease-standard active:scale-[0.98]";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary shadow-xs hover:-translate-y-0.5 hover:bg-primary-hover hover:shadow-md active:translate-y-0 active:bg-primary-hover",
  secondary: "bg-secondary text-on-secondary shadow-xs hover:-translate-y-0.5 hover:bg-secondary-hover hover:shadow-md active:translate-y-0 active:bg-secondary-hover",
  outline: "border border-border-strong bg-surface text-text shadow-xs hover:border-primary/60 hover:bg-primary-soft/50 hover:text-link active:bg-primary-soft",
  ghost: "text-text hover:bg-surface-3 active:bg-surface-3",
  danger: "bg-danger text-on-status shadow-xs hover:-translate-y-0.5 hover:bg-danger/90 hover:shadow-md active:translate-y-0 active:bg-danger/80",
  link: "text-link hover:underline",
  whatsapp: "bg-whatsapp text-on-primary shadow-xs hover:-translate-y-0.5 hover:bg-whatsapp/90 hover:shadow-md active:translate-y-0 active:bg-whatsapp/80"
};

const DISABLED: Record<ButtonVariant, string> = {
  primary: "cursor-not-allowed bg-surface-3 text-text-3",
  secondary: "cursor-not-allowed bg-surface-3 text-text-3",
  outline: "cursor-not-allowed border border-border bg-surface-2 text-text-3",
  ghost: "cursor-not-allowed text-text-3",
  danger: "cursor-not-allowed bg-surface-3 text-text-3",
  link: "cursor-not-allowed text-text-3",
  whatsapp: "cursor-not-allowed bg-surface-3 text-text-3"
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-body",
  md: "h-10 px-4 text-body",
  lg: "h-12 px-6 text-body-lg"
};

const SQUARE: Record<Size, string> = { sm: "size-8", md: "size-10", lg: "size-12" };

const ICON: Record<Size, string> = { sm: "size-4", md: "size-5", lg: "size-5" };

/** Class string shared by Button and IconButton (`square` for icon-only buttons). */
export function buttonClass(variant: ButtonVariant, size: Size, disabled: boolean, extra?: string, square = false): string {
  return cx(
    BASE,
    square ? SQUARE[size] : variant === "link" ? "h-auto" : SIZES[size],
    disabled ? DISABLED[variant] : VARIANTS[variant],
    disabled && "pointer-events-none",
    extra
  );
}

export interface ButtonProps extends Omit<ActionElementProps, "busy"> {
  variant?: ButtonVariant;
  size?: Size;
  iconStart?: LucideIcon;
  iconEnd?: LucideIcon;
  /** Flips the end icon in right-to-left layouts (arrows, chevrons). */
  flipIconEnd?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  iconStart: IconStart,
  iconEnd: IconEnd,
  flipIconEnd = false,
  loading = false,
  fullWidth = false,
  disabled = false,
  className,
  children,
  ...rest
}: ButtonProps) {
  const icon = ICON[size];
  return (
    <ActionElement
      {...rest}
      disabled={disabled}
      busy={loading}
      className={buttonClass(variant, size, disabled, cx(fullWidth && "w-full", className))}
    >
      <span className={cx("inline-flex items-center justify-center gap-2", loading && "invisible")}>
        {IconStart ? <IconStart className={icon} strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
        {children}
        {IconEnd ? <IconEnd className={cx(icon, flipIconEnd && "rtl:rotate-180")} strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
      </span>
      {loading ? <Spinner decorative size={size === "sm" ? "sm" : "md"} className="absolute" /> : null}
    </ActionElement>
  );
}
