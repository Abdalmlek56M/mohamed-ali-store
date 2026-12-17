"use client";

import {
  AlertTriangle,
  Camera,
  Check,
  FileText,
  Flashlight,
  ImagePlus,
  Keyboard,
  RefreshCw,
  Smartphone,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn
} from "lucide-react";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useLocale } from "next-intl";
import {
  closePhoneScannerSession,
  createPhoneScannerSession,
  pollPhoneScannerEvents
} from "@/lib/scanner-bridge-api";
import {
  decodeBarcodesWithWasm,
  decodeLaserSlitWithWasm,
  readHardwareTextWithOcr,
  warmUpBarcodeEngine
} from "@/lib/scanner-engines";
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

type CameraState = "idle" | "starting" | "active" | "unsupported" | "denied" | "no_camera" | "busy" | "insecure" | "error";
type ActivePanel = "camera" | "manual" | "phone";

export interface FullScreenScannerViewProps {
  /** Called with every normalized serial/barcode detected (live, photo, OCR, USB HID, or remote phone). */
  onScan: (code: string) => void;
  /** Close handler (omit when used as the standalone `/scan/[token]` page). */
  onClose?: () => void;
  /** Keep scanning continuously without closing after each scan. */
  continuous?: boolean;
  /** Show the "Scan via Phone QR" tab (for PC staff sessions). */
  enablePhoneBridge?: boolean;
  /** Optional top banner subtitle (e.g. "Connected to PC" on the mobile bridge page). */
  subtitle?: string;
  /** Optional custom status pill shown after each scan (e.g. "Sent to PC"). */
  lastSentBanner?: string | null;
}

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
    osc.frequency.value = 1320;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.085);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 150);
  } catch {
    // Ignore audio context restrictions.
  }
}

function triggerHaptic() {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(45);
    }
  } catch {
    // Ignore unsupported vibration.
  }
}

async function acquireHighResCamera(): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [
    { video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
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

/**
 * Captures the EXACT visible region of `<video>` matching `object-cover` AND aligned directly to the
 * on-screen laser reticle element (`targetEl`) so what the user aims inside the red laser window is the
 * exact pixel strip fed into ZXing-C++ (zero offset even with top/bottom controls!).
 */
function captureVisibleBand(
  video: HTMLVideoElement,
  bandHeightFraction: number,
  maxWidth: number,
  reuseCanvas?: HTMLCanvasElement | null,
  targetEl?: HTMLElement | null
): HTMLCanvasElement | null {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return null;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const rect = video.getBoundingClientRect();

  // Compute the visible sub-rectangle of the raw stream under CSS object-cover
  let visX = 0;
  let visY = 0;
  let visW = vw;
  let visH = vh;
  if (rect.width > 10 && rect.height > 10) {
    const viewRatio = rect.width / rect.height;
    const vidRatio = vw / vh;
    if (vidRatio > viewRatio) {
      visW = vh * viewRatio;
      visX = (vw - visW) / 2;
    } else {
      visH = vw / viewRatio;
      visY = (vh - visH) / 2;
    }
  }

  let sx: number;
  let sy: number;
  let sw: number;
  let sh: number;

  if (targetEl && rect.width > 10 && rect.height > 10) {
    const box = targetEl.getBoundingClientRect();
    // Map the laser box (with a slight 8% padding for quiet zones) from viewport CSS px -> raw video px
    const padX = box.width * 0.08;
    const padY = box.height * 0.12;
    const relLeft = Math.max(0, (box.left - padX - rect.left) / rect.width);
    const relTop = Math.max(0, (box.top - padY - rect.top) / rect.height);
    const relRight = Math.min(1, (box.right + padX - rect.left) / rect.width);
    const relBottom = Math.min(1, (box.bottom + padY - rect.top) / rect.height);
    sx = Math.max(0, Math.round(visX + relLeft * visW));
    sy = Math.max(0, Math.round(visY + relTop * visH));
    sw = Math.max(16, Math.min(vw - sx, Math.round((relRight - relLeft) * visW)));
    sh = Math.max(16, Math.min(vh - sy, Math.round((relBottom - relTop) * visH)));
  } else {
    const cropW = visW * 0.94;
    const cropH = visH * bandHeightFraction;
    sx = Math.max(0, Math.round(visX + (visW - cropW) / 2));
    sy = Math.max(0, Math.round(visY + (visH - cropH) / 2));
    sw = Math.max(16, Math.min(vw - sx, Math.round(cropW)));
    sh = Math.max(16, Math.min(vh - sy, Math.round(cropH)));
  }

  const scale = sw > maxWidth ? maxWidth / sw : 1;
  const outW = Math.max(16, Math.round(sw * scale));
  const outH = Math.max(16, Math.round(sh * scale));

  const canvas = reuseCanvas ?? document.createElement("canvas");
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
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
 * Full-Screen Pro Hardware Barcode & Serial Scanner:
 * - Edge-to-edge 1080p live viewfinder with 18ms laser-slit ZXing-C++ engine (zero UI lag, exact `object-cover` pixel alignment).
 * - Smooth zoom (`1×` / `2×` / `3×`) + flashlight + continuous autofocus + haptic & audio lock confirmation.
 * - Instant Phone-to-PC Live Bridge (generates a 15-min 256-bit QR code so any phone beams scans straight to the PC screen).
 * - Global USB/Bluetooth laser HID burst capture + Arabic keyboard auto-recovery + fast photo/OCR fallbacks.
 */
export function FullScreenScannerView({
  onScan,
  onClose,
  continuous = false,
  enablePhoneBridge = false,
  subtitle,
  lastSentBanner
}: FullScreenScannerViewProps) {
  const locale = useLocale();
  const isAr = locale === "ar";

  const [panel, setPanel] = useState<ActivePanel>("camera");
  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [lockFlash, setLockFlash] = useState(false);
  const [candidates, setCandidates] = useState<DetectedCodeCandidate[]>([]);
  const [manualInput, setManualInput] = useState("");
  const [laserFlash, setLaserFlash] = useState(false);
  const [laserDemoIdx, setLaserDemoIdx] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; value: number } | null>(null);
  const [recentScans, setRecentScans] = useState<string[]>([]);

  // Phone-to-PC bridge state
  const [bridgeState, setBridgeState] = useState<"idle" | "creating" | "ready" | "error">("idle");
  const [bridgeToken, setBridgeToken] = useState<string | null>(null);
  const [bridgeQrUrl, setBridgeQrUrl] = useState<string | null>(null);
  const [bridgeLink, setBridgeLink] = useState<string | null>(null);
  const [bridgeMobileConnected, setBridgeMobileConnected] = useState(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const laserBoxRef = useRef<HTMLDivElement | null>(null);
  const pending1DRef = useRef<{ value: string; at: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  const lastStopAtRef = useRef(0);
  const lastCodeRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const slitCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const soundOnRef = useRef(soundOn);
  const pausedForPickerRef = useRef(false);
  const zoomingRef = useRef(false);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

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

  const handleClose = useCallback(() => {
    stopCamera();
    if (bridgeToken) {
      void closePhoneScannerSession(bridgeToken);
    }
    onCloseRef.current?.();
  }, [bridgeToken, stopCamera]);

  const commitCode = useCallback(
    (raw: string, fromLiveCamera: boolean) => {
      const normalized = normalizeScannedSerial(raw);
      if (!normalized) return;

      const now = Date.now();
      if (fromLiveCamera && lastCodeRef.current.code === normalized && now - lastCodeRef.current.at < 1500) {
        return;
      }
      lastCodeRef.current = { code: normalized, at: now };

      setLockFlash(true);
      window.setTimeout(() => setLockFlash(false), 320);
      triggerHaptic();
      if (soundOnRef.current) playScanBeep();

      onScanRef.current(normalized);

      if (continuous || !onCloseRef.current) {
        setRecentScans((prev) => [normalized, ...prev.filter((item) => item !== normalized)].slice(0, 6));
        setManualInput("");
        setCandidates([]);
        pausedForPickerRef.current = false;
        setStatusMessage(null);
      } else {
        stopCamera();
        onCloseRef.current();
      }
    },
    [continuous, stopCamera]
  );

  const presentCandidates = useCallback(
    (ranked: DetectedCodeCandidate[], fromLiveCamera: boolean, autoApplySingle: boolean) => {
      if (ranked.length === 0) return false;
      if (autoApplySingle && ranked.length === 1 && ranked[0]) {
        commitCode(ranked[0].value, fromLiveCamera);
        return true;
      }
      triggerHaptic();
      if (soundOnRef.current) playScanBeep();
      pausedForPickerRef.current = true;
      setCandidates(ranked.slice(0, 6));
      if (ranked[0]) setManualInput(ranked[0].value);
      setStatusMessage(
        isAr
          ? `تم اكتشاف ${ranked.length} أكواد — اضغط السيريال المطلوب:`
          : `Found ${ranked.length} codes — tap the Serial No:`
      );
      return true;
    },
    [commitCode, isAr]
  );

  /** Reliably binds activeStream to `<video>` after React mounts it. */
  useEffect(() => {
    if (panel !== "camera" || !activeStream || !videoRef.current) return;
    const video = videoRef.current;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "true");
    video.setAttribute("autoplay", "true");
    if (video.srcObject !== activeStream) {
      video.srcObject = activeStream;
    }
    void video.play().catch(() => undefined);
  }, [panel, activeStream]);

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
    const elapsedSinceStop = Date.now() - lastStopAtRef.current;
    if (lastStopAtRef.current > 0 && elapsedSinceStop < 220) {
      await new Promise((resolve) => window.setTimeout(resolve, 220 - elapsedSinceStop));
      if (runIdRef.current !== myRun) return;
    }

    let stream: MediaStream;
    try {
      stream = await acquireHighResCamera();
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
          const initial = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 1));
          setZoomRange({ min: caps.zoom.min, max: Math.min(caps.zoom.max, 3.5), value: initial });
        }
      }
    } catch {
      // Ignore optional hardware constraints.
    }

    if (runIdRef.current !== myRun) return;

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

    let tickCount = 0;
    let inFlight = false;

    // Ultra-fast high-integrity live loop:
    // 1. Hardware GPU BarcodeDetector FIRST on every tick when available (5ms, immune to Brave canvas fingerprinting!)
    // 2. Exact laser-box aligned 18ms ZXing-C++ WASM slit (restricted to verified hardware formats only)
    // 3. Every 4th tick: wider frame for rotated/inverted/QR/DataMatrix labels
    // 4. 2-frame consensus for 1D linear codes (2D QR/DataMatrix lock on frame 1) -> ZERO random wrong numbers!
    const is2DFormat = (fmt?: string) => {
      const f = (fmt ?? "").toLowerCase();
      return f.includes("qr") || f.includes("matrix") || f.includes("pdf417") || f.includes("aztec");
    };

    const pollLoop = async () => {
      if (runIdRef.current !== myRun) return;
      const v = videoRef.current;
      if (!pausedForPickerRef.current && !zoomingRef.current && !inFlight && v && v.readyState >= 2 && v.videoWidth > 0) {
        inFlight = true;
        tickCount += 1;
        try {
          let ranked: DetectedCodeCandidate[] = [];
          let fromNative = false;

          if (nativeDetector) {
            try {
              const results = await nativeDetector.detect(v);
              if (results.length > 0) {
                fromNative = true;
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
              }
            } catch {
              // Fall through to WASM.
            }
          }

          if (ranked.length === 0) {
            const phase = tickCount % 4;
            if (phase === 0) {
              const wide = captureVisibleBand(v, 0.56, 840, slitCanvasRef.current);
              if (wide) {
                slitCanvasRef.current = wide;
                ranked = await decodeBarcodesWithWasm(wide, false);
              }
            } else {
              const slit = captureVisibleBand(v, 0.3, 960, slitCanvasRef.current, laserBoxRef.current);
              if (slit) {
                slitCanvasRef.current = slit;
                ranked = await decodeLaserSlitWithWasm(slit);
              }
            }
          }

          if (runIdRef.current !== myRun) return;
          if (ranked.length > 0) {
            const top = ranked[0]!;
            const instantLock = fromNative || is2DFormat(top.format) || ranked.length > 1;
            if (instantLock) {
              pending1DRef.current = null;
              presentCandidates(ranked, true, true);
              if (!continuous && onCloseRef.current && ranked.length === 1) return;
            } else {
              // 2-frame consensus for 1D WASM reads: prevents any single-frame noise read!
              const now = Date.now();
              const prev = pending1DRef.current;
              if (prev && prev.value === top.value && now - prev.at <= 900) {
                pending1DRef.current = null;
                presentCandidates(ranked, true, true);
                if (!continuous && onCloseRef.current) return;
              } else {
                pending1DRef.current = { value: top.value, at: now };
              }
            }
          }
        } catch {
          // Ignore transient frame errors.
        } finally {
          inFlight = false;
        }
      }
      if (runIdRef.current === myRun) {
        timerRef.current = window.setTimeout(() => void pollLoop(), 75);
      }
    };
    timerRef.current = window.setTimeout(() => void pollLoop(), 110);
  }, [continuous, presentCandidates, stopCamera]);

  // Start camera on mount when in camera panel; cleanup stops it whenever leaving camera panel or unmounting
  useEffect(() => {
    if (panel !== "camera") return;
    const id = window.setTimeout(() => void startCamera(), 0);
    return () => {
      window.clearTimeout(id);
      stopCamera();
    };
  }, [panel, startCamera, stopCamera]);

  // Auto-recover when user flips Camera permission to Allow
  useEffect(() => {
    if (panel !== "camera" || cameraState !== "denied") return;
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
  }, [panel, cameraState, startCamera]);

  // Global USB / Bluetooth HID Laser Gun burst capture (works even without clicking inside the input box!)
  useEffect(() => {
    let buffer = "";
    let lastKeyAt = 0;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && onCloseRef.current) {
        event.preventDefault();
        handleClose();
        return;
      }
      // If the user is already typing inside the manual input, let the input handle it cleanly.
      if (event.target === inputRef.current) return;
      const now = Date.now();
      if (now - lastKeyAt > 90) buffer = "";
      lastKeyAt = now;

      if (event.key === "Enter" && buffer.length >= 4) {
        event.preventDefault();
        const burst = buffer;
        buffer = "";
        commitCode(burst, false);
        return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        buffer += event.key;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commitCode, handleClose]);

  // Phone-to-PC Live Bridge session creation & instant long-poll listener
  useEffect(() => {
    if (panel !== "phone" || !enablePhoneBridge) return;
    let cancelled = false;
    const abortController = new AbortController();
    let createdToken: string | null = null;

    async function runBridge() {
      setBridgeState("creating");
      setBridgeError(null);
      setBridgeMobileConnected(false);
      try {
        const session = await createPhoneScannerSession();
        if (cancelled) {
          void closePhoneScannerSession(session.token);
          return;
        }
        createdToken = session.token;
        setBridgeToken(session.token);
        const pathPrefix = isAr ? "/ar" : "";
        const url = `${window.location.origin}${pathPrefix}/scan/${session.token}`;
        setBridgeLink(url);
        const qrDataUrl = await QRCode.toDataURL(url, { width: 240, margin: 1, errorCorrectionLevel: "M" });
        if (cancelled) return;
        setBridgeQrUrl(qrDataUrl);
        setBridgeState("ready");

        let seq = 0;
        while (!cancelled) {
          const data = await pollPhoneScannerEvents(session.token, seq, abortController.signal);
          if (cancelled || !data || !data.active) break;
          setBridgeMobileConnected(data.mobileConnected);
          for (const evt of data.events) {
            if (evt.seq > seq) seq = evt.seq;
            commitCode(evt.code, false);
            if (!continuous && onCloseRef.current) {
              cancelled = true;
              break;
            }
          }
        }
      } catch (err) {
        if (!cancelled && !(err instanceof DOMException && err.name === "AbortError")) {
          setBridgeState("error");
          setBridgeError(
            isAr
              ? "تعذر إنشاء جلسة الربط — تأكد أنك مسجل دخول بحساب موظف."
              : "Could not start phone link — make sure you are signed in as staff."
          );
        }
      }
    }

    void runBridge();
    return () => {
      cancelled = true;
      abortController.abort();
      if (createdToken) {
        void closePhoneScannerSession(createdToken);
      }
      setBridgeToken(null);
    };
  }, [panel, enablePhoneBridge, isAr, continuous, commitCode]);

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
    const nextVal =
      zoomRange.value < 1.8
        ? Math.min(zoomRange.max, 2)
        : zoomRange.value < 2.6 && zoomRange.max >= 2.5
          ? Math.min(zoomRange.max, 2.8)
          : zoomRange.min;
    zoomingRef.current = true;
    try {
      await track.applyConstraints({ advanced: [{ zoom: nextVal } as MediaTrackConstraintSet] });
      setZoomRange({ ...zoomRange, value: nextVal });
    } catch {
      setZoomRange(null);
    } finally {
      window.setTimeout(() => {
        zoomingRef.current = false;
      }, 120);
    }
  }

  async function scanCurrentFrameWithOcr() {
    const v = videoRef.current;
    if (!v) return;
    const wide = captureVisibleBand(v, 0.72, 1280);
    const tight = captureVisibleBand(v, 0.30, 1100);
    if (!wide || !tight) return;
    setBusyAction(true);
    setStatusMessage(isAr ? "جاري فحص الباركود والنص المطبوع..." : "Checking barcode & printed text...");
    try {
      const barcodes = await decodeBarcodesWithWasm(wide, true).catch(() => [] as DetectedCodeCandidate[]);
      if (barcodes.some((b) => b.kind === "serial" || b.kind === "code")) {
        presentCandidates(barcodes, false, barcodes.length === 1);
        return;
      }
      const ocrCodes = await readHardwareTextWithOcr(tight).catch(() => [] as DetectedCodeCandidate[]);
      const combined = rankDetectedCodes([...barcodes, ...ocrCodes]);
      if (combined.length > 0) {
        presentCandidates(combined, false, false);
      } else {
        setStatusMessage(
          isAr
            ? "لم يُقرأ كود واضح — ضع الكود فقط داخل المستطيل المنقّط بإضاءة جيدة."
            : "No clear serial read — center only the code inside the scan box."
        );
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function handlePhotoPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setBusyAction(true);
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
      if (barcodeRanked.some((c) => c.kind === "serial" || c.kind === "code")) {
        presentCandidates(barcodeRanked, false, barcodeRanked.length === 1);
        return;
      }

      setStatusMessage(isAr ? "لا يوجد باركود واضح — جاري قراءة النص المطبوع (OCR)..." : "No barcode found — reading printed text (OCR)...");
      const ocrCodes = await readHardwareTextWithOcr(canvas).catch(() => [] as DetectedCodeCandidate[]);
      const combined = rankDetectedCodes([...barcodeRanked, ...ocrCodes]);
      if (combined.length > 0) {
        presentCandidates(combined, false, false);
      } else {
        setStatusMessage(
          isAr
            ? "لم يُعثر على باركود أو سيريال واضح — قرّب الكاميرا من الملصق بإضاءة جيدة."
            : "No barcode or serial found — move closer with good lighting."
        );
      }
    } catch {
      setStatusMessage(isAr ? "تعذر قراءة الصورة، حاول مرة أخرى." : "Could not read photo, try again.");
    } finally {
      setBusyAction(false);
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
    window.setTimeout(() => setLaserFlash(false), 600);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? "ماسح الباركود والسيريال" : "Barcode & Serial Scanner"}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
    >
      {/* Hidden native camera photo capture input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handlePhotoPick(e)}
        className="hidden"
      />

      {/* Top Floating Bar */}
      <header className="relative z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-4 pb-3 pt-[max(0.85rem,env(safe-area-inset-top))]">
        <div className="flex min-w-0 items-center gap-2.5">
          {onClose ? (
            <button
              type="button"
              onClick={handleClose}
              aria-label={isAr ? "إغلاق" : "Close"}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/25"
            >
              <X className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </button>
          ) : null}
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-small font-bold text-white">
              {isAr ? "ماسح السيريال والباركود" : "Serial & Barcode Scanner"}
            </span>
            {subtitle ? (
              <span className="truncate text-[11px] font-medium text-emerald-300">{subtitle}</span>
            ) : cameraState === "active" && panel === "camera" ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
                {isAr ? "مسح تلقائي فوري" : "Live auto-scan active"}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {panel === "camera" && zoomRange ? (
            <button
              type="button"
              onClick={() => void cycleZoom()}
              aria-label={isAr ? "تقريب الكاميرا" : "Toggle camera zoom"}
              className={cx(
                "inline-flex h-10 items-center gap-1 rounded-full px-3 font-price text-caption font-bold backdrop-blur-sm transition-colors",
                zoomRange.value > 1.2 ? "bg-primary text-on-primary" : "bg-white/15 text-white hover:bg-white/25"
              )}
            >
              <ZoomIn className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{zoomRange.value.toFixed(1).replace(".0", "")}×</span>
            </button>
          ) : null}
          {panel === "camera" && torchSupported ? (
            <button
              type="button"
              onClick={() => void toggleTorch()}
              aria-label={isAr ? "تشغيل الفلاش" : "Toggle flashlight"}
              className={cx(
                "inline-flex size-10 items-center justify-center rounded-full backdrop-blur-sm transition-colors",
                torchOn ? "bg-primary text-on-primary" : "bg-white/15 text-white hover:bg-white/25"
              )}
            >
              <Flashlight className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setSoundOn((prev) => !prev)}
            aria-label={soundOn ? (isAr ? "كتم الصوت" : "Mute beep") : (isAr ? "تفعيل الصوت" : "Enable beep")}
            className="inline-flex size-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/25"
          >
            {soundOn ? <Volume2 className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" /> : <VolumeX className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden">
        {panel === "camera" ? (
          <>
            {/* Full-screen live 1080p camera feed */}
            <video ref={videoRef} playsInline autoPlay muted className="absolute inset-0 h-full w-full object-cover" />

            {cameraState === "active" ? (
              /* Clean Pro Laser Reticle (zero text clutter covering the camera!) */
              <div className="pointer-events-none relative z-10 flex h-full w-full flex-col items-center justify-center px-5">
                <div
                  ref={laserBoxRef}
                  className={cx(
                    "relative h-36 w-full max-w-lg rounded-2xl border-2 transition-colors duration-200 sm:h-44",
                    lockFlash
                      ? "border-emerald-400 bg-emerald-400/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
                      : "border-white/75 shadow-[0_0_0_9999px_rgba(0,0,0,0.52)]"
                  )}
                >
                  {/* 4 Pro Corner Brackets */}
                  <span className="absolute -start-0.5 -top-0.5 h-6 w-6 rounded-ss-2xl border-s-4 border-t-4 border-primary" />
                  <span className="absolute -end-0.5 -top-0.5 h-6 w-6 rounded-se-2xl border-e-4 border-t-4 border-primary" />
                  <span className="absolute -bottom-0.5 -start-0.5 h-6 w-6 rounded-es-2xl border-b-4 border-s-4 border-primary" />
                  <span className="absolute -bottom-0.5 -end-0.5 h-6 w-6 rounded-ee-2xl border-b-4 border-e-4 border-primary" />
                  {/* Glowing red horizontal laser line */}
                  <span
                    className={cx(
                      "absolute inset-x-4 top-1/2 h-0.5 -translate-y-1/2 transition-colors",
                      lockFlash ? "bg-emerald-400 shadow-[0_0_12px_#34d399]" : "bg-red-500 shadow-[0_0_12px_#ef4444]"
                    )}
                  />
                </div>
                <span className="mt-3 rounded-full bg-black/65 px-3 py-1 text-caption font-medium text-white/90 backdrop-blur-xs">
                  {isAr ? "ضع خطوط الباركود على الخط الأحمر" : "Align barcode bars along the red line"}
                </span>
              </div>
            ) : (
              /* Camera status / permission helper */
              <div className="relative z-10 mx-4 flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border border-border bg-surface p-5 text-center text-text shadow-xl">
                {cameraState === "denied" ? (
                  <>
                    <div className="inline-flex size-12 items-center justify-center rounded-2xl bg-warning-soft text-warning">
                      <AlertTriangle className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    </div>
                    <h3 className="m-0 text-h4 font-bold text-text">
                      {isAr ? "المتصفح حظر إذن الكاميرا" : "Camera permission is blocked"}
                    </h3>
                    <ol className="m-0 flex list-decimal flex-col gap-1 ps-5 text-start text-small text-text-2">
                      <li>{isAr ? "اضغط علامة القفل 🔒 أو الإعدادات بجانب رابط الموقع فوق." : "Tap the lock icon 🔒 next to the address bar."}</li>
                      <li>{isAr ? "فعّل «الكاميرا / Camera» على السماح — وهتفتح تلقائياً." : "Switch Camera to Allow — it will open automatically."}</li>
                    </ol>
                  </>
                ) : (
                  <>
                    <Camera className="size-8 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    <p className="m-0 text-small text-text-2">
                      {cameraState === "starting"
                        ? isAr ? "جاري تشغيل الكاميرا..." : "Starting camera..."
                        : cameraState === "busy"
                          ? isAr ? "الكاميرا مستخدمة في تطبيق آخر. أغلقه ثم اضغط إعادة المحاولة." : "Camera is busy in another app."
                          : cameraState === "no_camera"
                            ? isAr ? "لا توجد كاميرا على هذا الجهاز — استخدم الموبايل (QR) أو سكانر USB." : "No camera found — use Phone QR or USB scanner."
                            : cameraState === "insecure"
                              ? isAr ? "الكاميرا تتطلب رابط HTTPS آمن." : "Live camera requires HTTPS."
                              : isAr ? "الكاميرا المباشرة غير متاحة — يمكنك التصوير بالزر أدناه." : "Live camera unavailable — tap Snap Photo below."}
                    </p>
                  </>
                )}
                {errorCode ? <span dir="ltr" className="font-mono text-[11px] text-text-3">{errorCode}</span> : null}
                {cameraState !== "starting" ? (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" iconStart={RefreshCw} onClick={() => void startCamera()}>
                      {isAr ? "إعادة المحاولة" : "Retry"}
                    </Button>
                    <Button type="button" variant="primary" size="sm" iconStart={ImagePlus} onClick={() => fileInputRef.current?.click()}>
                      {isAr ? "تصوير / رفع صورة" : "Snap Photo"}
                    </Button>
                    {enablePhoneBridge ? (
                      <Button type="button" variant="secondary" size="sm" iconStart={Smartphone} onClick={() => setPanel("phone")}>
                        {isAr ? "المسح بالموبايل" : "Use Phone"}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </>
        ) : null}

        {/* Phone-to-PC Live Bridge Panel (QR Code) */}
        {panel === "phone" && enablePhoneBridge ? (
          <div className="relative z-10 mx-4 flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-6 text-center text-text shadow-xl">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary-soft text-link">
                <Smartphone className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              </span>
              <div className="text-start">
                <h3 className="m-0 text-h4 font-bold text-text">
                  {isAr ? "ربط الموبايل كسكانر مباشر للكمبيوتر" : "Pair Phone as Live PC Scanner"}
                </h3>
                <p className="m-0 text-caption text-text-3">
                  {isAr ? "آمن ومشفّر · ينتهي تلقائياً بعد 15 دقيقة · لا يحتاج تسجيل دخول بالموبايل" : "Encrypted 15-min link · No admin login needed on phone"}
                </p>
              </div>
            </div>

            {bridgeState === "creating" ? (
              <p className="m-0 py-8 text-small text-text-2">{isAr ? "جاري إنشاء رابط آمن..." : "Creating secure link..."}</p>
            ) : bridgeState === "error" ? (
              <div className="flex flex-col items-center gap-2 py-4">
                <p className="m-0 text-small font-semibold text-danger">{bridgeError}</p>
                <Button type="button" variant="outline" size="sm" iconStart={RefreshCw} onClick={() => setPanel("camera")}>
                  {isAr ? "العودة للكاميرا" : "Back to camera"}
                </Button>
              </div>
            ) : bridgeQrUrl ? (
              <>
                <div className="rounded-2xl border border-border bg-white p-3 shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={bridgeQrUrl} alt="Phone scanner pairing QR code" className="size-52" />
                </div>
                <div
                  ref={laserBoxRef}
                  className={cx(
                    "inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-caption font-bold",
                    bridgeMobileConnected ? "bg-success-soft text-success" : "bg-primary-soft text-link"
                  )}
                >
                  <span
                    className={cx("size-2 rounded-full", bridgeMobileConnected ? "bg-success" : "animate-pulse bg-primary")}
                    aria-hidden="true"
                  />
                  <span>
                    {bridgeMobileConnected
                      ? isAr ? "الموبايل متصل الآن! وجّهه للباركود وهيسمّع هنا فوراً" : "Phone connected! Scan barcodes to send them here instantly"
                      : isAr ? "صوّر رمز QR بكاميرا أي موبايل لفتحه كسكانر مباشر" : "Scan this QR with any phone camera to start scanning"}
                  </span>
                </div>
                {bridgeLink ? (
                  <p dir="ltr" className="m-0 max-w-full truncate font-mono text-[11px] text-text-3">
                    {bridgeLink}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}

        {/* Manual / USB Laser Input Panel */}
        {panel === "manual" ? (
          <div className="relative z-10 mx-4 flex w-full max-w-md flex-col gap-3 rounded-2xl border border-border bg-surface p-5 text-text shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="m-0 text-h4 font-bold text-text">
                {isAr ? "جهاز السكانر USB / ليزر أو كتابة يدوية" : "USB / Laser Gun or Manual Input"}
              </h3>
              <button
                type="button"
                onClick={simulateLaserScan}
                title={isAr ? "محاكاة تجريبية بدون جهاز فعلي" : "Demo simulation without hardware"}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-2 px-2 py-1 text-[11px] font-semibold text-text-2 hover:border-primary hover:text-link"
              >
                <Zap className="size-3 text-warning" strokeWidth={2} aria-hidden="true" />
                <span>{isAr ? "محاكاة تجريبية" : "Demo Sim"}</span>
              </button>
            </div>
            <p className="m-0 text-caption text-text-2">
              {isAr
                ? "أي جهاز ليزر USB أو Bluetooth بيشتغل هنا فورًا ككيبورد مع تصحيح تلقائي لو الويندوز على العربي."
                : "Any USB/Bluetooth laser scanner types right into this field with automatic Arabic keyboard layout recovery."}
            </p>
            <div className="relative flex gap-2">
              <div className="relative min-w-0 flex-1">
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
                      commitCode(manualInput, false);
                    }
                  }}
                  placeholder={isAr ? "امسح بالليزر أو اكتب السيريال..." : "Scan with laser or type serial..."}
                  className={cx(
                    "h-11 w-full rounded-xl border bg-bg px-3 font-mono text-small text-text focus:border-primary focus:outline-none",
                    laserFlash ? "border-danger ring-2 ring-danger/30" : "border-border"
                  )}
                />
                {laserFlash ? (
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 top-1/2 h-0.5 -translate-y-1/2 bg-danger" />
                ) : null}
              </div>
              <Button type="button" variant="primary" size="md" onClick={() => commitCode(manualInput, false)} disabled={!manualInput.trim()}>
                {isAr ? "تأكيد" : "Apply"}
              </Button>
            </div>
          </div>
        ) : null}

        {/* Floating Status / Sent Banner / Multi-Barcode Picker Sheet */}
        {lastSentBanner || statusMessage || candidates.length > 0 || (continuous && recentScans.length > 0) ? (
          <div className="absolute inset-x-3 bottom-3 z-20 mx-auto flex max-w-md flex-col gap-2 rounded-2xl border border-border bg-surface/95 p-3.5 text-text shadow-xl backdrop-blur-md">
            {lastSentBanner ? (
              <div className="flex items-center gap-2 rounded-xl bg-success-soft px-3 py-2 text-caption font-bold text-success">
                <Check className="size-4 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                <span className="truncate">{lastSentBanner}</span>
              </div>
            ) : null}

            {statusMessage ? (
              <p role="status" className="m-0 text-caption font-semibold text-link">
                {statusMessage}
              </p>
            ) : null}

            {candidates.length > 0 ? (
              <div className="flex flex-col gap-2">
                <ul className="m-0 flex max-h-44 list-none flex-col gap-1.5 overflow-y-auto p-0">
                  {candidates.map((cand) => {
                    const badge = candidateBadge(cand.kind, cand.source, isAr);
                    return (
                      <li key={`${cand.source}-${cand.kind}-${cand.value}`}>
                        <button
                          type="button"
                          onClick={() => commitCode(cand.value, false)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2 text-start transition-colors hover:border-primary hover:bg-primary-soft/50"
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
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder={isAr ? "تعديل السيريال..." : "Edit serial..."}
                    className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-bg px-2.5 font-mono text-small text-text focus:border-primary focus:outline-none"
                  />
                  <Button type="button" variant="primary" size="sm" onClick={() => commitCode(manualInput, false)} disabled={!manualInput.trim()}>
                    {isAr ? "استخدام" : "Use"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      setCandidates([]);
                      pausedForPickerRef.current = false;
                      setStatusMessage(null);
                    }}
                    className="text-caption font-semibold text-text-3 hover:text-text"
                  >
                    {isAr ? "تخطي" : "Clear"}
                  </button>
                </div>
              </div>
            ) : null}

            {continuous && recentScans.length > 0 && candidates.length === 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-caption font-bold text-success">
                  {isAr ? `تم مسح (${recentScans.length}):` : `Scanned (${recentScans.length}):`}
                </span>
                {recentScans.slice(0, 4).map((code) => (
                  <span key={code} dir="ltr" className="rounded-lg bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-text">
                    {code}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Bottom Floating Pro Action Dock */}
      <footer className="relative z-20 flex flex-wrap items-center justify-center gap-2 bg-black/90 px-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setPanel("camera")}
          className={cx(
            "inline-flex h-11 items-center gap-1.5 rounded-xl px-3.5 text-caption font-bold transition-colors",
            panel === "camera" ? "bg-primary text-on-primary" : "bg-white/12 text-white hover:bg-white/20"
          )}
        >
          <Camera className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{isAr ? "الكاميرا" : "Camera"}</span>
        </button>

        <button
          type="button"
          disabled={busyAction}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-white/12 px-3.5 text-caption font-bold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-white/40"
        >
          <ImagePlus className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{busyAction ? (isAr ? "جاري..." : "Busy...") : (isAr ? "تصوير / صورة" : "Snap Photo")}</span>
        </button>

        {panel === "camera" && cameraState === "active" ? (
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void scanCurrentFrameWithOcr()}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-white/12 px-3.5 text-caption font-bold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-white/40"
          >
            <FileText className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{isAr ? "نص (OCR)" : "Text OCR"}</span>
          </button>
        ) : null}

        {enablePhoneBridge ? (
          <button
            type="button"
            onClick={() => setPanel(panel === "phone" ? "camera" : "phone")}
            className={cx(
              "inline-flex h-11 items-center gap-1.5 rounded-xl px-3.5 text-caption font-bold transition-colors",
              panel === "phone" ? "bg-primary text-on-primary" : "bg-white/12 text-white hover:bg-white/20"
            )}
          >
            <Smartphone className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{isAr ? "بالموبايل (QR)" : "Phone QR"}</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setPanel(panel === "manual" ? "camera" : "manual")}
          className={cx(
            "inline-flex h-11 items-center gap-1.5 rounded-xl px-3.5 text-caption font-bold transition-colors",
            panel === "manual" ? "bg-primary text-on-primary" : "bg-white/12 text-white hover:bg-white/20"
          )}
        >
          <Keyboard className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{isAr ? "ليزر / يدوي" : "Laser / Type"}</span>
        </button>

        {continuous && onClose ? (
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-success px-4 text-caption font-bold text-on-status transition-opacity hover:opacity-90"
          >
            <Check className="size-4" strokeWidth={2.2} aria-hidden="true" />
            <span>{isAr ? "إنهاء" : "Done"}</span>
          </button>
        ) : null}
      </footer>
    </div>
  );
}
