"use client";

import { useTranslations } from "next-intl";
import { ApiError } from "@mas/api-client";
import { useRef, useState } from "react";
import { Button } from "../kit/Button";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { SelectField } from "../kit/SelectField";
import { TextField } from "../kit/TextField";
import { useSubmit } from "../kit/use-submit";
import { saveBeneficiary, type Beneficiary } from "./commissions-api";
import { kinds } from "./commission-rules";

export function BeneficiaryDialog({ person, onClose, onSaved }: {
  person?: Beneficiary; onClose: () => void; onSaved: (person: Beneficiary) => void;
}) {
  const t = useTranslations("admin.commissions");
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const submit = useSubmit();
  const [kind, setKind] = useState(person?.kind ?? "");
  const [name, setName] = useState(person?.name ?? "");
  const [phone, setPhone] = useState(person?.phone ?? "");
  const [notes, setNotes] = useState(person?.notes ?? "");
  const [active, setActive] = useState(person?.isActive ?? true);
  const valid = !!name.trim() && kinds.some(value => value === kind);

  function save() {
    if (submit.busy || !valid) return;
    void submit.run(async () => {
      const body = {
        name: name.trim(), kind, phone: phone.trim() || null, notes: notes.trim() || null, isActive: active,
        userAccountId: person?.userAccountId ?? null, rowVersion: person?.rowVersion ?? null
      };
      const signature = JSON.stringify(body);
      if (!person && attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
      try {
        onSaved(await saveBeneficiary({ ...body, idempotencyKey: attempt.current?.key }, person?.id));
      } catch (error) {
        if (error instanceof ApiError && error.problem.code === "IDEMPOTENCY_KEY_CONFLICT")
          throw new ApiError(409, { title: t("keyConflict") });
        throw error;
      }
    }, t("saved"));
  }

  return (
    <Dialog title={t(person ? "editPerson" : "newPerson")} open onClose={() => { if (!submit.busy) onClose(); }}>
      <form className="flex flex-col gap-4" onSubmit={event => { event.preventDefault(); save(); }}>
        <TextField name="name" label={t("name")} value={name} onChange={setName} maxLength={160} required error={submit.errors.fields.name} />
        <SelectField name="kind" label={t("kind")} value={kind} onChange={setKind}
          options={[{ value: "", label: t("choose"), disabled: true }, ...kinds.map(value => ({ value, label: t(value) }))]} />
        <TextField name="phone" label={t("phone")} value={phone} onChange={setPhone} type="tel" ltr maxLength={32} error={submit.errors.fields.phone} />
        <TextField name="notes" label={t("notes")} value={notes} onChange={setNotes} maxLength={500} error={submit.errors.fields.notes} />
        {person && <label className="flex min-h-11 items-center gap-2 text-small">
          <input type="checkbox" className="size-5 accent-primary" checked={active} onChange={e => setActive(e.target.checked)} />{t("active")}
        </label>}
        <p className="m-0 text-small text-text-2">{t("personHint")}</p>
        <FormMessage message={submit.errors.general ?? null} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" disabled={submit.busy} onClick={onClose}>{t("cancel")}</Button>
          <Button variant="primary" loading={submit.busy} disabled={!valid} type="submit">{t("save")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
