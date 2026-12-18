import { createMasClient, type MasClient } from "@mas/api-client";
import { isLiveRead } from "./read-cache-rules";

/** Only infrequently changing public pages may reuse the Next data cache. */
const REVALIDATE_SECONDS = 300;

/** Fast-changing reads share a short, revision-aware cache at the API. Never stack a stale Next response on top. */
const cachedFetch: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return isLiveRead(url) ? freshFetch(input, init) : fetch(input, { ...init, next: { revalidate: REVALIDATE_SECONDS } });
};

// Metadata routes enumerate public URLs, not live prices. Keep their hourly snapshots out of the purchase path.
const indexFetch: typeof fetch = (input, init) => fetch(input, { ...init, next: { revalidate: 3600 } });

const freshFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: "no-store" });

/**
 * API client for server components: absolute origin, no cookies forwarded unless `cookie` is given (the visitor's own cookie header,
 * for a page that shows what only the signed-in visitor may see, such as a private build). Responses are cached unless `fresh`
 * (per-customer data); a call with a `cookie` must be `fresh`.
 */
export function createServerApi({ fresh = false, cookie, forIndex = false }: { fresh?: boolean; cookie?: string; forIndex?: boolean } = {}): MasClient {
  return createMasClient({
    baseUrl: process.env.MAS_API_ORIGIN ?? "http://localhost:8180",
    fetch: fresh || cookie ? freshFetch : forIndex ? indexFetch : cachedFetch,
    ...(cookie ? { headers: { cookie } } : {})
  });
}
