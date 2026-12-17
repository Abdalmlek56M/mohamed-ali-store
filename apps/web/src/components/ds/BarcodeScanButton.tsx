"use client";

import { ScanBarcode } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useLocale } from "next-intl";
import { Button } from "./Button";
import { FullScreenScannerView } from "./FullScreenScannerView";
import { cx, ICON_STROKE } from "./variants";

interface BarcodeScanButtonProps {
  /** Called with the normalized serial/barcode value as soon as a scan completes. */
  onScan: (code: string) => void;
  /** Accessible button label. */
  label?: string;
  /** Keep full-screen camera open after each scan for rapid-fire batch scanning. */
  continuous?: boolean;
  /** Optional className for layout alignment. */
  className?: string;
  disabled?: boolean;
}

/**
 * Trigger button that opens the full-screen pro barcode/serial scanner.
 * Automatically enables the secure "Phone QR Bridge" tab on Admin & Cashier screens so staff working on a PC
 * can scan 10+ parts with any phone camera and see them appear on the PC screen instantaneously.
 */
export function BarcodeScanButton({ onScan, label, continuous = false, className, disabled }: BarcodeScanButtonProps) {
  const locale = useLocale();
  const isAr = locale === "ar";
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const buttonLabel = label ?? (isAr ? "مسح الباركود / السيريال" : "Scan barcode / serial");
  const isStaffRoute = Boolean(pathname && /(^|\/)(admin|cashier)(\/|$)/.test(pathname));

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-label={buttonLabel}
        title={buttonLabel}
        className={cx("rounded-xl", className)}
      >
        <ScanBarcode className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        <span className="hidden sm:inline">{isAr ? "سكان" : "Scan"}</span>
      </Button>

      {open ? (
        <FullScreenScannerView
          onScan={onScan}
          onClose={() => setOpen(false)}
          continuous={continuous}
          enablePhoneBridge={isStaffRoute}
        />
      ) : null}
    </>
  );
}
