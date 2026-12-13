"use client";

import { ArrowLeft, ArrowRight, Clock, Globe, Minus, Monitor, Plus, RotateCcw, User } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatDateTimeFull } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { usePermissions } from "../use-permissions";
import { AuditActionBadge } from "./AuditActionBadge";
import { AuditRestore } from "./AuditRestore";
import { fetchEntry } from "./audit-api";
import { deviceOf, diffRows, entryTitle, type AuditValue, type DiffRow, type DiffStatus } from "./audit-rules";
import { useAuditLabels } from "./use-audit-labels";

/** One data-change entry: back button, clear actor/device metadata, and visual red→green field diff cards. */
export function AuditEntryDetail({ id, onClose, onRestored }: { id: string; onClose: () => void; onRestored: () => void }) {
  const t = useTranslations("admin.audit");
  const labels = useAuditLabels();
  const locale = useLocale();
  const load = useCallback(() => fetchEntry(id), [id]);
  const { state, reload } = useLoad(load);
  const { has } = usePermissions();
  const linkedNames = useMemo(() => new Map(Object.entries(state.status === "ready" ? state.data.linkedNames : {})), [state]);

  if (state.status === "loading") return <LoadingCard className="h-64" />;
  if (state.status === "error") {
    return <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />;
  }

  const entry = state.data;
  const rows = diffRows(entry.changes);
  const title = entryTitle(entry.changes);
  const device = deviceOf(entry.device);
  const deviceText = !entry.device ? null
    : device?.browser && device.os ? t("device.full", { browser: device.browser, os: device.os })
    : device?.browser ?? device?.os ?? t("device.unknown");

  return (
    <section className="flex flex-col gap-5" aria-label={t("changes.title")}>
      <div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeft className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{t("close")}</span>
        </Button>
      </div>

      {/* Headline summary card */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <AuditActionBadge action={entry.action} />
          <Badge tone="neutral">{labels.module(entry.module)}</Badge>
        </div>
        <h2 className="m-0 font-display text-h3 font-bold text-text">
          {labels.entity(entry.entity)}
          {title ? (
            <span dir="auto" className="ms-2 font-sans text-body font-medium text-text-2 [overflow-wrap:anywhere]">
              — {title}
            </span>
          ) : null}
        </h2>

        <dl className="m-0 grid gap-2.5 border-t border-border pt-3 text-small sm:grid-cols-2">
          <MetaItem icon={User} label={t("changes.actor")} value={entry.actorName ?? labels.actor(entry.actorKind)} />
          <MetaItem icon={Clock} label={t("changes.time")} value={formatDateTimeFull(entry.occurredAtUtc, locale)} />
          {deviceText ? <MetaItem icon={Monitor} label={t("changes.device")} value={deviceText} /> : null}
          {entry.actorIp ? <MetaItem icon={Globe} label={t("changes.ip")} value={entry.actorIp} mono /> : null}
        </dl>
      </div>

      {entry.restoredFromEntryId ? (
        <Alert tone="info" title={t("changes.restored")} />
      ) : null}

      {/* Visual field-by-field diff */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 font-display text-h4 font-bold text-text">{t("changes.fields")}</h3>
          {rows.length > 0 ? <Badge tone="neutral">{rows.length}</Badge> : null}
        </div>
        {rows.length === 0 ? (
          <p className="m-0 rounded-md border border-border bg-surface-2 px-4 py-6 text-center text-body text-text-3">
            {t("changes.noChanges")}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {rows.map((row) => (
              <DiffItem key={row.field} entity={entry.entity} row={row} linkedNames={linkedNames} />
            ))}
          </ul>
        )}
      </div>

      {has("Audit.Restore") && entry.canRestore && rows.length > 0 ? (
        <div className="rounded-md border border-border bg-surface-2 p-4">
          <div className="mb-2 flex items-center gap-2 text-small font-semibold text-text">
            <RotateCcw className="size-4 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{t("restore.button")}</span>
          </div>
          <AuditRestore id={entry.id} onRestored={() => { reload(); onRestored(); }} />
        </div>
      ) : null}
    </section>
  );
}

function MetaItem({ icon: Icon, label, value, mono = false }: { icon: typeof User; label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
      <div className="flex min-w-0 flex-col">
        <dt className="text-caption text-text-3">{label}</dt>
        <dd dir={mono ? "ltr" : "auto"} className={`m-0 text-small font-medium text-text [overflow-wrap:anywhere] ${mono ? "font-price tabular-nums" : ""}`}>
          {value}
        </dd>
      </div>
    </div>
  );
}

const STATUS_TONE: Record<DiffStatus, BadgeTone> = {
  changed: "warning",
  added: "success",
  removed: "danger"
};

/** One field diff card: clear Arabic/English field name, status badge, and colour-coded before → after values. */
function DiffItem({ entity, row, linkedNames }: { entity: string; row: DiffRow; linkedNames: ReadonlyMap<string, string> }) {
  const t = useTranslations("admin.audit");
  const labels = useAuditLabels();
  const name = (text: string) => labels.value(entity, row.field, text);
  const linkSwap = row.status === "changed" && row.before.kind === "linked" && row.after.kind === "linked"
    && !(isNamed(row.before, linkedNames) && isNamed(row.after, linkedNames));

  return (
    <li className="overflow-hidden rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-3.5 py-2">
        <span className="text-small font-bold text-text">{labels.field(row.field)}</span>
        <Badge tone={STATUS_TONE[row.status]}>{t(`diff.${row.status}`)}</Badge>
      </div>
      <div className="p-3.5">
        {linkSwap ? (
          <p className="m-0 text-body text-text-2">{t("diff.linkedChanged")}</p>
        ) : row.status === "changed" ? (
          <div className="grid items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]">
            <DiffBox kind="before" label={t("changes.before")} value={row.before} name={name} linkedNames={linkedNames} />
            <div aria-hidden="true" className="hidden items-center justify-center text-text-3 sm:flex">
              <ArrowRight className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} />
            </div>
            <DiffBox kind="after" label={t("changes.after")} value={row.after} name={name} linkedNames={linkedNames} />
          </div>
        ) : row.status === "added" ? (
          <DiffBox kind="after" label={t("diff.added")} value={row.after} name={name} linkedNames={linkedNames} />
        ) : (
          <DiffBox kind="before" label={t("diff.removed")} value={row.before} name={name} linkedNames={linkedNames} />
        )}
      </div>
    </li>
  );
}

const isNamed = (value: AuditValue, linkedNames: ReadonlyMap<string, string>) => value.kind === "linked" && value.ids.every((id) => linkedNames.has(id));

function DiffBox({
  kind,
  label,
  value,
  name,
  linkedNames
}: {
  kind: "before" | "after";
  label: string;
  value: AuditValue;
  name: (text: string) => string;
  linkedNames: ReadonlyMap<string, string>;
}) {
  const isBefore = kind === "before";
  const Icon = isBefore ? Minus : Plus;
  return (
    <div
      className={`flex min-w-0 flex-col gap-1 rounded-sm border px-3 py-2 ${
        isBefore
          ? "border-danger/25 bg-danger-soft/45"
          : "border-success/25 bg-success-soft/45"
      }`}
    >
      <span className={`inline-flex items-center gap-1 text-caption font-semibold ${isBefore ? "text-danger-text" : "text-success-text"}`}>
        <Icon className="size-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />
        <span>{label}</span>
      </span>
      <ValueText value={value} name={name} linkedNames={linkedNames} struck={isBefore} />
    </div>
  );
}

function ValueText({ value, name, linkedNames, struck = false }: { value: AuditValue; name: (text: string) => string; linkedNames: ReadonlyMap<string, string>; struck?: boolean }) {
  const t = useTranslations("admin.audit.diff");
  const locale = useLocale();
  const tone = struck ? "text-text-2 line-through decoration-danger/60" : "font-semibold text-text";
  switch (value.kind) {
    case "data":
      return (
        <pre dir="ltr" className={`m-0 max-h-48 overflow-auto whitespace-pre-wrap rounded-xs bg-surface/80 p-2 font-mono text-caption [overflow-wrap:anywhere] ${struck ? "text-text-3" : "text-text"}`}>
          {value.text}
        </pre>
      );
    case "text":
      return <span dir="auto" className={`text-small [overflow-wrap:anywhere] ${tone}`}>{name(value.text)}</span>;
    case "time":
      return <span className={`font-price text-small tabular-nums ${tone}`}>{formatDateTimeFull(value.iso, locale)}</span>;
    case "linked":
      return (
        <span dir="auto" className={`text-small [overflow-wrap:anywhere] ${tone}`}>
          {isNamed(value, linkedNames) ? value.ids.map((id) => linkedNames.get(id)).join("، ") : t("linked")}
        </span>
      );
    default:
      return <span className={`text-small ${tone}`}>{t(value.kind)}</span>;
  }
}
