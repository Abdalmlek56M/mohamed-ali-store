import { useTranslations } from "next-intl";
import { Badge } from "./Badge";

/** Condition tag ("New" / "Used") backed by the design-system Badge. */
export function ConditionBadge({ condition }: { condition: "New" | "Used" }) {
  const t = useTranslations("common.condition");
  return <Badge tone={condition === "New" ? "brand" : "used"}>{t(condition)}</Badge>;
}
