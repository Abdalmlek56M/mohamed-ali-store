"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { Select } from "@/components/ds/Select";
import { Sheet } from "@/components/ds/Sheet";
import { TextField } from "@/components/ds/TextField";
import { addressErrors, governorateOptions, type AddressField, type AddressForm, type GovernorateOption } from "./address-form";

interface AddressFormViewProps {
  initial: AddressForm;
  /** Edit shows "Edit address" as the title, add shows "New address". */
  editing: boolean;
  governorates: readonly GovernorateOption[];
  busy: boolean;
  failed: boolean;
  onSubmit: (form: AddressForm) => void;
  onCancel: () => void;
}

/** The add / edit address form in a dialog (a drawer on phones); invalid required fields are flagged on submit. */
export function AddressFormView({ initial, editing, governorates, busy, failed, onSubmit, onCancel }: AddressFormViewProps) {
  const t = useTranslations("account.addresses");
  const locale = useLocale();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<AddressField[]>([]);
  const set = <K extends keyof AddressForm>(key: K, value: AddressForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const error = (field: AddressField) => (errors.includes(field) ? t(`errors.${field}`) : undefined);
  const text = (key: Exclude<keyof AddressForm, "isDefault" | "governorate">) => ({
    name: key,
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => set(key, event.target.value)
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = addressErrors(form);
    setErrors(found);
    if (found.length === 0) onSubmit(form);
  }

  return (
    <Sheet
      open
      onClose={onCancel}
      title={editing ? t("editTitle") : t("add")}
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>{t("cancel")}</Button>
          <Button loading={busy} onClick={() => formRef.current?.requestSubmit()}>{t("save")}</Button>
        </>
      }
    >
      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4 pb-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t("label")} {...text("label")} placeholder={t("labelPlaceholder")} required error={error("label")} />
          <TextField label={t("recipientName")} {...text("recipientName")} autoComplete="name" required error={error("recipientName")} />
          <TextField label={t("phone")} {...text("phone")} type="tel" dir="ltr" autoComplete="tel" placeholder="01xxxxxxxxx" required error={error("phone")} />
          <Select label={t("governorate")} name="governorate" value={form.governorate} onChange={(event) => set("governorate", event.target.value)} required error={error("governorate")}>
            {[{ value: "", label: t("governoratePlaceholder") }, ...governorateOptions(governorates, form.governorate, locale)].map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </Select>
          <TextField label={t("city")} {...text("city")} required error={error("city")} />
          <TextField label={t("street")} {...text("street")} autoComplete="street-address" required error={error("street")} />
          <TextField label={t("building")} {...text("building")} />
          <TextField label={t("floor")} {...text("floor")} />
          <TextField label={t("apartment")} {...text("apartment")} />
          <TextField label={t("landmark")} {...text("landmark")} />
        </div>
        <Checkbox label={t("makeDefault")} checked={form.isDefault} onChange={(event) => set("isDefault", event.target.checked)} />
        {failed ? <p role="alert" className="text-small text-danger">{t("saveFailed")}</p> : null}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </form>
    </Sheet>
  );
}
