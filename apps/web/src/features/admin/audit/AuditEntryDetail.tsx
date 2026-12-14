"use client";

import { ArrowLeft, ArrowRight, Clock, FileDiff, Globe, Minus, Monitor, Plus, RotateCcw, Sparkles, User } from "lucide-react";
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
import { AuditActionBadge } from "./AuditActionBadge";
import { AuditRestore } from "./AuditRestore";
import { fetchEntry } from "./audit-api";
import {
  computeNumericDelta,
  deviceOf,
  diffRows,
  diffStructuredData,
  diffWords,
  entryTitle,
  isMoneyField,
  type AuditValue,
  type DiffRow,
  type DiffStatus
} from "./audit-rules";
import { useAuditLabels } from "./use-audit-labels";

/**
 * Pro Audit Entry Detail:
 * - Plain-language Arabic/English executive narrative explaining WHO added/changed/removed WHAT.
 * - Visual in-place content diffs: word-level highlights for edited text, structured sub-key added/removed/changed
 *   lists for JSON/Specs/Settings/Photos (no raw ugly JSON dumps), and currency delta badges (+/- EGP).
 */
export function AuditEntryDetail({ id, onClose, onRestored }: { id: string; onClose: () => void; onRestored: () => void }) {
  const t = useTranslations("admin.audit");
  const labels = useAuditLabels();
  const locale = useLocale();
  const isAr = locale === "ar";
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
  const title = entryTitle(entry.changes);
  const actor = entry.actorName ?? labels.actor(entry.actorKind);
  const entityLabel = labels.entity(entry.entity);
  const device = deviceOf(entry.device);
  const deviceText = !entry.device ? null
    : device?.browser && device.os ? t("device.full", { browser: device.browser, os: device.os })
    : device?.browser ?? device?.os ?? t("device.unknown");

  const changedCount = rows.filter((r) => r.status === "changed").length;
  const addedCount = rows.filter((r) => r.status === "added").length;
  const removedCount = rows.filter((r) => r.status === "removed").length;

  const fieldSummaryList = rows.slice(0, 4).map((r) => labels.field(r.field)).join(isAr ? "، " : ", ");
  const narrative = (() => {
    const subject = title ? `${entityLabel} (${title})` : entityLabel;
    if (isAr) {
      const verb = entry.action === "Created" ? "أضاف" : entry.action === "Deleted" ? "حذف" : "عدّل";
      const details = rows.length > 0
        ? ` — شمل ذلك: ${fieldSummaryList}${rows.length > 4 ? ` و${rows.length - 4} حقول أخرى` : ""}.`
        : ".";
      return `${actor} ${verb} ${subject}${details}`;
    }
    const verb = entry.action === "Created" ? "created" : entry.action === "Deleted" ? "deleted" : "updated";
    const details = rows.length > 0
      ? ` — affected fields: ${fieldSummaryList}${rows.length > 4 ? ` (+${rows.length - 4} more)` : ""}.`
      : ".";
    return `${actor} ${verb} ${subject}${details}`;
  })();

  return (
    <section className="flex flex-col gap-5" aria-label={t("changes.title")}>
      <div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeft className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{t("close")}</span>
        </Button>
      </div>

      {/* Headline + Plain-Language Executive Narrative Card */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <AuditActionBadge action={entry.action} />
          <Badge tone="neutral">{labels.module(entry.module)}</Badge>
          {changedCount > 0 ? <Badge tone="warning">{isAr ? `${changedCount} تعديل` : `${changedCount} modified`}</Badge> : null}
          {addedCount > 0 ? <Badge tone="success">{isAr ? `+${addedCount} إضافة` : `+${addedCount} added`}</Badge> : null}
          {removedCount > 0 ? <Badge tone="danger">{isAr ? `-${removedCount} حذف` : `-${removedCount} removed`}</Badge> : null}
        </div>
        <h2 className="m-0 font-display text-h3 font-bold text-text">
          {entityLabel}
          {title ? (
            <span dir="auto" className="ms-2 font-sans text-body font-medium text-text-2 [overflow-wrap:anywhere]">
              — {title}
            </span>
          ) : null}
        </h2>

        {/* Narrative Explanation Box */}
        <div className="flex items-start gap-2 rounded-sm border border-primary/25 bg-primary-soft/60 px-3 py-2.5 text-small text-text">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <p className="m-0 font-medium leading-relaxed">{narrative}</p>
        </div>

        <dl className="m-0 grid gap-2.5 border-t border-border pt-3 text-small sm:grid-cols-2">
          <MetaItem icon={User} label={t("changes.actor")} value={actor} />
          <MetaItem icon={Clock} label={t("changes.time")} value={formatDateTimeFull(entry.occurredAtUtc, locale)} />
          {deviceText ? <MetaItem icon={Monitor} label={t("changes.device")} value={deviceText} /> : null}
          {entry.actorIp ? <MetaItem icon={Globe} label={t("changes.ip")} value={entry.actorIp} mono /> : null}
        </dl>
      </div>

      {entry.restoredFromEntryId ? (
        <Alert tone="info" title={t("changes.restored")} />
      ) : null}

      {/* Visual Field-by-Field Content Diffs */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 inline-flex items-center gap-1.5 font-display text-h4 font-bold text-text">
            <FileDiff className="size-4 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{t("changes.fields")}</span>
          </h3>
          {rows.length > 0 ? <Badge tone="neutral">{rows.length}</Badge> : null}
        </div>
        {rows.length === 0 ? (
          <p className="m-0 rounded-md border border-border bg-surface-2 px-4 py-6 text-center text-body text-text-3">
            {t("changes.noChanges")}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {rows.map((row) => (
              <DiffItem key={row.field} entity={entry.entity} row={row} linkedNames={linkedNames} discountType={entryDiscountType} />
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

/** One field diff card: smart in-place word diff for prose, structured sub-key diff for JSON objects/lists, and currency deltas for money. */
function DiffItem({ entity, row, linkedNames, discountType = "" }: { entity: string; row: DiffRow; linkedNames: ReadonlyMap<string, string>; discountType?: string }) {
  const t = useTranslations("admin.audit");
  const labels = useAuditLabels();
  const locale = useLocale();
  const isAr = locale === "ar";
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
    <li className="overflow-hidden rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-3.5 py-2">
        <span className="text-small font-bold text-text">{labels.field(row.field)}</span>
        <div className="flex items-center gap-1.5">
          {delta !== null ? (
            <Badge tone={delta > 0 ? "success" : "danger"}>
              <span dir="ltr" className="font-price tabular-nums">
                {delta > 0 ? "+" : ""}{isPercent ? `${delta}%` : money ? formatEgp(delta, locale) : delta}
              </span>
            </Badge>
          ) : null}
          <Badge tone={STATUS_TONE[row.status]}>{t(`diff.${row.status}`)}</Badge>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 p-3.5">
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
                    <span dir="auto" className="rounded-xs bg-danger-soft/60 px-2 py-0.5 text-danger-text line-through [overflow-wrap:anywhere]">
                      {entry.before}
                    </span>
                    <ArrowRight className="size-3.5 shrink-0 text-text-3 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    <span dir="auto" className="rounded-xs bg-success-soft/60 px-2 py-0.5 font-semibold text-success-text [overflow-wrap:anywhere]">
                      {entry.after}
                    </span>
                  </div>
                ) : entry.status === "added" ? (
                  <span dir="auto" className="inline-flex items-center gap-1 self-start rounded-xs bg-success-soft/60 px-2 py-0.5 text-caption font-semibold text-success-text [overflow-wrap:anywhere]">
                    <Plus className="size-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                    {entry.after}
                  </span>
                ) : (
                  <span dir="auto" className="inline-flex items-center gap-1 self-start rounded-xs bg-danger-soft/60 px-2 py-0.5 text-caption text-danger-text line-through [overflow-wrap:anywhere]">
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
                {isAr ? "مقارنة المحتوى في نفس المكان (أحمر = أُزيل · أخضر = أُضيف):" : "In-place content diff (red = removed · green = added):"}
              </div>
              <p dir="auto" className="m-0 [overflow-wrap:anywhere]">
                {wordSpans.map((span, idx) =>
                  span.kind === "same" ? (
                    <span key={idx} className="text-text-2">{span.text} </span>
                  ) : span.kind === "removed" ? (
                    <del key={idx} className="mx-0.5 rounded-xs bg-danger-soft px-1 py-0.5 text-danger-text decoration-danger/70">
                      {span.text}
                    </del>
                  ) : (
                    <ins key={idx} className="mx-0.5 rounded-xs bg-success-soft px-1 py-0.5 font-semibold text-success-text no-underline">
                      {span.text}
                    </ins>
                  )
                )}
              </p>
            </div>
            <div className="grid items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]">
              <DiffBox kind="before" label={t("changes.before")} value={row.before} name={name} linkedNames={linkedNames} money={money} isPercent={isPercent} />
              <div aria-hidden="true" className="hidden items-center justify-center text-text-3 sm:flex">
                <ArrowRight className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} />
              </div>
              <DiffBox kind="after" label={t("changes.after")} value={row.after} name={name} linkedNames={linkedNames} money={money} isPercent={isPercent} />
            </div>
          </div>
        ) : row.status === "changed" ? (
          <div className="grid items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]">
            <DiffBox kind="before" label={t("changes.before")} value={row.before} name={name} linkedNames={linkedNames} money={money} isPercent={isPercent} />
            <div aria-hidden="true" className="hidden items-center justify-center text-text-3 sm:flex">
              <ArrowRight className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} />
            </div>
            <DiffBox kind="after" label={t("changes.after")} value={row.after} name={name} linkedNames={linkedNames} money={money} isPercent={isPercent} />
          </div>
        ) : row.status === "added" ? (
          <DiffBox kind="after" label={t("diff.added")} value={row.after} name={name} linkedNames={linkedNames} money={money} isPercent={isPercent} />
        ) : (
          <DiffBox kind="before" label={t("diff.removed")} value={row.before} name={name} linkedNames={linkedNames} money={money} isPercent={isPercent} />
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
  linkedNames,
  money = false,
  isPercent = false
}: {
  kind: "before" | "after";
  label: string;
  value: AuditValue;
  name: (text: string) => string;
  linkedNames: ReadonlyMap<string, string>;
  money?: boolean;
  isPercent?: boolean;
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
      <ValueText value={value} name={name} linkedNames={linkedNames} struck={isBefore} money={money} isPercent={isPercent} />
    </div>
  );
}

function ValueText({
  value,
  name,
  linkedNames,
  struck = false,
  money = false,
  isPercent = false
}: {
  value: AuditValue;
  name: (text: string) => string;
  linkedNames: ReadonlyMap<string, string>;
  struck?: boolean;
  money?: boolean;
  isPercent?: boolean;
}) {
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
