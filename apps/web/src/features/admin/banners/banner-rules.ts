/** Store banners: link resolution, schedule status, Cairo datetime conversion and form helpers. Pure, so it is tested. */
import type { StoreBanner, StoreBannerInput } from "./banners-api";

export const BANNER_LINK_TYPES = ["none", "product", "category", "build", "url"] as const;
export type BannerLinkType = (typeof BANNER_LINK_TYPES)[number];

export const BANNER_TONES = ["navy", "brand", "light"] as const;
export type BannerTone = (typeof BANNER_TONES)[number];

export const BANNER_PLACEMENTS = ["hero", "strip", "side", "section"] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];

export const BANNER_DISPLAY_MODES = ["cover", "contain"] as const;
export type BannerDisplayMode = (typeof BANNER_DISPLAY_MODES)[number];

export const BANNER_OVERLAY_STRENGTHS = ["none", "auto", "strong"] as const;
export type BannerOverlayStrength = (typeof BANNER_OVERLAY_STRENGTHS)[number];

export type BannerScheduleState = "inactive" | "scheduled" | "live" | "expired";
export type BannerTargetDevice = "desktop" | "mobile";

export interface BannerSizeSpec {
  width: number;
  height: number;
  label: string;
}

/** Recommended artwork dimensions per placement (matches docs/07-delivery-plan.md). */
export const BANNER_SIZE_GUIDE: Record<BannerPlacement, Record<BannerTargetDevice, BannerSizeSpec>> = {
  hero: {
    desktop: { width: 1920, height: 640, label: "1920×640 / 1440×720" },
    mobile: { width: 1080, height: 1080, label: "1080×1080" }
  },
  side: {
    desktop: { width: 900, height: 600, label: "900×600" },
    mobile: { width: 1080, height: 1080, label: "1080×1080" }
  },
  strip: {
    desktop: { width: 1920, height: 320, label: "1920×320" },
    mobile: { width: 1080, height: 400, label: "1080×400" }
  },
  section: {
    desktop: { width: 1440, height: 480, label: "1440×480" },
    mobile: { width: 1080, height: 540, label: "1080×540" }
  }
};

export type BannerFitStatus = "good" | "small" | "ratioMismatch";

/** Evaluates how closely an uploaded image matches the recommended dimensions & aspect ratio for its slot. */
export function evaluateBannerImageFit(
  width: number,
  height: number,
  placement: BannerPlacement,
  target: BannerTargetDevice
): { status: BannerFitStatus; spec: BannerSizeSpec } {
  const spec = BANNER_SIZE_GUIDE[placement][target];
  if (width <= 0 || height <= 0) return { status: "small", spec };
  if (width < spec.width * 0.5 || height < spec.height * 0.5) {
    return { status: "small", spec };
  }
  const actualRatio = width / height;
  const targetRatio = spec.width / spec.height;
  const drift = Math.abs(actualRatio - targetRatio) / targetRatio;
  if (drift > 0.45) {
    return { status: "ratioMismatch", spec };
  }
  return { status: "good", spec };
}

export function clampFocal(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** A designed upload fills its slot. Text-only builder campaigns can use the store's own part illustration. */
export function bannerVisual(href?: string | null, artwork?: string, mobile?: string) {
  if (artwork || mobile) return {
    ...(artwork ? { imageSrc: artwork } : {}),
    ...(mobile ? { mobileImageSrc: mobile } : {}),
    isArtwork: true
  };
  return href === "/builder" ? { imageSrc: "/images/categories/motherboard-v2.png" } : {};
}

/** Resolves a banner's linkType + linkTarget into a storefront href (or null when unlinked). */
export function resolveBannerHref(linkType: string, linkTarget: string | null | undefined): string | null {
  const target = linkTarget?.trim() ?? "";
  if (!target || linkType === "none") return null;
  switch (linkType) {
    case "product":
      return target.startsWith("/p/") ? target : `/p/${encodeURIComponent(target)}`;
    case "category":
      return `/products?category=${encodeURIComponent(target)}`;
    case "build":
      return target.startsWith("/builds/") ? target : `/builds/${encodeURIComponent(target)}`;
    case "url":
      return target.replace(/^\/bulider(?=[/?#]|$)/, "/builder");
    default:
      return null;
  }
}

/** Current live/scheduled/expired/inactive state of a banner relative to `now`. */
export function bannerScheduleState(
  banner: Pick<StoreBanner, "isActive" | "startsAtUtc" | "endsAtUtc">,
  now: Date
): BannerScheduleState {
  if (!banner.isActive) return "inactive";
  const nowMs = now.getTime();
  if (banner.startsAtUtc && Date.parse(banner.startsAtUtc) > nowMs) return "scheduled";
  if (banner.endsAtUtc && Date.parse(banner.endsAtUtc) <= nowMs) return "expired";
  return "live";
}

/** Converts an ISO UTC instant into a Cairo `YYYY-MM-DDTHH:mm` value for `<input type="datetime-local">`. */
export function isoToCairoDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** A local clock value can map to zero or two instants when Cairo changes its offset.
 * Never convert either case into an open-ended campaign or silently pick an hour. */
export function cairoDateTimeLocalToIso(local: string): string | null {
  const value = local.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const guess = Date.parse(value + ":00Z");
  if (!Number.isFinite(guess)) return null;
  const day = 86_400_000;
  const offsets = new Set([guess - day, guess + day].map(time =>
    Date.parse(isoToCairoDateTimeLocal(new Date(time).toISOString()) + ":00Z") - time));
  const matches = [...offsets].map(offset => new Date(guess - offset).toISOString())
    .filter(iso => isoToCairoDateTimeLocal(iso) === value);
  return matches.length === 1 ? matches[0]! : null;
}

export interface BannerFormState {
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  ctaLabelAr: string;
  ctaLabelEn: string;
  linkType: BannerLinkType;
  linkTarget: string;
  tone: BannerTone;
  placement: BannerPlacement;
  sortOrder: string;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
  focalX: number;
  focalY: number;
  mobileFocalX: number;
  mobileFocalY: number;
  displayMode: BannerDisplayMode;
  overlayStrength: BannerOverlayStrength;
}

export function emptyBannerForm(nextOrder = 0): BannerFormState {
  return {
    titleAr: "",
    titleEn: "",
    subtitleAr: "",
    subtitleEn: "",
    ctaLabelAr: "",
    ctaLabelEn: "",
    linkType: "none",
    linkTarget: "",
    tone: "navy",
    placement: "hero",
    sortOrder: String(nextOrder),
    isActive: false,
    startsAt: "",
    endsAt: "",
    focalX: 50,
    focalY: 50,
    mobileFocalX: 50,
    mobileFocalY: 50,
    displayMode: "contain",
    overlayStrength: "auto"
  };
}

export function bannerToForm(banner: StoreBanner): BannerFormState {
  return {
    titleAr: banner.titleAr,
    titleEn: banner.titleEn,
    subtitleAr: banner.subtitleAr ?? "",
    subtitleEn: banner.subtitleEn ?? "",
    ctaLabelAr: banner.ctaLabelAr ?? "",
    ctaLabelEn: banner.ctaLabelEn ?? "",
    linkType: (BANNER_LINK_TYPES.find((k) => k === banner.linkType) ?? "none"),
    linkTarget: banner.linkTarget ?? "",
    tone: (BANNER_TONES.find((k) => k === banner.tone) ?? "navy"),
    placement: (BANNER_PLACEMENTS.find((k) => k === banner.placement) ?? "hero"),
    sortOrder: String(banner.sortOrder),
    isActive: banner.isActive,
    startsAt: isoToCairoDateTimeLocal(banner.startsAtUtc),
    endsAt: isoToCairoDateTimeLocal(banner.endsAtUtc),
    focalX: clampFocal(banner.focalX),
    focalY: clampFocal(banner.focalY),
    mobileFocalX: clampFocal(banner.mobileFocalX),
    mobileFocalY: clampFocal(banner.mobileFocalY),
    displayMode: banner.displayMode === "contain" ? "contain" : "cover",
    overlayStrength: banner.overlayStrength === "none" || banner.overlayStrength === "strong" ? banner.overlayStrength : "auto"
  };
}

export function formToBannerInput(form: BannerFormState): StoreBannerInput {
  const sortOrder = Number.parseInt(form.sortOrder, 10);
  return {
    titleAr: form.titleAr.trim(),
    titleEn: form.titleEn.trim(),
    subtitleAr: form.subtitleAr.trim() || null,
    subtitleEn: form.subtitleEn.trim() || null,
    ctaLabelAr: form.ctaLabelAr.trim() || null,
    ctaLabelEn: form.ctaLabelEn.trim() || null,
    linkType: form.linkType,
    linkTarget: form.linkType === "url" || form.linkType === "none"
      ? resolveBannerHref(form.linkType, form.linkTarget)
      : form.linkTarget.trim() || null,
    tone: form.tone,
    placement: form.placement,
    sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
    isActive: form.isActive,
    startsAtUtc: form.startsAt ? cairoDateTimeLocalToIso(form.startsAt) : null,
    endsAtUtc: form.endsAt ? cairoDateTimeLocalToIso(form.endsAt) : null,
    focalX: clampFocal(form.focalX),
    focalY: clampFocal(form.focalY),
    mobileFocalX: clampFocal(form.mobileFocalX),
    mobileFocalY: clampFocal(form.mobileFocalY),
    displayMode: form.displayMode,
    overlayStrength: form.overlayStrength
  };
}

export function bannerFormValid(form: BannerFormState): boolean {
  if ((form.startsAt && !cairoDateTimeLocalToIso(form.startsAt)) || (form.endsAt && !cairoDateTimeLocalToIso(form.endsAt))) return false;
  if (!form.titleAr.trim() || !form.titleEn.trim()) return false;
  if (form.linkType !== "none" && !form.linkTarget.trim()) return false;
  if (form.startsAt && form.endsAt && form.endsAt <= form.startsAt) return false;
  return true;
}
