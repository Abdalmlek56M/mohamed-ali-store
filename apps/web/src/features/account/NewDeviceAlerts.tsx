"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { unwrap } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Switch } from "@/components/ds/Switch";
import { browserApi } from "@/lib/api/browser";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchNewDeviceAlerts } from "./account-api";
import { LoadBoundary } from "./LoadBoundary";

function Toggle({ initial }: { initial: boolean }) {
  const t = useTranslations("account.profile.alerts");
  const [enabled, setEnabled] = useState(initial);
  const [failed, setFailed] = useState(false);

  async function change(next: boolean) {
    setFailed(false);
    try {
      const saved = await unwrap(browserApi().PUT("/api/v1/identity/settings/new-device-alerts", { body: { enabled: next } }));
      setEnabled(saved?.enabled ?? next);
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Switch label={t("label")} helper={t("helper")} checked={enabled} onChange={(event) => void change(event.target.checked)} />
      {failed ? <Alert tone="danger">{t("failed")}</Alert> : null}
    </div>
  );
}

/** "Email me when someone signs in from a new device." */
export function NewDeviceAlerts() {
  const { state, reload } = useLoad(fetchNewDeviceAlerts);
  return <LoadBoundary state={state} reload={reload}>{(setting) => <Toggle initial={setting.enabled} />}</LoadBoundary>;
}
