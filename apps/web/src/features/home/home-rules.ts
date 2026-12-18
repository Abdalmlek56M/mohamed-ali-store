import { catalogHref, parseCatalogParams } from "../catalog/catalog-query.ts";
import { buildTitle, type BuildView } from "../builds/build-view.ts";
import { mediaUrl } from "../../lib/media.ts";

const EMPTY_CATALOG = parseCatalogParams({});

/** The offer fields the home page reads (`PublicOfferView`, narrowed). */
export interface OfferSource {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
  endsAtUtc: string | null;
  items: OfferLineSource[];
}

export interface OfferLineSource {
  productId: string;
  productName: string;
  productSlug?: string;
  basePrice: number;
  offerPrice: number;
  thumbnailStorageKey: string | null;
  categorySlug: string | null;
  sortOrder: number;
  itemKind?: string;
}

/** The default hero already promotes the builder. Avoid repeating a destination from an active campaign. */
export function heroQuickLinks(slides: readonly { href?: string | null }[]) {
  const occupied = new Set(slides.length ? slides.map((slide) => slide.href?.split("#")[0]) : ["/builder"]);
  const links = [
    { key: "builder", icon: "builder", href: "/builder", image: "/images/categories/motherboard-v2.png" },
    { key: "builds", icon: "builds", href: "/builds", image: "/images/categories/case-v3.png" },
    { key: "used", icon: "shop", href: "/products?condition=Used", image: "/images/categories/gpu-v2.png" }
  ] as const;
  return links.filter((link) => !occupied.has(link.href)).slice(0, 2);
}

const byOrder = (a: OfferLineSource, b: OfferLineSource) => a.sortOrder - b.sortOrder;

const localized = (locale: string, ar: string | null, en: string | null): string | null => {
  const [primary, other] = locale === "ar" ? [ar, en] : [en, ar];
  return primary?.trim() || other?.trim() || null;
};

/** The offers still running (an offer with an end date in the past is skipped) that have at least one item. */
export function runningOffers(offers: readonly OfferSource[], now: Date): OfferSource[] {
  return offers.filter((offer) => offer.items.length > 0 && (offer.endsAtUtc === null || new Date(offer.endsAtUtc) > now));
}

/** Where an offer line leads: ready build page for assemblies, item page for stock items, else catalog search. */
export function offerLineHref(line: Pick<OfferLineSource, "productName" | "productSlug" | "itemKind">): string {
  if (line.itemKind === "Assembly" && line.productSlug) return `/builds/${encodeURIComponent(line.productSlug)}`;
  if (line.itemKind === "StockItem" && line.productSlug) return `/p/${encodeURIComponent(line.productSlug)}`;
  return catalogHref(EMPTY_CATALOG, { search: line.productName });
}

/**
 * Where a whole offer leads: the catalog search for its one product, the category when all its products share one, otherwise
 * the whole catalog.
 */
export function offerHref(offer: Pick<OfferSource, "items">): string {
  const [only] = offer.items;
  if (offer.items.length === 1 && only) return offerLineHref(only);
  const categories = new Set(offer.items.map((line) => line.categorySlug));
  const [category] = [...categories];
  return categories.size === 1 && category ? catalogHref(EMPTY_CATALOG, { category }) : catalogHref(EMPTY_CATALOG);
}

export interface OfferSlideData {
  id: string;
  title: string;
  text?: string;
  href: string;
  imageSrc?: string;
}

/** One slide per running offer: its title and description in the visitor's language, the first item's photo, the honest link. */
export function toOfferSlides(offers: readonly OfferSource[], locale: string): OfferSlideData[] {
  return offers.map((offer) => {
    const photo = [...offer.items].sort(byOrder).find((line) => line.thumbnailStorageKey)?.thumbnailStorageKey;
    const text = localized(locale, offer.descriptionAr, offer.descriptionEn);
    return {
      id: offer.id,
      title: localized(locale, offer.titleAr, offer.titleEn) ?? "",
      ...(text ? { text } : {}),
      href: offerHref(offer),
      ...(photo ? { imageSrc: mediaUrl(photo) } : {})
    };
  });
}

export interface OfferProduct {
  id: string;
  name: string;
  href: string;
  imageSrc?: string;
  price: number;
  previousPrice?: number;
}

/** Every product on offer once (the lowest offer price wins when two offers carry it), in offer order. */
export function toOfferProducts(offers: readonly OfferSource[]): OfferProduct[] {
  const best = new Map<string, OfferLineSource>();
  for (const offer of offers) {
    for (const line of [...offer.items].sort(byOrder)) {
      const known = best.get(line.productId);
      if (!known || line.offerPrice < known.offerPrice) best.set(line.productId, line);
    }
  }
  return [...best.values()].map((line) => ({
    id: line.productId,
    name: line.productName,
    href: offerLineHref(line),
    ...(line.thumbnailStorageKey ? { imageSrc: mediaUrl(line.thumbnailStorageKey) } : {}),
    price: line.offerPrice,
    ...(line.basePrice > line.offerPrice ? { previousPrice: line.basePrice } : {})
  }));
}

export type FeatureKey = "delivery" | "pickup" | "cash" | "payment";

export interface FeatureFacts {
  /** Shipping rates exist (at least one governorate). */
  hasShippingRates: boolean;
  pickupEnabled: boolean;
  cashOnDelivery: boolean;
  /** How many payment methods the store accepts. */
  paymentMethodCount: number;
}

/** The facts behind the feature strip, from the storefront settings and the shipping rates (`null` when they did not load). */
export function featureFacts(
  store: { pickupEnabled: boolean; payment: { cash: boolean } },
  governorateCount: number,
  paymentMethodCount: number
): FeatureFacts {
  return {
    hasShippingRates: governorateCount > 0,
    pickupEnabled: store.pickupEnabled,
    cashOnDelivery: store.payment.cash,
    paymentMethodCount
  };
}

/** The feature-strip items that are true for this store, in display order; an item whose fact is off is left out. */
export function activeFeatures(facts: FeatureFacts): FeatureKey[] {
  return [
    facts.hasShippingRates ? "delivery" : null,
    facts.pickupEnabled ? "pickup" : null,
    facts.cashOnDelivery ? "cash" : null,
    facts.paymentMethodCount >= 2 ? "payment" : null
  ].filter((key): key is FeatureKey => key !== null);
}

export interface BudgetBand {
  id: "entry" | "mid" | "high" | "premium";
  min: number | null;
  max: number | null;
}

/** The four price bands of "Shop by budget" (EGP). */
export const BUDGET_BANDS: readonly BudgetBand[] = [
  { id: "entry", min: null, max: 5000 },
  { id: "mid", min: 5000, max: 15000 },
  { id: "high", min: 15000, max: 30000 },
  { id: "premium", min: 30000, max: null }
];

/** The catalog address of a price band. */
export function budgetHref(band: Pick<BudgetBand, "min" | "max">): string {
  return catalogHref(EMPTY_CATALOG, { min: band.min, max: band.max });
}

/** The catalog address of a brand. */
export function brandHref(slug: string): string {
  return catalogHref(EMPTY_CATALOG, { brand: slug });
}

export interface ReadyBuildCard {
  id: string;
  title: string;
  href: string;
  imageSrc?: string;
  parts: string[];
  partCount: number;
  price: number;
}

/** How many part names a ready-build card lists (the part count in its header says how many there are in all). */
export const BUILD_PARTS_SHOWN = 5;

export interface BuildSource extends BuildView {
  id: string;
  units: { name: string }[];
}

/** The ready builds a visitor can buy (at least one copy left), as cards: photo, main parts, price. */
export function toReadyBuildCards(builds: readonly BuildSource[], locale: string, limit: number): ReadyBuildCard[] {
  return builds
    .filter((build) => build.copies > 0)
    .slice(0, limit)
    .map((build) => {
      const photo = build.photos[0];
      return {
        id: build.id,
        title: buildTitle(build, locale),
        href: `/builds/${build.code}`,
        ...(photo ? { imageSrc: mediaUrl(photo.thumbnailStorageKey) } : {}),
        parts: build.units.slice(0, BUILD_PARTS_SHOWN).map((unit) => unit.name),
        partCount: build.units.length,
        price: build.salePrice
      };
    });
}
