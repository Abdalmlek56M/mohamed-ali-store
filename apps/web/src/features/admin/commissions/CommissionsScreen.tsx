"use client";

import { BadgePercent, BookOpenText, BriefcaseBusiness, ChevronRight, Handshake, Search, UserPlus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { PAGE_ICON, PAGE_SURFACE } from "@/components/ds/variants";
import { canManageCommissions, canViewCommissions, searchText } from "./commission-rules";
import { Button } from "../kit/Button";
import { SectionCard } from "../kit/SectionCard";
import { TextField } from "../kit/TextField";
import { useAdminQuery } from "../kit/use-admin-query";
import { usePermissions } from "../use-permissions";
import { BeneficiaryDialog } from "./BeneficiaryDialog";
import { CommissionStatement } from "./CommissionStatement";
import { beneficiaries, type Beneficiary } from "./commissions-api";

const listPeople = (signal: AbortSignal) => beneficiaries(signal, true);

export function CommissionsScreen() {
  const t = useTranslations("admin.commissions");
  const { has } = usePermissions();
  const canView = canViewCommissions(has);
  const canManage = canManageCommissions(has);
  const { state, retry } = useAdminQuery(canView ? listPeople : null);
  const [editing, setEditing] = useState<Beneficiary | "new" | null>(null);
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [inactive, setInactive] = useState(false);
  const [limit, setLimit] = useState(30);
  const origin = useRef<HTMLButtonElement | null>(null);
  const term = searchText(search);
  const people = state.status === "ready" ? state.data : [];
  const rows = people.filter(person => (person.isActive || inactive) &&
    searchText(person.name + " " + (person.phone ?? "")).includes(term));
  const current = people.find(person => person.id === selected);
  if (!canView) return null;

  return (
    <>
      <header className={`${PAGE_SURFACE} flex flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6 ${current ? "max-lg:sr-only" : ""}`}>
        <div className="flex items-center gap-3">
          <span className={PAGE_ICON}>
            <BadgePercent size={26} aria-hidden />
          </span>
          <h1 className="font-display text-h1 font-bold text-text">{t("title")}</h1>
        </div>
        {canManage && <Button className={`max-sm:w-full ${current ? "max-lg:hidden" : ""}`} variant="primary" icon={UserPlus}
          onClick={() => setEditing("new")}>{t("newPerson")}</Button>}
      </header>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(17rem,0.95fr)_minmax(0,2fr)]">
        <SectionCard title={t("people")} icon={Users} className={current ? "max-lg:hidden" : ""}
          actions={state.status === "ready" && <span className="rounded-full bg-surface-2 px-3 py-1 font-price text-small font-semibold text-text-2">{rows.length}</span>}>
          <TextField name="q" type="search" label={t("search")} value={search} startIcon={Search}
            onChange={value => { setSearch(value); setLimit(30); }} />
          <label className="-my-2 flex min-h-11 items-center gap-2 text-small text-text-2">
            <input type="checkbox" className="size-4 accent-primary" checked={inactive}
              onChange={event => { setInactive(event.target.checked); setLimit(30); }} />{t("includeInactive")}
          </label>
          {state.status === "loading" ? <span role="status">{t("loading")}</span> :
            state.status === "error" ? <div role="alert">{t("error")} <Button onClick={retry}>{t("retry")}</Button></div> :
            !rows.length ? <span className="text-small text-text-2">{t(people.length ? "noMatch" : "empty")}</span> : (
              <div className="-mx-2 flex flex-col gap-1 border-t border-border pt-2 lg:max-h-[56vh] lg:overflow-y-auto">
                {rows.slice(0, limit).map(person => (
                  <button key={person.id} type="button" aria-pressed={selected === person.id}
                    onClick={event => { origin.current = event.currentTarget; setSelected(person.id); }}
                    className="flex w-full items-center gap-3 rounded-xl border border-transparent p-2.5 text-start transition-colors hover:bg-surface-2 aria-pressed:border-primary/35 aria-pressed:bg-primary-soft aria-pressed:text-link">
                    <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full ${person.kind === "Employee" ? "bg-primary-soft text-link" : "bg-success-soft text-success"}`}>
                      {person.kind === "Employee" ? <BriefcaseBusiness size={19} /> : <Handshake size={20} />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="font-semibold [overflow-wrap:anywhere]"><bdi>{person.name}</bdi></span>
                      <span className="text-caption text-text-2 [overflow-wrap:anywhere]">
                        {t(person.kind === "Employee" ? "Employee" : "Broker")}
                        {person.phone && <> · <bdi dir="ltr">{person.phone}</bdi></>}{!person.isActive && <> · {t("inactive")}</>}
                      </span>
                    </span>
                    <ChevronRight size={17} aria-hidden className="shrink-0 rtl:rotate-180" />
                  </button>
                ))}
                {limit < rows.length && <Button variant="ghost" onClick={() => setLimit(limit + 30)}>{t("more")}</Button>}
              </div>
            )}
        </SectionCard>
        {current ? <CommissionStatement key={current.id} person={current} onEdit={() => setEditing(current)} onBack={() => {
          setSelected("");
          requestAnimationFrame(() => origin.current?.focus());
        }} /> :
          <div className="hidden min-h-80 flex-col items-center justify-center gap-3 rounded-2xl bg-surface p-8 text-center ring-1 ring-border/60 lg:flex">
            <BookOpenText className="mb-1 rounded-2xl bg-primary-soft p-4 text-link" size={64} aria-hidden />
            <h2 className="font-display text-h2 font-bold">{t("statement")}</h2>
            <p className="m-0 max-w-sm text-body text-text-2">{t("select")}</p>
          </div>}
      </div>
      {canManage && editing && <BeneficiaryDialog person={editing === "new" ? undefined : editing} onClose={() => setEditing(null)}
        onSaved={person => {
          setSelected(person.id);
          setEditing(null);
          setSearch("");
          if (!person.isActive) setInactive(true);
          retry();
        }} />}
    </>
  );
}
