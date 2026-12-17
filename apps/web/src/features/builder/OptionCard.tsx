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

/** Sleek horizontal PC Builder option row: crisp contained thumbnail, model title + live spec chips, and inline price/select pills. */
export function OptionCard({ group, slotNames, specNames, warrantyVisible, onPick }: OptionCardProps) {
  const t = useTranslations("builder.options");
  const ti = useTranslations("builder.issues");
  const choices = [group.new, group.used].filter((choice): choice is Choice => choice !== null);
  const chosen = choices.some((choice) => choice.selected);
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

  const formatSpecValue = (key: string, value: string): string => {
    const trimmed = value.trim();
    if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return trimmed;
    const lower = key.toLowerCase();
    if (lower.includes("power") || lower.includes("tdp") || lower.includes("watt")) return `${trimmed} W`;
    if (lower.includes("_gb") || lower.includes("vram") || lower.includes("capacity_gb")) return `${trimmed} GB`;
    if (lower.includes("_mb") || lower.includes("cache")) return `${trimmed} MB`;
    if (lower.includes("mhz")) return `${trimmed} MHz`;
    if (lower.includes("ghz")) return `${trimmed} GHz`;
    return trimmed;
  };

  return (
    <li
      className={cx(
        "flex min-w-0 flex-col gap-3.5 rounded-2xl border bg-surface p-4 shadow-xs transition-[border-color,box-shadow,transform] duration-300 ease-standard @xl:flex-row @xl:items-center",
        chosen ? "border-primary ring-4 ring-primary/12" : "border-border/70 hover:border-primary/50 hover:shadow-sm"
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <PartPhoto storageKey={group.thumbnailStorageKey} sizes="80px" className="size-18 shrink-0 rounded-xl border border-border/60 p-1 sm:size-20" />
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <span dir="auto" className="line-clamp-2 text-body font-bold leading-snug text-text">
            <bdi>{group.modelName}</bdi>
          </span>
          {specEntries.length > 0 ? (
            <ul role="list" className="flex flex-wrap gap-1.5 pt-0.5">
              {specEntries.map(([key, value]) => (
                <li
                  key={key}
                  className="inline-flex items-center gap-1 rounded-full bg-primary-soft/60 px-2.5 py-1 text-caption ring-1 ring-link/15"
                >
                  <span className="text-text-2">{specNames[key] ?? key}:</span>
                  <span dir="auto" className="font-semibold text-link">
                    {formatSpecValue(key, value)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div role="group" aria-label={t("conditionGroup", { model: group.modelName })} className="flex shrink-0 flex-col gap-2 @xl:min-w-64">
        {choices.map((choice) => (
          <OptionChoice key={choice.code} choice={choice} reason={reason(choice)} warrantyVisible={warrantyVisible} onPick={onPick} />
        ))}
      </div>
    </li>
  );
}
