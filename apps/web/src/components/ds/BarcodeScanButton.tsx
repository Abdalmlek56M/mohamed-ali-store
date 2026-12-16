"use client";

import { Camera, ScanBarcode, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { normalizeScannedSerial, SUPPORTED_BARCODE_FORMATS } from "@/lib/serial-scanner-rules";
import { Button } from "./Button";
import { ICON_STROKE } from "./variants";

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<{ rawValue?: string }[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: readonly string[] }): BarcodeDetectorLike;
}

interface BarcodeScanButtonProps {
  /** Called with the normalized serial/barcode value as soon as a scan completes. */
  onScan: (code: string) => void;
  /** Accessible button label. */
  label?: string;
  /** Optional className for layout alignment. */
  className?: string;
  disabled?: boolean;
}

/**
 * Universal serial/barcode scanner trigger:
 * - Works with phone/webcam cameras via browser BarcodeDetector (Code 128, Code 39, EAN-13, QR, DataMatrix, etc.)
 * - Also provides an auto-focused USB/Bluetooth HID scanner input with automatic Arabic keyboard layout recovery.
 */
export function BarcodeScanButton({ onScan, label, className, disabled }: BarcodeScanButtonProps) {
  const locale = useLocale();
  const isAr = locale === "ar";
  const [open, setOpen] = useState(false);
  const [cameraState, setCameraState] = useState<"idle" | "starting" | "active" | "unsupported" | "denied">("idle");
  const [manualInput, setManualInput] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const buttonLabel = label ?? (isAr ? "مسح الباركود / السيريال" : "Scan barcode / serial");

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
  };

  const closeModal = () => {
    stopCamera();
    setOpen(false);
    setCameraState("idle");
    setManualInput("");
  };

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const DetectorCtor = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia || !DetectorCtor) {
        if (!cancelled) setCameraState("unsupported");
        return;
      }
      setCameraState("starting");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        setCameraState("active");

        const detector = new DetectorCtor({ formats: SUPPORTED_BARCODE_FORMATS });
        const tick = async () => {
          if (cancelled || !videoRef.current || videoRef.current.readyState < 2) {
            if (!cancelled) rafRef.current = requestAnimationFrame(() => void tick());
            return;
          }
          try {
            const results = await detector.detect(videoRef.current);
            const raw = results[0]?.rawValue;
            if (raw && raw.trim().length > 0) {
              const normalized = normalizeScannedSerial(raw);
              if (normalized) {
                stopCamera();
                setOpen(false);
                setCameraState("idle");
                setManualInput("");
                onScan(normalized);
                return;
              }
            }
          } catch {
            // Frame decode error; continue scanning next frame.
          }
          if (!cancelled) rafRef.current = requestAnimationFrame(() => void tick());
        };
        rafRef.current = requestAnimationFrame(() => void tick());
      } catch {
        if (!cancelled) setCameraState("denied");
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, onScan]);

  function commitManual(raw: string) {
    const normalized = normalizeScannedSerial(raw);
    if (!normalized) return;
    closeModal();
    onScan(normalized);
  }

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
        className={className}
      >
        <ScanBarcode className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        <span className="hidden sm:inline">{isAr ? "سكان" : "Scan"}</span>
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={buttonLabel}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="flex w-full max-w-md flex-col gap-4 rounded-md border border-border bg-surface p-4 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ScanBarcode className="size-5 text-brand" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <h2 className="m-0 text-h3 font-bold text-text">{buttonLabel}</h2>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label={isAr ? "إغلاق" : "Close"}
                className="inline-flex size-9 items-center justify-center rounded-sm text-text-2 hover:bg-surface-2 hover:text-text"
              >
                <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
              </button>
            </div>

            <div className="relative aspect-video w-full overflow-hidden rounded-sm border border-border bg-black">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              {cameraState === "active" ? (
                <div className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-brand/80" />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-2/95 p-4 text-center text-small text-text-2">
                  <Camera className="size-6 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <p className="m-0">
                    {cameraState === "starting"
                      ? isAr ? "جاري فتح الكاميرا..." : "Opening camera..."
                      : cameraState === "denied"
                        ? isAr ? "تعذر الوصول للكاميرا. يمكنك استخدام جهاز السكانر USB أدناه مباشرة." : "Camera permission denied. You can scan with a USB/Bluetooth scanner below."
                        : isAr ? "الكاميرا غير مدعومة في هذا المتصفح — وجّه جهاز السكانر USB للخانة أدناه مباشرة." : "Camera barcode scanning is not supported in this browser — use a USB/Bluetooth scanner below."}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-text-2">
                {isAr ? "أو امسح بجهاز السكانر USB / Bluetooth (يدعم التصحيح التلقائي للوحة المفاتيح العربية)" : "Or scan with USB / Bluetooth scanner (auto-fixes Arabic keyboard layout)"}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  autoFocus
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitManual(manualInput);
                    }
                  }}
                  placeholder={isAr ? "امسح الباركود هنا..." : "Scan barcode here..."}
                  className="h-10 min-w-0 flex-1 rounded-sm border border-border bg-bg px-3 font-mono text-small text-text focus:border-brand focus:outline-none"
                />
                <Button type="button" variant="primary" size="sm" onClick={() => commitManual(manualInput)} disabled={!manualInput.trim()}>
                  {isAr ? "تأكيد" : "Apply"}
                </Button>
              </div>
              <p className="m-0 text-xs text-text-3">
                {isAr ? "الأنواع المدعومة: Code 128 · Code 39 · EAN-13 · UPC · ITF · QR · DataMatrix" : "Supported: Code 128 · Code 39 · EAN-13 · UPC · ITF · QR · DataMatrix"}
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
