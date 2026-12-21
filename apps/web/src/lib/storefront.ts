import { BRAND_NAME } from "@/lib/seo/brand";
import "server-only";
import { cache } from "react";
import { unwrap, type Schemas } from "@mas/api-client";
import { createServerApi } from "./api/server";
import { freeShippingMinimum } from "@/features/cart/free-shipping";
import { defaultHomepageSections, resolveHomepageSections, type HomepageSectionForm } from "@/features/admin/settings/controls-rules";
import type { CategoryNode, PriceLabels } from "./categories";
import { defaultStorefrontLayout, normalizeStorefrontLayout, type StorefrontLayout } from "./storefront-layout";

export interface ContactLink {
  platform: string;
  value: string;
  showOnSite: boolean;
  showInFloatingButton: boolean;
}
/** A menu category; `image` is the uploaded category picture (often a transparent PNG), null when there is none. */
/** `icon` is the owner-picked key from the ready icon set, null when none was picked. */
export type MenuCategory = { id: string; name: string; nameEn?: string | null; slug: string; image: string | null; icon: string | null; availableCount?: number; children: MenuCategory[] };
/** An active brand (catalog filter, product page). */
export type Brand = { id: string; name: string; slug: string; logoStorageKey: string | null; availableCount?: number };

export interface PaymentMethods {
  cash: boolean;
  instaPay: boolean;
  wallet: boolean;
  bankTransfer?: boolean;
}

/** WhatsApp message templates from settings; empty when the owner cleared one (pages then use their own wording). */
export interface WhatsAppTemplates {
  general: string;
  product: string;
  build: string;
  order: string;
  warranty: string;
}

/** Checkout rules from settings: who may order, the minimum, lead-source chips and what is paid upfront. */
export interface CheckoutSettings {
  guestCheckoutEnabled: boolean;
  minimumOrderAmount: number;
  leadSources: string[];
  /** Orders above this subtotal also pay a deposit of `depositPercent` percent upfront. */
  depositThreshold: number;
  depositPercent: number;
  shippingPaidUpfront: boolean;
  instaPayAddress: string | null;
  instaPayInstructions?: string | null;
  walletNumber: string | null;
  walletInstructions?: string | null;
  bankTransferDetails?: string | null;
  bankTransferInstructions?: string | null;
  transferScreenshotPhone?: string | null;
  /** The owner's words on how to pay by transfer or wallet (plain text, may have several lines); null = nothing to show. */
  transferInstructions: string | null;
  /** Orders from this total (after discounts, before shipping) ship free; null while free shipping is off. */
  freeShippingMinimum: number | null;
}

export interface MaintenanceSettings {
  enabled: boolean;
  titleAr: string | null;
  titleEn: string | null;
  messageAr: string | null;
  messageEn: string | null;
  endsAtUtc: string | null;
}

export interface StorefrontData {
  storeName: string;
  announcementText: string | null;
  maintenance: MaintenanceSettings;
  englishEnabled: boolean;
  contactLinks: ContactLink[];
  email: string | null;
  domain: string | null;
  whatsAppHours: string | null;
  pickupAddress: string | null;
  pickupEnabled: boolean;
  payment: PaymentMethods;
  whatsAppTemplates: WhatsAppTemplates;
  checkout: CheckoutSettings;
  showSoldOut: boolean;
  /** Customer-side warranty visibility (`controls.warrantyEnabled`, default false; admin keeps all warranty screens). */
  warrantyEnabled: boolean;
  /** The services offer (`controls.servicesEnabled`, default false): the services page and the sell / trade-in / service forms. */
  servicesEnabled: boolean;
  /** Customer builds and sharing (`controls.buildSharingEnabled`, default false): saved builds, /b/ links, the customer-builds page, account builds and community builds. */
  buildSharingEnabled: boolean;
  /** Global custom wording for Alone / WithBoard / InBuild price tiers; null fields fall back to built-in translations. */
  priceLabels: PriceLabels | null;
  /** Ordered storefront homepage sections with visibility flags from store controls. */
  homepageSections: HomepageSectionForm[];
  /** Hero banner layout mode ("split" | "fullSlider" | "static" | "collage"). */
  heroLayout: "split" | "fullSlider" | "static" | "collage";
  /** Optional custom ordered list of category slugs shown as homepage product rails (empty = automatic). */
  featuredCategorySlugs: string[];
  /** Unified storefront customizer layout (header, homepage, catalog, footer). */
  layout: StorefrontLayout;
  /** Published layout version number. */
  layoutVersion: number;
  categories: MenuCategory[];
  /** Every effectively active category with ids and specs (catalog filters, breadcrumbs, spec names). */
  categoryTree: CategoryNode[];
  /** The active brands, by name. */
  brands: Brand[];
}

const FALLBACK: StorefrontData = {
  storeName: BRAND_NAME,
  announcementText: null,
  maintenance: { enabled: false, titleAr: null, titleEn: null, messageAr: null, messageEn: null, endsAtUtc: null },
  englishEnabled: true,
  contactLinks: [],
  email: null,
  domain: null,
  whatsAppHours: null,
  pickupAddress: null,
  pickupEnabled: false,
  payment: { cash: false, instaPay: false, wallet: false },
  whatsAppTemplates: { general: "", product: "", build: "", order: "", warranty: "" },
  checkout: {
    guestCheckoutEnabled: true, minimumOrderAmount: 0, leadSources: [], depositThreshold: 0, depositPercent: 0,
    shippingPaidUpfront: false, instaPayAddress: null, walletNumber: null, transferInstructions: null, freeShippingMinimum: null
  },
  showSoldOut: true,
  warrantyEnabled: false,
  servicesEnabled: false,
  buildSharingEnabled: false,
  priceLabels: null,
  homepageSections: defaultHomepageSections(),
  heroLayout: "split",
  featuredCategorySlugs: [],
  layout: defaultStorefrontLayout(),
  layoutVersion: 1,
  categories: [],
  categoryTree: [],
  brands: []
};

let failureLogged = false;

function logOnce(error: unknown) {
  if (failureLogged) return;
  failureLogged = true;
  console.warn("Storefront data unavailable, using defaults:", error instanceof Error ? error.message : error);
}

function toMenu(categories: Schemas["CategoryView"][]): MenuCategory[] {
  return categories
    .filter((c) => c.showInMenu && c.isEffectivelyActive)
    .map((c) => ({ id: c.id, name: c.name, nameEn: c.nameEn ?? null, slug: c.slug, image: c.iconStorageKey ?? null, icon: c.iconKey ?? null, availableCount: c.availableCount ?? undefined, children: toMenu(c.children) }));
}

function toTree(categories: Schemas["CategoryView"][]): CategoryNode[] {
  return categories
    .filter((c) => c.isEffectivelyActive)
    .map((c) => ({
      id: c.id,
      parentId: c.parentId,
      name: c.name,
      nameEn: c.nameEn ?? null,
      slug: c.slug,
      icon: c.iconKey ?? null,
      priceLabels: c.priceLabels ?? null,
      specs: c.specs.map((s) => ({ key: s.key, name: s.name, nameEn: s.nameEn ?? null, options: s.options ?? [], unit: s.unit ?? null, isFilter: s.isFilter, type: s.type })),
      children: toTree(c.children)
    }));
}

function toContactLinks(links: Schemas["ContactLink"][]): ContactLink[] {
  return links.flatMap((l) =>
    l.platform && l.value
      ? [{ platform: l.platform, value: l.value, showOnSite: l.showOnSite ?? true, showInFloatingButton: l.showInFloatingButton ?? false }]
      : []
  );
}

/** Settings and menu for the layout. Never throws: when the API is down the safe defaults are returned. */
export const loadStorefront = cache(async function loadStorefront(forIndex = false): Promise<StorefrontData> {
  try {
    const api = createServerApi({ forIndex });
    const [settings, categories, brands, layoutView] = await Promise.all([
      unwrap(api.GET("/api/v1/storefront/settings")),
      unwrap(api.GET("/api/v1/catalog/categories")),
      unwrap(api.GET("/api/v1/catalog/brands")),
      unwrap(api.GET("/api/v1/storefront/layout")).catch(() => null)
    ]);
    if (!settings || !categories || !brands) throw new Error("Empty storefront response.");
    const info = settings.storeInfo;
    const layout = normalizeStorefrontLayout(layoutView?.config);
    return {
      storeName: info.name || FALLBACK.storeName,
      announcementText: settings.controls.announcementText?.trim() || null,
      maintenance: {
        enabled: settings.controls.maintenanceMode ?? false,
        titleAr: settings.controls.maintenanceTitleAr?.trim() || null,
        titleEn: settings.controls.maintenanceTitleEn?.trim() || null,
        messageAr: settings.controls.maintenanceMessageAr?.trim() || null,
        messageEn: settings.controls.maintenanceMessageEn?.trim() || null,
        endsAtUtc: settings.controls.maintenanceEndsAtUtc ?? null
      },
      englishEnabled: settings.language.englishEnabled ?? true,
      contactLinks: toContactLinks(settings.contactLinks),
      email: info.email?.trim() || null,
      domain: info.domain?.trim() || null,
      whatsAppHours: info.whatsAppHours?.trim() || null,
      pickupAddress: info.pickupAddress?.trim() || null,
      pickupEnabled: settings.shipping.pickupEnabled ?? false,
      payment: {
        cash: settings.payment.cashOnDeliveryEnabled ?? false,
        instaPay: settings.payment.instaPayEnabled ?? false,
        wallet: settings.payment.walletEnabled ?? false,
        bankTransfer: (settings.payment as { bankTransferEnabled?: boolean }).bankTransferEnabled ?? false
      },
      whatsAppTemplates: {
        general: settings.whatsAppTemplates.general?.trim() ?? "",
        product: settings.whatsAppTemplates.product?.trim() ?? "",
        build: settings.whatsAppTemplates.build?.trim() ?? "",
        order: settings.whatsAppTemplates.order?.trim() ?? "",
        warranty: settings.whatsAppTemplates.warranty?.trim() ?? ""
      },
      checkout: {
        guestCheckoutEnabled: settings.controls.guestCheckoutEnabled ?? true,
        minimumOrderAmount: settings.controls.minimumOrderAmount ?? 0,
        leadSources: settings.leadSources,
        depositThreshold: settings.payment.depositThreshold ?? 0,
        depositPercent: settings.payment.depositPercent ?? 0,
        shippingPaidUpfront: settings.payment.shippingPaidUpfront ?? false,
        instaPayAddress: settings.payment.instaPayAddress?.trim() || null,
        instaPayInstructions: (settings.payment as { instaPayInstructions?: string | null }).instaPayInstructions?.trim() || null,
        walletNumber: settings.payment.walletNumber?.trim() || null,
        walletInstructions: (settings.payment as { walletInstructions?: string | null }).walletInstructions?.trim() || null,
        bankTransferDetails: (settings.payment as { bankTransferDetails?: string | null }).bankTransferDetails?.trim() || null,
        bankTransferInstructions: (settings.payment as { bankTransferInstructions?: string | null }).bankTransferInstructions?.trim() || null,
        transferScreenshotPhone: (settings.payment as { transferScreenshotPhone?: string | null }).transferScreenshotPhone?.trim() || null,
        transferInstructions: settings.payment.transferInstructions?.trim() || null,
        freeShippingMinimum: freeShippingMinimum(settings.shipping.freeShippingEnabled, settings.shipping.freeShippingMinimum)
      },
      showSoldOut: settings.controls.showSoldOut ?? true,
      warrantyEnabled: settings.controls.warrantyEnabled ?? false,
      servicesEnabled: settings.controls.servicesEnabled ?? false,
      buildSharingEnabled: settings.controls.buildSharingEnabled ?? false,
      priceLabels: settings.priceLabels ?? null,
      homepageSections: resolveHomepageSections(settings.controls.homepageSections),
      heroLayout: ((raw): "split" | "fullSlider" | "static" | "collage" =>
        raw === "fullSlider" || raw === "static" || raw === "collage" ? raw : "split")(
        (settings.controls as { heroLayout?: string }).heroLayout
      ),
      featuredCategorySlugs: Array.isArray((settings.controls as { featuredCategorySlugs?: unknown }).featuredCategorySlugs)
        ? ((settings.controls as { featuredCategorySlugs?: string[] }).featuredCategorySlugs ?? [])
        : [],
      layout,
      layoutVersion: layoutView?.version ?? 1,
      categories: toMenu(categories),
      categoryTree: toTree(categories),
      brands: brands.map((brand) => ({
        id: brand.id,
        name: brand.name,
        slug: brand.slug,
        logoStorageKey: brand.logoStorageKey ?? null,
        availableCount: brand.availableCount ?? undefined
      }))
    };
  } catch (error) {
    logOnce(error);
    return FALLBACK;
  }
});

/** Loads the unpublished customizer draft layout for an authorized staff member (never cached). */
export const loadStorefrontPreviewLayout = cache(async function loadStorefrontPreviewLayout(cookie: string | undefined): Promise<{ layout: StorefrontLayout; isDraftPreview: boolean } | null> {
  if (!cookie) return null;
  try {
    const view = await unwrap(createServerApi({ fresh: true, cookie }).GET("/api/v1/storefront/layout/preview"));
    if (!view) return null;
    return { layout: normalizeStorefrontLayout(view.config), isDraftPreview: view.isDraftPreview };
  } catch {
    return null;
  }
});
