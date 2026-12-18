import { browserApi } from "@/lib/api/browser";
import { buildFreshness, type CartLine, type FreshItem } from "./cart-rules";

const NOT_FOUND = 404;

async function fetchItem(code: string): Promise<FreshItem | null | undefined> {
  const { data, response } = await browserApi().GET("/api/v1/store/items/{key}", { params: { path: { key: code } } });
  if (response.status === NOT_FOUND) return null;
  return data ? { available: data.available, prices: data.prices, priceOptions: data.priceOptions, offerPrice: data.offerPrice ?? null } : undefined;
}

async function fetchBuild(code: string): Promise<FreshItem | null | undefined> {
  const { data, response } = await browserApi().GET("/api/v1/store/assemblies/{code}", { params: { path: { code } } });
  if (response.status === NOT_FOUND) return null;
  return data ? buildFreshness(data) : undefined;
}

/** Bound concurrent reads even when a long cart is refreshed after reconnecting. */
export async function refreshLines(lines: CartLine[]): Promise<Map<string, FreshItem | null>> {
  const sources = new Map(lines.map((line) => [line.code, line.kind])).entries();
  const fresh = new Map<string, FreshItem | null>();
  async function worker() {
    for (const [code, kind] of sources) {
      const item = await (kind === "Build" ? fetchBuild(code) : fetchItem(code)).catch(() => undefined);
      if (item !== undefined) fresh.set(code, item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, lines.length) }, worker));
  return fresh;
}
