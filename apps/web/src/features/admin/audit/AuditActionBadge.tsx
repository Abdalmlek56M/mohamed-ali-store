"use client";

import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { useAuditLabels } from "./use-audit-labels";

const ACTION_TONE: Readonly<Record<string, BadgeTone>> = {
  Created: "success",
  Updated: "brand",
  Restored: "warning",
  Deleted: "danger",
  SoftDeleted: "danger"
};

/** The action as a coloured ds Badge: additions green, updates blue, restores amber, deletions red. */
export function AuditActionBadge({ action }: { action: string }) {
  const labels = useAuditLabels();
  const tone = (Object.hasOwn(ACTION_TONE, action) ? ACTION_TONE[action] : undefined) ?? "neutral";
  return <Badge tone={tone}>{labels.action(action)}</Badge>;
}
