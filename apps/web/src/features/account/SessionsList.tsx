"use client";

import { LogOut, Monitor } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { unwrap, type Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { browserApi } from "@/lib/api/browser";
import { formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchSessions } from "./account-api";
import { LoadBoundary } from "./LoadBoundary";

type Session = Schemas["IdentitySessionView"];
/** What the open confirmation is about: one device, or every device but this one. */
type Pending = { kind: "one"; session: Session } | { kind: "others" } | null;

/** The devices signed in to this account: sign one out, or all the others at once, each after a confirmation. */
export function SessionsList() {
  const t = useTranslations("account.profile.sessions");
  const locale = useLocale();
  const { state, reload } = useLoad(fetchSessions);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<Pending>(null);

  async function confirm() {
    const current = pending;
    setPending(null);
    if (!current) return;
    setFailed(false);
    try {
      await unwrap(
        current.kind === "one"
          ? browserApi().DELETE("/api/v1/identity/sessions/{id}", { params: { path: { id: current.session.id } } })
          : browserApi().DELETE("/api/v1/identity/sessions/others")
      );
      reload();
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {failed ? <Alert tone="danger">{t("failed")}</Alert> : null}
      <LoadBoundary state={state} reload={reload}>
        {(sessions) => (
          <>
            <ul className="flex flex-col gap-2">
              {sessions.map((session) => (
                <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-surface-3 text-text-2">
                      <Monitor className="size-5" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-2 text-body font-semibold text-text">
                        {session.browser} — {session.device}
                        {session.isCurrent ? <Badge tone="brand">{t("current")}</Badge> : null}
                      </span>
                      <span className="text-small text-text-2">{t("lastActive")} {formatDateTime(session.lastActivityAtUtc, locale)}</span>
                    </div>
                  </div>
                  {session.isCurrent ? null : (
                    <Button variant="outline" size="sm" iconStart={LogOut} onClick={() => setPending({ kind: "one", session })}>{t("signOut")}</Button>
                  )}
                </li>
              ))}
            </ul>
            {sessions.some((session) => !session.isCurrent) ? (
              <div>
                <Button variant="outline" iconStart={LogOut} onClick={() => setPending({ kind: "others" })}>{t("signOutOthers")}</Button>
              </div>
            ) : null}
          </>
        )}
      </LoadBoundary>
      <ConfirmDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        onConfirm={() => void confirm()}
        title={pending?.kind === "others" ? t("signOutOthers") : t("signOut")}
        description={pending?.kind === "one" ? t("confirmOne", { device: `${pending.session.browser} — ${pending.session.device}` }) : t("confirmOthers")}
        confirmLabel={t("confirmLabel")}
      />
    </div>
  );
}
