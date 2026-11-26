"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/ui/field-class";
import { useSession } from "@/features/auth/use-session";
import { isEgyptMobile } from "@/features/requests/request-fields";
import { submitRequest, type SubmitOutcome } from "@/features/requests/submit-request";
import { Link } from "@/i18n/navigation";
import { latinNumber } from "@/lib/digits";

export interface InlineNotifyTarget {
  itemCode?: string;
  modelName: string;
  condition?: "New" | "Used" | null;
}

export interface InlineNotifyMeProps {
  target: InlineNotifyTarget;
  /** Used on `/[locale]/kit` so previewing confirmation state does not write a request to the live DB. */
  demoOnly?: boolean;
  className?: string;
}

/**
 * Single-line "بلّغني عند التوفر" control (`brief.md §4.1`):
 * Sits inside the product ticket in place of the add button:
 * phone field + one button on one line; after sending, the line becomes a plain confirmation. No dialog.
 * Visitors type phone only (`name: null`); signed-in customers pass their profile name automatically.
 */
export function InlineNotifyMe({ target, demoOnly = false, className = "" }: InlineNotifyMeProps) {
  const t = useTranslations("notify");
  const session = useSession();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const cleaned = latinNumber(phone).trim();
    if (!isEgyptMobile(cleaned)) {
      setError(t("errors.phone"));
      return;
    }
    setError(null);

    if (demoOnly) {
      setOutcome({ status: "sent", code: "REQ-DEMO", photoUploadToken: null });
      return;
    }

    setBusy(true);
    const signedInUser = session.status === "signedIn" ? session.user : null;
    const autoName = signedInUser?.fullName?.trim() || null;
    const autoEmail = signedInUser?.email?.trim() || null;

    const next = await submitRequest("NotifyMe", {
      name: autoName,
      phone: cleaned,
      email: autoEmail,
      condition: target.condition ?? null,
      ...(target.itemCode ? { itemCode: target.itemCode } : { modelName: target.modelName })
    });
    setOutcome(next);
    setBusy(false);
  }

  if (outcome?.status === "sent") {
    return (
      <div
        role="status"
        className={`fade-instant flex min-h-11 items-center rounded-sm border-s-4 border-s-cyan bg-panel-raised px-3.5 py-2 text-sm font-bold text-fg ${className}`}
      >
        {t("sentInline")}
      </div>
    );
  }

  if (outcome?.status === "conflict") {
    return (
      <div
        role="status"
        className={`fade-instant flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-sm border-s-4 border-s-blue bg-panel-raised px-3.5 py-2 text-sm font-bold text-fg ${className}`}
      >
        <span>{t("availableNow")}</span>
        <Link
          href={`/products?search=${encodeURIComponent(target.modelName)}`}
          className="font-extrabold text-blue-text decoration-2 underline-offset-4 hover:underline"
        >
          {t("seeAvailable")}
        </Link>
      </div>
    );
  }

  const serverError = outcome ? t(outcome.status === "invalid" ? "errors.invalid" : "errors.failed") : null;
  const shownError = error ?? serverError;

  return (
    <form onSubmit={onSubmit} noValidate className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-stretch gap-2">
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          value={phone}
          onChange={(event) => {
            setPhone(latinNumber(event.target.value));
            if (error) setError(null);
          }}
          placeholder="01xxxxxxxxx"
          aria-label={t("phone")}
          aria-invalid={shownError ? true : undefined}
          className={`${fieldClass} min-w-0 flex-1 text-start price-num`}
        />
        <Button type="submit" variant="primary" loading={busy}>
          {t("submit")}
        </Button>
      </div>
      {shownError ? (
        <span role="alert" className="text-xs font-bold text-danger-text">
          {shownError}
        </span>
      ) : null}
    </form>
  );
}
