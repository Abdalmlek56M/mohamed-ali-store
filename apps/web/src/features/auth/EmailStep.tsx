"use client";

import { Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Divider } from "@/components/ds/Divider";
import { TextField } from "@/components/ds/TextField";
import { GOOGLE_SIGN_IN_ENABLED, GoogleButton } from "./GoogleButton";

interface EmailStepProps {
  initialEmail: string;
  busy: boolean;
  error: string | null;
  onSubmit: (email: string) => void;
  onGoogle: (idToken: string) => void;
}

export function EmailStep({ initialEmail, busy, error, onSubmit, onGoogle }: EmailStepProps) {
  const t = useTranslations("auth.email");
  const [email, setEmail] = useState(initialEmail);
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed.includes("@")) return setInvalid(true);
    setInvalid(false);
    onSubmit(trimmed);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-h2 text-text">{t("title")}</h1>
        <p className="text-body text-text-2">{t("subtitle")}</p>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {GOOGLE_SIGN_IN_ENABLED ? (
        <>
          <GoogleButton onCredential={onGoogle} />
          <Divider label={t("or")} />
        </>
      ) : null}
      <TextField
        label={t("label")}
        name="email"
        type="email"
        dir="ltr"
        autoComplete="email"
        startIcon={Mail}
        placeholder={t("placeholder")}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={invalid ? t("invalid") : undefined}
      />
      <Button type="submit" size="lg" loading={busy} fullWidth>
        {busy ? t("sending") : t("send")}
      </Button>
      <p className="text-center text-caption text-text-3">{t("hint")}</p>
    </form>
  );
}
