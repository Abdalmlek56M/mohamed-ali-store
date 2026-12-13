"use client";

import { ChevronRight, Clock, User } from "lucide-react";
import { useLocale } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatTime } from "@/lib/format";
import { AuditActionBadge } from "./AuditActionBadge";
import type { AuditEntry } from "./audit-api";
import { entryTitle } from "./audit-rules";
import { useAuditLabels } from "./use-audit-labels";

/** One change as a clear timeline row: action badge, entity & record title, actor, time, and drill-in chevron. */
export function AuditEntryRow({ entry, picked, onPick }: { entry: AuditEntry; picked: boolean; onPick: (id: string) => void }) {
  const labels = useAuditLabels();
  const locale = useLocale();
  const title = entryTitle(entry.changes);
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
          <div className="flex flex-wrap items-center gap-2">
            <AuditActionBadge action={entry.action} />
            <span className="text-body font-semibold text-text">{labels.entity(entry.entity)}</span>
            {title ? (
              <span dir="auto" className="truncate rounded-xs bg-surface-2 px-2 py-0.5 text-small font-medium text-text-2 [overflow-wrap:anywhere]">
                {title}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-text-3">
            <span className="inline-flex items-center gap-1">
              <User className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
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
