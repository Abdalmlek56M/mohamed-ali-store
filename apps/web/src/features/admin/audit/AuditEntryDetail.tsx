"use client";

import { ArrowLeft, ArrowRight, Clock, Globe, Minus, Monitor, Plus } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatDateTimeFull, formatEgp } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { usePermissions } from "../use-permissions";
import { AuditStory } from "./AuditStory";
import { AuditRestore } from "./AuditRestore";
import { fetchEntry } from "./audit-api";
import {
  computeNumericDelta,
  deviceOf,
  diffRows,
  diffStructuredData,
  diffWords,
  isMoneyField,
  type AuditValue,
  type DiffRow,
  type DiffStatus
} from "./audit-rules";
import { useAuditLabels } from "./use-audit-labels";

/** One readable headline, with optional field comparison and session metadata. */
export function AuditEntryDetail({ id, onClose, onRestored }: { id: string; onClose: () => void; onRestored: () => void }) {
  const t = useTranslations("admin.audit");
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
  const discountTypeChange = entry.changes.find((c) => c.field === "DiscountType");
  const entryDiscountType = String(discountTypeChange?.after ?? discountTypeChange?.before ?? "");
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

      <header className="flex flex-col gap-1 border-s-2 border-primary ps-3">
        <time className="text-caption text-text-2" dateTime={entry.occurredAtUtc}>{formatDateTimeFull(entry.occurredAtUtc, locale)}</time>
        <h2 className="m-0 font-display text-h4 text-text"><AuditStory entry={entry} /></h2>
      </header>
      {deviceText || entry.actorIp ? (
        <details className="text-small text-text-2">
          <summary className="cursor-pointer py-2 font-medium">{t("story.technical")}</summary>
          <dl className="m-0 grid gap-2.5 pt-2 sm:grid-cols-2">
            {deviceText ? <MetaItem icon={Monitor} label={t("changes.device")} value={deviceText} /> : null}
            {entry.actorIp ? <MetaItem icon={Globe} label={t("changes.ip")} value={entry.actorIp} mono /> : null}
          </dl>
        </details>
      ) : null}

      {entry.restoredFromEntryId ? (
        <Alert tone="info" title={t("changes.restored")} />
      ) : null}

      <details className="border-t border-border">
        <summary className="cursor-pointer py-3 font-semibold text-link">{t("story.details", { count: rows.length })}</summary>
        {rows.length === 0 ? (
          <p className="m-0 rounded-md border border-border bg-surface-2 px-4 py-6 text-center text-body text-text-3">
            {t("changes.noChanges")}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
            {rows.map((row) => (
              <DiffItem key={row.field} entity={entry.entity} row={row} linkedNames={linkedNames} discountType={entryDiscountType} />
            ))}
          </ul>
        )}
      </details>

      {has("Audit.Restore") && entry.canRestore && rows.length > 0 ? (
        <div>
          <AuditRestore id={entry.id} onRestored={() => { reload(); onRestored(); }} />
        </div>
      ) : null}
    </section>
  );
}

function MetaItem({ icon: Icon, label, value, mono = false }: { icon: typeof Clock; label: string; value: string; mono?: boolean }) {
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

/** One field diff card: smart in-place word diff for prose, structured sub-key diff for JSON objects/lists, and currency deltas for money. */
function DiffItem({ entity, row, linkedNames, discountType = "" }: { entity: string; row: DiffRow; linkedNames: ReadonlyMap<string, string>; discountType?: string }) {
  const t = useTranslations("admin.audit");
  const labels = useAuditLabels();
  const locale = useLocale();
  const name = (text: string) => labels.value(entity, row.field, text);
  const linkSwap = row.status === "changed" && row.before.kind === "linked" && row.after.kind === "linked"
    && !(isNamed(row.before, linkedNames) && isNamed(row.after, linkedNames));

  const isPercent = row.field === "DiscountValue" && discountType === "Percent";
  const money = !isPercent && row.field !== "DiscountType" && isMoneyField(row.field);
  const delta = row.status === "changed" ? computeNumericDelta(row.before, row.after) : null;
  const structured = (row.before.kind === "data" || row.after.kind === "data")
    ? diffStructuredData(row.rawBefore, row.rawAfter)
    : null;
  const isProseDiff = row.status === "changed" && row.before.kind === "text" && row.after.kind === "text"
    && delta === null && (row.before.text.includes(" ") || row.after.text.includes(" "))
    && (row.before.text.length > 24 || row.after.text.length > 24);
  const wordSpans = isProseDiff && row.before.kind === "text" && row.after.kind === "text"
    ? diffWords(row.before.text, row.after.text)
    : null;

  return (
    <li className="min-w-0 py-3 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-small font-bold text-text">{labels.field(row.field)}</span>
        <div className="flex items-center gap-1.5">
          {delta !== null ? (
            <Badge tone={delta > 0 ? "success" : "danger"}>
              <span dir="ltr" className="font-price tabular-nums">
                {delta > 0 ? "+" : ""}{isPercent ? `${delta}%` : money ? formatEgp(delta, locale) : delta}
              </span>
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="mt-2 flex flex-col gap-2.5">
        {linkSwap ? (
          <p className="m-0 text-body text-text-2">{t("diff.linkedChanged")}</p>
        ) : structured && structured.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {structured.map((entry, idx) => (
              <li
                key={`${entry.key}-${idx}`}
                className="flex flex-col gap-1.5 rounded-sm border border-border bg-surface-2/60 px-3 py-2 text-small"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-text">{labels.field(entry.key)}</span>
                  <Badge tone={STATUS_TONE[entry.status]}>{t(`diff.${entry.status}`)}</Badge>
                </div>
                {entry.status === "changed" ? (
                  <div className="flex flex-wrap items-center gap-2 text-caption">
                    <span dir="auto" className="rounded-xs bg-danger-soft/60 px-2 py-0.5 text-danger line-through [overflow-wrap:anywhere]">
                      {entry.before}
                    </span>
                    <ArrowRight className="size-3.5 shrink-0 text-text-3 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    <span dir="auto" className="rounded-xs bg-success-soft/60 px-2 py-0.5 font-semibold text-success [overflow-wrap:anywhere]">
                      {entry.after}
                    </span>
                  </div>
                ) : entry.status === "added" ? (
                  <span dir="auto" className="inline-flex items-center gap-1 self-start rounded-xs bg-success-soft/60 px-2 py-0.5 text-caption font-semibold text-success [overflow-wrap:anywhere]">
                    <Plus className="size-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                    {entry.after}
                  </span>
                ) : (
                  <span dir="auto" className="inline-flex items-center gap-1 self-start rounded-xs bg-danger-soft/60 px-2 py-0.5 text-caption text-danger line-through [overflow-wrap:anywhere]">
                    <Minus className="size-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                    {entry.before}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : wordSpans ? (
          <div className="flex flex-col gap-2.5">
            {/* Unified in-place comparison highlighting exact added & removed words */}
            <div className="rounded-sm border border-border bg-surface-2/60 p-3 text-small leading-relaxed">
              <div className="mb-1.5 text-caption font-semibold text-text-3">
                {t("story.compare")}
              </div>
              <p dir="auto" className="m-0 [overflow-wrap:anywhere]">
                {wordSpans.map((span, idx) =>
                  span.kind === "same" ? (
                    <span key={idx} className="text-text-2">{span.text} </span>
                  ) : span.kind === "removed" ? (
                    <del key={idx} className="mx-0.5 rounded-xs bg-danger-soft px-1 py-0.5 text-danger decoration-danger/70">
                      {span.text}
                    </del>
                  ) : (
                    <ins key={idx} className="mx-0.5 rounded-xs bg-success-soft px-1 py-0.5 font-semibold text-success no-underline">
                      {span.text}
                    </ins>
                  )
                )}
              </p>
            </div>
          </div>
        ) : row.status === "changed" ? (
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-small text-text-2">
            {t("story.from")}
            <ValueText value={row.before} name={name} linkedNames={linkedNames} previous money={money} isPercent={isPercent} />
            {t("story.to")}
            <ValueText value={row.after} name={name} linkedNames={linkedNames} money={money} isPercent={isPercent} />
          </div>
        ) : (
          <div className="flex flex-wrap items-baseline gap-1.5 text-small text-text-2">
            {t(row.status === "added" ? "diff.added" : "diff.removed")}
            <ValueText value={row.status === "added" ? row.after : row.before} name={name} linkedNames={linkedNames} money={money} isPercent={isPercent} />
          </div>
        )}
      </div>
    </li>
  );
}

const isNamed = (value: AuditValue, linkedNames: ReadonlyMap<string, string>) => value.kind === "linked" && value.ids.every((id) => linkedNames.has(id));

function ValueText({
  value,
  name,
  linkedNames,
  previous = false,
  money = false,
  isPercent = false
}: {
  value: AuditValue;
  name: (text: string) => string;
  linkedNames: ReadonlyMap<string, string>;
  previous?: boolean;
  money?: boolean;
  isPercent?: boolean;
}) {
  const t = useTranslations("admin.audit.diff");
  const locale = useLocale();
  const tone = previous ? "text-text-2" : "font-semibold text-text";
  switch (value.kind) {
    case "data":
      return <span className={tone}>{t("structured")}</span>;
    case "text": {
      if (isPercent && /^-?\d+(\.\d+)?$/.test(value.text)) {
        return <span dir="ltr" className={`font-price text-small tabular-nums ${tone}`}>{value.text}%</span>;
      }
      if (money && /^-?\d+(\.\d+)?$/.test(value.text)) {
        return <span dir="ltr" className={`font-price text-small tabular-nums ${tone}`}>{formatEgp(Number(value.text), locale)}</span>;
      }
      return <span dir="auto" className={`text-small [overflow-wrap:anywhere] ${tone}`}>{name(value.text)}</span>;
    }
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
