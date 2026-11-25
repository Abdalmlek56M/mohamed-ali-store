import { createMasClient, type MasClient } from "@mas/api-client";
import { cacheTagsFor } from "./cache-tags";

/** Seconds server-fetched storefront data (settings, menu) stays cached. */
const REVALIDATE_SECONDS = 300;

/** Catalog responses carry a tag, so an admin change can expire them at once (`refreshCatalogCache`); the rest wait out the five minutes. */
const cachedFetch: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return fetch(input, { ...init, next: { revalidate: REVALIDATE_SECONDS, tags: cacheTagsFor(url) } });
};

const freshFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: "no-store" });

/**
 * API client for server components: absolute origin, no cookies forwarded unless `cookie` is given (the visitor's own cookie header,
 * for a page that shows what only the signed-in visitor may see, such as a private build). Responses are cached unless `fresh`
 * (per-customer data); a call with a `cookie` must be `fresh`.
 */
export function createServerApi({ fresh = false, cookie }: { fresh?: boolean; cookie?: string } = {}): MasClient {
  return createMasClient({
    baseUrl: process.env.MAS_API_ORIGIN ?? "http://localhost:8180",
    fetch: fresh || cookie ? freshFetch : cachedFetch,
    ...(cookie ? { headers: { cookie } } : {})
  });
}
