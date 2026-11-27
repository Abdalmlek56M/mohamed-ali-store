"use client";

import { Star } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { unwrap } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Textarea } from "@/components/ds/Textarea";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { browserApi } from "@/lib/api/browser";
import { OrderSection } from "./OrderSection";

const SCORES = [1, 2, 3, 4, 5] as const;

/** One to five stars and an optional comment; once sent (or already rated) it only shows the score. */
export function RatingForm({ token, canRate, score }: { token: string; canRate: boolean; score: number | null }) {
  const t = useTranslations("tracking.rating");
  const [chosen, setChosen] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState<number | null>(score);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (chosen === null) return;
    setBusy(true);
    setFailed(false);
    try {
      await unwrap(browserApi().POST("/api/v1/track/{token}/rating", {
        params: { path: { token } }, body: { score: chosen, comment: comment.trim() || null }
      }));
      setSent(chosen);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  if (sent !== null) {
    return (
      <Alert tone="success">
        {score === null ? t("thanks") : t("already")} <bdi dir="ltr" className="font-price font-semibold tabular-nums">{sent}/5</bdi>
      </Alert>
    );
  }
  if (!canRate) return null;

  return (
    <form onSubmit={submit}>
      <OrderSection title={t("title")}>
        <fieldset className="flex gap-1">
          <legend className="sr-only">{t("title")}</legend>
          {SCORES.map((value) => (
            <label key={value} className="relative cursor-pointer">
              <input type="radio" name="score" value={value} checked={chosen === value} onChange={() => setChosen(value)} className="peer sr-only" />
              <span className="sr-only">{t("scoreOf", { score: value })}</span>
              <Star
                aria-hidden="true"
                strokeWidth={ICON_STROKE}
                className={cx(
                  "size-9 rounded-xs p-0.5 transition-colors duration-120 ease-standard peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus",
                  chosen !== null && value <= chosen ? "fill-warning text-warning" : "text-text-3 hover:text-warning"
                )}
              />
            </label>
          ))}
        </fieldset>
        <Textarea label={t("comment")} hideLabel placeholder={t("comment")} rows={3} value={comment} onChange={(event) => setComment(event.target.value)} />
        {failed ? <Alert tone="danger">{t("failed")}</Alert> : null}
        <Button type="submit" loading={busy} disabled={chosen === null} className="self-start">{t("submit")}</Button>
      </OrderSection>
    </form>
  );
}
