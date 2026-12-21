"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { FullScreenScannerView } from "@/components/ds/FullScreenScannerView";
import { ICON_STROKE } from "@/components/ds/variants";
import { checkPhoneScannerStatus, pushCodeToPc } from "@/lib/scanner-bridge-api";

/**
 * Standalone zero-login full-screen mobile scanner paired to a staff PC via a 15-minute 256-bit QR token.
 * Can ONLY push scanned serial strings to the paired PC session — zero access to admin data or settings.
 */
export function RemoteScannerPage({ token }: { token: string }) {
  const t = useTranslations("remoteScanner");
  const [state, setState] = useState<"checking" | "ready" | "expired" | "invalid" | "full" | "offline">("checking");
  const [lastSent, setLastSent] = useState<string | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const verify = useCallback(async () => {
    try {
      const status = await checkPhoneScannerStatus(token);
      return status?.active ? "ready" as const : "expired" as const;
    } catch {
      return "offline" as const;
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    void verify().then(status => { if (active) setState(status); });
    return () => { active = false; };
  }, [verify]);

  async function handleScannedCode(code: string) {
    try {
      const res = await pushCodeToPc(token, code);
      if (typeof res === "string") {
        setState(res);
        return;
      }
      setSentCount(count => count + 1);
      setLastSent(t("sent", { code: res.code }));
    } catch {
      // A dropped response can hide a successful scan. Never replay the code automatically.
      setState("offline");
    }
  }

  if (state === "checking") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-6 text-center text-text">
        <p className="m-0 text-body font-semibold">{t("checking")}</p>
      </div>
    );
  }

  if (state !== "ready") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-6">
        <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-6 text-center shadow-md">
          <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-warning-soft text-warning">
            <AlertTriangle className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
          <h1 className="m-0 text-h3 font-bold text-text">
            {t(`${state}Title`)}
          </h1>
          <p className="m-0 text-small text-text-2">
            {t(state)}
          </p>
          {state !== "full" && <Button type="button" variant="outline" iconStart={RefreshCw} onClick={() => {
            setLastSent(null);
            setState("checking");
            void verify().then(setState);
          }}>
            {t("retry")}
          </Button>}
        </div>
      </div>
    );
  }

  return (
    <FullScreenScannerView
      onScan={(code) => void handleScannedCode(code)}
      continuous
      subtitle={sentCount > 0 ? t("count", { count: sentCount }) : t("connected")}
      lastSentBanner={lastSent}
    />
  );
}
