"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { unwrap } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { refreshSession, type SessionUser } from "@/features/auth/session-store";
import { browserApi } from "@/lib/api/browser";
import { profileErrors, toProfileRequest, type ProfileField } from "./profile-rules";

/** Name and mobile; saved to the account, and the shared session is refreshed so the greeting updates. */
export function ProfileForm({ user }: { user: SessionUser }) {
  const t = useTranslations("account.profile.form");
  const [form, setForm] = useState({ fullName: user.fullName, phone: user.phoneNumber ?? "" });
  const [errors, setErrors] = useState<ProfileField[]>([]);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed">("idle");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = profileErrors(form);
    setErrors(found);
    if (found.length > 0) return;
    setState("busy");
    try {
      await unwrap(browserApi().PATCH("/api/v1/identity/profile", { body: toProfileRequest(form) }));
      await refreshSession();
      setState("saved");
    } catch {
      setState("failed");
    }
  }

  const error = (field: ProfileField) => (errors.includes(field) ? t(`errors.${field}`) : undefined);

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("fullName")} name="fullName" value={form.fullName} onChange={(event) => setForm((f) => ({ ...f, fullName: event.target.value }))} autoComplete="name" required error={error("fullName")} />
        <TextField
          label={t("phone")} name="phone" type="tel" dir="ltr" value={form.phone} onChange={(event) => setForm((f) => ({ ...f, phone: event.target.value }))}
          autoComplete="tel" placeholder="01xxxxxxxxx" helper={t("phoneNote")} error={error("phone")}
        />
      </div>
      {state === "saved" ? <Alert tone="success">{t("saved")}</Alert> : null}
      {state === "failed" ? <Alert tone="danger">{t("failed")}</Alert> : null}
      <div>
        <Button type="submit" loading={state === "busy"}>{t("save")}</Button>
      </div>
    </form>
  );
}
