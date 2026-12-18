import { ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { describeIssue } from "./issue-text";

interface IssueListProps {
  issues: Schemas["BuilderIssue"][];
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
  /** Optional callback to jump straight to the conflicting slot to pick a compatible alternative. */
  onSelectSlot?: (slot: string) => void;
}

/** Compatibility problems in plain words: a conflict in red (the build cannot be ordered), a notice in amber, with a one-tap fix button. */
export function IssueList({ issues, slotNames, specNames, onSelectSlot }: IssueListProps) {
  const t = useTranslations("builder.issues");
  if (issues.length === 0) return null;

  return (
    <ul className="flex flex-col gap-2">
      {issues.map((issue, index) => {
        const text = describeIssue(issue, slotNames, specNames);
        const targetSlot = issue.slot;
        const targetLabel = slotNames[targetSlot] ?? targetSlot;
        return (
          <li key={`${issue.code}-${issue.slot}-${issue.otherSlot}-${issue.specKey}-${index}`}>
            <Alert
              tone={text.conflict ? "danger" : "warning"}
              title={t(text.conflict ? "conflict" : "warning")}
              action={
                onSelectSlot && targetSlot ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    iconEnd={ArrowUpRight}
                    onClick={() => onSelectSlot(targetSlot)}
                  >
                    {t("fixSlot", { slot: targetLabel })}
                  </Button>
                ) : undefined
              }
            >
              {t(text.key, text.values)}
            </Alert>
          </li>
        );
      })}
    </ul>
  );
}
