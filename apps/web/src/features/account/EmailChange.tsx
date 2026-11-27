"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { STEP_UP_HEADER, unwrap } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { isEmail } from "@/features/requests/request-fields";
import { OrderFact, OrderFacts } from "@/features/tracking/OrderSection";
import { browserApi } from "@/lib/api/browser";
import { StepUpCode } from "./StepUpCode";

type Step = "closed" | "email" | "code" | "done";

/** Shows the email on the account and changes it: new address, then an emailed code in a dialog, then a confirmation link goes to the new address. */
export function EmailChange({ email }: { email: string }) {
  const t = useTranslations("account.profile.email");
  const [step, setStep] = useState<Step>("closed");
  const [next, setNext] = useState("");
  const [invalid, setInvalid] = useState(false);

  async function request(code: string) {
    await unwrap(browserApi().POST("/api/v1/identity/email-change/request", { body: { newEmail: next.trim() }, headers: { [STEP_UP_HEADER]: code } }));
    setStep("done");
  }

  function proceed(event: React.FormEvent) {
    event.preventDefault();
    const valid = isEmail(next);
    setInvalid(!valid);
    if (valid) setStep("code");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <OrderFacts>
          <OrderFact label={t("label")}>
            <bdi dir="ltr">{email}</bdi>
          </OrderFact>
        </OrderFacts>
        {step === "closed" || step === "done" ? (
          <Button variant="outline" size="sm" iconStart={Pencil} onClick={() => { setNext(""); setStep("email"); }}>{t("change")}</Button>
        ) : null}
      </div>
      {step === "done" ? <Alert tone="success">{t("sent")}</Alert> : null}
      {step === "email" || step === "code" ? (
        <form onSubmit={proceed} noValidate className="flex flex-col gap-3">
          <TextField label={t("newEmail")} name="newEmail" type="email" dir="ltr" autoComplete="email" value={next} onChange={(event) => setNext(event.target.value)} error={invalid ? t("invalid") : undefined} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit">{t("continue")}</Button>
            <Button variant="outline" onClick={() => setStep("closed")}>{t("cancel")}</Button>
          </div>
        </form>
      ) : null}
      {step === "code" ? <StepUpCode onConfirm={request} onCancel={() => setStep("email")} /> : null}
    </div>
  );
}
