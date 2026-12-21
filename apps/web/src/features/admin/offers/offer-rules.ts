/** Offers: status labels, Cairo date+time ⇄ UTC, Ready Builds & Stock Items targeting, %/EGP/FixedPrice discount math. Pure, so it is tested. */
import { addDays } from "../dashboard/dashboard-rules.ts";
import { cairoDateTimeLocalToIso, isoToCairoDateTimeLocal } from "../banners/banner-rules.ts";
import type { CostImpact, Offer, OfferAssembly, OfferInput, OfferItemView, OfferStockItem, ProductSummary } from "./offers-api";

export const OFFER_STATUSES = ["Draft", "Published", "Cancelled"] as const;
export type OfferStatusKey = (typeof OFFER_STATUSES)[number] | "Other";

export const OFFER_ITEM_KINDS = ["StockItem", "Assembly", "Product"] as const;
export type OfferItemKind = (typeof OFFER_ITEM_KINDS)[number];

export const OFFER_DISCOUNT_TYPES = ["FixedPrice", "FixedAmount", "Percent"] as const;
export type OfferDiscountType = (typeof OFFER_DISCOUNT_TYPES)[number];

export function offerStatusKey(status: string): OfferStatusKey {
  return OFFER_STATUSES.find((known) => known === status) ?? "Other";
}

/** The Cairo calendar date (`YYYY-MM-DD`) of an instant. */
export function cairoDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(iso));
}

/** The Cairo `HH:mm` clock time of an instant. */
export function cairoTime(iso: string): string {
  const local = isoToCairoDateTimeLocal(iso);
  return local.length >= 16 ? local.slice(11, 16) : "00:00";
}

/** Current Cairo calendar date (`YYYY-MM-DD`) and `HH:mm` clock time. */
export function cairoNowParts(now: Date = new Date()): { date: string; time: string } {
  const iso = now.toISOString();
  return { date: cairoDate(iso), time: cairoTime(iso) };
}

/** Public standalone selling price of a stock item (`price + aloneExtra`). */
export function stockItemOfferBasePrice(stock: Pick<OfferStockItem, "price" | "aloneExtra">): number {
  return stock.price + (stock.aloneExtra ?? 0);
}

/** The Cairo UTC offset at a date's local midnight (Egypt has DST again since 2023). */
function cairoOffsetMs(date: string): number {
  const utc = new Date(`${date}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(utc);
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second")) - utc.getTime();
}

/** 00:00 Cairo on that day, as a UTC ISO string. */
export function cairoDayStartUtc(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - cairoOffsetMs(date)).toISOString();
}

/** 23:59:59.999 Cairo on that day, as a UTC ISO string (an offer's end date includes its last day). */
export function cairoDayEndUtc(date: string): string {
  return new Date(Date.parse(cairoDayStartUtc(addDays(date, 1))) - 1).toISOString();
}

/** Computes an offer's end date+time `hours` after the given Cairo start date+time. */
export function addHoursToCairo(startDate: string, startTime: string, hours: number): { endDate: string; endTime: string } | null {
  const iso = cairoDateTimeLocalToIso(`${startDate}T${startTime || "00:00"}`);
  if (!iso) return null;
  const endIso = new Date(Date.parse(iso) + hours * 3_600_000).toISOString();
  const local = isoToCairoDateTimeLocal(endIso);
  if (local.length < 16) return null;
  return { endDate: local.slice(0, 10), endTime: local.slice(11, 16) };
}

export interface OfferItemForm {
  productId: string;
  itemKind?: OfferItemKind;
  name: string;
  sku: string;
  basePrice: number;
  discountType?: OfferDiscountType;
  discountValue?: string;
  offerPrice: string;
}

export interface OfferForm {
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  startDate: string;
  startTime?: string;
  endDate: string;
  endTime?: string;
  priority: string;
  items: OfferItemForm[];
}

/** Computes the final offer price given base price, discount type, and raw typed value. */
export function computeOfferPrice(basePrice: number, discountType: OfferDiscountType, rawValue: string): number | null {
  const num = Number(rawValue);
  if (!Number.isFinite(num) || num <= 0 || basePrice <= 0) return null;
  if (discountType === "Percent") {
    if (num >= 100) return null;
    return Math.round(basePrice * (1 - num / 100) * 100) / 100;
  }
  if (discountType === "FixedAmount") {
    if (num >= basePrice) return null;
    return Math.round((basePrice - num) * 100) / 100;
  }
  if (num >= basePrice) return null;
  return Math.round(num * 100) / 100;
}

/** Updates one offer item when either its discount type or its input value changes. */
export function updateOfferItemDiscount(
  item: OfferItemForm,
  discountType: OfferDiscountType,
  rawValue: string
): OfferItemForm {
  const computed = computeOfferPrice(item.basePrice, discountType, rawValue);
  return {
    ...item,
    discountType,
    discountValue: discountType === "FixedPrice" ? "" : rawValue,
    offerPrice: discountType === "FixedPrice" ? rawValue : (computed !== null ? String(computed) : "")
  };
}

/** Applies a uniform % or fixed-EGP discount across every item currently in the offer. */
export function applyBulkDiscount(
  items: readonly OfferItemForm[],
  discountType: "Percent" | "FixedAmount",
  rawValue: string
): OfferItemForm[] {
  return items.map((item) => updateOfferItemDiscount(item, discountType, rawValue));
}

export function emptyOfferForm(today: string): OfferForm {
  return {
    titleAr: "", titleEn: "", descriptionAr: "", descriptionEn: "",
    startDate: today, startTime: "00:00", endDate: "", endTime: "23:59",
    priority: "0", items: []
  };
}

export function offerForm(offer: Offer): OfferForm {
  const startLocalTime = cairoTime(offer.startsAtUtc);
  const endLocalTime = offer.endsAtUtc ? cairoTime(offer.endsAtUtc) : "23:59";
  return {
    titleAr: offer.titleAr,
    titleEn: offer.titleEn,
    descriptionAr: offer.descriptionAr ?? "",
    descriptionEn: offer.descriptionEn ?? "",
    startDate: cairoDate(offer.startsAtUtc),
    startTime: startLocalTime,
    endDate: offer.endsAtUtc ? cairoDate(offer.endsAtUtc) : "",
    endTime: endLocalTime,
    priority: String(offer.priority),
    items: offer.items.map((item) => {
      const kind: OfferItemKind = OFFER_ITEM_KINDS.find((k) => k === item.itemKind) ?? "Product";
      const dType: OfferDiscountType = OFFER_DISCOUNT_TYPES.find((k) => k === item.discountType) ?? "FixedPrice";
      return {
        productId: item.productId,
        itemKind: kind,
        name: item.productName,
        sku: item.productSku,
        basePrice: item.basePrice,
        discountType: dType,
        discountValue: dType === "FixedPrice" ? "" : String(item.discountValue ?? ""),
        offerPrice: String(item.offerPrice)
      };
    })
  };
}

export function toOfferInput(form: OfferForm, belowCost = false): OfferInput {
  const priority = Number.parseInt(form.priority, 10);
  const startTime = form.startTime?.trim() || "";
  const endTime = form.endTime?.trim() || "";
  const startsAtUtc = form.startDate === ""
    ? null
    : (startTime && startTime !== "00:00"
        ? cairoDateTimeLocalToIso(`${form.startDate}T${startTime}`)
        : cairoDayStartUtc(form.startDate));
  const endsAtUtc = form.endDate === ""
    ? null
    : (endTime && endTime !== "23:59"
        ? cairoDateTimeLocalToIso(`${form.endDate}T${endTime}`)
        : cairoDayEndUtc(form.endDate));

  return {
    titleAr: form.titleAr.trim(),
    titleEn: form.titleEn.trim(),
    descriptionAr: form.descriptionAr.trim() === "" ? null : form.descriptionAr.trim(),
    descriptionEn: form.descriptionEn.trim() === "" ? null : form.descriptionEn.trim(),
    startsAtUtc,
    endsAtUtc,
    allowBelowCostDraft: belowCost && endsAtUtc != null,
    priority: Number.isFinite(priority) ? priority : 0,
    items: form.items.map((item) => {
      const dType = item.discountType ?? "FixedPrice";
      const payload: NonNullable<OfferInput["items"]>[number] = {
        productId: item.productId,
        offerPrice: Number(item.offerPrice)
      };
      if (item.itemKind && item.itemKind !== "Product") payload.itemKind = item.itemKind;
      if (dType !== "FixedPrice") {
        payload.discountType = dType;
        payload.discountValue = Number(item.discountValue);
      }
      return payload;
    })
  };
}

/** An end date/time set before or equal to the start date/time (shown on the end field; save stays off). */
export function endsBeforeStart(form: Pick<OfferForm, "startDate" | "startTime" | "endDate" | "endTime">): boolean {
  if (form.endDate === "") return false;
  if (form.endDate < form.startDate) return true;
  if (form.endDate === form.startDate && form.startTime && form.endTime) {
    return form.endTime <= form.startTime;
  }
  return false;
}

export function offerValid(form: OfferForm): boolean {
  if (form.titleAr.trim() === "" || form.titleEn.trim() === "") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.startDate)) return false;
  if (form.endDate !== "" && (endsBeforeStart(form) || !/^\d{4}-\d{2}-\d{2}$/.test(form.endDate))) return false;
  if (form.items.length === 0) return false;
  return form.items.every((item) => {
    const price = Number(item.offerPrice);
    return item.offerPrice.trim() !== "" && Number.isFinite(price) && price > 0 && price < item.basePrice;
  });
}

/** The discount of one item, as a percentage with one decimal. */
export function itemDiscount(basePrice: number, offerPrice: number): number {
  if (basePrice <= 0) return 0;
  return Math.round((1 - offerPrice / basePrice) * 1000) / 10;
}

/** The lowest and highest discount in an offer (null when it has no items). */
export function offerDiscount(items: readonly Pick<OfferItemView, "basePrice" | "offerPrice">[]): { min: number; max: number } | null {
  if (items.length === 0) return null;
  const values = items.map((item) => itemDiscount(item.basePrice, item.offerPrice));
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** The products that match the search and are not in the offer yet (at most eight). */
export function filterProducts(products: readonly ProductSummary[], search: string, chosen: readonly string[]): ProductSummary[] {
  const query = search.trim().toLowerCase();
  return products
    .filter((product) => product.status === "Published")
    .filter((product) => !chosen.includes(product.id))
    .filter((product) => query === "" || `${product.name} ${product.sku} ${product.slug}`.toLowerCase().includes(query))
    .slice(0, 8);
}

/** Visible stock items matching the search and not yet in the offer (at most eight). */
export function filterStockItems(items: readonly OfferStockItem[], search: string, chosen: readonly string[]): OfferStockItem[] {
  const query = search.trim().toLowerCase();
  return items
    .filter((item) => !item.isHidden && item.price > 0)
    .filter((item) => !chosen.includes(item.id))
    .filter((item) => query === "" || `${item.modelName} ${item.code}`.toLowerCase().includes(query))
    .slice(0, 8);
}

/** Published ready builds matching the search and not yet in the offer (at most eight). */
export function filterAssemblies(builds: readonly OfferAssembly[], search: string, chosen: readonly string[]): OfferAssembly[] {
  const query = search.trim().toLowerCase();
  return builds
    .filter((b) => b.status === "Published" && b.salePrice > 0)
    .filter((b) => !chosen.includes(b.id))
    .filter((b) => query === "" || `${b.code} ${b.name} ${b.publicTitleAr ?? ""} ${b.publicTitleEn ?? ""}`.toLowerCase().includes(query))
    .slice(0, 8);
}

export function addOfferItem(items: readonly OfferItemForm[], product: ProductSummary): OfferItemForm[] {
  if (items.some((item) => item.productId === product.id)) return [...items];
  return [
    ...items,
    {
      productId: product.id,
      itemKind: "Product",
      name: product.name,
      sku: product.sku,
      basePrice: product.basePrice,
      discountType: "FixedPrice",
      discountValue: "",
      offerPrice: (product.basePrice * 0.9).toFixed(2)
    }
  ];
}

export function addOfferStockItem(items: readonly OfferItemForm[], stock: OfferStockItem): OfferItemForm[] {
  if (items.some((item) => item.productId === stock.id)) return [...items];
  const basePrice = stockItemOfferBasePrice(stock);
  return [
    ...items,
    {
      productId: stock.id,
      itemKind: "StockItem",
      name: stock.modelName,
      sku: stock.code,
      basePrice,
      discountType: "Percent",
      discountValue: "10",
      offerPrice: (basePrice * 0.9).toFixed(2)
    }
  ];
}

export function addOfferAssembly(items: readonly OfferItemForm[], build: OfferAssembly): OfferItemForm[] {
  if (items.some((item) => item.productId === build.id)) return [...items];
  const label = build.publicTitleAr || build.publicTitleEn || build.name;
  return [
    ...items,
    {
      productId: build.id,
      itemKind: "Assembly",
      name: label,
      sku: build.code,
      basePrice: build.salePrice,
      discountType: "FixedAmount",
      discountValue: String(Math.min(500, Math.round(build.salePrice * 0.05))),
      offerPrice: String(Math.max(1, build.salePrice - Math.min(500, Math.round(build.salePrice * 0.05))))
    }
  ];
}

export function removeOfferItem(items: readonly OfferItemForm[], productId: string): OfferItemForm[] {
  return items.filter((item) => item.productId !== productId);
}

/** Approval is tied to this saved draft and the inventory snapshot returned by its preview. */
export function approvalRequest(offer: Pick<Offer, "id" | "rowVersion" | "status">, impact: CostImpact, raw: string, now: number) {
  const reason = raw.trim();
  if (offer.status !== "Draft" || impact.status !== "Draft" || impact.offerId !== offer.id ||
      impact.rowVersion !== offer.rowVersion || !impact.scopeHash?.trim() || !impact.hasBoundedWindow ||
      !impact.endsAtUtc || !(Date.parse(impact.endsAtUtc) > now) || !impact.items.length ||
      reason.length < 5 || reason.length > 500) return null;
  return { reason, scopeHash: impact.scopeHash, rowVersion: impact.rowVersion };
}
