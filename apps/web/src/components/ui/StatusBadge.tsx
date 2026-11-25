import type { ComponentType, ReactNode } from "react";
import { Badge } from "./Badge";
import type { StatusTone } from "./status-badge-rules";

interface StatusBadgeProps {
  tone: StatusTone;
  icon?: ComponentType<{ size?: number }>;
  children: ReactNode;
}

/** Unified status pill built on `Badge` (order, warranty, request, payment and void invoice states). */
export function StatusBadge({ tone, icon, children }: StatusBadgeProps) {
  return (
    <Badge tone={tone} icon={icon}>
      {children}
    </Badge>
  );
}
