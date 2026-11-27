import { useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import type { Condition } from "@/lib/condition";

/** "New" or "Used": the only two things a customer is told about a part's condition. */
export function ConditionTag({ condition }: { condition: Condition }) {
  const t = useTranslations("ds");
  return <Badge tone={condition === "New" ? "brand" : "neutral"}>{condition === "New" ? t("new") : t("used")}</Badge>;
}
