"use client";

import type { ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { Alert } from "@/components/ds/Alert";
import { Progress } from "@/components/ds/Progress";
import { BuildFacts } from "./BuildFacts";
import { SummaryActions } from "./SummaryActions";
import type { Evaluation } from "./builder-summary";

type ActionProps = Omit<ComponentProps<typeof SummaryActions>, "evaluation" | "checking" | "slotNames">;

interface BuildSummaryProps extends ActionProps {
  evaluation: Evaluation;
  checking: boolean;
  checkFailed: boolean;
  onRetry: () => void;
  slotCount: number;
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
  /** Jumps straight to a slot when the customer clicks a compatibility fix or PSU suggestion. */
  onSelectSlot?: (slot: string) => void;
  /** Shows the "Build Summary" heading; a drawer already carries it as its title. */
  heading?: boolean;
}

/** "Build Summary": how many slots are filled, the build's facts and total, then the actions. On a desktop it is the sticky side column; on a phone it opens in a drawer. */
export function BuildSummary({ evaluation, checking, checkFailed, onRetry, slotCount, slotNames, specNames, onSelectSlot, heading = true, ...actions }: BuildSummaryProps) {
  const t = useTranslations("builder.summary");
  const filled = new Set(evaluation.parts.map((part) => part.slot)).size;

  if (checkFailed) {
    return (
      <Alert tone="danger" action={<Button onClick={onRetry} variant="outline">{t("retryCheck")}</Button>}>
        {t("checkFailed")}
      </Alert>
    );
  }
  if (checking && evaluation.parts.length === 0) return <p role="status" className="text-small text-text-2">{t("checking")}</p>;

  return (
    <div aria-busy={checking} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {heading ? <h2 className="font-display text-h3 text-text">{t("title")}</h2> : null}
        <Progress value={slotCount === 0 ? 0 : (filled / slotCount) * 100} label={t("filledLabel")} />
        <span className="text-small text-text-3">
          <bdi className="font-price tabular-nums">{filled}</bdi> / <bdi className="font-price tabular-nums">{slotCount}</bdi> {t("filled")}
        </span>
      </div>
      {checking ? <p role="status" className="text-small text-text-2">{t("checking")}</p> : (
        <BuildFacts evaluation={evaluation} slotNames={slotNames} specNames={specNames} onSelectSlot={onSelectSlot} />
      )}
      <SummaryActions evaluation={evaluation} checking={checking} slotNames={slotNames} {...actions} />
    </div>
  );
}
