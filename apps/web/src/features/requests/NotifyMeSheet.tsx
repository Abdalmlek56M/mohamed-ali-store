"use client";

import { Layers, Package, Repeat } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { Sheet } from "@/components/ds/Sheet";
import { TextField } from "@/components/ds/TextField";
import { isEgyptMobile, isEmail } from "./request-fields";
import { submitRequest, type SubmitOutcome } from "./submit-request";

export interface NotifyTarget {
  /** The MA code of the sold-out item (the server finds its model). */
  itemCode?: string;
  /** Shown to the customer, and sent as the model when there is no item code. */
  modelName: string;
}

interface NotifyMeSheetProps {
  open: boolean;
  onClose: () => void;
  target: NotifyTarget;
}

type Errors = Partial<Record<"name" | "phone" | "email", string>>;

/** "Any" is sent as no condition: any new or used item of the model ends the wait. */
const CONDITIONS = ["Any", "New", "Used"] as const;
type Condition = (typeof CONDITIONS)[number];

const CONDITION_ICONS = { Any: Layers, New: Package, Used: Repeat } as const;

/** "بلغني لما يتوفر": phone required, email optional. Handles the "available now" answer (409) and success. */
export function NotifyMeSheet({ open, onClose, target }: NotifyMeSheetProps) {
  const t = useTranslations("notify");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [condition, setCondition] = useState<Condition>("Any");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {};
    if (name.trim().length < 2) found.name = t("errors.name");
    if (!isEgyptMobile(phone)) found.phone = t("errors.phone");
    if (email.trim() && !isEmail(email)) found.email = t("errors.email");
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    setOutcome(
      await submitRequest("NotifyMe", {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        condition: condition === "Any" ? null : condition,
        ...(target.itemCode ? { itemCode: target.itemCode } : { modelName: target.modelName })
      })
    );
    setBusy(false);
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("title")}>
      {outcome?.status === "sent" ? (
        <Alert tone="success">{t("sent", { model: target.modelName })}</Alert>
      ) : outcome?.status === "conflict" ? (
        <Alert
          tone="info"
          action={
            <Button
              href={`/products?search=${encodeURIComponent(target.modelName)}`}
              variant="outline"
              size="sm"
              onClick={onClose}
            >
              {t("seeAvailable")}
            </Button>
          }
        >
          {t("availableNow")}
        </Alert>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <p dir="auto" className="text-small font-medium text-text-2 [unicode-bidi:isolate]">
            {target.modelName}
          </p>
          <div className="flex flex-col gap-1.5">
            <span className="text-small font-medium text-text">{t("condition")}</span>
            <div role="radiogroup" aria-label={t("condition")} className="grid grid-cols-3 gap-2">
              {CONDITIONS.map((value) => (
                <ChoiceTile
                  key={value}
                  name="notify-condition"
                  value={value}
                  icon={CONDITION_ICONS[value]}
                  title={t(`conditions.${value}`)}
                  checked={condition === value}
                  onChange={() => setCondition(value)}
                />
              ))}
            </div>
          </div>
          <TextField
            label={t("name")}
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
            error={errors.name}
          />
          <TextField
            label={t("phone")}
            name="phone"
            type="tel"
            dir="ltr"
            autoComplete="tel"
            placeholder="01xxxxxxxxx"
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            error={errors.phone}
          />
          <TextField
            label={t("email")}
            name="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            placeholder="name@gmail.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email}
          />
          {outcome ? (
            <Alert tone="danger">{t(outcome.status === "invalid" ? "errors.invalid" : "errors.failed")}</Alert>
          ) : null}
          <Button type="submit" variant="primary" loading={busy} fullWidth>
            {t("submit")}
          </Button>
          <p className="text-caption text-text-3">{t("note")}</p>
        </form>
      )}
    </Sheet>
  );
}
