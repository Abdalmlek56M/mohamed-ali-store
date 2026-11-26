import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

export type BadgeTone = "neutral" | "brand" | "success" | "warning" | "danger" | "sale";
export type BadgeStyle = "soft" | "solid";

const STYLES: Record<BadgeStyle, Record<BadgeTone, string>> = {
  soft: {
    neutral: "bg-surface-3 text-text-2",
    brand: "bg-primary-soft text-link",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
    sale: "bg-sale-soft text-sale"
  },
  solid: {
    neutral: "bg-secondary text-on-secondary",
    brand: "bg-primary text-on-primary",
    success: "bg-success text-on-status",
    warning: "bg-warning text-on-status",
    danger: "bg-danger text-on-status",
    sale: "bg-sale text-on-status"
  }
};

interface BadgeProps {
  tone?: BadgeTone;
  appearance?: BadgeStyle;
  icon?: LucideIcon;
  className?: string;
  children: ReactNode;
}

/** Condition, discount, stock and order-status labels. */
export function Badge({ tone = "neutral", appearance = "soft", icon: Icon, className, children }: BadgeProps) {
  return (
    <span className={cx("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-xs px-1.5 text-caption font-semibold", STYLES[appearance][tone], className)}>
      {Icon ? <Icon className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
