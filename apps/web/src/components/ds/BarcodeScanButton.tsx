"use client";

import {
  AlertTriangle,
  Camera,
  Check,
  FileText,
  Flashlight,
  ImagePlus,
  RefreshCw,
  ScanBarcode,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useLocale } from "next-intl";
import { decodeBarcodesWithWasm, readHardwareTextWithOcr, warmUpBarcodeEngine } from "@/lib/scanner-engines";
import {
  classifyBarcodeValue,
  normalizeScannedSerial,
  rankDetectedCodes,
  SUPPORTED_BARCODE_FORMATS,
  type DetectedCodeCandidate
} from "@/lib/serial-scanner-rules";
import { Button } from "./Button";
import { cx, ICON_STROKE } from "./variants";

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<{ rawValue?: string; format?: string }[]>;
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

const LASER_DEMO_PAYLOADS = [
  { raw: "FCFVWA000123", noteAr: "محاكاة تجريبية: سيريال كارت ASRock (Code 128)", noteEn: "Demo simulation: ASRock GPU Serial (Code 128)" },
  { raw: "MAS-261217-0001", noteAr: "محاكاة تجريبية: كود استيكر المتجر MAS-261217-0001", noteEn: "Demo simulation: Store sticker code MAS-261217-0001" },
  { raw: "سى-12400ب", noteAr: "محاكاة تجريبية: ليزر مع كيبورد عربي → تصحيح تلقائي SN-12400F", noteEn: "Demo simulation: Laser on Arabic keyboard → auto-fixed to SN-12400F" }
] as const;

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
      if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError" || name === "NotReadableError") {
        throw err;
      }
    }
  }
  throw lastError;
}

/** Captures either the full video frame (for barcodes) or the tight center scan box (for clean OCR). */
function captureVideoFrame(video: HTMLVideoElement, maxWidth: number, centerBoxOnly: boolean): HTMLCanvasElement | null {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return null;
  const sx = centerBoxOnly ? Math.round(video.videoWidth * 0.08) : 0;
  const sy = centerBoxOnly ? Math.round(video.videoHeight * 0.22) : 0;
  const sw = centerBoxOnly ? Math.max(1, video.videoWidth - sx * 2) : video.videoWidth;
  const sh = centerBoxOnly ? Math.max(1, video.videoHeight - sy * 2) : video.videoHeight;

  const scale = sw > maxWidth ? maxWidth / sw : 1;
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
  return canvas;
}

function candidateBadge(kind: DetectedCodeCandidate["kind"], source: "barcode" | "ocr", isAr: boolean): { text: string; tone: string } {
  if (source === "ocr") {
    if (kind === "serial") return { text: isAr ? "نص سيريال (OCR)" : "OCR Serial", tone: "bg-primary text-on-primary" };
    if (kind === "part") return { text: isAr ? "رقم القطعة (OCR)" : "OCR Part No", tone: "bg-surface-3 text-text-2" };
    return { text: isAr ? "نص (OCR)" : "OCR Text", tone: "bg-primary-soft text-link" };
  }
  switch (kind) {
    case "serial":
      return { text: isAr ? "باركود سيريال 100%" : "Exact Serial Barcode", tone: "bg-success text-on-status" };
    case "part":
      return { text: isAr ? "رقم القطعة (Part)" : "Part No", tone: "bg-surface-3 text-text-2" };
    case "ean":
      return { text: "EAN / UPC", tone: "bg-surface-3 text-text-3" };
    default:
      return { text: isAr ? "باركود" : "Barcode", tone: "bg-primary-soft text-link" };
  }
}

/**
 * High-speed Universal PC Hardware Serial & Barcode Scanner:
 * - Guaranteed clean camera reopen (Android Camera2 HAL release cooldown + reactive `video.srcObject` binding).
 * - Continuous autofocus + hardware zoom (`1x` / `2x`) + flashlight toggle for crisp close-up GPU sticker scans.
 * - Hybrid live decoder (Native `BarcodeDetector` + self-hosted `zxing-wasm` C++ fallback — 100% checksum-accurate barcodes).
 * - Fast short-circuited photo scanner (<100ms for barcodes; falls back to preprocessed high-contrast OCR only when no barcode exists).
 * - Dedicated live center-box OCR button for text-only parts (tray CPUs, GPU backplates) with 1-tap edit or apply.
 * - USB / Bluetooth HID laser gun box with automatic Arabic keyboard layout recovery.
 */
export function BarcodeScanButton({ onScan, label, continuous = false, className, disabled }: BarcodeScanButtonProps) {
  const locale = useLocale();
  const isAr = locale === "ar";
  const [open, setOpen] = useState(false);
  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyOcr, setBusyOcr] = useState(false);
  const [candidates, setCandidates] = useState<DetectedCodeCandidate[]>([]);
  const [engineLabel, setEngineLabel] = useState<string>("");
  const [manualInput, setManualInput] = useState("");
  const [laserFlash, setLaserFlash] = useState(false);
  const [laserDemoIdx, setLaserDemoIdx] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; value: number } | null>(null);
  const [recentScans, setRecentScans] = useState<string[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  const lastStopAtRef = useRef(0);
  const lastCodeRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onScanRef = useRef(onScan);
  const soundOnRef = useRef(soundOn);
  const pausedForPickerRef = useRef(false);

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
      lastStopAtRef.current = Date.now();
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setActiveStream(null);
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);
  }, []);

  const closeModal = useCallback(() => {
    stopCamera();
    pausedForPickerRef.current = false;
    setOpen(false);
    setCameraState("idle");
    setErrorCode(null);
    setStatusMessage(null);
    setBusyOcr(false);
    setCandidates([]);
    setEngineLabel("");
    setManualInput("");
    setRecentScans([]);
    lastCodeRef.current = { code: "", at: 0 };
  }, [stopCamera]);

  const commitCode = useCallback(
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
        setCandidates([]);
        pausedForPickerRef.current = false;
        setStatusMessage(null);
      } else {
        closeModal();
      }
    },
    [closeModal, continuous]
  );

  const presentCandidates = useCallback(
    (ranked: DetectedCodeCandidate[], fromCamera: boolean, autoApplySingle: boolean) => {
      if (ranked.length === 0) return false;
      if (autoApplySingle && ranked.length === 1 && ranked[0]) {
        commitCode(ranked[0].value, fromCamera);
        return true;
      }
      if (soundOnRef.current) playScanBeep();
      pausedForPickerRef.current = true;
      setCandidates(ranked.slice(0, 6));
      // Pre-fill top candidate into the box so user can immediately edit a typo if it came from OCR
      if (ranked[0]) setManualInput(ranked[0].value);
      setStatusMessage(
        isAr
          ? `تم اكتشاف ${ranked.length} نتيجة — اضغط على السيريال المطلوب (أو عدّله في الخانة أسفل):`
          : `Found ${ranked.length} match(es) — tap the Serial No to apply (or edit below):`
      );
      return true;
    },
    [commitCode, isAr]
  );

  /** Reliably binds the active MediaStream to `<video>` after React mounts the modal DOM (eliminates 2nd-open black screen). */
  useEffect(() => {
    if (!open || !activeStream || !videoRef.current) return;
    const video = videoRef.current;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "true");
    video.setAttribute("autoplay", "true");
    if (video.srcObject !== activeStream) {
      video.srcObject = activeStream;
    }
    void video.play().catch(() => undefined);
  }, [open, activeStream]);

  const startCamera = useCallback(async () => {
    stopCamera();
    warmUpBarcodeEngine();
    const myRun = runIdRef.current;
    pausedForPickerRef.current = false;
    setErrorCode(null);
    setStatusMessage(null);
    setCandidates([]);

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setCameraState("insecure");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("unsupported");
      return;
    }

    setCameraState("starting");

    // Give Android Camera2 HAL a brief breather if the camera was closed less than 220ms ago.
    const elapsedSinceStop = Date.now() - lastStopAtRef.current;
    if (lastStopAtRef.current > 0 && elapsedSinceStop < 220) {
      await new Promise((resolve) => window.setTimeout(resolve, 220 - elapsedSinceStop));
      if (runIdRef.current !== myRun) return;
    }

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
    setActiveStream(stream);
    setCameraState("active");

    // Enable continuous autofocus & inspect torch/zoom capabilities on mobile lenses
    try {
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack && "getCapabilities" in videoTrack) {
        const caps = videoTrack.getCapabilities() as {
          torch?: boolean;
          focusMode?: string[];
          zoom?: { min: number; max: number };
        };
        if (caps.torch) setTorchSupported(true);
        if (caps.focusMode?.includes("continuous")) {
          await videoTrack
            .applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] })
            .catch(() => undefined);
        }
        if (caps.zoom && caps.zoom.max > caps.zoom.min) {
          const initialZoom = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 1));
          setZoomRange({ min: caps.zoom.min, max: Math.min(caps.zoom.max, 3.5), value: initialZoom });
        }
      }
    } catch {
      // Ignore optional hardware constraints.
    }

    if (runIdRef.current !== myRun) return;

    // Prepare native BarcodeDetector if available (intersected with supported formats)
    let nativeDetector: BarcodeDetectorLike | null = null;
    const DetectorCtor = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
    if (DetectorCtor) {
      try {
        const supported = typeof DetectorCtor.getSupportedFormats === "function" ? await DetectorCtor.getSupportedFormats() : [];
        const allowed = supported.length > 0 ? SUPPORTED_BARCODE_FORMATS.filter((fmt) => supported.includes(fmt)) : [];
        nativeDetector = allowed.length > 0 ? new DetectorCtor({ formats: allowed }) : new DetectorCtor();
      } catch {
        nativeDetector = null;
      }
    }

    if (runIdRef.current !== myRun) return;

    setEngineLabel(
      nativeDetector
        ? isAr ? "محرك مزدوج سريع (Native + ZXing-C++)" : "Dual Turbo Engine (Native + ZXing-C++)"
        : isAr ? "محرك ZXing-C++ السريع" : "ZXing-C++ Engine"
    );

    let tickCount = 0;
    let inFlight = false;

    const pollLoop = async () => {
      if (runIdRef.current !== myRun) return;
      const v = videoRef.current;
      if (!pausedForPickerRef.current && !inFlight && v && v.readyState >= 2 && v.videoWidth > 0) {
        inFlight = true;
        tickCount += 1;
        try {
          let ranked: DetectedCodeCandidate[] = [];
          // Alternate: Native BarcodeDetector -> ZXing-C++ zoomed center box (2x sharper on small stickers!) -> ZXing-C++ full frame
          const slot = tickCount % 3;
          if (nativeDetector && slot === 1) {
            const results = await nativeDetector.detect(v);
            ranked = rankDetectedCodes(
              results
                .filter((r) => Boolean(r.rawValue?.trim()))
                .map((r) => ({
                  value: r.rawValue!.trim(),
                  kind: classifyBarcodeValue(r.rawValue!.trim(), r.format),
                  source: "barcode" as const,
                  format: r.format
                }))
            );
          } else if (slot === 2) {
            const centerFrame = captureVideoFrame(v, 960, true);
            if (centerFrame) ranked = await decodeBarcodesWithWasm(centerFrame, false);
          } else {
            const fullFrame = captureVideoFrame(v, 960, false);
            if (fullFrame) ranked = await decodeBarcodesWithWasm(fullFrame, false);
          }
          if (runIdRef.current !== myRun) return;
          if (ranked.length > 0) {
            presentCandidates(ranked, true, true);
            if (!continuous && ranked.length === 1) return;
          }
        } catch {
          // Ignore transient frame decode errors.
        } finally {
          inFlight = false;
        }
      }
      if (runIdRef.current === myRun) {
        timerRef.current = window.setTimeout(() => void pollLoop(), 140);
      }
    };
    timerRef.current = window.setTimeout(() => void pollLoop(), 180);
  }, [continuous, isAr, presentCandidates, stopCamera]);

  // Auto-recover when user flips Camera permission to Allow in browser settings
  useEffect(() => {
    if (!open || cameraState !== "denied") return;
    let active = true;
    let statusObj: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "camera" as PermissionName })
        .then((perm) => {
          if (!active) return;
          statusObj = perm;
          perm.onchange = () => {
            if (active && perm.state === "granted") void startCamera();
          };
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, [open, cameraState, startCamera]);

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

  async function cycleZoom() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !zoomRange) return;
    const nextVal = zoomRange.value < 1.8 ? Math.min(zoomRange.max, 2) : zoomRange.value < 2.6 && zoomRange.max >= 2.5 ? Math.min(zoomRange.max, 2.8) : zoomRange.min;
    try {
      await track.applyConstraints({ advanced: [{ zoom: nextVal } as MediaTrackConstraintSet] });
      setZoomRange({ ...zoomRange, value: nextVal });
    } catch {
      setZoomRange(null);
    }
  }

  /** Captures the tight center scan window from live video: tries barcode first (100% exact), then OCR for text-only labels! */
  async function scanCurrentFrameWithOcr() {
    const v = videoRef.current;
    if (!v) return;
    const fullFrame = captureVideoFrame(v, 1280, false);
    const centerCrop = captureVideoFrame(v, 1100, true);
    if (!fullFrame || !centerCrop) return;
    setBusyOcr(true);
    setStatusMessage(isAr ? "جاري فحص الباركود ثم قراءة النص..." : "Checking barcode & reading text...");
    try {
      // 1. Instant barcode check first (100% exact checksum)
      const barcodes = await decodeBarcodesWithWasm(fullFrame, true).catch(() => [] as DetectedCodeCandidate[]);
      if (barcodes.some((b) => b.kind === "serial" || b.kind === "code")) {
        presentCandidates(barcodes, false, barcodes.length === 1);
        return;
      }
      // 2. Fall back to high-contrast OCR on the focused center box ONLY
      const ocrCodes = await readHardwareTextWithOcr(centerCrop).catch(() => [] as DetectedCodeCandidate[]);
      const combined = rankDetectedCodes([...barcodes, ...ocrCodes]);
      if (combined.length > 0) {
        presentCandidates(combined, false, false);
      } else {
        setStatusMessage(
          isAr
            ? "لم يُقرأ كود واضح — ضع الرقم فقط داخل المربع المنقّط بإضاءة جيدة واضغط تاني."
            : "No clear serial read — place only the printed serial inside the dashed box and retry."
        );
      }
    } finally {
      setBusyOcr(false);
    }
  }

  /** Fast photo scanner: decodes barcodes in ~50-200ms FIRST and skips OCR completely when a serial barcode is found! */
  async function handlePhotoPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setBusyOcr(true);
    setCandidates([]);
    setStatusMessage(isAr ? "جاري قراءة الباركود..." : "Decoding barcode...");
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = url;
      });
      URL.revokeObjectURL(url);

      const maxDim = 1350;
      const scale = Math.max(img.width, img.height) > maxDim ? maxDim / Math.max(img.width, img.height) : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      // Step 1: Fast native BarcodeDetector + short-circuited ZXing-C++ WASM (usually <120ms!)
      const nativeCodes: DetectedCodeCandidate[] = [];
      const DetectorCtor = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
      if (DetectorCtor) {
        try {
          const detector = new DetectorCtor();
          const res = await detector.detect(img);
          for (const r of res) {
            if (!r.rawValue?.trim()) continue;
            nativeCodes.push({
              value: r.rawValue.trim(),
              kind: classifyBarcodeValue(r.rawValue.trim(), r.format),
              source: "barcode",
              format: r.format
            });
          }
        } catch {
          // Ignore native errors.
        }
      }

      const wasmCodes = nativeCodes.some((c) => c.kind === "serial")
        ? []
        : await decodeBarcodesWithWasm(canvas, true).catch(() => [] as DetectedCodeCandidate[]);

      const barcodeRanked = rankDetectedCodes([...nativeCodes, ...wasmCodes]);
      // SHORT-CIRCUIT: if we decoded an exact Serial barcode, finish IMMEDIATELY without running slow OCR!
      if (barcodeRanked.some((c) => c.kind === "serial" || c.kind === "code")) {
        const singleExact = barcodeRanked.length === 1;
        presentCandidates(barcodeRanked, false, singleExact);
        return;
      }

      // Step 2: No readable barcode in photo → fall back to high-contrast OCR for text-only serials!
      setStatusMessage(isAr ? "لا يوجد باركود واضح — جاري قراءة النص المطبوع (OCR)..." : "No barcode detected — reading printed text (OCR)...");
      const ocrCodes = await readHardwareTextWithOcr(canvas).catch(() => [] as DetectedCodeCandidate[]);
      const combined = rankDetectedCodes([...barcodeRanked, ...ocrCodes]);
      if (combined.length > 0) {
        presentCandidates(combined, false, false);
      } else {
        setStatusMessage(
          isAr
            ? "لم يتم العثور على باركود أو سيريال واضح — قرّب الكاميرا من الملصق وصوّر بإضاءة جيدة."
            : "No barcode or serial found — take a closer, well-lit photo of the sticker."
        );
      }
    } catch {
      setStatusMessage(isAr ? "تعذر قراءة الصورة، حاول مرة أخرى." : "Could not read photo, please try again.");
    } finally {
      setBusyOcr(false);
    }
  }

  function simulateLaserScan() {
    const sample = LASER_DEMO_PAYLOADS[laserDemoIdx % LASER_DEMO_PAYLOADS.length]!;
    setLaserDemoIdx((idx) => idx + 1);
    setLaserFlash(true);
    if (soundOnRef.current) playScanBeep();
    const fixed = normalizeScannedSerial(sample.raw);
    setManualInput(fixed);
    setStatusMessage(isAr ? sample.noteAr : sample.noteEn);
    inputRef.current?.focus();
    window.setTimeout(() => setLaserFlash(false), 650);
  }

  function openAndStart() {
    setOpen(true);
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
          <div className="flex max-h-[92dvh] w-full max-w-md flex-col gap-3.5 overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-lg">
            {/* Header */}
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
                {zoomRange ? (
                  <button
                    type="button"
                    onClick={() => void cycleZoom()}
                    aria-label={isAr ? "تقريب الكاميرا" : "Toggle camera zoom"}
                    className={cx(
                      "inline-flex h-9 items-center gap-1 rounded-xl px-2 font-price text-caption font-bold transition-colors",
                      zoomRange.value > 1.2 ? "bg-primary text-on-primary" : "text-text-2 hover:bg-surface-2 hover:text-text"
                    )}
                  >
                    <ZoomIn className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    <span>{zoomRange.value.toFixed(1).replace(".0", "")}×</span>
                  </button>
                ) : null}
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

            {/* Clear Camera Blocked Notice */}
            {cameraState === "denied" ? (
              <div role="alert" className="flex flex-col gap-2 rounded-xl border border-warning/35 bg-warning-soft/80 p-3 text-caption text-text">
                <div className="flex items-center gap-2 font-bold text-warning">
                  <AlertTriangle className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span>{isAr ? "المتصفح حظر إذن الكاميرا — افتحه في خطوتين:" : "Camera access is blocked — enable in 2 steps:"}</span>
                </div>
                <ol className="m-0 flex list-decimal flex-col gap-0.5 ps-4 text-text-2">
                  <li>{isAr ? "اضغط علامة القفل 🔒 أو الإعدادات بجانب رابط الموقع فوق." : "Tap the lock icon 🔒 or Site Settings next to the address bar."}</li>
                  <li>{isAr ? "فعّل «الكاميرا / Camera» على السماح (Allow)، وسيفتح تلقائياً." : "Set Camera to Allow — live scanning will resume automatically."}</li>
                </ol>
                <p className="m-0 text-[11px] text-text-3">
                  {isAr ? "أو استخدم زر «تصوير / رفع صورة» بالأسفل — يشتغل فوراً حتى لو الكاميرا المباشرة محظورة." : "Or tap 'Snap / Upload Photo' below — works immediately even if live camera is blocked."}
                </p>
              </div>
            ) : null}

            {/* Live Camera Viewport */}
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-secondary">
              <video ref={videoRef} playsInline autoPlay muted className="h-full w-full object-cover" />
              {cameraState === "active" ? (
                <>
                  <div className="pointer-events-none absolute start-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-secondary/80 px-2.5 py-1 text-[11px] font-semibold text-on-secondary backdrop-blur-xs">
                    <span className="size-2 animate-pulse rounded-full bg-success" aria-hidden="true" />
                    <span>{isAr ? "يلقط الباركود تلقائياً..." : "Auto-detecting barcode..."}</span>
                  </div>
                  <div className="pointer-events-none absolute inset-x-[8%] inset-y-[22%] rounded-xl border-2 border-dashed border-on-primary/70" />
                  <div className="pointer-events-none absolute inset-x-[12%] top-1/2 h-0.5 -translate-y-1/2 bg-danger shadow-sm" />
                  <div className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-center">
                    <span className="rounded-lg bg-secondary/80 px-2.5 py-1 text-[11px] font-medium text-on-secondary backdrop-blur-xs">
                      {isAr
                        ? "وجّه الخط الأحمر على خطوط الباركود (يلقط لوحده) — أو اضغط OCR للنص"
                        : "Aim red line on BARCODE lines (auto-detects) — or tap OCR for text"}
                    </span>
                  </div>
                </>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-surface-2/95 p-4 text-center text-small text-text-2">
                  <Camera className="size-6 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <p className="m-0 max-w-xs leading-relaxed">
                    {cameraState === "starting"
                      ? isAr ? "جاري فتح الكاميرا..." : "Opening camera..."
                      : cameraState === "denied"
                        ? isAr ? "في انتظار السماح بالكاميرا..." : "Waiting for camera permission..."
                        : cameraState === "busy"
                          ? isAr ? "الكاميرا مستخدمة في تطبيق آخر. أغلقه ثم اضغط إعادة المحاولة." : "Camera is busy in another app. Close it and retry."
                          : cameraState === "no_camera"
                            ? isAr ? "لا توجد كاميرا متصلة — استخدم جهاز السكانر USB أو ارفع صورة الملصق." : "No camera detected — use USB scanner or upload sticker photo."
                            : cameraState === "insecure"
                              ? isAr ? "الكاميرا تتطلب رابط HTTPS آمن." : "Live camera requires HTTPS."
                              : isAr
                                ? "الكاميرا المباشرة غير متاحة — استخدم «تصوير / رفع صورة» بالأسفل أو سكانر USB."
                                : "Live camera unavailable — use 'Snap / Upload Photo' below or USB scanner."}
                  </p>
                  {errorCode ? <span dir="ltr" className="font-mono text-[10px] text-text-3">{errorCode}</span> : null}
                  {cameraState !== "starting" ? (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <Button type="button" variant="outline" size="sm" iconStart={RefreshCw} onClick={() => void startCamera()}>
                        {isAr ? "إعادة المحاولة" : "Retry camera"}
                      </Button>
                      <Button type="button" variant="primary" size="sm" iconStart={ImagePlus} onClick={() => fileInputRef.current?.click()}>
                        {isAr ? "تصوير / رفع صورة" : "Snap / Upload Photo"}
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Action bar: Focused Center-Box OCR + Native Camera Photo / Gallery */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhotoPick(e)}
              className="hidden"
            />
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                iconStart={FileText}
                loading={busyOcr}
                disabled={cameraState !== "active" || busyOcr}
                onClick={() => void scanCurrentFrameWithOcr()}
                className="rounded-xl"
              >
                {isAr ? "قراءة نص (OCR)" : "Read Text (OCR)"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                iconStart={ImagePlus}
                loading={busyOcr}
                disabled={busyOcr}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl"
              >
                {isAr ? "تصوير / رفع صورة" : "Snap / Upload Photo"}
              </Button>
            </div>

            {statusMessage ? (
              <p role="status" className="m-0 text-caption font-semibold text-link">
                {statusMessage}
              </p>
            ) : null}

            {/* Multi-barcode & OCR Candidate Picker */}
            {candidates.length > 0 ? (
              <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary-soft/45 p-3">
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {candidates.map((cand) => {
                    const badge = candidateBadge(cand.kind, cand.source, isAr);
                    return (
                      <li key={`${cand.source}-${cand.kind}-${cand.value}`}>
                        <button
                          type="button"
                          onClick={() => commitCode(cand.value, false)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-start transition-colors hover:border-primary hover:bg-primary-soft/50"
                        >
                          <span dir="ltr" className="truncate font-mono text-small font-bold text-text">
                            {cand.value}
                          </span>
                          <span className={cx("shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold", badge.tone)}>
                            {badge.text}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <button
                  type="button"
                  onClick={() => {
                    setCandidates([]);
                    pausedForPickerRef.current = false;
                    setStatusMessage(null);
                  }}
                  className="self-end text-caption font-semibold text-text-3 hover:text-text"
                >
                  {isAr ? "مسح من جديد" : "Scan again"}
                </button>
              </div>
            ) : null}

            {/* Continuous batch history */}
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

            {/* USB / Bluetooth Laser Gun Box + Demo Simulation */}
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-caption font-semibold text-text-2">
                  {isAr ? "جهاز السكانر USB / ليزر (أو تعديل يدوي)" : "USB / Laser Gun (or manual edit)"}
                </label>
                <button
                  type="button"
                  onClick={simulateLaserScan}
                  title={isAr ? "محاكاة تجريبية بدون توصيل جهاز ليزر فعلي" : "Demo simulation without a physical laser gun"}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2 py-1 text-[11px] font-semibold text-text-2 transition-colors hover:border-primary hover:text-link"
                >
                  <Zap className="size-3 text-warning" strokeWidth={2} aria-hidden="true" />
                  <span>{isAr ? "محاكاة تجريبية" : "Demo Sim"}</span>
                </button>
              </div>
              <div className="relative flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <input
                    ref={inputRef}
                    type="text"
                    dir="ltr"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitCode(manualInput, false);
                      }
                    }}
                    placeholder={isAr ? "امسح بجهاز USB أو اكتب/عدّل السيريال..." : "Scan with USB gun or type/edit serial..."}
                    className={cx(
                      "h-10 w-full rounded-xl border bg-bg px-3 font-mono text-small text-text transition-colors focus:border-primary focus:outline-none",
                      laserFlash ? "border-danger ring-2 ring-danger/30" : "border-border"
                    )}
                  />
                  {laserFlash ? (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 top-1/2 h-0.5 -translate-y-1/2 bg-danger shadow-sm" />
                  ) : null}
                </div>
                <Button type="button" variant="primary" size="sm" onClick={() => commitCode(manualInput, false)} disabled={!manualInput.trim()}>
                  {isAr ? "تأكيد" : "Apply"}
                </Button>
              </div>
              <p className="m-0 text-[11px] text-text-3">
                {isAr
                  ? "نصيحة: مسح خطوط الباركود أسرع ودقته 100%؛ واستخدم OCR فقط للقطع التي لا تحتوي باركود."
                  : "Tip: Scanning barcode bars is instant & 100% exact; use OCR only for parts without a barcode."}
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
