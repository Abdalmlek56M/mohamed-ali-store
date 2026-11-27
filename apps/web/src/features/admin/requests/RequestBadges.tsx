"use client";

import { useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { REQUEST_TYPES, requestStatusKey, requestTypeKey, type RequestStatusKey } from "./request-labels";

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
  return <Badge tone="neutral">{t(requestTypeKey(type))}</Badge>;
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
  const tabs: { value: string; label: string; count: number }[] = [
    { value: "", label: t("types.All"), count: Object.values(counts).reduce((sum, value) => sum + value, 0) },
    ...REQUEST_TYPES.map((type) => ({
      value: type,
      label: labels(type),
      count: counts[type] ?? 0
    }))
  ];
  return (
    <div role="group" aria-label={t("tabsLabel")} className="flex max-w-full flex-wrap gap-1 rounded-md border border-border bg-surface p-1">
      {tabs.map((tab) => (
        <button
          key={tab.value || "all"}
          type="button"
          aria-pressed={active === tab.value}
          onClick={() => onChange(tab.value)}
          className={`flex h-9 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 text-small transition-colors duration-120 ease-standard ${
            active === tab.value ? "bg-primary font-semibold text-on-primary" : "font-medium text-text-2 hover:bg-surface-3 hover:text-text"
          }`}
        >
          {tab.label}
          {tab.count > 0 ? (
            <span aria-label={t("newCount", { count: tab.count })}>
              <Badge tone="warning" appearance={active === tab.value ? "solid" : "soft"}>
                {tab.count}
              </Badge>
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
