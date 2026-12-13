"use client";

import { History, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { ICON_STROKE } from "@/components/ds/variants";
import { PageHeader } from "../kit/PageHeader";
import { useUrlFilters } from "../kit/use-url-filters";
import { ChangesView } from "./ChangesView";
import { AUDIT_FILTERS, AUDIT_VIEWS, auditView, type AuditView } from "./audit-rules";
import { SecurityView } from "./SecurityView";

const VIEW_ICON: Record<AuditView, typeof History> = {
  changes: History,
  security: ShieldAlert
};

/** ADM-Audit: the data-change log and the sign-in/security log, switched by `view` in the URL. Read only. */
export function AuditScreen() {
  const t = useTranslations("admin.audit");
  const { values, set } = useUrlFilters(AUDIT_FILTERS);
  const view = auditView(values.view);

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <div role="tablist" aria-label={t("viewLabel")} className="inline-flex gap-1 rounded-sm border border-border bg-surface p-1">
            {AUDIT_VIEWS.map((entry) => {
              const Icon = VIEW_ICON[entry];
              const active = view === entry;
              return (
                <button
                  key={entry}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => set({ view: entry, entry: "" })}
                  className={`inline-flex h-9 items-center gap-2 rounded-xs px-3.5 text-small transition-colors duration-120 ease-standard ${
                    active ? "bg-primary font-semibold text-on-primary" : "font-medium text-text-2 hover:bg-surface-2 hover:text-text"
                  }`}
                >
                  <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span>{t(`views.${entry}`)}</span>
                </button>
              );
            })}
          </div>
        }
      />
      {view === "changes" ? <ChangesView values={values} set={set} /> : <SecurityView values={values} set={set} />}
    </>
  );
}
