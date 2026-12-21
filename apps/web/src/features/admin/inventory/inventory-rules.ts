/** Rules for the inventory screen: list figures, status, filters and the edit form. Pure, so it is tested. Messages live under `admin.inventory`. */
import type { Category } from "../categories/categories-api";
import { findPath, type OfferedPrices } from "../categories/category-rules.ts";
import type { Partner } from "../expenses/expenses-api";
import { amountOk, amountText, extraToFinalPriceText, finalPriceOk, finalPriceToExtra, parseAmount, partnerShare } from "../stock/stock-fields.ts";
import { cairoDateTimeLocalToIso, isoToCairoDateTimeLocal } from "../banners/banner-rules.ts";
import type { StockItem, StockItemUpdateRequest, StockUnit } from "./inventory-api";

/** The store lists an item only with at least this many photos (the API's `StockItemRules.MinPhotosToPublish`). */
export const MIN_PHOTOS_TO_PUBLISH = 3;

/** An item whose photos are too few to be listed: showing it changes nothing for a visitor until photos are added. */
export const photosTooFew = (item: Pick<StockItem, "photos">): boolean => item.photos.length < MIN_PHOTOS_TO_PUBLISH;

/** How many of these items have too few photos (the "shown, but not listed" part of a bulk show). */
export const countTooFewPhotos = (items: readonly Pick<StockItem, "photos">[]): number => items.filter(photosTooFew).length;

const AVAILABLE = "Available";
const IN_ASSEMBLY = "InAssembly";

const UNIT_STATUSES = ["Available", "InAssembly", "Sold", "PendingInspection", "AwaitingStockReview", "Scrapped", "Returned"] as const;

/** The message key of a unit status; a status this screen does not know reads as "other". */
export function unitStatusKey(status: string): (typeof UNIT_STATUSES)[number] | "other" {
  return UNIT_STATUSES.find((known) => known === status) ?? "other";
}

export const availableUnits = (item: StockItem): StockUnit[] => item.units.filter((unit) => unit.status === AVAILABLE);

/** What the available units cost together; `null` when the server hid the costs or there is nothing available. */
export function itemCost(item: StockItem): number | null {
  const units = availableUnits(item);
  if (units.length === 0) return null;
  let total = 0;
  for (const unit of units) {
    if (unit.acquisitionCost === null) return null;
    total += unit.acquisitionCost;
  }
  return total;
}

/** The sale price of every available unit (in-build price) minus what they cost; `null` when the cost is not shown. */
export function expectedProfit(item: StockItem): number | null {
  const cost = itemCost(item);
  return cost === null ? null : item.prices.inBuild * availableUnits(item).length - cost;
}

export type StockState = "available" | "inBuild" | "soldOut";

/** Available when any unit is; else in a build when a unit sits in one; else sold out. */
export function stockState(item: StockItem): StockState {
  if (availableUnits(item).length > 0) return "available";
  return item.units.some((unit) => unit.status === IN_ASSEMBLY) ? "inBuild" : "soldOut";
}

/** The partner of the first unit with one, with the share it gets; `null` when no unit has a partner or the partner is not known. */
export function itemPartner(item: StockItem, partners: readonly Partner[]): { name: string; percent: number } | null {
  const unit = item.units.find((entry) => entry.partnerId !== null);
  const partner = unit ? partners.find((entry) => entry.id === unit.partnerId) : undefined;
  return unit && partner ? { name: partner.name, percent: partnerShare(partner, unit.partnerPercentOverride) } : null;
}

/** The build a unit sits in, with its id (for the link). */
export interface BuildGroup {
  id: string;
  code: string;
  name: string;
  status: string;
}

/** One row of the grouped stock list: a build header, or an item (indented when it sits under its build). */
export type StockRow =
  | { kind: "build"; key: string; build: BuildGroup; count: number; open: boolean }
  | { kind: "item"; key: string; item: StockItem; underBuild: boolean };

/** The build an item belongs to in the list: its unit sits in a build and nothing of it is left available; otherwise it stays loose. */
export function buildOf(item: StockItem): BuildGroup | null {
  if (availableUnits(item).length > 0) return null;
  const unit = item.units.find((entry) => entry.status === IN_ASSEMBLY && entry.assemblyId && entry.build);
  return unit?.assemblyId && unit.build ? { id: unit.assemblyId, ...unit.build } : null;
}

/**
 * The list rows: loose items as they come, and the items of a build gathered under one header row placed where its first item
 * was. A collapsed build shows only its header. Only the items of the current page are grouped.
 */
export function groupByBuild(items: readonly StockItem[], collapsed: ReadonlySet<string>): StockRow[] {
  const members = new Map<string, StockItem[]>();
  const builds = new Map<string, BuildGroup>();
  for (const item of items) {
    const build = buildOf(item);
    if (!build) continue;
    builds.set(build.id, build);
    members.set(build.id, [...(members.get(build.id) ?? []), item]);
  }
  const rows: StockRow[] = [];
  const placed = new Set<string>();
  for (const item of items) {
    const build = buildOf(item);
    if (!build) {
      rows.push({ kind: "item", key: item.id, item, underBuild: false });
      continue;
    }
    if (placed.has(build.id)) continue;
    placed.add(build.id);
    const parts = members.get(build.id) ?? [];
    const open = !collapsed.has(build.id);
    rows.push({ kind: "build", key: `build-${build.id}`, build: builds.get(build.id) ?? build, count: parts.length, open });
    if (open) rows.push(...parts.map((part): StockRow => ({ kind: "item", key: part.id, item: part, underBuild: true })));
  }
  return rows;
}

import { localizedName } from "../../../lib/localized-name.ts";

/** "كروت › AMD › RX 6000"; empty when the category is unknown. */
export function categoryPath(tree: readonly Category[], id: string | null, locale = "ar"): string {
  return id ? findPath(tree, id).map((node) => localizedName(node, locale)).join(" › ") : "";
}

/** A "true"/"false"/empty URL value as the API's optional boolean. */
export function triState(value: string): boolean | undefined {
  return value === "true" ? true : value === "false" ? false : undefined;
}

/** Items picked in the list that still exist in the current page (a filter change drops the rest). */
export function pickedIds(selected: ReadonlySet<string>, items: readonly StockItem[]): string[] {
  return items.filter((item) => selected.has(item.id)).map((item) => item.id);
}

export interface StockItemForm {
  modelName: string;
  categoryId: string;
  brandId: string;
  price: string;
  withBoardExtra: string;
  aloneExtra: string;
  /** The owner chose how this item is sold online; off = it follows its category. */
  ownModes: boolean;
  labels: NonNullable<StockItem["priceLabels"]>;
  /** The item's own ways to sell it (used only when `ownModes`). */
  modes: OfferedPrices;
  warrantyLabel: string;
  hasBox: boolean;
  /** The item's cost is left out of the stock value (it stays in stock and sellable). */
  excludedFromStockValue: boolean;
  isHidden: boolean;
  /** Empty = show all available; non-negative integer string = cap shown quantity in storefront. */
  maxDisplayedCount: string;
  publishAt?: string;
  unpublishAt?: string;
  internalNote: string;
  /** The text of the item's store page, in Arabic and in English. */
  description: string;
  descriptionEn: string;
  specs: Record<string, string>;
}

export function toItemForm(item: StockItem): StockItemForm {
  return {
    modelName: item.modelName,
    categoryId: item.categoryId ?? "",
    brandId: item.brandId ?? "",
    price: amountText(item.price),
    withBoardExtra: extraToFinalPriceText(item.price, item.withBoardExtra),
    aloneExtra: extraToFinalPriceText(item.price, item.aloneExtra),
    ownModes: item.priceOptions != null,
    labels: { ...item.priceLabels },
    modes: item.priceOptions ? { ...item.priceOptions } : { alone: true, withBoard: true, inBuild: true },
    warrantyLabel: item.warrantyLabel ?? "",
    hasBox: item.hasBox,
    excludedFromStockValue: item.excludedFromStockValue === true,
    isHidden: item.isHidden,
    maxDisplayedCount: item.maxDisplayedCount != null ? String(item.maxDisplayedCount) : "",
    publishAt: isoToCairoDateTimeLocal(item.publishAtUtc),
    unpublishAt: isoToCairoDateTimeLocal(item.unpublishAtUtc),
    internalNote: item.internalNote ?? "",
    description: item.description ?? "",
    descriptionEn: item.descriptionEn ?? "",
    specs: { ...item.specs }
  };
}

/** How the item is sold online: its own choice when the owner made one, else its category's (`offeredPrices`). */
export function itemModes(form: Pick<StockItemForm, "ownModes" | "modes">, categoryModes: OfferedPrices): OfferedPrices {
  return form.ownModes ? form.modes : categoryModes;
}

/** An own choice keeps at least one way to sell the item (the API's `StockItemRules.ValidatePriceOptions`). */
export const modesOk = (form: Pick<StockItemForm, "ownModes" | "modes">): boolean =>
  !form.ownModes || form.modes.alone || form.modes.withBoard || form.modes.inBuild;

/** Parses an optional storefront display cap; empty string means no cap (`null`). */
export function parseDisplayCap(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}

/** True when display cap is blank (`null`) or a whole number in `0..availableCount` (if max is given). */
export function displayCapValid(text: string, availableCount?: number): boolean {
  const trimmed = text.trim();
  if (trimmed === "") return true;
  if (!/^\d+$/.test(trimmed)) return false;
  const value = Number(trimmed);
  return availableCount === undefined ? value >= 0 : value >= 0 && value <= availableCount;
}

/** Effective count shown to storefront visitors. */
export function displayedStockCount(availableCount: number, maxDisplayedCount: number | null | undefined): number {
  if (maxDisplayedCount == null) return availableCount;
  return Math.max(0, Math.min(availableCount, maxDisplayedCount));
}

/** The form can be sent: a model name, a price and extras that are not negative, valid display cap, and a way to sell it (the server still decides). */
export function itemFormValid(form: StockItemForm): boolean {
  return form.modelName.trim() !== "" && amountOk(form.price) && finalPriceOk(form.price, form.withBoardExtra) && finalPriceOk(form.price, form.aloneExtra) && displayCapValid(form.maxDisplayedCount) && modesOk(form);
}

/** The update request: the form's fields, the item's own `productId` kept as read, and its `rowVersion`. */
export function toUpdateRequest(form: StockItemForm, item: StockItem): StockItemUpdateRequest {
  return {
    modelName: form.modelName.trim(),
    categoryId: form.categoryId || null,
    brandId: form.brandId || null,
    productId: item.productId,
    price: parseAmount(form.price) ?? 0,
    withBoardExtra: finalPriceToExtra(form.price, form.withBoardExtra),
    aloneExtra: finalPriceToExtra(form.price, form.aloneExtra),
    priceLabels: priceLabelInput(form.labels),
    priceOptions: form.ownModes ? { ...form.modes } : null,
    warrantyLabel: form.warrantyLabel.trim() || null,
    hasBox: form.hasBox,
    excludedFromStockValue: form.excludedFromStockValue,
    isHidden: form.isHidden,
    maxDisplayedCount: parseDisplayCap(form.maxDisplayedCount),
    ...(form.publishAt !== undefined ? { publishAtUtc: form.publishAt ? cairoDateTimeLocalToIso(form.publishAt) : null } : {}),
    ...(form.unpublishAt !== undefined ? { unpublishAtUtc: form.unpublishAt ? cairoDateTimeLocalToIso(form.unpublishAt) : null } : {}),
    internalNote: form.internalNote.trim() || null,
    description: form.description.trim() || null,
    descriptionEn: form.descriptionEn.trim() || null,
    specs: form.specs,
    rowVersion: item.rowVersion
  };
}

/** Whether the unit's cost is left out of the stock value: its own flag, or its item's. */
export const leftOutOfStockValue = (item: Pick<StockItem, "excludedFromStockValue">, unit: Pick<StockUnit, "excludedFromStockValue">): boolean =>
  item.excludedFromStockValue === true || unit.excludedFromStockValue === true;

/** The percent typed in the unit's partner dialog: empty = the partner's default (`null`); no partner = no percent. */
export function unitPercent(partnerId: string, percentText: string): number | null {
  return partnerId ? parseAmount(percentText) : null;
}

/** How long an item may sit in stock before the list flags it, in days. The one place to change the limits. */
export const STOCK_AGE_DAYS = { slow: 15, stale: 30 } as const;

export type StockAge = "fresh" | "slow" | "stale";

/** Past the first limit an item is slow (orange), past the second stale (red); an item with nothing available is never flagged. */
export function stockAge(daysInStock: number, availableCount: number): StockAge {
  if (availableCount <= 0) return "fresh";
  if (daysInStock > STOCK_AGE_DAYS.stale) return "stale";
  if (daysInStock > STOCK_AGE_DAYS.slow) return "slow";
  return "fresh";
}

export const MAX_RESTOCK_QUANTITY = 1000;

/** What a restock form holds, as numbers; `null` while the quantity is not a whole number from 1 to 1000 or the cost is not a non-negative amount (two decimals at most). */
export function restockInput(quantityText: string, costText: string): { quantity: number; unitCost: number } | null {
  const quantity = quantityText.trim();
  const cost = costText.trim();
  if (!/^\d+$/.test(quantity) || !/^\d+(\.\d{1,2})?$/.test(cost)) return null;
  const count = Number(quantity);
  return count >= 1 && count <= MAX_RESTOCK_QUANTITY ? { quantity: count, unitCost: Number(cost) } : null;
}

export const LABEL_FIELDS = ["aloneAr", "aloneEn", "withBoardAr", "withBoardEn", "inBuildAr", "inBuildEn"] as const;

/** Persist only explicit overrides. Inherited placeholders must never become a frozen copy. */
export function priceLabelInput(labels: StockItemForm["labels"]) {
  const result: StockItemForm["labels"] = {};
  for (const field of LABEL_FIELDS) {
    const value = labels[field]?.trim();
    if (value) result[field] = value;
  }
  return Object.keys(result).length ? result : null;
}
