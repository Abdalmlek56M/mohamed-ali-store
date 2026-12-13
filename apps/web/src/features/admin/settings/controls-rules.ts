/** Store controls: maintenance & update mode, announcement, page switches and homepage section order. */
import type { Schemas } from "@mas/api-client";
import { cairoDateTimeLocalToIso, isoToCairoDateTimeLocal } from "../banners/banner-rules.ts";

export type StoreControlSettings = Schemas["StoreControlSettings"];

/** The keys the server accepts, in the board's order; each must appear exactly once. */
export const HOMEPAGE_SECTION_KEYS = ["hero", "categories", "brands", "offers", "discovery", "guide", "latest", "closing"] as const;

export interface HomepageSectionForm {
  key: string;
  visible: boolean;
}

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
  homepageSections: HomepageSectionForm[];
}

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
  guestCheckoutEnabled: value.guestCheckoutEnabled ?? false,
  warrantyEnabled: value.warrantyEnabled ?? false,
  servicesEnabled: value.servicesEnabled ?? false,
  buildSharingEnabled: value.buildSharingEnabled ?? false,
  minimumOrderAmount: String(value.minimumOrderAmount ?? 0),
  homepageSections: (value.homepageSections ?? []).map((section) => ({ key: section.key ?? "", visible: section.visible ?? true }))
});

export const controlsValue = (form: ControlsForm): StoreControlSettings => ({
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
  homepageSections: form.homepageSections.map((section) => ({ key: section.key, visible: section.visible }))
});
