"use client";

import { Boxes, ChevronDown, ChevronsDownUp, ChevronsUpDown, FileText, Handshake, Settings, ShoppingBag, Tag, UserCog, Users, Wallet } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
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
import { auditSubject, groupByKind, type AuditGroup, type AuditSet, type AuditValues } from "./audit-rules";
import { useAuditLabels } from "./use-audit-labels";

const GROUP_ICON: Readonly<Record<AuditGroup, typeof ShoppingBag>> = {
  sales: ShoppingBag,
  stock: Boxes,
  money: Wallet,
  partners: Handshake,
  catalog: Tag,
  content: FileText,
  customers: Users,
  accounts: UserCog,
  settings: Settings,
  other: FileText
};

/** The picked day over the month list: collapsible groups by area, actor/search filtering, inline change previews, and full visual diff drill-in. */
export function DaySheet({ values, set }: { values: AuditValues; set: AuditSet }) {
  const t = useTranslations("admin.audit");
  const locale = useLocale();
  const close = () => set({ day: "", entry: "" });
  const noon = values.day ? `${values.day}T12:00:00Z` : "";
  const title = values.entry ? t("changes.title") : noon ? `${formatWeekday(noon, locale)} · ${formatDate(noon, locale)}` : t("day.label");

  return (
    <Dialog open={!!(values.day || values.entry)} onClose={close} title={title} wide>
      <div className="max-h-[78dvh] overflow-y-auto pe-1">
        {values.entry && !values.day
          ? <AuditEntryDetail id={values.entry} onClose={close} onRestored={close} />
          : <DayContent values={values} set={set} />}
      </div>
    </Dialog>
  );
}

function DayContent({ values, set }: { values: AuditValues; set: AuditSet }) {
  const t = useTranslations("admin.audit");
  const labels = useAuditLabels();
  const page = pageNumber(values.page);
  const [actorFilter, setActorFilter] = useState("");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Readonly<Record<string, boolean>>>({});

  const entries = useLoad(useCallback(
    () => fetchEntries({
      module: values.module || undefined, entity: values.entity || undefined, action: values.action || undefined,
      from: values.day, to: values.day, page
    }),
    [values.module, values.entity, values.action, values.day, page]
  ));

  const rawItems = entries.state.status === "ready" ? entries.state.data.items : null;

  const actors = useMemo(() => {
    if (!rawItems) return [];
    const setNames = new Set<string>();
    for (const item of rawItems) {
      setNames.add(item.actorName ?? labels.actor(item.actorKind));
    }
    return Array.from(setNames).sort((a, b) => a.localeCompare(b));
  }, [rawItems, labels]);

  const filteredItems = useMemo(() => {
    if (!rawItems) return null;
    const needle = query.trim().toLowerCase();
    return rawItems.filter((item) => {
      const actor = item.actorName ?? labels.actor(item.actorKind);
      if (actorFilter && actor !== actorFilter) return false;
      if (!needle) return true;
      const entityLabel = labels.entity(item.entity).toLowerCase();
      const title = (auditSubject(item).title ?? "").toLowerCase();
      return actor.toLowerCase().includes(needle)
        || entityLabel.includes(needle)
        || title.includes(needle)
        || labels.action(item.action).toLowerCase().includes(needle)
        || item.changes.some(change => labels.field(change.field).toLowerCase().includes(needle))
        || item.action.toLowerCase().includes(needle);
    });
  }, [rawItems, actorFilter, query, labels]);

  const groups = useMemo(() => (filteredItems ? groupByKind(filteredItems) : []), [filteredItems]);
  const allCollapsed = groups.length > 0 && groups.every(({ group }) => collapsed[group] === true);

  function toggleGroup(group: AuditGroup) {
    setCollapsed((current) => ({ ...current, [group]: !current[group] }));
  }

  function toggleAll() {
    const nextState = !allCollapsed;
    const next: Record<string, boolean> = {};
    for (const { group } of groups) next[group] = nextState;
    setCollapsed(next);
  }

  if (values.entry) {
    return <AuditEntryDetail id={values.entry} onClose={() => set({ entry: "" })} onRestored={entries.reload} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {entries.state.status === "ready" && rawItems && rawItems.length > 0 ? (
        <div className="flex flex-col gap-2.5 rounded-md border border-border bg-surface-2 p-3">
          {groups.length > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone="neutral">{t("changes.count", { count: filteredItems?.length ?? entries.state.data.total })}</Badge>
              <Button type="button" variant="ghost" size="sm" iconStart={allCollapsed ? ChevronsUpDown : ChevronsDownUp} onClick={toggleAll}>
                {allCollapsed ? t("day.expandAll") : t("day.collapseAll")}
              </Button>
            </div>
          ) : null}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <TextField
              label={t("day.searchLabel")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {actors.length > 1 ? (
              <Select label={t("changes.actor")} value={actorFilter} onChange={(event) => setActorFilter(event.target.value)}>
                <option value="">{t("day.allActors")}</option>
                {actors.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </Select>
            ) : null}
          </div>
        </div>
      ) : null}

      {entries.state.status === "loading" ? <LoadingCard className="h-64" /> : null}
      {entries.state.status === "error" ? (
        <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={entries.reload} />
      ) : null}
      {filteredItems && filteredItems.length === 0 ? <EmptyPanel message={t("empty")} /> : null}

      {groups.map(({ group, entries: rows }) => {
        const Icon = GROUP_ICON[group] ?? FileText;
        const isOpen = collapsed[group] !== true;
        return (
          <section key={group} className="overflow-hidden rounded-md border border-border bg-surface">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggleGroup(group)}
              className="flex w-full items-center justify-between gap-2 bg-surface-2 px-4 py-2.5 text-start transition-colors duration-120 ease-standard hover:bg-surface-3"
            >
              <span className="flex items-center gap-2">
                <ChevronDown
                  className={`size-4 shrink-0 text-text-3 transition-transform duration-150 ${isOpen ? "rotate-0" : "-rotate-90 rtl:rotate-90"}`}
                  strokeWidth={ICON_STROKE}
                  aria-hidden="true"
                />
                <Icon className="size-4 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span className="text-body font-bold text-text">{t(`groups.${group}`)}</span>
              </span>
              <Badge tone="neutral">{rows.length}</Badge>
            </button>
            {isOpen ? (
              <ul className="m-0 list-none divide-y divide-border border-t border-border p-0">
                {rows.map((entry) => (
                  <AuditEntryRow key={entry.id} entry={entry} picked={false} onPick={(id) => set({ entry: id })} />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}

      {entries.state.status === "ready" ? (
        <Pager info={{ page: entries.state.data.page, pageSize: entries.state.data.pageSize, total: entries.state.data.total }} onPage={(next) => set({ page: String(next) })} />
      ) : null}
    </div>
  );
}
