import { useLocale, useTranslations } from "next-intl";
import { cx } from "@/components/ds/variants";
import { formatBuilderSpecValue, resolveBuilderSpecLabel } from "./build-visual-map-rules";
import { describeIssue } from "./issue-text";
import { OptionChoice } from "./OptionChoice";
import { PartPhoto } from "./PartPhoto";
import type { Choice, OptionGroup } from "./option-groups";

import type { Suggestion } from "./suggestion-rules";

interface OptionCardProps {
  suggestion: Suggestion | null;
  group: OptionGroup;
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
  warrantyVisible: boolean;
  currentPrice?: number;
  onPick: (code: string, available?: number) => void;
}

/** Sleek horizontal PC Builder option row: crisp contained thumbnail, model title + live spec chips, and inline price/select pills. */
export function OptionCard({ suggestion, group, slotNames, specNames, warrantyVisible, currentPrice, onPick }: OptionCardProps) {
  const t = useTranslations("builder.options");
  const ti = useTranslations("builder.issues");
  const locale = useLocale();
  const choices = [group.new, group.used].filter((choice): choice is Choice => choice !== null);
  const chosen = choices.some((choice) => choice.selected && !choice.block);
  const specEntries = Object.entries(group.specs)
    .filter(([, value]) => Boolean(value?.trim()))
    .slice(0, 4);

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
    <li
      className={cx(
        "flex min-w-0 flex-col gap-3.5 rounded-2xl border bg-surface p-3.5 shadow-xs transition-[border-color,box-shadow,transform] duration-300 ease-standard motion-reduce:transition-none sm:p-4 @xl:flex-row @xl:items-center",
        chosen ? "border-primary ring-4 ring-primary/12" : "border-border/70 hover:border-primary/50 hover:shadow-sm"
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-4">
        <PartPhoto storageKey={group.thumbnailStorageKey} sizes="80px" className="size-16 shrink-0 rounded-xl border border-border/60 p-1 sm:size-20" />
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <span dir="auto" className="line-clamp-2 text-body font-bold leading-snug text-text">
            <bdi>{group.modelName}</bdi>
          </span>
          {specEntries.length > 0 ? (
            <ul role="list" className="flex flex-wrap gap-1.5">
              {specEntries.map(([key, value]) => (
                <li
                  key={key}
                  className="inline-flex items-center gap-1 rounded-full bg-primary-soft/60 px-2.5 py-0.5 text-caption ring-1 ring-link/15"
                >
                  <span className="text-text-2">{resolveBuilderSpecLabel(key, specNames, locale)}:</span>
                  <span dir="auto" className="font-semibold text-link">
                    {formatBuilderSpecValue(key, value)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div role="group" aria-label={t("conditionGroup", { model: group.modelName })} className="flex shrink-0 flex-col gap-2 @xl:min-w-64">
        {choices.map((choice) => (
          <OptionChoice suggestion={suggestion} key={choice.code} choice={choice} reason={reason(choice)} warrantyVisible={warrantyVisible} currentPrice={currentPrice} onPick={onPick} />
        ))}
      </div>
    </li>
  );
}
