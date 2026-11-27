"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ApiError, unwrap } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Dialog } from "@/components/ds/Dialog";
import { TextField } from "@/components/ds/TextField";
import { normalizeCode } from "@/features/auth/auth-rules";
import { browserApi } from "@/lib/api/browser";

interface StepUpCodeProps {
  /** Runs the protected action with the code; it throws when the action fails. */
  onConfirm: (code: string) => Promise<void>;
  onCancel: () => void;
}

/** Security changes ask for a fresh code emailed to the person: a dialog that first sends it, then takes it and confirms. */
export function StepUpCode({ onConfirm, onCancel }: StepUpCodeProps) {
  const t = useTranslations("account.stepUp");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"send" | "wrong" | "failed" | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (!sent || secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((left) => Math.max(0, left - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [sent, secondsLeft]);

  async function send(again = false) {
    setBusy(true);
    setProblem(null);
    try {
      await unwrap(browserApi().POST("/api/v1/identity/step-up/request"));
      setSent(true);
      setCode("");
      setSecondsLeft(60);
      setResent(again);
    } catch {
      setProblem("send");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      await onConfirm(code);
    } catch (error) {
      setProblem(error instanceof ApiError && error.status === 403 ? "wrong" : "failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onCancel}
      size="sm"
      title={t("title")}
      description={sent ? t("sent") : t("intro")}
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>{t("cancel")}</Button>
          {sent ? (
            <Button loading={busy} disabled={code.length !== 6} onClick={() => void confirm()}>{t("confirm")}</Button>
          ) : (
            <Button loading={busy} onClick={() => void send()}>{t("send")}</Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        {sent ? (
          <>
            <TextField
              label={t("code")} name="stepUpCode" dir="ltr" inputMode="numeric" maxLength={6} value={code}
              onChange={(event) => setCode(normalizeCode(event.target.value))} autoComplete="one-time-code" helper={t("spam")}
            />
            <Button variant="link" size="sm" disabled={busy || secondsLeft > 0} onClick={() => void send(true)} className="self-start">
              {secondsLeft > 0 ? t("resendIn", { seconds: secondsLeft }) : t("resend")}
            </Button>
          </>
        ) : null}
        {resent ? <Alert tone="success">{t("resent")}</Alert> : null}
        {problem ? <Alert tone="danger">{t(`errors.${problem}`)}</Alert> : null}
      </div>
    </Dialog>
  );
}
