"use client";

import { Calendar, ChevronDown, Users } from "lucide-react";
import { useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatMonth, formatWeekday } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { cairoDate } from "../offers/offer-rules";
import { fetchDays, type AuditDay } from "./audit-api";
import { actorsLine, dayWhen, type AuditValues } from "./audit-rules";
import { useAuditLabels } from "./use-audit-labels";

type Kind = Pick<AuditValues, "module" | "entity" | "action">;

/** One month of the log: a collapsible header that reveals crisp day cards (date, change count, actors). */
export function MonthSection({ month, count, title, open, onToggle, kind, onPickDay }: {
  month: string; count: number; title: string; open: boolean; onToggle: () => void; kind: Kind; onPickDay: (date: string) => void;
}) {
  const t = useTranslations("admin.audit");
  const panel = `audit-month-${month}`;
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h2 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={onToggle}
          className="flex w-full items-center gap-3 rounded-md border border-border bg-surface px-4 py-3 text-start transition-colors duration-120 ease-standard hover:border-primary/50 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-link">
            <Calendar className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
          <span className="flex-1 font-display text-h4 font-bold text-text">{title}</span>
          <Badge tone="neutral">{t("changes.count", { count })}</Badge>
          <ChevronDown
            className={`size-4 shrink-0 text-text-3 transition-transform duration-150 ${open ? "" : "-rotate-90 rtl:rotate-90"}`}
            strokeWidth={ICON_STROKE}
            aria-hidden="true"
          />
        </button>
      </h2>
      <div id={panel} hidden={!open}>{open ? <MonthDays month={month} kind={kind} onPickDay={onPickDay} /> : null}</div>
    </section>
  );
}

function MonthDays({ month, kind, onPickDay }: { month: string; kind: Kind; onPickDay: (date: string) => void }) {
  const t = useTranslations("admin.audit");
  const days = useLoad(useCallback(
    () => fetchDays({ month, module: kind.module || undefined, entity: kind.entity || undefined, action: kind.action || undefined }),
    [month, kind.module, kind.entity, kind.action]
  ));
  if (days.state.status === "loading") return <LoadingCard className="h-28" />;
  if (days.state.status === "error") {
    return <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={days.reload} />;
  }
  const today = cairoDate(new Date().toISOString());
  return (
    <ul className="m-0 grid min-w-0 grid-cols-1 list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
      {days.state.data.map((day) => <li key={day.date} className="min-w-0"><DayCard day={day} today={today} onPick={onPickDay} /></li>)}
    </ul>
  );
}

/** A day card: date tile, weekday + today/yesterday badge, change count, and who made changes. */
function DayCard({ day, today, onPick }: { day: AuditDay; today: string; onPick: (date: string) => void }) {
  const t = useTranslations("admin.audit");
  const locale = useLocale();
  const labels = useAuditLabels();
  const when = dayWhen(day.date, today);
  const noon = `${day.date}T12:00:00Z`;
  const who = actorsLine([...day.actorNames, ...day.otherActors.map(labels.actor)]);
  return (
    <button
      type="button"
      onClick={() => onPick(day.date)}
      className="group flex h-full w-full min-w-0 items-start gap-3 rounded-2xl border border-border bg-surface p-4 text-start transition-colors duration-120 ease-standard hover:border-primary/50 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span className="flex w-12 shrink-0 flex-col items-center rounded-sm border border-border bg-surface-2 py-1.5 leading-tight transition-colors group-hover:border-primary/30 group-hover:bg-primary-soft">
        <span className="font-price text-h3 font-bold tabular-nums text-text group-hover:text-link">{Number(day.date.slice(8))}</span>
        <span className="text-caption text-text-3">{formatMonth(noon, locale)}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-body font-semibold text-text">{formatWeekday(noon, locale)}</span>
          {when === "earlier" ? null : <Badge tone="brand">{t(`days.${when}`)}</Badge>}
        </span>
        <span className="font-price text-small font-semibold text-text-2">{t("changes.count", { count: day.count })}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-caption text-text-3">
          <Users className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span className="min-w-0 line-clamp-2 [overflow-wrap:anywhere]">
            {who.shown.join(t("changes.separator"))}{who.more > 0 ? ` ${t("changes.more", { count: who.more })}` : ""}
          </span>
        </span>
      </span>
    </button>
  );
}
