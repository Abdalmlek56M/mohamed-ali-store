/** Store controls: maintenance & update mode, announcement, page switches and homepage section order. */
import type { Schemas } from "@mas/api-client";
import { cairoDateTimeLocalToIso, isoToCairoDateTimeLocal } from "../banners/banner-rules.ts";

export type StoreControlSettings = Schemas["StoreControlSettings"];

/** The canonical homepage sections in default order; each must appear exactly once when saved. */
export const HOMEPAGE_SECTION_KEYS = [
  "hero",
  "categories",
  "stripBanners",
  "offers",
  "categoryRails",
  "latest",
  "readyBuilds",
  "features",
  "brands",
  "faq"
] as const;

export type HomepageSectionKey = (typeof HOMEPAGE_SECTION_KEYS)[number];

export interface HomepageSectionForm {
  key: string;
  visible: boolean;
}

export function defaultHomepageSections(): HomepageSectionForm[] {
  return HOMEPAGE_SECTION_KEYS.map((key) => ({ key, visible: true }));
}

/** Reconciles saved/legacy section lists with the current canonical keys while preserving saved order & visibility. */
export function resolveHomepageSections(stored: readonly { key?: string | null; visible?: boolean | null }[] | null | undefined): HomepageSectionForm[] {
  const known = new Set<string>(HOMEPAGE_SECTION_KEYS);
  const result: HomepageSectionForm[] = [];
  const seen = new Set<string>();

  for (const item of stored ?? []) {
    const key = item.key ?? "";
    if (known.has(key) && !seen.has(key)) {
      result.push({ key, visible: item.visible ?? true });
      seen.add(key);
    }
  }

  if (result.length === HOMEPAGE_SECTION_KEYS.length) return result;

  for (let i = 0; i < HOMEPAGE_SECTION_KEYS.length; i++) {
    const key = HOMEPAGE_SECTION_KEYS[i]!;
    if (seen.has(key)) continue;
    let insertAt = 0;
    for (let prev = i - 1; prev >= 0; prev--) {
      const prevIndex = result.findIndex((s) => s.key === HOMEPAGE_SECTION_KEYS[prev]);
      if (prevIndex >= 0) {
        insertAt = prevIndex + 1;
        break;
      }
    }
    result.splice(insertAt, 0, { key, visible: true });
    seen.add(key);
  }

  return result;
}

export const HERO_LAYOUTS = ["split", "fullSlider", "static", "collage"] as const;
export type HeroLayout = (typeof HERO_LAYOUTS)[number];

export interface ControlsForm {
  maintenanceMode: boolean;
  maintenanceTitleAr: string;
  maintenanceTitleEn: string;
  maintenanceMessageAr: string;
  maintenanceMessageEn: string;
  maintenanceEndsAt: string;
  announcementText: string;
  showSoldOut: boolean;
  showOfferCountdown: boolean;
  guestCheckoutEnabled: boolean;
  /** Customer-side warranty (lookup page, account, invoices, emails); the admin keeps warranty either way. */
  warrantyEnabled: boolean;
  /** The services offer: services page and the sell / trade-in / service forms. */
  servicesEnabled: boolean;
  /** Customer builds and sharing: saving, sharing and publishing builds and the customer-builds page; the admin review list stays. */
  buildSharingEnabled: boolean;
  minimumOrderAmount: string;
  heroLayout: HeroLayout;
  featuredCategorySlugs: string;
  homepageSections: HomepageSectionForm[];
}

const parseHeroLayout = (raw: unknown): HeroLayout =>
  raw === "fullSlider" || raw === "static" || raw === "collage" ? raw : "split";

export const controlsForm = (value: StoreControlSettings): ControlsForm => ({
  maintenanceMode: value.maintenanceMode ?? false,
  maintenanceTitleAr: value.maintenanceTitleAr ?? "",
  maintenanceTitleEn: value.maintenanceTitleEn ?? "",
  maintenanceMessageAr: value.maintenanceMessageAr ?? "",
  maintenanceMessageEn: value.maintenanceMessageEn ?? "",
  maintenanceEndsAt: isoToCairoDateTimeLocal(value.maintenanceEndsAtUtc),
  announcementText: value.announcementText ?? "",
  showSoldOut: value.showSoldOut ?? true,
  showOfferCountdown: value.showOfferCountdown ?? true,
  guestCheckoutEnabled: value.guestCheckoutEnabled ?? true,
  warrantyEnabled: value.warrantyEnabled ?? false,
  servicesEnabled: value.servicesEnabled ?? false,
  buildSharingEnabled: value.buildSharingEnabled ?? false,
  minimumOrderAmount: String(value.minimumOrderAmount ?? 0),
  heroLayout: parseHeroLayout((value as { heroLayout?: string }).heroLayout),
  featuredCategorySlugs: Array.isArray((value as { featuredCategorySlugs?: unknown }).featuredCategorySlugs)
    ? ((value as { featuredCategorySlugs?: string[] }).featuredCategorySlugs ?? []).join(", ")
    : "",
  homepageSections: resolveHomepageSections(value.homepageSections)
});

export const controlsValue = (form: ControlsForm): StoreControlSettings =>
  ({
    maintenanceMode: form.maintenanceMode,
    maintenanceTitleAr: form.maintenanceTitleAr.trim() || null,
    maintenanceTitleEn: form.maintenanceTitleEn.trim() || null,
    maintenanceMessageAr: form.maintenanceMessageAr.trim() || null,
    maintenanceMessageEn: form.maintenanceMessageEn.trim() || null,
    maintenanceEndsAtUtc: form.maintenanceEndsAt ? cairoDateTimeLocalToIso(form.maintenanceEndsAt) : null,
    announcementText: form.announcementText.trim() || null,
    showSoldOut: form.showSoldOut,
    showOfferCountdown: form.showOfferCountdown,
    guestCheckoutEnabled: form.guestCheckoutEnabled,
    warrantyEnabled: form.warrantyEnabled,
    servicesEnabled: form.servicesEnabled,
    buildSharingEnabled: form.buildSharingEnabled,
    minimumOrderAmount: form.minimumOrderAmount.trim() === "" ? 0 : Number(form.minimumOrderAmount),
    heroLayout: form.heroLayout,
    featuredCategorySlugs: form.featuredCategorySlugs
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    homepageSections: form.homepageSections.map((section) => ({ key: section.key, visible: section.visible }))
  }) as StoreControlSettings;
