import { Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { Progress } from "@/components/ds/Progress";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { powerAdvice, powerFillPercent, type PowerState } from "./builder-summary";
import { powerTone } from "./builder-view-rules";

const TEXT: Record<PowerState, string> = { ok: "text-success", near: "text-warning", over: "text-danger", noSupply: "text-warning", unknown: "text-text-3" };

/** The build's estimated draw against the power supply: the numbers, a bar, and what to do when the supply is missing or too small. */
export function PowerMeter({ evaluation }: { evaluation: Parameters<typeof powerAdvice>[0] }) {
  const t = useTranslations("builder.power");
  const advice = powerAdvice(evaluation);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-small font-medium text-text-2">
          <Zap className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          {t("label")}
        </span>
        <span className={cx("whitespace-nowrap text-small", TEXT[advice.state])}>
          {advice.estimate === null ? (
            "—"
          ) : (
            <>
              <bdi className="font-price tabular-nums">{advice.estimate}</bdi>
              {advice.capacity === null ? null : (
                <>
                  {" / "}
                  <bdi className="font-price tabular-nums">{advice.capacity}</bdi>
                </>
              )}{" "}
              {t("unit")}
            </>
          )}
        </span>
      </div>
      <Progress value={powerFillPercent(advice)} label={t("meter")} tone={powerTone(advice.state)} />
      <p role="status" className={cx("text-small", TEXT[advice.state])}>
        {t(advice.state, { watts: advice.recommended ?? 0 })}
      </p>
    </div>
  );
}
