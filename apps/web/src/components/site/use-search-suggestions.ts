"use client";

import { useEffect, useState } from "react";
import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { matchBuilds } from "../layout/recent-searches-rules";
import { SUGGEST_LIMIT, suggestQuery } from "../layout/search-rules";

const SUGGEST_DELAY_MS = 240;

export type SuggestedItem = Schemas["StoreItemCard"];
export type SuggestedBuild = Schemas["AssemblyPublicView"];

interface Found {
  query: string;
  items: SuggestedItem[] | null;
}

export interface Suggestions {
  /** The text being looked up, or null while it is too short. */
  query: string | null;
  /** Items found; `undefined` while loading, `null` when the lookup failed. */
  items: SuggestedItem[] | null | undefined;
  builds: SuggestedBuild[];
}

/** Live item and build matches for the typed text (debounced, latest answer wins). */
export function useSearchSuggestions(text: string): Suggestions {
  const [found, setFound] = useState<Found | null>(null);
  const query = useDebouncedValue(suggestQuery(text), SUGGEST_DELAY_MS);

  const [assemblies, setAssemblies] = useState<SuggestedBuild[]>([]);
  const searching = query !== null;
  // The assembly list is independent of the typed query. Load it once while
  // searching, without blocking product suggestions or repeating it per key.
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    unwrap(browserApi().GET("/api/v1/store/assemblies", { signal: controller.signal })).then(
      (list) => { if (!controller.signal.aborted) setAssemblies(list ?? []); },
      () => { if (!controller.signal.aborted) setAssemblies([]); }
    );
    return () => controller.abort();
  }, [searching]);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    unwrap(browserApi().GET("/api/v1/store/items", {
      params: { query: { search: query, pageSize: SUGGEST_LIMIT } },
      signal: controller.signal
    })).then(
      (page) => { if (!controller.signal.aborted) setFound({ query, items: page?.items ?? [] }); },
      () => { if (!controller.signal.aborted) setFound({ query, items: null }); }
    );
    return () => controller.abort();
  }, [query]);

  const current = suggestQuery(text);
  const ready = found !== null && found.query === current ? found : null;
  return { query: current, items: ready ? ready.items : undefined, builds: current && query === current ? matchBuilds(assemblies, current, 2) : [] };
}
