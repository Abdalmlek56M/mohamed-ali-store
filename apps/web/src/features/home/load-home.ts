import "server-only";
import { unwrap, type Schemas } from "@mas/api-client";
import { required } from "@/lib/api/required";
import { createServerApi } from "@/lib/api/server";
import type { MenuCategory } from "@/lib/storefront";
import { parseBuildsParams } from "../builds/build-query";
import { loadBuilds } from "../builds/load-builds";
import { newestItems } from "./newest-items";

/** The public offers; an API failure just means none. */
export async function loadOffers(): Promise<Schemas["PublicOfferView"][]> {
  try {
    return await required(unwrap(createServerApi({ fresh: true }).GET("/api/v1/content/offers")));
  } catch {
    return [];
  }
}

/** Active scheduled storefront banners; an API failure just means none. */
export async function loadBanners(): Promise<Schemas["StoreBannerView"][]> {
  try {
    return await required(unwrap(createServerApi({ fresh: true }).GET("/api/v1/content/banners")));
  } catch {
    return [];
  }
}

/** The published ready builds, as the builds page lists them (no filter); none when the API does not answer. */
export async function loadHomeBuilds(): Promise<Schemas["AssemblyPublicView"][]> {
  return (await loadBuilds(parseBuildsParams({}))) ?? [];
}

export interface CategoryRailData {
  category: MenuCategory;
  items: Schemas["StoreItemCard"][];
}

/** The newest available items of the first `categoryCount` menu categories, in menu order; categories with nothing to show are skipped. */
export async function loadCategoryRails(categories: readonly MenuCategory[], categoryCount: number, itemCount: number): Promise<CategoryRailData[]> {
  const top = categories.slice(0, categoryCount);
  const rails = await Promise.all(top.map(async (category) => ({ category, items: await newestItems(itemCount, { categoryId: category.id }) })));
  return rails.filter((rail) => rail.items.length > 0);
}

/** Loads manually selected store item cards by code (preserving admin-chosen order). */
export async function loadCardsByCodes(codes: readonly string[]): Promise<Schemas["StoreItemCard"][]> {
  const clean = codes.map((c) => c.trim()).filter(Boolean).slice(0, 24);
  if (clean.length === 0) return [];
  try {
    return await required(unwrap(createServerApi().GET("/api/v1/store/items/cards", { params: { query: { code: clean } } })));
  } catch {
    return [];
  }
}
