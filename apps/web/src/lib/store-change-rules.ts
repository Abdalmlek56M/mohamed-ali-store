export type StoreArea = "catalog" | "content" | "settings" | "orders";
export const STORE_AREAS: StoreArea[] = ["catalog", "content", "settings", "orders"];

export const MIN_STORE_REFRESH_MS = 1500;
export const RETURN_REFETCH_MS = 15_000;

/** A public revision has an empty final field. Never let an incomplete event replace the last good revision. */
export function validStoreRevision(value: string): boolean {
  const fields = value.split(".");
  return fields.length === STORE_AREAS.length && fields.slice(0, 3).every(field => field.trim().length > 0);
}

/** Only a healthy first connection can establish a baseline without checking for missed changes. */
export function changedAreas(previous: string | null, next: string, missedBaseline = false): StoreArea[] {
  if (previous === next || !validStoreRevision(next)) return [];
  if (!previous) return missedBaseline ? [...STORE_AREAS] : [];
  const before = previous.split(".");
  const after = next.split(".");
  return STORE_AREAS.filter((_, i) => before[i] !== after[i]);
}

/** Only refresh server-rendered pages that actually read this data. The cart and builder recheck in place. */
export function needsStoreRender(path: string, areas: ReadonlySet<StoreArea>): boolean {
  if (areas.has("settings")) return true;
  if (areas.has("content") && (path === "/" || path === "/offers")) return true;
  return areas.has("catalog") && /^\/(?:$|products(?:\/|$)|p\/|builds(?:\/|$)|offers$|account\/favourites$)/.test(path);
}

/** Exponential backoff with bounded jitter when an SSE connection enters CLOSED after network or proxy drops. */
export function reconnectDelayMs(failures: number, random: number): number {
  const step = Math.max(0, Math.min(4, Math.floor(failures)));
  const base = Math.min(30_000, 2000 * 2 ** step);
  const jitter = Math.round(Math.max(0, Math.min(1, random)) * 500);
  return base + jitter;
}

/**
 * First change after an idle window refreshes immediately; continuous bursts coalesce behind a short cooldown with
 * jitter so rapid admin edits or many open storefront tabs do not trigger an overlapping SSR storm.
 */
export function storeRefreshDelayMs(lastRefreshAt: number, now: number, random: number, minGapMs = MIN_STORE_REFRESH_MS): number {
  if (lastRefreshAt <= 0 || now - lastRefreshAt >= minGapMs) return 0;
  const remaining = minGapMs - (now - lastRefreshAt);
  const jitter = Math.round(Math.max(0, Math.min(1, random)) * 350);
  return remaining + jitter;
}

/** Customer-private views refresh quietly when returning from a hidden tab after a meaningful pause. */
export function shouldRefetchOnReturn(hiddenAt: number | null, now: number, minAwayMs = RETURN_REFETCH_MS): boolean {
  return hiddenAt !== null && now - hiddenAt >= minAwayMs;
}
