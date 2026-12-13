"use client";

import { ArrowRight, ChevronRight, Clock, User } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatEgp, formatTime } from "@/lib/format";
import { AuditActionBadge } from "./AuditActionBadge";
import type { AuditEntry } from "./audit-api";
import { diffRows, diffStructuredData, entryTitle, isMoneyField, type AuditValue } from "./audit-rules";
import { useAuditLabels } from "./use-audit-labels";

function compactValue(
  value: AuditValue,
  formatLabel: (text: string) => string,
  emptyText: string,
  linkedText: string,
  locale: string,
  money: boolean
): string {
  switch (value.kind) {
    case "text": {
      if (money && /^-?\d+(\.\d+)?$/.test(value.text)) return formatEgp(Number(value.text), locale);
      const formatted = formatLabel(value.text);
      return formatted.length > 36 ? `${formatted.slice(0, 35)}…` : formatted;
    }
    case "yes":
      return locale === "ar" ? "نعم" : "Yes";
    case "no":
      return locale === "ar" ? "لا" : "No";
    case "time":
      return value.iso.slice(0, 16).replace("T", " ");
    case "linked":
      return linkedText;
    case "data":
      return locale === "ar" ? "محتوى مُنظّم" : "Structured content";
    default:
      return emptyText;
  }
}

/** One change as a scannable row: action badge, entity & record title, inline top changed fields, actor, time, and drill-in chevron. */
export function AuditEntryRow({ entry, picked, onPick }: { entry: AuditEntry; picked: boolean; onPick: (id: string) => void }) {
  const t = useTranslations("admin.audit");
  const labels = useAuditLabels();
  const locale = useLocale();
  const title = entryTitle(entry.changes);
  const rows = diffRows(entry.changes);
  const previewRows = rows.slice(0, 3);
  const extraCount = Math.max(0, rows.length - previewRows.length);

  return (
    <li>
      <button
        type="button"
        aria-current={picked ? "true" : undefined}
        onClick={() => onPick(entry.id)}
        className={`group flex w-full min-w-0 items-center gap-3 border-s-2 px-4 py-3 text-start transition-colors duration-120 ease-standard ${
          picked ? "border-s-primary bg-primary-soft" : "border-s-transparent hover:bg-surface-2"
        }`}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {/* Headline: action + entity + record name */}
          <div className="flex flex-wrap items-center gap-2">
            <AuditActionBadge action={entry.action} />
            <span className="text-body font-semibold text-text">{labels.entity(entry.entity)}</span>
            {title ? (
              <span dir="auto" className="truncate rounded-xs bg-surface-2 px-2 py-0.5 text-small font-medium text-text-2 [overflow-wrap:anywhere]">
                {title}
              </span>
            ) : null}
          </div>

          {/* Inline preview of what actually changed */}
          {previewRows.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 text-caption">
              {previewRows.map((row) => {
                const name = (text: string) => labels.value(entry.entity, row.field, text);
                const emptyText = t("diff.empty");
                const linkedText = t("diff.linked");
                const money = isMoneyField(row.field);
                const structured = (row.before.kind === "data" || row.after.kind === "data")
                  ? diffStructuredData(row.rawBefore, row.rawAfter)
                  : null;
                return (
                  <span
                    key={row.field}
                    className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xs border border-border bg-surface-2/80 px-2 py-0.5 text-text-2"
                  >
                    <span className="font-semibold text-text">{labels.field(row.field)}:</span>
                    {structured && structured.length > 0 ? (
                      <span className="font-medium text-link">
                        {locale === "ar"
                          ? `${structured.length} تغييرات داخلية (${structured[0]!.key})`
                          : `${structured.length} nested changes (${structured[0]!.key})`}
                      </span>
                    ) : row.status === "changed" ? (
                      <>
                        <span dir="auto" className="text-danger-text line-through">
                          {compactValue(row.before, name, emptyText, linkedText, locale, money)}
                        </span>
                        <ArrowRight className="size-3 shrink-0 text-text-3 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
                        <span dir="auto" className="font-semibold text-success-text">
                          {compactValue(row.after, name, emptyText, linkedText, locale, money)}
                        </span>
                      </>
                    ) : row.status === "added" ? (
                      <span dir="auto" className="font-semibold text-success-text">
                        + {compactValue(row.after, name, emptyText, linkedText, locale, money)}
                      </span>
                    ) : (
                      <span dir="auto" className="text-danger-text line-through">
                        − {compactValue(row.before, name, emptyText, linkedText, locale, money)}
                      </span>
                    )}
                  </span>
                );
              })}
              {extraCount > 0 ? (
                <span className="text-caption font-medium text-text-3">
                  {t("day.moreFields", { count: extraCount })}
                </span>
              ) : null}
            </div>
          ) : null}

          {/* Who did it & when */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-text-3">
            <span className="inline-flex items-center gap-1 font-medium text-text-2">
              <User className="size-3.5 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{entry.actorName ?? labels.actor(entry.actorKind)}</span>
            </span>
            <span className="inline-flex items-center gap-1 font-price tabular-nums">
              <Clock className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{formatTime(entry.occurredAtUtc, locale)}</span>
            </span>
          </div>
        </div>
        <ChevronRight
          className="size-4 shrink-0 text-text-3 transition-transform duration-120 group-hover:translate-x-0.5 group-hover:text-link rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
          strokeWidth={ICON_STROKE}
          aria-hidden="true"
        />
      </button>
    </li>
  );
}
