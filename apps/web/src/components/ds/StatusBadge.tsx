import type { ComponentType, ReactNode } from "react";
import { Badge, type BadgeTone } from "./Badge";
import type { StatusTone } from "./status-badge-rules";

const TONE_MAP: Record<StatusTone, BadgeTone> = {
  neutral: "neutral",
  success: "success",
  warning: "warning",
  danger: "danger",
  info: "brand"
};

interface StatusBadgeProps {
  tone: StatusTone;
  /** Kept optional for call-site compatibility; the design-system Badge communicates tone cleanly. */
  icon?: ComponentType<{ size?: number }>;
  children: ReactNode;
}

/** Order, warranty, request, and payment status indicator built directly on `ds/Badge`. */
export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return <Badge tone={TONE_MAP[tone]}>{children}</Badge>;
}
