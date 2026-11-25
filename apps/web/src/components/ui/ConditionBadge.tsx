import { useTranslations } from "next-intl";
import { Badge } from "./Badge";

/** "جديد" (brand blue) or "مستعمل" (neutral panel): the ONLY two condition labels customers ever see (`01-business.md §2`). */
export function ConditionBadge({ condition }: { condition: "New" | "Used" }) {
  const t = useTranslations("common.condition");
  return <Badge tone={condition === "New" ? "primary" : "neutral"}>{t(condition)}</Badge>;
}
