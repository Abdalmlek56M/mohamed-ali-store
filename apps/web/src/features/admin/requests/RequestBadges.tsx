"use client";

import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { ICON_STROKE } from "@/components/ds/variants";
import { FEEDBACK_KIND_ICONS } from "@/features/requests/feedback-kind-icons";
import { REQUEST_TYPES, requestStatusKey, requestTypeKey, type RequestStatusKey, type RequestTypeKey } from "./request-labels";

const REQUEST_TYPE_ICONS: Partial<Record<RequestTypeKey, LucideIcon>> = FEEDBACK_KIND_ICONS;

const STATUS_TONES: Record<RequestStatusKey, BadgeTone> = {
  New: "warning",
  Following: "neutral",
  Offered: "brand",
  Accepted: "success",
  Rejected: "danger",
  Converted: "brand",
  Closed: "neutral",
  Other: "neutral"
};

export function RequestTypeBadge({ type }: { type: string }) {
  const t = useTranslations("admin.requests.types");
  const key = requestTypeKey(type);
  return <Badge tone="neutral" icon={REQUEST_TYPE_ICONS[key]}>{t(key)}</Badge>;
}

export function RequestStatusBadge({ status }: { status: string }) {
  const t = useTranslations("admin.requests.statuses");
  const key = requestStatusKey(status);
  return <Badge tone={STATUS_TONES[key]}>{t(key)}</Badge>;
}

/** The type filter as a segmented control; the badge counts the requests still New. */
export function RequestTabs({ active, counts, onChange }: {
  active: string;
  counts: Record<string, number>;
  onChange: (type: string) => void;
}) {
  const t = useTranslations("admin.requests");
  const labels = useTranslations("admin.requests.types");
  const tabs: { value: string; label: string; count: number; Icon?: LucideIcon }[] = [
    { value: "", label: t("types.All"), count: Object.values(counts).reduce((sum, value) => sum + value, 0) },
    ...REQUEST_TYPES.map((type) => ({
      value: type,
      label: labels(type),
      count: counts[type] ?? 0,
      Icon: REQUEST_TYPE_ICONS[type]
    }))
  ];
  return (
    <div role="group" aria-label={t("tabsLabel")} className="flex max-w-full flex-wrap gap-1 rounded-md border border-border bg-surface p-1">
      {tabs.map(({ value, label, count, Icon }) => (
        <button
          key={value || "all"}
          type="button"
          aria-pressed={active === value}
          onClick={() => onChange(value)}
          className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 text-small transition-colors duration-120 ease-standard motion-reduce:transition-none ${
            active === value ? "bg-primary font-semibold text-on-primary" : "font-medium text-text-2 hover:bg-surface-3 hover:text-text"
          }`}
        >
          {Icon ? <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
          {label}
          {count > 0 ? (
            <span aria-label={t("newCount", { count })}>
              <Badge tone="warning" appearance={active === value ? "solid" : "soft"}>
                {count}
              </Badge>
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
