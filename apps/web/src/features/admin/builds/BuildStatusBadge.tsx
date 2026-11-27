import { useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { statusKey } from "./build-rules";

const TONES = { Draft: "neutral", Published: "success", Sold: "brand", Disassembled: "neutral", other: "neutral" } as const satisfies Record<string, BadgeTone>;

/** Draft, Published, Sold or Disassembled; any other word the server may send reads as a generic label. */
export function BuildStatusBadge({ status }: { status: string }) {
  const t = useTranslations("admin.builds.statuses");
  const key = statusKey(status);
  return <Badge tone={TONES[key]}>{t(key)}</Badge>;
}
