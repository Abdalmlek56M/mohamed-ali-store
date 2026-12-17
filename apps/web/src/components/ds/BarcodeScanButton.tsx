"use client";

import { Camera, Check, Flashlight, ScanBarcode, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { normalizeScannedSerial, SUPPORTED_BARCODE_FORMATS } from "@/lib/serial-scanner-rules";
import { Button } from "./Button";
import { cx, ICON_STROKE } from "./variants";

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
  /** Keep modal & camera open after each scan so staff can rapid-fire scan a batch of serials. */
  continuous?: boolean;
  /** Optional className for layout alignment. */
  className?: string;
  disabled?: boolean;
}

/** Plays a crisp short scanner beep using Web Audio API (no external audio assets). */
function playScanBeep() {
  try {
    const AudioCtx = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 1280;
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.095);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 160);
  } catch {
    // Ignore audio context restrictions.
  }
}

/**
 * Universal serial/barcode scanner trigger:
 * 1. Camera scanning on ALL browsers: native BarcodeDetector when available, with automatic
 *    `@zxing/browser` fallback (Code 128, Code 39, EAN-13/8, UPC, ITF, Codabar, QR, DataMatrix, PDF417)
 *    so it works reliably on Windows Chrome/Edge, iPhone Safari, Android Chrome, and Firefox.
 * 2. Auto-focused USB/Bluetooth laser/2D HID scanner box with automatic Arabic keyboard layout recovery.
 * 3. Optional `continuous` mode for scanning batches of 10+ CPUs/GPUs without reopening the camera.
 */
export function BarcodeScanButton({ onScan, label, continuous = false, className, disabled }: BarcodeScanButtonProps) {
  const locale = useLocale();
  const isAr = locale === "ar";
  const [open, setOpen] = useState(false);
  const [cameraState, setCameraState] = useState<"idle" | "starting" | "active" | "unsupported" | "denied">("idle");
  const [engineLabel, setEngineLabel] = useState<string>("");
  const [manualInput, setManualInput] = useState("");
  const [soundOn, setSoundOn] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [recentScans, setRecentScans] = useState<string[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const zxingStopRef = useRef<(() => void) | null>(null);
  const lastCodeRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onScanRef = useRef(onScan);
  const soundOnRef = useRef(soundOn);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const buttonLabel = label ?? (isAr ? "مسح الباركود / السيريال" : "Scan barcode / serial");

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (zxingStopRef.current) {
      try {
        zxingStopRef.current();
      } catch {
        // Ignore cleanup errors.
      }
      zxingStopRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const closeModal = useCallback(() => {
    stopCamera();
    setOpen(false);
    setCameraState("idle");
    setManualInput("");
    setRecentScans([]);
    lastCodeRef.current = { code: "", at: 0 };
  }, [stopCamera]);

  const handleDecoded = useCallback(
    (raw: string, fromCamera: boolean) => {
      const normalized = normalizeScannedSerial(raw);
      if (!normalized) return;

      const now = Date.now();
      if (fromCamera && lastCodeRef.current.code === normalized && now - lastCodeRef.current.at < 1600) {
        return;
      }
      lastCodeRef.current = { code: normalized, at: now };

      if (soundOnRef.current) playScanBeep();
      onScanRef.current(normalized);

      if (continuous) {
        setRecentScans((prev) => [normalized, ...prev.filter((item) => item !== normalized)].slice(0, 6));
        setManualInput("");
        inputRef.current?.focus();
      } else {
        closeModal();
      }
    },
    [closeModal, continuous]
  );

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const DetectorCtor = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) setCameraState("unsupported");
        return;
      }
      setCameraState("starting");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;

        const videoTrack = stream.getVideoTracks()[0];
        const caps = videoTrack && "getCapabilities" in videoTrack ? (videoTrack.getCapabilities() as { torch?: boolean }) : undefined;
        if (caps?.torch) setTorchSupported(true);

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        if (cancelled) return;
        setCameraState("active");

        // Engine 1: Native browser BarcodeDetector (fastest when supported)
        if (DetectorCtor) {
          setEngineLabel(isAr ? "محرك الكاميرا السريع" : "Native Camera Engine");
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
                handleDecoded(raw, true);
                if (!continuous) return;
              }
            } catch {
              // Frame decode error; continue scanning next frame.
            }
            if (!cancelled) rafRef.current = requestAnimationFrame(() => void tick());
          };
          rafRef.current = requestAnimationFrame(() => void tick());
          return;
        }

        // Engine 2: Universal ZXing multi-format decoder (Windows Chrome/Edge, iOS Safari, Firefox)
        setEngineLabel(isAr ? "محرك ZXing الشامل" : "ZXing Universal Engine");
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import("@zxing/browser"),
          import("@zxing/library")
        ]);
        if (cancelled || !videoRef.current) return;

        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39,
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.ITF,
          BarcodeFormat.CODABAR,
          BarcodeFormat.QR_CODE,
          BarcodeFormat.DATA_MATRIX,
          BarcodeFormat.PDF_417
        ]);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
        const controls = await reader.decodeFromStream(stream, videoRef.current, (result) => {
          if (cancelled || !result) return;
          const raw = result.getText();
          if (raw && raw.trim().length > 0) {
            handleDecoded(raw, true);
          }
        });
        if (cancelled) {
          controls.stop();
          return;
        }
        zxingStopRef.current = () => controls.stop();
      } catch {
        if (!cancelled) setCameraState("denied");
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, continuous, handleDecoded, isAr, stopCamera]);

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
        <div
          role="dialog"
          aria-modal="true"
          aria-label={buttonLabel}
          className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4 backdrop-blur-xs"
        >
          <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-border bg-surface p-5 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-9 items-center justify-center rounded-xl bg-primary-soft text-link">
                  <ScanBarcode className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </span>
                <div className="flex flex-col">
                  <h2 className="m-0 text-h4 font-bold text-text">{buttonLabel}</h2>
                  {engineLabel ? <span className="text-[11px] font-medium text-text-3">{engineLabel}</span> : null}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {torchSupported ? (
                  <button
                    type="button"
                    onClick={() => void toggleTorch()}
                    aria-label={isAr ? "تشغيل الفلاش" : "Toggle flashlight"}
                    className={cx(
                      "inline-flex size-9 items-center justify-center rounded-xl transition-colors",
                      torchOn ? "bg-primary text-on-primary" : "text-text-2 hover:bg-surface-2 hover:text-text"
                    )}
                  >
                    <Flashlight className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSoundOn((prev) => !prev)}
                  aria-label={soundOn ? (isAr ? "كتم صوت المسح" : "Mute scan beep") : (isAr ? "تفعيل صوت المسح" : "Unmute scan beep")}
                  className="inline-flex size-9 items-center justify-center rounded-xl text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
                >
                  {soundOn ? <Volume2 className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" /> : <VolumeX className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label={isAr ? "إغلاق" : "Close"}
                  className="inline-flex size-9 items-center justify-center rounded-xl text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
                >
                  <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-secondary">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              {cameraState === "active" ? (
                <>
                  <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-dashed border-on-primary/50" />
                  <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-primary shadow-sm" />
                </>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-2/95 p-4 text-center text-small text-text-2">
                  <Camera className="size-6 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <p className="m-0">
                    {cameraState === "starting"
                      ? isAr ? "جاري فتح الكاميرا..." : "Opening camera..."
                      : cameraState === "denied"
                        ? isAr ? "تعذر الوصول للكاميرا. يمكنك استخدام جهاز السكانر USB أو Bluetooth أدناه مباشرة." : "Camera permission denied. Use a USB/Bluetooth barcode gun below."
                        : isAr ? "الكاميرا غير متاحة — وجّه جهاز السكانر USB للخانة أدناه مباشرة." : "Camera unavailable — scan with your USB/Bluetooth scanner below."}
                  </p>
                </div>
              )}
            </div>

            {continuous && recentScans.length > 0 ? (
              <div className="flex flex-col gap-1.5 rounded-xl bg-success-soft/70 p-3">
                <div className="flex items-center gap-1.5 text-caption font-bold text-success">
                  <Check className="size-3.5" strokeWidth={2.2} aria-hidden="true" />
                  <span>{isAr ? `تم مسح ${recentScans.length} سيريال — استمر في المسح` : `${recentScans.length} scanned — keep scanning`}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentScans.map((code) => (
                    <span key={code} dir="ltr" className="rounded-lg bg-surface px-2 py-0.5 font-mono text-caption font-semibold text-text shadow-xs">
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              <label className="text-caption font-semibold text-text-2">
                {isAr ? "أو امسح بجهاز السكانر USB / Bluetooth (يدعم التصحيح التلقائي للوحة المفاتيح العربية)" : "Or scan with USB / Bluetooth scanner (auto-fixes Arabic keyboard layout)"}
              </label>
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  dir="ltr"
                  autoFocus
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleDecoded(manualInput, false);
                    }
                  }}
                  placeholder={isAr ? "امسح الباركود أو السيريال هنا..." : "Scan barcode or serial here..."}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 font-mono text-small text-text focus:border-primary focus:outline-none"
                />
                <Button type="button" variant="primary" size="sm" onClick={() => handleDecoded(manualInput, false)} disabled={!manualInput.trim()}>
                  {isAr ? "تأكيد" : "Apply"}
                </Button>
              </div>
              <p className="m-0 text-[11px] text-text-3">
                {isAr
                  ? "يدعم كل باركودات الهاردوير: Code 128 · Code 39 · EAN-13 · UPC · ITF · QR · DataMatrix · PDF417"
                  : "Supports all hardware barcodes: Code 128 · Code 39 · EAN-13 · UPC · ITF · QR · DataMatrix · PDF417"}
              </p>
            </div>

            {continuous ? (
              <div className="flex justify-end">
                <Button type="button" variant="secondary" size="sm" onClick={closeModal}>
                  {isAr ? "إنهاء المسح" : "Done scanning"}
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
