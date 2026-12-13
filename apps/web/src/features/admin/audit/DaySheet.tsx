"use client";

import { Boxes, FileText, Settings, ShoppingBag, Users, Wallet } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatDate, formatWeekday } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { Dialog } from "../kit/Dialog";
import { EmptyPanel, ErrorPanel, LoadingCard } from "../kit/LoadState";
import { Pager } from "../kit/Pager";
import { pageNumber } from "../kit/url-filters";
import { AuditEntryDetail } from "./AuditEntryDetail";
import { AuditEntryRow } from "./AuditEntryRow";
import { fetchEntries } from "./audit-api";
import { groupByKind, type AuditSet, type AuditValues } from "./audit-rules";

const GROUP_ICON: Readonly<Record<string, typeof ShoppingBag>> = {
  sales: ShoppingBag,
  stock: Boxes,
  money: Wallet,
  people: Users,
  store: Settings,
  content: FileText
};

/** The picked day over the month list: grouped timeline by category, or the selected entry's visual diff. */
export function DaySheet({ values, set }: { values: AuditValues; set: AuditSet }) {
  const t = useTranslations("admin.audit");
  const locale = useLocale();
  const close = () => set({ day: "", entry: "" });
  const noon = values.day ? `${values.day}T12:00:00Z` : "";
  const title = values.entry ? t("changes.title") : noon ? `${formatWeekday(noon, locale)} · ${formatDate(noon, locale)}` : t("day.label");

  return (
    <Dialog open={values.day !== ""} onClose={close} title={title} wide>
      <div className="max-h-[75dvh] overflow-y-auto pe-1">
        <DayContent values={values} set={set} />
      </div>
    </Dialog>
  );
}

function DayContent({ values, set }: { values: AuditValues; set: AuditSet }) {
  const t = useTranslations("admin.audit");
  const page = pageNumber(values.page);
  const entries = useLoad(useCallback(
    () => fetchEntries({
      module: values.module || undefined, entity: values.entity || undefined, action: values.action || undefined,
      from: values.day, to: values.day, page
    }),
    [values.module, values.entity, values.action, values.day, page]
  ));
  const items = entries.state.status === "ready" ? entries.state.data.items : null;
  const groups = useMemo(() => (items ? groupByKind(items) : []), [items]);

  if (values.entry) {
    return <AuditEntryDetail id={values.entry} onClose={() => set({ entry: "" })} onRestored={entries.reload} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {entries.state.status === "ready" ? (
        <div className="flex items-center justify-between gap-2">
          <Badge tone="neutral">{t("changes.count", { count: entries.state.data.total })}</Badge>
        </div>
      ) : null}
      {entries.state.status === "loading" ? <LoadingCard className="h-64" /> : null}
      {entries.state.status === "error" ? (
        <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={entries.reload} />
      ) : null}
      {items && items.length === 0 ? <EmptyPanel message={t("empty")} /> : null}
      {groups.map(({ group, entries: rows }) => {
        const Icon = GROUP_ICON[group] ?? FileText;
        return (
          <section key={group} className="overflow-hidden rounded-md border border-border bg-surface">
            <header className="flex items-center justify-between gap-2 border-b border-border bg-surface-2 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Icon className="size-4 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <h3 className="m-0 text-small font-bold text-text">{t(`groups.${group}`)}</h3>
              </div>
              <Badge tone="neutral">{rows.length}</Badge>
            </header>
            <ul className="m-0 list-none divide-y divide-border p-0">
              {rows.map((entry) => (
                <AuditEntryRow key={entry.id} entry={entry} picked={false} onPick={(id) => set({ entry: id })} />
              ))}
            </ul>
          </section>
        );
      })}
      {entries.state.status === "ready" ? (
        <Pager info={{ page: entries.state.data.page, pageSize: entries.state.data.pageSize, total: entries.state.data.total }} onPage={(next) => set({ page: String(next) })} />
      ) : null}
    </div>
  );
}
