"use client";

import { Camera, Check, Flashlight, ImagePlus, RefreshCw, ScanBarcode, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useLocale } from "next-intl";
import { normalizeScannedSerial, SUPPORTED_BARCODE_FORMATS } from "@/lib/serial-scanner-rules";
import { Button } from "./Button";
import { cx, ICON_STROKE } from "./variants";

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<{ rawValue?: string }[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: readonly string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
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

type CameraState = "idle" | "starting" | "active" | "unsupported" | "denied" | "no_camera" | "busy" | "insecure" | "error";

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

/** Acquires a rear camera stream with progressive constraint fallbacks so every mobile & desktop device succeeds. */
async function acquireCameraStream(): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [
    { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
    { video: { facingMode: "environment" }, audio: false },
    { video: true, audio: false }
  ];
  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const name = err instanceof Error ? err.name : "";
      // Stop immediately on real permission denial or busy hardware — don't prompt multiple times.
      if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError" || name === "NotReadableError") {
        throw err;
      }
    }
  }
  throw lastError;
}

/** Builds a configured ZXing MultiFormatReader supporting all PC hardware 1D & 2D barcode formats. */
async function createZxingDecoder() {
  const zxing = await import("@zxing/library");
  const hints = new Map();
  hints.set(zxing.DecodeHintType.POSSIBLE_FORMATS, [
    zxing.BarcodeFormat.CODE_128,
    zxing.BarcodeFormat.CODE_39,
    zxing.BarcodeFormat.CODE_93,
    zxing.BarcodeFormat.EAN_13,
    zxing.BarcodeFormat.EAN_8,
    zxing.BarcodeFormat.UPC_A,
    zxing.BarcodeFormat.UPC_E,
    zxing.BarcodeFormat.ITF,
    zxing.BarcodeFormat.CODABAR,
    zxing.BarcodeFormat.QR_CODE,
    zxing.BarcodeFormat.DATA_MATRIX,
    zxing.BarcodeFormat.PDF_417
  ]);
  hints.set(zxing.DecodeHintType.TRY_HARDER, true);
  const reader = new zxing.MultiFormatReader();
  reader.setHints(hints);
  return { reader, zxing };
}

/** Attempts to decode a barcode from an HTMLCanvasElement (optionally inverted for white-on-black GPU labels). */
function decodeCanvasWithZxing(
  canvas: HTMLCanvasElement,
  decoder: Awaited<ReturnType<typeof createZxingDecoder>>,
  inverted: boolean
): string | null {
  try {
    const baseSource = new decoder.zxing.HTMLCanvasElementLuminanceSource(canvas);
    const source = inverted ? new decoder.zxing.InvertedLuminanceSource(baseSource) : baseSource;
    const bitmap = new decoder.zxing.BinaryBitmap(new decoder.zxing.HybridBinarizer(source));
    const result = decoder.reader.decode(bitmap);
    return result?.getText()?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Universal serial/barcode scanner trigger:
 * 1. Live camera scanning across ALL mobile & desktop browsers (Android Chrome, iPhone Safari, Samsung Internet, Edge, Firefox):
 *    - Safe progressive `getUserMedia` constraints (never fails on OverconstrainedError)
 *    - Native `BarcodeDetector` (strictly intersecting `getSupportedFormats()` so Android Chrome never throws TypeError)
 *    - Automatic canvas-based `@zxing/library` fallback (zero `video.srcObject` re-attach / zero `AbortError`, supports inverted white-on-black GPU labels)
 * 2. Native phone camera photo capture fallback (`<input type="file" accept="image/*" capture="environment">`) for in-app WebViews or blocked live camera.
 * 3. Auto-focused USB/Bluetooth HID scanner box with automatic Arabic keyboard layout recovery.
 */
export function BarcodeScanButton({ onScan, label, continuous = false, className, disabled }: BarcodeScanButtonProps) {
  const locale = useLocale();
  const isAr = locale === "ar";
  const [open, setOpen] = useState(false);
  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<string | null>(null);
  const [engineLabel, setEngineLabel] = useState<string>("");
  const [manualInput, setManualInput] = useState("");
  const [soundOn, setSoundOn] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [recentScans, setRecentScans] = useState<string[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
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
    runIdRef.current += 1;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const closeModal = useCallback(() => {
    stopCamera();
    setOpen(false);
    setCameraState("idle");
    setErrorCode(null);
    setPhotoStatus(null);
    setEngineLabel("");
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
        setPhotoStatus(null);
        inputRef.current?.focus();
      } else {
        closeModal();
      }
    },
    [closeModal, continuous]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    const myRun = runIdRef.current;
    setErrorCode(null);
    setPhotoStatus(null);

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setCameraState("insecure");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("unsupported");
      return;
    }

    setCameraState("starting");
    let stream: MediaStream;
    try {
      stream = await acquireCameraStream();
    } catch (err) {
      if (runIdRef.current !== myRun) return;
      const name = err instanceof Error ? err.name : String(err);
      setErrorCode(name || null);
      if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
        setCameraState("denied");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraState("no_camera");
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        setCameraState("busy");
      } else {
        setCameraState("error");
      }
      return;
    }

    if (runIdRef.current !== myRun) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    streamRef.current = stream;

    try {
      const videoTrack = stream.getVideoTracks()[0];
      const caps = videoTrack && "getCapabilities" in videoTrack ? (videoTrack.getCapabilities() as { torch?: boolean }) : undefined;
      if (caps?.torch) setTorchSupported(true);
    } catch {
      // Ignore capability inspection failures.
    }

    // Wait a tick for the modal's <video> element to mount if startCamera was called from the button click.
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    if (runIdRef.current !== myRun) return;

    const video = videoRef.current;
    if (video) {
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "true");
      video.setAttribute("autoplay", "true");
      video.srcObject = stream;
      await video.play().catch(() => undefined);
    }

    if (runIdRef.current !== myRun) return;
    setCameraState("active");

    // Try Engine 1: Native BarcodeDetector — strictly intersecting supported formats so Android Chrome never throws TypeError.
    let nativeDetector: BarcodeDetectorLike | null = null;
    const DetectorCtor = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
    if (DetectorCtor) {
      try {
        const supported = typeof DetectorCtor.getSupportedFormats === "function"
          ? await DetectorCtor.getSupportedFormats()
          : [];
        const allowed = supported.length > 0
          ? SUPPORTED_BARCODE_FORMATS.filter((fmt) => supported.includes(fmt))
          : [];
        nativeDetector = allowed.length > 0
          ? new DetectorCtor({ formats: allowed })
          : new DetectorCtor();
      } catch {
        nativeDetector = null;
      }
    }

    if (runIdRef.current !== myRun) return;

    if (nativeDetector) {
      setEngineLabel(isAr ? "محرك الكاميرا السريع" : "Native Camera Engine");
      const detector = nativeDetector;
      const pollNative = async () => {
        if (runIdRef.current !== myRun) return;
        const v = videoRef.current;
        if (v && v.readyState >= 2 && v.videoWidth > 0) {
          try {
            const results = await detector.detect(v);
            const raw = results[0]?.rawValue;
            if (raw && raw.trim().length > 0) {
              handleDecoded(raw, true);
              if (!continuous) return;
            }
          } catch {
            // Frame decode hiccup; keep scanning.
          }
        }
        if (runIdRef.current === myRun) {
          timerRef.current = window.setTimeout(() => void pollNative(), 140);
        }
      };
      timerRef.current = window.setTimeout(() => void pollNative(), 180);
      return;
    }

    // Engine 2: Universal canvas-based ZXing decoder (works on iPhone Safari, Firefox, Edge, Windows Chrome, Samsung Internet).
    setEngineLabel(isAr ? "محرك ZXing الشامل" : "ZXing Universal Engine");
    try {
      const decoder = await createZxingDecoder();
      if (runIdRef.current !== myRun) return;

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      let frameIndex = 0;

      const pollZxing = () => {
        if (runIdRef.current !== myRun) return;
        const v = videoRef.current;
        if (v && ctx && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          const maxW = 960;
          const scale = v.videoWidth > maxW ? maxW / v.videoWidth : 1;
          const w = Math.max(1, Math.round(v.videoWidth * scale));
          const h = Math.max(1, Math.round(v.videoHeight * scale));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          ctx.drawImage(v, 0, 0, w, h);
          // Alternate normal & inverted frames so white-on-black GPU serial stickers decode too.
          const inverted = frameIndex % 3 === 2;
          frameIndex += 1;
          const raw = decodeCanvasWithZxing(canvas, decoder, inverted);
          if (raw) {
            handleDecoded(raw, true);
            if (!continuous) return;
          }
        }
        if (runIdRef.current === myRun) {
          timerRef.current = window.setTimeout(pollZxing, 170);
        }
      };
      timerRef.current = window.setTimeout(pollZxing, 220);
    } catch {
      // Even if ZXing fails to load, keep the video & photo/USB options alive.
      setEngineLabel(isAr ? "استخدم السكانر أو تصوير صورة" : "Use USB scanner or snap photo");
    }
  }, [continuous, handleDecoded, isAr, stopCamera]);

  // Clean up camera if component unmounts while modal is open.
  useEffect(() => () => stopCamera(), [stopCamera]);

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

  /** Decodes a barcode from a captured phone camera photo (100% fallback for WebViews & blocked permissions). */
  async function handlePhotoPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setPhotoStatus(isAr ? "جاري قراءة الباركود من الصورة..." : "Reading barcode from photo...");
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = url;
      });
      URL.revokeObjectURL(url);

      // 1. Try native BarcodeDetector first if available
      const DetectorCtor = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
      if (DetectorCtor) {
        try {
          const detector = new DetectorCtor();
          const results = await detector.detect(img);
          const raw = results[0]?.rawValue;
          if (raw && raw.trim().length > 0) {
            setPhotoStatus(null);
            handleDecoded(raw, false);
            return;
          }
        } catch {
          // Fall through to ZXing
        }
      }

      // 2. Try ZXing at normal, inverted, and 90-degree rotated orientations
      const decoder = await createZxingDecoder();
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas unavailable");

      const maxDim = 1400;
      const scale = Math.max(img.width, img.height) > maxDim ? maxDim / Math.max(img.width, img.height) : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const tryAngle = (deg: 0 | 90) => {
        if (deg === 0) {
          canvas.width = w;
          canvas.height = h;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(img, 0, 0, w, h);
        } else {
          canvas.width = h;
          canvas.height = w;
          ctx.setTransform(0, 1, -1, 0, h, 0);
          ctx.drawImage(img, 0, 0, w, h);
        }
        return decodeCanvasWithZxing(canvas, decoder, false) ?? decodeCanvasWithZxing(canvas, decoder, true);
      };

      const decoded = tryAngle(0) ?? tryAngle(90);
      if (decoded) {
        setPhotoStatus(null);
        handleDecoded(decoded, false);
      } else {
        setPhotoStatus(
          isAr
            ? "لم يتم العثور على باركود واضح في الصورة — قرّب الكاميرا من الباركود وتأكد من الإضاءة."
            : "No clear barcode found in photo — move closer with good lighting and try again."
        );
      }
    } catch {
      setPhotoStatus(isAr ? "تعذر قراءة الصورة، حاول مرة أخرى." : "Could not read photo, please try again.");
    }
  }

  function openAndStart() {
    setOpen(true);
    // Invoke startCamera directly from the tap event so iOS Safari / Samsung Internet grant permission cleanly.
    void startCamera();
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={openAndStart}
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
          <div className="flex max-h-[92dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-lg">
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
              <video ref={videoRef} playsInline autoPlay muted className="h-full w-full object-cover" />
              {cameraState === "active" ? (
                <>
                  <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-dashed border-on-primary/50" />
                  <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-primary shadow-sm" />
                </>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-surface-2/95 p-4 text-center text-small text-text-2">
                  <Camera className="size-6 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <p className="m-0 max-w-xs leading-relaxed">
                    {cameraState === "starting"
                      ? isAr ? "جاري فتح الكاميرا..." : "Opening camera..."
                      : cameraState === "denied"
                        ? isAr
                          ? "إذن الكاميرا مرفوض من المتصفح. اضغط علامة القفل بجانب الرابط واسمح بالكاميرا، أو استخدم زر «تصوير باركود» أدناه."
                          : "Camera permission was denied. Allow camera access from the browser address bar lock icon, or tap 'Snap Photo' below."
                        : cameraState === "busy"
                          ? isAr ? "الكاميرا مستخدمة في تطبيق آخر. أغلقه ثم اضغط إعادة المحاولة." : "Camera is busy in another app. Close it and retry."
                          : cameraState === "no_camera"
                            ? isAr ? "لا توجد كاميرا متصلة — استخدم جهاز السكانر USB أدناه." : "No camera detected — use a USB/Bluetooth scanner below."
                            : cameraState === "insecure"
                              ? isAr ? "الكاميرا تتطلب رابط HTTPS آمن." : "Live camera requires HTTPS."
                              : isAr
                                ? "الكاميرا المباشرة غير متاحة في هذا المتصفح — يمكنك تصوير الباركود بالزر أدناه أو استخدام سكانر USB."
                                : "Live camera is unavailable here — tap 'Snap Photo' below or use a USB scanner."}
                  </p>
                  {errorCode ? <span dir="ltr" className="font-mono text-[10px] text-text-3">{errorCode}</span> : null}
                  {cameraState !== "starting" ? (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <Button type="button" variant="outline" size="sm" iconStart={RefreshCw} onClick={() => void startCamera()}>
                        {isAr ? "إعادة المحاولة" : "Retry camera"}
                      </Button>
                      <Button type="button" variant="primary" size="sm" iconStart={ImagePlus} onClick={() => fileInputRef.current?.click()}>
                        {isAr ? "تصوير باركود" : "Snap Photo"}
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Always-available native phone camera photo capture fallback (works in ALL browsers & in-app WebViews) */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhotoPick(e)}
              className="hidden"
            />
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-2/70 px-3 py-2">
              <span className="text-caption text-text-2">
                {isAr ? "لو الكاميرا مش مركزة أو بتستخدم متصفح داخلي:" : "Blurry camera or in-app browser?"}
              </span>
              <Button type="button" variant="outline" size="sm" iconStart={ImagePlus} onClick={() => fileInputRef.current?.click()}>
                {isAr ? "تصوير باركود" : "Snap Photo"}
              </Button>
            </div>
            {photoStatus ? <p className="m-0 text-caption font-semibold text-link">{photoStatus}</p> : null}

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
