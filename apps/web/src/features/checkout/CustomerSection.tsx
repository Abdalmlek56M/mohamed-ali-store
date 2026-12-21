"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { TextField } from "@/components/ds/TextField";
import { CheckoutSection, useFieldError, type SectionProps } from "./form-parts";

/** Name, mobile (+ WhatsApp tick), optional email with its confirmation; guests can sign in without leaving the page. */
export function CustomerSection({ form, set, errors, showLogin, onLogin }: SectionProps & { showLogin: boolean; onLogin: () => void }) {
  const t = useTranslations("checkout.customer");
  const error = useFieldError(errors);

  return (
    <CheckoutSection number={1} title={t("title")}>
      {showLogin ? (
        <Alert
          tone="info"
          action={
            <Button variant="outline" size="sm" onClick={onLogin}>
              {t("login")}
            </Button>
          }
        >
          {t("haveAccount")}
        </Alert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("name")} name="name" value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" required error={error("name")} />
        <TextField
          label={t("phone")} name="phone" type="tel" dir="ltr" autoComplete="tel" placeholder="01xxxxxxxxx" required
          value={form.phone} onChange={(e) => set("phone", e.target.value)} error={error("phone")}
        />
      </div>
      <Checkbox
        label={t("whatsApp")} name="phoneHasWhatsApp" checked={form.phoneHasWhatsApp}
        onChange={(e) => {
          set("phoneHasWhatsApp", e.target.checked);
          if (e.target.checked) set("whatsAppNumber", "");
        }}
      />
      {form.phoneHasWhatsApp ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t("whatsAppNumber")} name="whatsAppNumber" type="tel" dir="ltr" autoComplete="tel" placeholder="01xxxxxxxxx"
            value={form.whatsAppNumber} onChange={(e) => set("whatsAppNumber", e.target.value)} error={error("whatsAppNumber")}
          />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("email")} name="email" type="email" dir="ltr" autoComplete="email"
          value={form.email} onChange={(e) => set("email", e.target.value)} error={error("email")}
        />
        {form.email.trim() ? (
          <TextField
            label={t("emailConfirm")} name="emailConfirm" type="email" dir="ltr" autoComplete="off"
            value={form.emailConfirm} onChange={(e) => set("emailConfirm", e.target.value)} error={error("emailConfirm")}
          />
        ) : null}
      </div>
      <p className="text-caption text-text-3">{t("note")}</p>
    </CheckoutSection>
  );
}
