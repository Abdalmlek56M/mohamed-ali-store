import { getTranslations } from "next-intl/server";
import type { Schemas } from "@mas/api-client";
import { Button } from "@/components/ds/Button";
import { parseUsage } from "@/lib/usage";

const STARTS = ["Gaming", "Editing"] as const;

/** "Start from a ready build": opens the first published build of that usage for editing. */
export async function QuickStart({ builds }: { builds: Schemas["AssemblyPublicView"][] }) {
  const t = await getTranslations("builder.quickStart");
  const starts = STARTS.flatMap((usage) => {
    const build = builds.find((candidate) => parseUsage(candidate.usage) === usage);
    return build ? [{ usage, code: build.code }] : [];
  });
  if (starts.length === 0) return null;

  return (
    <div role="group" aria-label={t("label")} className="flex flex-wrap items-center gap-2">
      <span className="text-small text-text-2">{t("label")}</span>
      {starts.map((start) => (
        <Button key={start.usage} href={`/builder?from=${start.code}`} variant="outline" size="sm">
          {t(start.usage)}
        </Button>
      ))}
    </div>
  );
}
