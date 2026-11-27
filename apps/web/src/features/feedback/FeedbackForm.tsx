"use client";

import { AlertCircle, CheckCircle2, Lightbulb, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { Textarea } from "@/components/ds/Textarea";
import { TextField } from "@/components/ds/TextField";
import { loginHref } from "@/features/auth/auth-rules";
import { useSession } from "@/features/auth/use-session";
import { submitRequest, type SubmitOutcome } from "@/features/requests/submit-request";
import { usePathname } from "@/i18n/navigation";
import { blankToNull, feedbackProblems, FEEDBACK_KINDS, MAX_MESSAGE, MAX_SUBJECT, type FeedbackField, type FeedbackKind } from "./feedback-rules";

const KIND_ICONS = { Complaint: AlertCircle, Suggestion: Lightbulb } as const;

/**
 * One form for a complaint or a suggestion. It lands in the admin inbox; the store's written answer shows in the customer's account
 * (under "my own requests"), so a signed-in visitor gets their name, phone and email filled in.
 */
export function FeedbackForm() {
  const t = useTranslations("feedback");
  const session = useSession();
  const pathname = usePathname();
  const user = session.status === "signedIn" ? session.user : null;
  const [kind, setKind] = useState<FeedbackKind>("Complaint");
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

  const values = { name: name ?? user?.fullName ?? "", phone: phone ?? user?.phoneNumber ?? "", email: email ?? user?.email ?? "", message };
  const fieldError = (field: FeedbackField) => (problems.includes(field) ? t(`errors.${field}`) : undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
        subject: blankToNull(subject),
        itemCode: blankToNull(reference),
        message: values.message.trim()
      })
    );
    setBusy(false);
  }

  if (outcome?.status === "sent") {
    return (
      <div className="flex flex-col items-start gap-4 rounded-md border border-border bg-surface p-6">
        <Badge tone="success" icon={CheckCircle2}>
          {t(`sent.${kind}`)}
        </Badge>
        <h2 className="font-display text-h3 text-text">{t("sent.title")}</h2>
        {outcome.code ? (
          <p className="text-body text-text-2">
            {t("sent.code")}{" "}
            <span dir="ltr" className="font-price font-bold text-text">
              {outcome.code}
            </span>
          </p>
        ) : null}
        <p className="text-body text-text-2">{t(user ? "sent.replyInAccount" : "sent.replyByPhone")}</p>
        {user ? (
          <Button href="/account/requests" variant="primary">
            {t("sent.open")}
          </Button>
        ) : (
          <Button href={loginHref(pathname)} variant="primary">
            {t("sent.signIn")}
          </Button>
        )}
      </div>
    );
  }

  return (
    <form
      aria-label={t("label")}
      onSubmit={submit}
      noValidate
      className="grid grid-cols-1 gap-4 rounded-md border border-border bg-surface p-5 sm:grid-cols-2 sm:p-6"
    >
      <fieldset className="grid grid-cols-1 gap-3 border-0 p-0 sm:col-span-2 sm:grid-cols-2">
        <legend className="mb-2 text-small font-medium text-text">{t("kind")}</legend>
        {FEEDBACK_KINDS.map((value) => (
          <ChoiceTile
            key={value}
            name="kind"
            value={value}
            icon={KIND_ICONS[value]}
            title={t(`kinds.${value}`)}
            description={t(`kindNotes.${value}`)}
            checked={kind === value}
            onChange={() => setKind(value)}
          />
        ))}
      </fieldset>

      <TextField
        label={t("name")}
        name="name"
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
        placeholder="01xxxxxxxxx"
        required
        value={values.phone}
        onChange={(event) => setPhone(event.target.value)}
        error={fieldError("phone")}
      />
      <TextField
        label={t("email")}
        name="email"
        type="email"
        dir="ltr"
        autoComplete="email"
        value={values.email}
        onChange={(event) => setEmail(event.target.value)}
        error={fieldError("email")}
        wrapperClassName="sm:col-span-2"
      />
      <TextField
        label={t("subject")}
        name="subject"
        value={subject}
        onChange={(event) => setSubject(event.target.value)}
        maxLength={MAX_SUBJECT}
        wrapperClassName="sm:col-span-2"
      />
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
        helper={t("messageHint")}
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
