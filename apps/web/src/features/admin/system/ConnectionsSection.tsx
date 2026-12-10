"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { useLoad } from "@/lib/hooks/use-load";
import { GOOGLE_SIGN_IN_ENABLED } from "@/features/auth/GoogleButton";
import { CheckIcon, AlertIcon } from "@/components/ui/icons";
import { SectionCard } from "./SectionCard";
import { fetchConnections } from "./system-api";
import { backupState, googleState } from "./system-rules.ts";

/** One line of the card: a tick (or a warning) in front of the name, its state and what to do about it. */
function Line({ ok, title, text }: { ok: boolean; title: string; text: string }) {
  const Icon = ok ? CheckIcon : AlertIcon;
  return (
    <li className="flex items-start gap-3">
      <span className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full ${ok ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
        <Icon size={16} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-bold">{title}</span>
        <span className="text-sm text-ink-muted">{text}</span>
      </span>
    </li>
  );
}

/** What is connected to this store (Google sign-in, real email, backup copies), each with what to do when it is not; read-only, nothing secret. */
export function ConnectionsSection() {
  const t = useTranslations("admin.system.connections");
  const { state } = useLoad(useCallback(() => fetchConnections(), []));
  if (state.status !== "ready") return null;
  const google = googleState(state.data.googleSignIn, GOOGLE_SIGN_IN_ENABLED);
  const backups = backupState(state.data.backupDestinations);
  const email = state.data.email ? "connected" : "off";

  return (
    <SectionCard title={t("title")} hint={t("hint")}>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        <Line ok={google === "connected"} title={`${t("google.name")} — ${t(`states.${google}`)}`} text={t(`google.${google}`)} />
        <Line ok={email === "connected"} title={`${t("email.name")} — ${t(`states.${email}`)}`} text={t(`email.${email}`)} />
        <Line ok={backups === "connected"} title={`${t("backups.name")} — ${t(`states.${backups}`)}`} text={t(`backups.${backups}`)} />
      </ul>
    </SectionCard>
  );
}
