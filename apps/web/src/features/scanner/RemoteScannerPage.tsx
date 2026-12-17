"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { Button } from "@/components/ds/Button";
import { FullScreenScannerView } from "@/components/ds/FullScreenScannerView";
import { ICON_STROKE } from "@/components/ds/variants";
import { checkPhoneScannerStatus, pushCodeToPc } from "@/lib/scanner-bridge-api";

/**
 * Standalone zero-login full-screen mobile scanner paired to a staff PC via a 15-minute 256-bit QR token.
 * Can ONLY push scanned serial strings to the paired PC session — zero access to admin data or settings.
 */
export function RemoteScannerPage({ token }: { token: string }) {
  const locale = useLocale();
  const isAr = locale === "ar";
  const [state, setState] = useState<"checking" | "ready" | "expired">("checking");
  const [lastSent, setLastSent] = useState<string | null>(null);
  const [sentCount, setSentCount] = useState(0);

  const verify = useCallback(async () => {
    setState("checking");
    const status = await checkPhoneScannerStatus(token).catch(() => null);
    setState(status?.active ? "ready" : "expired");
  }, [token]);

  useEffect(() => {
    let active = true;
    void checkPhoneScannerStatus(token)
      .catch(() => null)
      .then((status) => {
        if (!active) return;
        setState(status?.active ? "ready" : "expired");
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleScannedCode(code: string) {
    const res = await pushCodeToPc(token, code).catch(() => null);
    if (!res) {
      setState("expired");
      return;
    }
    setSentCount((c) => c + 1);
    setLastSent(
      isAr ? `تم الإرسال للكمبيوتر فوراً: ${res.code}` : `Sent to PC instantly: ${res.code}`
    );
  }

  if (state === "checking") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-black p-6 text-center text-white">
        <p className="m-0 text-body font-semibold">{isAr ? "جاري الاتصال بالكمبيوتر..." : "Connecting to PC..."}</p>
      </div>
    );
  }

  if (state === "expired") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-6">
        <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-6 text-center shadow-md">
          <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-warning-soft text-warning">
            <AlertTriangle className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
          <h1 className="m-0 text-h3 font-bold text-text">
            {isAr ? "انتهت جلسة المسح" : "Scanner Session Expired"}
          </h1>
          <p className="m-0 text-small text-text-2">
            {isAr
              ? "انتهت صلاحية رابط الربط أو تم إغلاقه من الكمبيوتر. اضغط «بالموبايل (QR)» على الكمبيوتر لإنشاء رمز جديد."
              : "This pairing link expired or was closed on the PC. Tap 'Phone QR' on the PC to create a new code."}
          </p>
          <Button type="button" variant="outline" iconStart={RefreshCw} onClick={() => void verify()}>
            {isAr ? "إعادة الفحص" : "Retry"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <FullScreenScannerView
      onScan={(code) => void handleScannedCode(code)}
      continuous
      subtitle={
        sentCount > 0
          ? isAr ? `متصل بالكمبيوتر · تم إرسال ${sentCount}` : `Paired with PC · ${sentCount} sent`
          : isAr ? "متصل بالكمبيوتر — امسح أي باركود للإرسال فوراً" : "Paired with PC — scan any barcode to beam instantly"
      }
      lastSentBanner={lastSent}
    />
  );
}
