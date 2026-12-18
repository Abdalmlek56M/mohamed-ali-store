/** Store banners: link resolution, schedule status, Cairo datetime conversion and form helpers. Pure, so it is tested. */
import type { StoreBanner, StoreBannerInput } from "./banners-api";

export const BANNER_LINK_TYPES = ["none", "product", "category", "build", "url"] as const;
export type BannerLinkType = (typeof BANNER_LINK_TYPES)[number];

export const BANNER_TONES = ["navy", "brand", "light"] as const;
export type BannerTone = (typeof BANNER_TONES)[number];

export const BANNER_PLACEMENTS = ["hero", "strip"] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];

export type BannerScheduleState = "inactive" | "scheduled" | "live" | "expired";

/** A designed upload fills its slot. Text-only builder campaigns can use the store's own part illustration. */
export function bannerVisual(href?: string | null, artwork?: string) {
  if (artwork) return { imageSrc: artwork, isArtwork: true };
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
  if (banner.endsAtUtc && Date.parse(banner.endsAtUtc) < nowMs) return "expired";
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

/** Converts a Cairo `YYYY-MM-DDTHH:mm` input string back into a UTC ISO string (handles Egypt DST accurately). */
export function cairoDateTimeLocalToIso(local: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!match) return null;
  const [, y, m, d, h, min] = match;
  const utcGuess = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(min), 0);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(utcGuess));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const cairoAtGuess = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const offsetMs = cairoAtGuess - utcGuess;
  return new Date(utcGuess - offsetMs).toISOString();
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
    isActive: true,
    startsAt: "",
    endsAt: ""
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
    endsAt: isoToCairoDateTimeLocal(banner.endsAtUtc)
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
    endsAtUtc: form.endsAt ? cairoDateTimeLocalToIso(form.endsAt) : null
  };
}

export function bannerFormValid(form: BannerFormState): boolean {
  if (!form.titleAr.trim() || !form.titleEn.trim()) return false;
  if (form.linkType !== "none" && !form.linkTarget.trim()) return false;
  if (form.startsAt && form.endsAt && form.endsAt <= form.startsAt) return false;
  return true;
}
