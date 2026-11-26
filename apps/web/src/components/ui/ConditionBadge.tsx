import { useTranslations } from "next-intl";

/**
 * Condition tag (`brief.md §4.1` & `01-business.md §2`):
 * - `"جديد"` (`New`): `--cyan` fill, dark text, one 45° diagonal cut corner, no icon.
 * - `"مستعمل"` (`Used`): outline only with one 45° diagonal cut corner, no icon.
 */
export function ConditionBadge({ condition }: { condition: "New" | "Used" }) {
  const t = useTranslations("common.condition");
  if (condition === "New") {
    return <span className="tag-cut-cyan">{t("New")}</span>;
  }
  return (
    <span className="tag-cut-frame">
      <span className="tag-cut-body">{t("Used")}</span>
    </span>
  );
}
