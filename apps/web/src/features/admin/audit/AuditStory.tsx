"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatEgp, joinValues } from "@/lib/format";
import type { AuditEntry } from "./audit-api";
import { auditStory, isMoneyField, type AuditValue } from "./audit-rules";
import { useAuditLabels } from "./use-audit-labels";

/** One sentence in both the timeline and the detail header. The full diff stays behind disclosure. */
export function AuditStory({ entry }: { entry: AuditEntry }) {
  const t = useTranslations("admin.audit");
  const labels = useAuditLabels();
  const locale = useLocale();
  const { key, primary, rows, title, current } = auditStory(entry);
  const fallback = entry.entity === "stock_items" ? t("story.item") : entry.entity === "products"
    ? t("story.product") : t("story.record", { entity: labels.entity(entry.entity) });
  const field = primary?.field ?? "";
  function value(v?: AuditValue) {
    if (v?.kind === "yes" || v?.kind === "no") return t(`diff.${v.kind}`);
    if (v?.kind !== "text") return "";
    return isMoneyField(field) && /^-?\d+(\.\d+)?$/.test(v.text)
      ? formatEgp(Number(v.text), locale) : labels.value(entry.entity, field, v.text);
  }
  const names = rows.map(row => labels.field(row.field)).filter((name, i) => name !== rows[i]?.field).slice(0, 3);
  return (
    <span className="block min-w-0 leading-relaxed [overflow-wrap:anywhere]">
      {t.rich(`story.${key === "edit" && field === "Price" ? "price" : key}`, {
        actor: entry.actorName || labels.actor(entry.actorKind), subject: title ?? fallback,
        field: field ? labels.field(field) : "", before: value(primary?.before), after: value(primary?.after),
        who: text => <bdi className="font-bold text-text">{text}</bdi>,
        what: text => <bdi className="font-semibold text-text">{text}</bdi>,
        old: text => <bdi className="whitespace-normal font-medium tabular-nums text-text-2">{text}</bdi>,
        now: text => <bdi className="font-bold tabular-nums text-link">{text}</bdi>
      })}
      {primary && rows.length > 1 ? <span className="ms-1 text-caption text-text-2">{t("story.more", { count: rows.length - 1 })}</span> : null}
      {key === "Updated" && names.length ? <span className="block text-small text-text-2">{t("story.fields", { fields: joinValues(names, locale) })}</span> : null}
      {current ? <span className="block text-caption text-text-3">{t("story.current")}</span> : null}
    </span>
  );
}
