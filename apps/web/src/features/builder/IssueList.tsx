import { useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { describeIssue } from "./issue-text";

interface IssueListProps {
  issues: Schemas["BuilderIssue"][];
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
}

/** Compatibility problems in plain words: a conflict in red (the build cannot be ordered), a notice in amber. */
export function IssueList({ issues, slotNames, specNames }: IssueListProps) {
  const t = useTranslations("builder.issues");
  if (issues.length === 0) return null;

  return (
    <ul className="flex flex-col gap-2">
      {issues.map((issue, index) => {
        const text = describeIssue(issue, slotNames, specNames);
        return (
          <li key={`${issue.code}-${issue.slot}-${issue.otherSlot}-${issue.specKey}-${index}`}>
            <Alert tone={text.conflict ? "danger" : "warning"} title={t(text.conflict ? "conflict" : "warning")}>
              {t(text.key, text.values)}
            </Alert>
          </li>
        );
      })}
    </ul>
  );
}
