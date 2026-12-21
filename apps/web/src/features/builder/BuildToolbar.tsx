import { ArrowRight, CircuitBoard, List, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { TextField } from "@/components/ds/TextField";
import { formatEgp } from "@/lib/format";
import { budgetBalance } from "./builder-view-rules";

interface Props {
  budget: string;
  setBudget: (value: string) => void;
  repair: boolean;
  list: boolean;
  onList: (show: boolean) => void;
  total: number | null;
  next: string | null;
  onNext: () => void;
}

export function BuildToolbar({ budget, setBudget, repair, list, onList, total, next, onNext }: Props) {
  const t = useTranslations("builder.workspace");
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const invalid = budget.trim() !== "" && budgetBalance(budget, 0) === null;
  const balance = total === null ? null : budgetBalance(budget, total);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("view")} className="flex items-center gap-1 rounded-xl bg-surface p-1 shadow-xs ring-1 ring-border">
          <IconButton label={t("map")} icon={CircuitBoard} aria-pressed={!list} onClick={() => onList(false)} variant={list ? "ghost" : "primary"} className="size-11 rounded-lg" />
          <IconButton label={t("list")} icon={List} aria-pressed={list} onClick={() => onList(true)} variant={list ? "primary" : "ghost"} className="size-11 rounded-lg" />
        </div>
        <IconButton icon={Wallet} label={t("budgetToggle")} aria-expanded={editing} onClick={() => setEditing(!editing)} variant={editing ? "secondary" : "outline"} className="size-11 rounded-xl" />
        {next && total !== null ? (
          <Button onClick={onNext} iconEnd={ArrowRight} flipIconEnd className="ms-auto min-h-11 rounded-xl max-sm:h-auto max-sm:min-w-0 max-sm:flex-1 max-sm:whitespace-normal max-sm:px-2 max-sm:py-2 max-sm:text-small max-sm:[&>svg]:hidden">{t(repair ? "reviewSlot" : "next", { slot: next })}</Button>
        ) : null}
      </div>
      {editing || balance !== null || invalid ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-2 sm:px-3">
          {editing ? <TextField label={t("budget")} hideLabel placeholder={t("budget")} inputMode="decimal" wrapperClassName="w-40 sm:w-56" value={budget}
            onChange={(event) => setBudget(event.target.value)} onClear={() => setBudget("")} maxLength={12} /> : null}
          {invalid && <span role="status" className="text-small font-medium text-danger">{t("invalidBudget")}</span>}
          {balance !== null ? (
            <span role="status" className={balance < 0 ? "text-small font-bold text-warning" : "text-small font-bold text-text"}>
              {t(balance < 0 ? "over" : "remaining", { amount: formatEgp(Math.abs(balance), locale) })}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
