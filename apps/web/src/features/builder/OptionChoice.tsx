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

/** One condition of a model as a button: the condition tag, the price, and a check when chosen. A choice that cannot be picked says why. */
export function OptionChoice({ choice, reason, warrantyVisible, onPick }: OptionChoiceProps) {
  const t = useTranslations("builder.options");
  const locked = choice.block !== null;
  // A clash is the one reason worth a warning; a part out of stock or a full slot is only noted.
  const warns = choice.block === "incompatible";

  return (
    <button
      type="button"
      aria-pressed={choice.selected}
      disabled={locked}
      onClick={() => onPick(choice.code)}
      className={cx(
        "flex w-full flex-col gap-2 rounded-sm border px-3 py-2 text-start transition-colors duration-120 ease-standard",
        choice.selected && "border-primary bg-primary-soft ring-1 ring-primary",
        !choice.selected && !locked && "border-border-strong bg-surface hover:border-primary hover:bg-surface-2",
        locked && "cursor-not-allowed border-border bg-surface-2"
      )}
    >
      <span className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <ConditionTag condition={choice.condition} />
          {warrantyVisible && choice.warrantyLabel ? (
            <Badge tone="neutral" icon={ShieldCheck}>
              {choice.warrantyLabel}
            </Badge>
          ) : null}
          {choice.selected ? (
            <Badge tone="brand" appearance="solid" icon={Check}>
              <span className="sr-only">{t("chosen")}</span>
            </Badge>
          ) : null}
        </span>
        <Price amount={choice.price} size="md" soldOut={locked} />
      </span>
      {reason ? (
        <span className={cx("flex items-start gap-1.5 text-small", warns ? "text-warning" : "text-text-3")}>
          {warns ? <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
          {reason}
        </span>
      ) : null}
    </button>
  );
}
