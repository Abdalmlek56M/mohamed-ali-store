import { ArrowUpRight, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { Progress } from "@/components/ds/Progress";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { powerAdvice, powerFillPercent, type PowerState } from "./builder-summary";
import { powerTone } from "./builder-view-rules";

const TEXT: Record<PowerState, string> = { ok: "text-success", near: "text-warning", over: "text-danger", noSupply: "text-warning", unknown: "text-text-3" };
const BOX: Record<PowerState, string> = {
  ok: "border-success/30 bg-success-soft/40",
  near: "border-warning/40 bg-warning-soft/50",
  over: "border-danger/40 bg-danger-soft/60",
  noSupply: "border-warning/35 bg-warning-soft/40",
  unknown: "border-border bg-surface-2"
};

/** The build's estimated draw against the power supply: the numbers, a bar, load percentage, and one-tap PSU selector when missing or undersized. */
export function PowerMeter({
  evaluation,
  onSelectPsu
}: {
  evaluation: Parameters<typeof powerAdvice>[0];
  onSelectPsu?: () => void;
}) {
  const t = useTranslations("builder.power");
  const advice = powerAdvice(evaluation);
  const loadPercent = advice.estimate !== null && advice.capacity !== null && advice.capacity > 0 ? Math.round((advice.estimate / advice.capacity) * 100) : null;
  const needsPsuAction = onSelectPsu && (advice.state === "noSupply" || advice.state === "near" || advice.state === "over");

  return (
    <div className={cx("flex flex-col gap-2.5 rounded-md border p-4 shadow-xs transition-colors duration-300 ease-standard", BOX[advice.state])}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-small font-semibold text-text">
          <Zap className={cx("size-4 shrink-0", TEXT[advice.state])} strokeWidth={ICON_STROKE} aria-hidden="true" />
          {t("label")}
        </span>
        <span className={cx("flex items-center gap-2 whitespace-nowrap text-small font-semibold", TEXT[advice.state])}>
          {advice.estimate === null ? (
            "—"
          ) : (
            <>
              <span>
                <bdi className="font-price tabular-nums">{advice.estimate}</bdi>
                {advice.capacity === null ? null : (
                  <>
                    {" / "}
                    <bdi className="font-price tabular-nums">{advice.capacity}</bdi>
                  </>
                )}{" "}
                {t("unit")}
              </span>
              {loadPercent !== null ? (
                <span dir="ltr" className="rounded-xs bg-surface px-1.5 py-0.5 font-price text-caption tabular-nums">
                  {loadPercent}%
                </span>
              ) : null}
            </>
          )}
        </span>
      </div>
      <Progress value={powerFillPercent(advice)} label={t("meter")} tone={powerTone(advice.state)} />
      <p role="status" className={cx("text-caption font-medium", TEXT[advice.state])}>
        {t(advice.state, { watts: advice.recommended ?? 0 })}
      </p>
      {needsPsuAction ? (
        <Button type="button" variant="outline" size="sm" iconEnd={ArrowUpRight} onClick={onSelectPsu} className="self-start">
          {t("choosePsu", { watts: advice.recommended ?? 0 })}
        </Button>
      ) : null}
    </div>
  );
}
