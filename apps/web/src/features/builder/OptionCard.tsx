import { useTranslations } from "next-intl";
import { cx } from "@/components/ds/variants";
import { describeIssue } from "./issue-text";
import { OptionChoice } from "./OptionChoice";
import { PartPhoto } from "./PartPhoto";
import type { Choice, OptionGroup } from "./option-groups";

interface OptionCardProps {
  group: OptionGroup;
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
  warrantyVisible: boolean;
  onPick: (code: string) => void;
}

/** One model: its photo and name, then one button per condition the store has (new, used). Sits in a `@container` grid: a row in a narrow container, a column in a wide one. */
export function OptionCard({ group, slotNames, specNames, warrantyVisible, onPick }: OptionCardProps) {
  const t = useTranslations("builder.options");
  const ti = useTranslations("builder.issues");
  const choices = [group.new, group.used].filter((choice): choice is Choice => choice !== null);
  const chosen = choices.some((choice) => choice.selected);

  function reason(choice: Choice): string | null {
    if (choice.block === "unavailable") return t("unavailable");
    if (choice.block === "full") return t("full");
    if (choice.block !== "incompatible") return null;
    const conflict = choice.issues.find((issue) => issue.level === "Conflict");
    if (!conflict) return t("incompatible");
    const text = describeIssue(conflict, slotNames, specNames);
    return ti(text.key, text.values);
  }

  return (
    <li className={cx("flex min-w-0 flex-row overflow-hidden rounded-md border bg-surface @2xl:flex-col", chosen ? "border-primary ring-1 ring-primary" : "border-border")}>
      <PartPhoto storageKey={group.thumbnailStorageKey} sizes="(min-width: 1280px) 280px, 128px" className="w-28 self-stretch @2xl:h-36 @2xl:w-full @2xl:self-auto" />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-3">
        <span dir="auto" className="line-clamp-2 text-body font-medium text-text @2xl:min-h-11">
          <bdi>{group.modelName}</bdi>
        </span>
        <div role="group" aria-label={t("conditionGroup", { model: group.modelName })} className="mt-auto flex flex-col gap-2">
          {choices.map((choice) => (
            <OptionChoice key={choice.code} choice={choice} reason={reason(choice)} warrantyVisible={warrantyVisible} onPick={onPick} />
          ))}
        </div>
      </div>
    </li>
  );
}
