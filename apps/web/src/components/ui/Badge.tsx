import type { ComponentType, ReactNode } from "react";

export type BadgeTone = "neutral" | "primary" | "deal" | "success" | "warning" | "danger" | "info";

const TONES: Record<BadgeTone, string> = {
  neutral: "rounded-sm border border-line-strong bg-panel-raised text-fg",
  primary: "rounded-sm border border-blue/50 bg-blue-soft text-blue-text",
  deal: "diagonal-badge bg-cyan text-on-cyan font-extrabold",
  success: "rounded-sm border border-success/40 bg-success-soft text-success",
  warning: "rounded-sm border border-warning/40 bg-warning-soft text-warning",
  danger: "rounded-sm border border-danger/40 bg-danger-soft text-danger-text",
  info: "rounded-sm border border-blue/40 bg-blue-soft text-blue-text"
};

export interface BadgeProps {
  tone?: BadgeTone;
  icon?: ComponentType<{ size?: number }>;
  className?: string;
  children: ReactNode;
}

/**
 * Storefront badge (`brief.md §2 & §6`):
 * - `deal` carries the signature 45° diagonal cut in `--cyan` (`#86DCFF`).
 * - Status & condition badges use outlined `10px` pills (`rounded-sm`).
 */
export function Badge({ tone = "neutral", icon: Icon, className = "", children }: BadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 text-xs font-bold leading-none ${TONES[tone]}${className ? ` ${className}` : ""}`}>
      {Icon ? <Icon size={13} /> : null}
      {children}
    </span>
  );
}
