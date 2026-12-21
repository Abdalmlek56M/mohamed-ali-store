"use client";

import { CheckCircle2, Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { Textarea } from "@/components/ds/Textarea";
import { TextField } from "@/components/ds/TextField";
import { ICON_STROKE } from "@/components/ds/variants";
import { useSession } from "@/features/auth/use-session";
import { FEEDBACK_KIND_ICONS } from "@/features/requests/feedback-kind-icons";
import { submitRequest, type SubmitOutcome } from "@/features/requests/submit-request";
import { blankToNull, feedbackProblems, FEEDBACK_KINDS, MAX_MESSAGE, MAX_SUBJECT, type FeedbackField, type FeedbackKind } from "./feedback-rules";

/**
 * One form for a site issue, complaint or suggestion. It lands in the admin inbox; the store's written answer shows in the customer's account
 * (under "my own requests"), so a signed-in visitor gets their name, phone and email filled in.
 */
export function FeedbackForm() {
  const t = useTranslations("feedback");
  const session = useSession();
  const user = session.status === "signedIn" ? session.user : null;
  const [kind, setKind] = useState<FeedbackKind>("Support");
  // A field the visitor has not touched shows the account's value; touching it takes over.
  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [reference, setReference] = useState("");
  const [message, setMessage] = useState("");
  const [problems, setProblems] = useState<FeedbackField[]>([]);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);

  const receipt = useRef<HTMLHeadingElement>(null);
  const code = outcome?.status === "sent" ? outcome.code : null;
  useEffect(() => {
    if (code) receipt.current?.focus();
  }, [code]);

  const values = { name: name ?? user?.fullName ?? "", phone: phone ?? user?.phoneNumber ?? "", email: email ?? user?.email ?? "", message };
  const fieldError = (field: FeedbackField) => (problems.includes(field) ? t(`errors.${field}`) : undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setOutcome(null);
    const found = feedbackProblems(values);
    setProblems(found);
    if (found.length > 0) {
      const form = event.currentTarget;
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setBusy(true);
    setOutcome(
      await submitRequest(kind, {
        name: values.name.trim(),
        phone: values.phone.trim(),
        email: blankToNull(values.email),
        subject: kind === "Support" ? null : blankToNull(subject),
        source: "feedback",
        itemCode: blankToNull(reference),
        message: values.message.trim()
      })
    );
    setBusy(false);
  }

  if (code) {
    return (
      <section aria-labelledby="feedback-receipt-title" className="flex flex-col items-start gap-5 rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-success-soft text-success">
            <CheckCircle2 className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
          <h2 id="feedback-receipt-title" ref={receipt} tabIndex={-1} className="font-display text-h3 font-bold text-text">
            {t(`sent.${kind}`)}
          </h2>
        </div>
        <dl className="grid w-full gap-1 rounded-xl bg-surface-2 px-4 py-3">
          <dt className="text-small text-text-2">{t("sent.code")}</dt>
          <dd className="m-0 min-w-0 font-mono text-h3 font-bold text-text">
            <bdi dir="ltr">{code}</bdi>
          </dd>
        </dl>
        {session.status !== "loading" ? <p className="text-body text-text-2">{t(user ? "sent.replyInAccount" : "sent.replyByPhone")}</p> : null}
        {user ? (
          <Button href="/account/requests" variant="primary" className="max-sm:w-full">
            {t("sent.open")}
          </Button>
        ) : null}
      </section>
    );
  }

  return (
    <form
      aria-label={t("label")}
      onSubmit={submit}
      noValidate
      className="grid grid-cols-1 gap-4 rounded-md border border-border bg-surface p-5 sm:grid-cols-2 sm:p-6"
    >
      <fieldset className="grid min-w-0 grid-cols-1 gap-3 border-0 p-0 sm:col-span-2 md:grid-cols-3" disabled={busy}>
        <legend className="mb-2 text-small font-medium text-text">{t("kind")}</legend>
        {FEEDBACK_KINDS.map((value) => (
          <ChoiceTile
            key={value}
            name="kind"
            value={value}
            icon={FEEDBACK_KIND_ICONS[value]}
            title={t(`kinds.${value}`)}
            description={t(`kindNotes.${value}`)}
            checked={kind === value}
            onChange={() => { setKind(value); setOutcome(null); }}
          />
        ))}
      </fieldset>

      <TextField
        label={t("name")}
        name="name"
        maxLength={120}
        value={values.name}
        onChange={(event) => setName(event.target.value)}
        autoComplete="name"
        required
        error={fieldError("name")}
      />
      <TextField
        label={t("phone")}
        name="phone"
        type="tel"
        dir="ltr"
        autoComplete="tel"
        required
        value={values.phone}
        onChange={(event) => setPhone(event.target.value)}
        error={fieldError("phone")}
      />
      <TextField
        label={t("email")}
        name="email"
        maxLength={255}
        type="email"
        dir="ltr"
        autoComplete="email"
        value={values.email}
        onChange={(event) => setEmail(event.target.value)}
        error={fieldError("email")}
        wrapperClassName="sm:col-span-2"
      />
      {kind !== "Support" && <TextField
        label={t("subject")}
        name="subject"
        value={subject}
        onChange={(event) => setSubject(event.target.value)}
        maxLength={MAX_SUBJECT}
        wrapperClassName="sm:col-span-2"
      />}
      <TextField
        label={t("reference")}
        name="reference"
        dir="ltr"
        value={reference}
        onChange={(event) => setReference(event.target.value)}
        maxLength={40}
        wrapperClassName="sm:col-span-2"
      />
      <Textarea
        label={t("message")}
        name="message"
        rows={6}
        required
        maxLength={MAX_MESSAGE}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        helper={t(kind === "Support" ? "supportHint" : "messageHint")}
        error={fieldError("message")}
        wrapperClassName="sm:col-span-2"
      />
      {outcome ? (
        <Alert tone="danger" className="sm:col-span-2">
          {t(outcome.status === "invalid" ? "errors.invalid" : "errors.failed")}
        </Alert>
      ) : null}
      <Button type="submit" variant="primary" size="lg" iconStart={Send} loading={busy} fullWidth className="sm:col-span-2">
        {t("submit")}
      </Button>
    </form>
  );
}
