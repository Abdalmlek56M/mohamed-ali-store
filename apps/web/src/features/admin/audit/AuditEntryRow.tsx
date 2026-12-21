"use client";

import { ChevronRight, PencilLine, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useLocale } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatTime } from "@/lib/format";
import { AuditStory } from "./AuditStory";
import type { AuditEntry } from "./audit-api";
import { useAuditLabels } from "./use-audit-labels";

export function AuditEntryRow({ entry, picked, onPick }: { entry: AuditEntry; picked: boolean; onPick: (id: string) => void }) {
  const labels = useAuditLabels();
  const locale = useLocale();
  const deleted = entry.action === "Deleted" || entry.action === "SoftDeleted";
  const created = entry.action === "Created";
  const Icon = deleted ? Trash2 : created ? Plus : entry.action.endsWith("Restored") ? RotateCcw : PencilLine;
  return (
    <li>
      <button
        type="button"
        aria-current={picked ? "true" : undefined}
        onClick={() => onPick(entry.id)}
        className={`group flex w-full min-w-0 items-center gap-2 border-s-2 px-2.5 py-3.5 sm:gap-3 sm:px-4 text-start transition-colors duration-120 ease-standard ${
          picked ? "border-s-primary bg-primary-soft" : "border-s-transparent hover:bg-surface-2"
        }`}
      >
        <span className={`grid size-8 shrink-0 self-start place-items-center rounded-full ${deleted ? "bg-danger-soft text-danger" : created ? "bg-success-soft text-success" : "bg-primary-soft text-link"}`}>
          <Icon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 text-body text-text">
          <AuditStory entry={entry} />
          <span className="mt-1 flex flex-wrap items-center gap-x-2 text-caption text-text-2">
            <time dateTime={entry.occurredAtUtc} className="tabular-nums">{formatTime(entry.occurredAtUtc, locale)}</time>
            <span aria-hidden="true">·</span>
            {labels.entity(entry.entity)}
          </span>
        </span>
        <ChevronRight
          className="hidden size-4 shrink-0 text-text-3 sm:block transition-transform duration-120 group-hover:translate-x-0.5 group-hover:text-link rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
          strokeWidth={ICON_STROKE}
          aria-hidden="true"
        />
      </button>
    </li>
  );
}
