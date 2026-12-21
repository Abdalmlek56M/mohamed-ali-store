"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { DateField } from "../kit/DateField";
import { EXPENSE_PERIODS, type ExpensePeriod } from "./expense-rules";

/** This month / last month / this year / a custom range (two dates and "show"). */
export function ExpensePeriodSwitch({ period, from, to, onChange }: {
  period: ExpensePeriod;
  from: string;
  to: string;
  onChange: (changes: { period: ExpensePeriod; from?: string; to?: string }) => void;
}) {
  const t = useTranslations("admin.expenses.period");
  const [draft, setDraft] = useState({ from, to });
  const draftValid = Boolean(draft.from && draft.to && draft.from <= draft.to);

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div role="group" aria-label={t("label")} className="grid w-full min-w-0 grid-cols-2 gap-1 rounded-2xl border border-border bg-surface p-1 sm:inline-flex sm:w-auto sm:flex-wrap">
        {EXPENSE_PERIODS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={period === key}
            onClick={() => onChange(key === "custom" ? { period: key } : { period: key, from: "", to: "" })}
            className={`min-h-11 rounded-xl px-3 text-small transition-colors duration-150 ease-standard motion-reduce:transition-none ${
              period === key ? "bg-primary font-semibold text-on-primary" : "font-medium text-text-2 hover:bg-surface-3 hover:text-text"
            }`}
          >
            {t(key)}
          </button>
        ))}
      </div>
      {period === "custom" ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (draftValid) onChange({ period, ...draft });
          }}
        >
          <div className="w-40">
            <DateField label={t("from")} name="periodFrom" max={draft.to || undefined} value={draft.from} onChange={(next) => setDraft({ ...draft, from: next })} />
          </div>
          <div className="w-40">
            <DateField label={t("to")} name="periodTo" min={draft.from || undefined} value={draft.to} onChange={(next) => setDraft({ ...draft, to: next })} />
          </div>
          <Button type="submit" variant="primary" size="md" iconStart={Check} disabled={!draftValid}>
            {t("apply")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
