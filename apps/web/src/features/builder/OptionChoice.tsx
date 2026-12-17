import { Check, ShieldCheck, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Price } from "@/components/ds/Price";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { ConditionTag } from "./ConditionTag";
import type { Choice } from "./option-groups";

interface OptionChoiceProps {
  choice: Choice;
  /** Why the choice cannot be picked, in words; `null` when it can. */
  reason: string | null;
  warrantyVisible: boolean;
  onPick: (code: string) => void;
}

/** One condition of a model as a sleek interactive pill row: condition badge, price, and smooth select pill indicator. */
export function OptionChoice({ choice, reason, warrantyVisible, onPick }: OptionChoiceProps) {
  const t = useTranslations("builder.options");
  const locked = choice.block !== null;
  const warns = choice.block === "incompatible";

  return (
    <button
      type="button"
      aria-pressed={choice.selected}
      disabled={locked}
      onClick={() => onPick(choice.code)}
      className={cx(
        "group/pick flex min-h-[44px] w-full flex-col justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-start transition-[border-color,background-color,box-shadow,transform] duration-200 ease-standard active:scale-[0.99] motion-reduce:transition-none",
        choice.selected && "border-primary bg-primary-soft/60 ring-2 ring-primary/20",
        !choice.selected && !locked && "border-border bg-surface-2/60 hover:border-primary hover:bg-surface hover:shadow-xs",
        locked && "cursor-not-allowed border-border/60 bg-surface-2/40 opacity-75"
      )}
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <ConditionTag condition={choice.condition} />
          {warrantyVisible && choice.warrantyLabel ? (
            <Badge tone="neutral" icon={ShieldCheck}>
              {choice.warrantyLabel}
            </Badge>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-2.5">
          <Price amount={choice.price} size="md" soldOut={locked} />
          {!locked ? (
            <span
              aria-hidden="true"
              className={cx(
                "inline-flex h-7 items-center justify-center rounded-full px-3 text-caption font-bold transition-colors duration-200 ease-standard",
                choice.selected
                  ? "bg-primary text-on-primary"
                  : "bg-secondary text-on-secondary group-hover/pick:bg-primary group-hover/pick:text-on-primary"
              )}
            >
              {choice.selected ? <Check className="size-3.5" strokeWidth={2.5} /> : "+"}
              <span className="sr-only">{t("chosen")}</span>
            </span>
          ) : null}
        </span>
      </span>
      {reason ? (
        <span className={cx("flex items-start gap-1.5 text-caption", warns ? "text-warning" : "text-text-3")}>
          {warns ? <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
          {reason}
        </span>
      ) : null}
    </button>
  );
}
