"use client";

import { Globe, Mail, Unlink, type LucideIcon } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { STEP_UP_HEADER, unwrap } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { GoogleButton } from "@/features/auth/GoogleButton";
import { browserApi } from "@/lib/api/browser";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchLoginMethods } from "./account-api";
import { LoadBoundary } from "./LoadBoundary";
import { StepUpCode } from "./StepUpCode";

function Method({ icon: Icon, name, status, action }: { icon: LucideIcon; name: string; status: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border p-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-link">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-col items-start gap-0.5">
          <b className="text-body font-semibold text-text">{name}</b>
          <span className="break-all text-small text-text-2">{status}</span>
        </div>
      </div>
      {action}
    </li>
  );
}

/** Email code is always on; Google can be linked (after a security code) or unlinked (after a confirmation). */
export function LoginMethods() {
  const t = useTranslations("account.profile.methods");
  const { state, reload } = useLoad(fetchLoginMethods);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [unlinking, setUnlinking] = useState(false);
  const [failed, setFailed] = useState(false);
  const onCredential = useCallback((idToken: string) => setPendingToken(idToken), []);

  async function link(code: string) {
    await unwrap(browserApi().POST("/api/v1/identity/login-methods/google", { body: { idToken: pendingToken }, headers: { [STEP_UP_HEADER]: code } }));
    setPendingToken(null);
    reload();
  }

  async function unlink() {
    setUnlinking(false);
    setFailed(false);
    try {
      await unwrap(browserApi().DELETE("/api/v1/identity/login-methods/google"));
      reload();
    } catch {
      setFailed(true);
    }
  }

  return (
    <LoadBoundary state={state} reload={reload}>
      {(methods) => (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-2">
            <Method icon={Mail} name={t("emailCode")} status={<Badge tone="success">{t("on")}</Badge>} />
            <Method
              icon={Globe}
              name="Google"
              status={methods.googleEmail ? <bdi dir="ltr">{methods.googleEmail}</bdi> : t("notLinked")}
              action={methods.googleEmail ? <Button variant="outline" size="sm" iconStart={Unlink} onClick={() => setUnlinking(true)}>{t("unlink")}</Button> : undefined}
            />
          </ul>
          {failed ? <Alert tone="danger">{t("unlinkFailed")}</Alert> : null}
          {!methods.googleEmail && pendingToken === null ? <GoogleButton onCredential={onCredential} /> : null}
          {pendingToken !== null ? <StepUpCode onConfirm={link} onCancel={() => setPendingToken(null)} /> : null}
          <ConfirmDialog
            open={unlinking}
            onClose={() => setUnlinking(false)}
            onConfirm={() => void unlink()}
            title={t("unlinkTitle")}
            description={t("unlinkText")}
            confirmLabel={t("unlink")}
          />
        </div>
      )}
    </LoadBoundary>
  );
}
