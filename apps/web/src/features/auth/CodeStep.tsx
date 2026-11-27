"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { TextField } from "@/components/ds/TextField";
import { formatCountdown, maskEmail, normalizeCode } from "./auth-rules";

interface CodeStepProps {
  email: string;
  /** Seconds until a new code may be requested, counted from `sentAt`. */
  resendAfterSeconds: number;
  /** Changes with every code that is sent, restarting the countdown. */
  sentAt: number;
  busy: boolean;
  error: string | null;
  /** The code can no longer work: only "send a new code" is useful. */
  codeDead: boolean;
  onSubmit: (code: string, rememberDevice: boolean) => void;
  onResend: () => void;
  onChangeEmail: () => void;
}

export function CodeStep({ email, resendAfterSeconds, sentAt, busy, error, codeDead, onSubmit, onResend, onChangeEmail }: CodeStepProps) {
  const t = useTranslations("auth.code");
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(true);
  const secondsLeft = useCountdown(resendAfterSeconds, sentAt);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (code.length === 6) onSubmit(code, remember);
  }

  function resend() {
    setCode("");
    onResend();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <Button type="button" variant="ghost" size="sm" iconStart={Pencil} onClick={onChangeEmail} className="-ms-3 self-start">
        {t("changeEmail")}
      </Button>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-h2 text-text">{t("title")}</h1>
        <p className="text-body text-text-2">
          {t.rich("sentTo", {
            email: () => <bdi dir="ltr" className="font-price font-semibold text-text">{maskEmail(email)}</bdi>
          })}
        </p>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <TextField
        label={t("label")}
        name="code"
        dir="ltr"
        value={code}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus
        size="lg"
        onChange={(event) => setCode(normalizeCode(event.target.value))}
        className="text-center font-price text-h3 tracking-widest"
      />
      <Button type="submit" size="lg" loading={busy} disabled={code.length < 6 || codeDead} fullWidth>
        {busy ? t("submitting") : t("submit")}
      </Button>
      <Checkbox checked={remember} onChange={(event) => setRemember(event.target.checked)} label={t("remember")} />
      <div className="flex justify-center text-small">
        {secondsLeft > 0 ? (
          <span className="text-text-2">
            {t.rich("resendIn", { time: () => <bdi dir="ltr" className="font-price font-semibold tabular-nums text-text">{formatCountdown(secondsLeft)}</bdi> })}
          </span>
        ) : (
          <Button type="button" variant="link" onClick={resend} disabled={busy}>
            {t("resend")}
          </Button>
        )}
      </div>
    </form>
  );
}

/** Whole seconds left until `sentAt + seconds`, ticking once a second. */
function useCountdown(seconds: number, sentAt: number): number {
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil(seconds - (Date.now() - sentAt) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [seconds, sentAt]);

  return left;
}
