import { Check, ShieldCheck, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { AnimatedPrice } from "@/components/ds/AnimatedPrice";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Divider } from "@/components/ds/Divider";
import { ICON_STROKE } from "@/components/ds/variants";
import { conditionCounts, type Evaluation } from "./builder-summary";
import { compatibilityStatus, pieceCount, type CompatibilityStatus } from "./builder-view-rules";
import { IssueList } from "./IssueList";
import { withoutPowerIssues } from "./issue-text";
import { PowerMeter } from "./PowerMeter";

const STATUS_TONE: Record<CompatibilityStatus, BadgeTone> = { none: "neutral", ok: "success", warning: "warning", conflict: "danger" };

interface BuildFactsProps {
  evaluation: Evaluation;
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
  onSelectSlot?: (slot: string) => void;
}

/**
 * The build's facts in the order a buyer checks them: the total, whether the parts fit (with each problem in words), the power draw against
 * the power supply, and how many parts are new and used. The same block in the builder and on a shared build.
 */
export function BuildFacts({ evaluation, slotNames, specNames, onSelectSlot }: BuildFactsProps) {
  const t = useTranslations("builder.summary");
  const td = useTranslations("ds");
  const status = compatibilityStatus(evaluation);
  const counts = conditionCounts(evaluation.parts);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <span className="text-small text-text-2">{t("total")}</span>
        <AnimatedPrice amount={evaluation.total} size="xl" />
        <span className="text-small text-text-3">
          {t("parts")} <bdi className="font-price tabular-nums">{pieceCount(evaluation.parts)}</bdi>
        </span>
      </div>
      <Divider />
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-small font-medium text-text-2">
            <ShieldCheck className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {t("compatibility")}
          </span>
          <Badge tone={STATUS_TONE[status]} icon={status === "ok" ? Check : status === "none" ? undefined : TriangleAlert}>
            {t(`status.${status}`)}
          </Badge>
        </div>
        <IssueList issues={withoutPowerIssues(evaluation.issues)} slotNames={slotNames} specNames={specNames} onSelectSlot={onSelectSlot} />
      </div>
      <Divider />
      <PowerMeter evaluation={evaluation} onSelectPsu={onSelectSlot ? () => onSelectSlot("PSU") : undefined} />
      <Divider />
      <div className="flex items-center justify-between gap-3">
        <span className="text-small font-medium text-text-2">{t("conditions")}</span>
        <span className="flex items-center gap-1.5">
          <Badge tone="brand">
            <bdi className="font-price tabular-nums">{counts.New}</bdi> {td("new")}
          </Badge>
          <Badge tone="neutral">
            <bdi className="font-price tabular-nums">{counts.Used}</bdi> {td("used")}
          </Badge>
        </span>
      </div>
    </div>
  );
}
