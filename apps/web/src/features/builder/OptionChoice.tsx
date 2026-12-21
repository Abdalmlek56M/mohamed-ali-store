import { tierText } from "../product/price-options";
import { Check, Sparkles, ShieldCheck, TriangleAlert } from "lucide-react";
import { formatEgp } from "@/lib/format";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Price } from "@/components/ds/Price";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { ConditionTag } from "./ConditionTag";
import type { Choice } from "./option-groups";

import type { Suggestion } from "./suggestion-rules";

interface OptionChoiceProps {
  suggestion: Suggestion | null;
  choice: Choice;
  /** Why the choice cannot be picked, in words; `null` when it can. */
  reason: string | null;
  warrantyVisible: boolean;
  currentPrice?: number;
  onPick: (code: string, available?: number) => void;
}

/** One condition of a model as a sleek interactive pill row: condition badge, price, and smooth select pill indicator. */
export function OptionChoice({ suggestion, choice, reason, warrantyVisible, currentPrice, onPick }: OptionChoiceProps) {
  const t = useTranslations("builder.options");
  const tw = useTranslations("builder.workspace");
  const offers = useTranslations("offerDetails");
  const locale = useLocale();
  const tierLabel = tierText(choice.priceLabels, choice.tier ?? "", locale);
  const delta = currentPrice === undefined ? null : Math.round((choice.price - currentPrice) * 100) / 100;
  const locked = choice.block !== null;
  const warns = choice.block === "incompatible";

  return (
    <button
      type="button"
      aria-pressed={choice.selected}
      disabled={locked}
      onClick={() => onPick(choice.code, choice.available)}
      className={cx(
        "group/pick flex min-h-[44px] w-full flex-col justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-start transition-[border-color,background-color,box-shadow,transform] duration-200 ease-standard active:scale-[0.99] motion-reduce:transition-none",
        choice.selected && !locked && "border-primary bg-primary-soft/60 ring-2 ring-primary/20",
        !choice.selected && !locked && "border-border bg-surface-2/60 hover:border-primary hover:bg-surface hover:shadow-xs",
        locked && "cursor-not-allowed border-border/60 bg-surface-2/40 opacity-75"
      )}
    >
      {tierLabel && <span dir="auto" className="max-w-full break-words text-caption text-text-2">{tierLabel}</span>}
      {suggestion?.code === choice.code ? (
        <span className="flex max-w-64 flex-col gap-1 text-caption text-text-2">
          <span className="flex items-start gap-1.5 font-semibold text-link">
            <Sparkles aria-hidden="true" strokeWidth={ICON_STROKE} className="size-4 shrink-0" />
            {tw("suggested")}
          </span>
          <span>{tw("projected", { amount: formatEgp(suggestion.total, locale) })}</span>
          {suggestion.balance !== null ? <span>{tw("remaining", { amount: formatEgp(suggestion.balance, locale) })}</span> : null}
        </span>
      ) : null}
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <ConditionTag condition={choice.condition} />
          {choice.previousPrice != null ? <Badge tone="success">{offers("badge")}</Badge> : null}
          {warrantyVisible && choice.warrantyLabel ? (
            <Badge tone="neutral" icon={ShieldCheck}>
              {choice.warrantyLabel}
            </Badge>
          ) : null}
        </span>
        <span className="flex min-w-0 items-center gap-2.5">
          <Price amount={choice.price} previousAmount={choice.previousPrice} size="md" soldOut={locked} />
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
      {delta !== null && !locked && !choice.selected ? (
        <span className={cx("text-caption font-semibold", delta < 0 ? "text-success" : "text-text-2")}>
          {delta === 0 ? tw("same") : tw(delta < 0 ? "cheaper" : "higher", { amount: formatEgp(Math.abs(delta), locale) })}
        </span>
      ) : null}
      {reason ? (
        <span className={cx("flex items-start gap-1.5 text-caption", warns ? "text-warning" : "text-text-3")}>
          {warns ? <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
          {reason}
        </span>
      ) : null}
    </button>
  );
}
