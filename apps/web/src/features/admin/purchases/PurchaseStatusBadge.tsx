import { useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { statusKey } from "./purchase-rules";

const TONES = { Draft: "neutral", PartiallyReceived: "warning", RemainderCancelled: "neutral", Received: "success", Cancelled: "danger", other: "neutral" } as const satisfies Record<string, BadgeTone>;

/** Draft, PartiallyReceived, Received or Cancelled; any other word the server may send reads as a generic label. */
export function PurchaseStatusBadge({ status }: { status: string }) {
  const t = useTranslations("admin.purchases.statuses");
  const key = status === "RemainderCancelled" ? status : statusKey(status);
  return <Badge tone={TONES[key]}>{t(key)}</Badge>;
}
