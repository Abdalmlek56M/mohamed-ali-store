"use client";

import { History } from "lucide-react";
import { useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatDateTimeFull } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { AuditStory } from "../audit/AuditStory";
import { fetchEntries } from "../audit/audit-api";
import { ArrowEndIcon, RefreshIcon } from "@/components/ds/icons";
import { cardClass } from "@/components/ds/Card";
import { Button } from "../kit/Button";

/** The item's change history from the data-change log: when, who, what kind of change and which fields; each entry opens in the log. */
export function StockItemHistory({ itemId }: { itemId: string }) {
  const t = useTranslations("admin.inventory.history");
  const locale = useLocale();
  const { state, reload } = useLoad(useCallback(() => fetchEntries({ entity: "stock_items", entityId: itemId, page: 1 }), [itemId]));

  return (
    <section className={cardClass({ className: "gap-3" })}>
      <h2 className="m-0 flex items-center gap-2 font-display text-h3 font-bold text-text">
        <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-link"><History size={19} aria-hidden /></span>{t("title")}
      </h2>
      {state.status === "loading" ? <div role="status" aria-label={t("loading")} className="h-24 animate-pulse rounded-xl bg-surface-2" /> : null}
      {state.status === "error" ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="m-0 text-sm font-bold">{t("failed")}</p>
          <Button size="sm" icon={RefreshIcon} onClick={reload}>{t("retry")}</Button>
        </div>
      ) : null}
      {state.status === "ready" && state.data.items.length === 0 ? <p className="m-0 text-sm text-text-3">{t("empty")}</p> : null}
      {state.status === "ready" && state.data.items.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {state.data.items.map((entry) => (
            <li key={entry.id}>
              <Link
                href={`/admin/audit?entry=${entry.id}`}
                className="flex min-h-11 items-start justify-between gap-3 rounded-xl border border-border bg-surface-2 px-3 py-2 hover:border-border-strong"
              >
                <span className="flex min-w-0 flex-col gap-1">
                  <AuditStory entry={entry} />
                  <time dateTime={entry.occurredAtUtc} className="text-xs text-text-3">{formatDateTimeFull(entry.occurredAtUtc, locale)}</time>
                </span>
                <ArrowEndIcon size={16} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
