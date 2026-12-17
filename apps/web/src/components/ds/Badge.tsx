import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

export type BadgeTone = "neutral" | "brand" | "used" | "success" | "warning" | "danger" | "sale";
export type BadgeStyle = "soft" | "solid";

const STYLES: Record<BadgeStyle, Record<BadgeTone, string>> = {
  soft: {
    neutral: "bg-surface-3 text-text-2",
    brand: "bg-primary-soft/90 text-link ring-1 ring-link/15",
    used: "bg-warning-soft/95 text-warning ring-1 ring-warning/25",
    success: "bg-success-soft text-success ring-1 ring-success/20",
    warning: "bg-warning-soft text-warning ring-1 ring-warning/25",
    danger: "bg-danger-soft text-danger ring-1 ring-danger/20",
    sale: "bg-sale-soft text-sale ring-1 ring-sale/20"
  },
  solid: {
    neutral: "bg-secondary text-on-secondary",
    brand: "bg-primary text-on-primary",
    used: "bg-warning text-on-status",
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
    <span className={cx("inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11px] font-bold tracking-tight backdrop-blur-xs", STYLES[appearance][tone], className)}>
      {Icon ? <Icon className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
