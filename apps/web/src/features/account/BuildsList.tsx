"use client";

import { Cpu, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { unwrap } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { BuildVisibilityControl } from "@/features/builder/BuildVisibilityControl";
import { parseVisibility } from "@/features/builder/build-visibility";
import { OrderFact, OrderFacts } from "@/features/tracking/OrderSection";
import { browserApi } from "@/lib/api/browser";
import { formatDate } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { parseUsage } from "@/lib/usage";
import { fetchBuilds } from "./account-api";
import { LoadBoundary, ListEmpty } from "./LoadBoundary";
import { PageHeader } from "./PageHeader";

type SavedBuild = Awaited<ReturnType<typeof fetchBuilds>>[number];

function BuildCard({ build, onDelete }: { build: SavedBuild; onDelete: () => void }) {
  const t = useTranslations("account.builds");
  const tUsage = useTranslations("usage");
  const locale = useLocale();
  const usage = parseUsage(build.usage);

  return (
    <li className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 md:p-5">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-link">
          <Cpu className="size-5" aria-hidden="true" />
        </span>
        <h3 dir="auto" className="min-w-0 flex-1 font-display text-h4 text-text [unicode-bidi:isolate]">{build.name?.trim() || t("unnamed")}</h3>
      </div>
      <OrderFacts>
        {usage ? <OrderFact label={t("usage")}>{tUsage(usage)}</OrderFact> : null}
        <OrderFact label={t("partsLabel")}>{t("parts", { count: build.partCount })}</OrderFact>
        <OrderFact label={t("updated")}>{formatDate(build.updatedAtUtc, locale)}</OrderFact>
        {build.visibility !== "Private" ? <OrderFact label={t("views")}><span className="font-price tabular-nums">{build.views}</span></OrderFact> : null}
      </OrderFacts>
      <BuildVisibilityControl token={build.token} visibility={parseVisibility(build.visibility)} moderation={build.moderation ?? null} />
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button href={`/builder?saved=${encodeURIComponent(build.token)}`} variant="outline" size="sm" iconStart={Pencil}>{t("open")}</Button>
        <Button variant="ghost" size="sm" iconStart={Trash2} className="text-danger" onClick={onDelete}>{t("delete")}</Button>
      </div>
    </li>
  );
}

/** "Saved builds": open one in the builder, or delete it after a confirmation. Hidden for customers while build sharing is off. */
export function BuildsList() {
  const t = useTranslations("account.builds");
  const { state, reload } = useLoad(fetchBuilds);
  const [failed, setFailed] = useState(false);
  const [deleting, setDeleting] = useState<SavedBuild | null>(null);

  async function remove(build: SavedBuild) {
    setDeleting(null);
    setFailed(false);
    try {
      await unwrap(browserApi().DELETE("/api/v1/builder/saved/{token}", { params: { path: { token: build.token } } }));
      reload();
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("title")} />
      {failed ? <Alert tone="danger">{t("deleteFailed")}</Alert> : null}
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && void remove(deleting)}
        title={t("deleteTitle")}
        description={t("deleteText", { name: deleting?.name?.trim() || t("unnamed") })}
        confirmLabel={t("delete")}
      />
      <LoadBoundary state={state} reload={reload}>
        {(builds) =>
          builds.length === 0 ? (
            <ListEmpty icon={Cpu} message={t("empty")} action={<Button href="/builder" variant="outline">{t("start")}</Button>} />
          ) : (
            <ul className="grid gap-3 xl:grid-cols-2">
              {builds.map((build) => (
                <BuildCard key={build.token} build={build} onDelete={() => setDeleting(build)} />
              ))}
            </ul>
          )
        }
      </LoadBoundary>
    </div>
  );
}
