"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { TextField } from "@/features/admin/kit/TextField";
import { CheckIcon, ShieldIcon, TrashIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { SectionCard } from "./SectionCard";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchResetDependencies, resetData, type ResetResult } from "./system-api";
import { canReset, RESET_CONFIRM, RESET_SECTIONS, resetWarnings, toggleResetSection, type ResetSection as Section } from "./system-rules.ts";

type Step = "closed" | "pick" | "type";

/**
 * The guided data reset: "تصفير البيانات" opens the list of what can be reset; the owner ticks items and presses تأكيد; a second
 * dialog asks them to type تصفير or reset; only then the reset runs (and the server still asks for the email code and its own word).
 */
export function ResetSection() {
  const t = useTranslations("admin.system.reset");
  const submit = useSubmit();
  const [step, setStep] = useState<Step>("closed");
  const [selected, setSelected] = useState<Section[]>([]);
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<ResetResult | null>(null);

  function close() {
    setStep("closed");
    setSelected([]);
    setTyped("");
  }

  async function reset() {
    if (!canReset(selected, typed)) return;
    await submit.run(async (headers) => {
      setResult(await resetData(selected, RESET_CONFIRM, headers));
      close();
    }, t("done"));
  }

  return (
    <SectionCard title={t("title")} hint={t("hint")} danger>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="danger" icon={TrashIcon} onClick={() => { setResult(null); setStep("pick"); }}>{t("open")}</Button>
        <p className="m-0 text-xs text-text-3">{t("stepUpNote")}</p>
      </div>
      <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-3">
        <span className="mt-0.5 shrink-0 text-primary"><ShieldIcon size={16} /></span>
        <span>{t("auditProtectedNote")}</span>
      </div>
      {result ? <p role="status" className="m-0 rounded-xl bg-surface-2 px-3 py-2 text-sm font-bold">{t("result", { rows: result.rowsDeleted })}</p> : null}

      <Dialog open={step === "pick"} onClose={close} title={t("pickTitle")}>
        {step === "pick" ? <ResetPicker selected={selected} setSelected={setSelected} close={close} onContinue={() => setStep("type")} /> : null}
      </Dialog>

      <Dialog open={step === "type"} onClose={close} title={t("typeTitle")}>
        <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void reset(); }}>
          <p className="m-0 text-sm text-text-3">{t("typeBody")}</p>
          <ul className="m-0 flex list-none flex-col gap-1 rounded-xl bg-surface-2 p-3 text-sm font-bold">
            {selected.map((section) => <li key={section}>{t(`options.${section}.title`)}</li>)}
          </ul>
          <TextField label={t("typeLabel")} name="confirm" autoComplete="off" value={typed} onChange={setTyped} error={submit.errors.fields.confirm} />
          <FormMessage message={submit.errors.general ?? submit.errors.fields.sections ?? null} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => { setTyped(""); setStep("pick"); }}>{t("back")}</Button>
            <Button type="submit" variant="danger" icon={TrashIcon} loading={submit.busy} disabled={!canReset(selected, typed)}>{t("button")}</Button>
          </div>
        </form>
      </Dialog>
      {submit.dialog}
    </SectionCard>
  );
}

function ResetPicker({ selected, setSelected, close, onContinue }: {
  selected: Section[];
  setSelected: (sections: Section[]) => void;
  close: () => void;
  onContinue: () => void;
}) {
  const t = useTranslations("admin.system.reset");
  const { state } = useLoad(fetchResetDependencies);
  const warnings = state.status === "ready" ? resetWarnings(selected, state.data) : [];
  const ready = state.status === "ready" && selected.length > 0 && warnings.length === 0;
  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); if (ready) onContinue(); }}>
      <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
        <legend className="mb-2 text-sm text-text-3">{t("sections")}</legend>
        {RESET_SECTIONS.map((section) => (
          <label key={section} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl p-2 text-sm hover:bg-surface-2 has-[:checked]:bg-surface-2">
            <input type="checkbox" checked={selected.includes(section)} onChange={() => setSelected(toggleResetSection(selected, section))} className="mt-0.5 size-4 accent-error" />
            <span className="flex flex-col gap-0.5">
              <span className="font-bold">{t(`options.${section}.title`)}</span>
              <span className="text-xs text-text-3">{t(`options.${section}.body`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {state.status === "loading" ? <p role="status" className="m-0 text-sm">{t("checking")}</p> : null}
      {state.status === "error" ? <FormMessage message={t("checkFailed")} /> : null}
      {warnings.length > 0 ? (
        <ul role="status" className="m-0 grid gap-2 rounded-xl bg-surface-2 p-3 ps-7 text-sm font-medium">
          {warnings.map(key => <li key={key}>{t(key)}</li>)}
        </ul>
      ) : null}
      <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-xs text-text-3">
        <span className="mt-0.5 shrink-0 text-primary"><ShieldIcon size={15} /></span>
        <span>{t("auditProtectedNote")}</span>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={close}>{t("cancel")}</Button>
        <Button type="submit" variant="danger" icon={CheckIcon} disabled={!ready}>{t("confirm")}</Button>
      </div>
    </form>
  );
}
