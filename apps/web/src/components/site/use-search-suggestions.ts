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
  builds: SuggestedBuild[];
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

  useEffect(() => {
    if (!query) return;
    let live = true;
    const api = browserApi();
    Promise.all([
      unwrap(api.GET("/api/v1/store/items", { params: { query: { search: query, pageSize: SUGGEST_LIMIT } } })).then(
        (page) => page?.items ?? [],
        () => null
      ),
      unwrap(api.GET("/api/v1/store/assemblies")).then(
        (list) => list ?? [],
        () => []
      )
    ]).then(([items, builds]) => {
      if (live) setFound({ query, items, builds: matchBuilds(builds, query, 2) });
    });
    return () => {
      live = false;
    };
  }, [query]);

  const current = suggestQuery(text);
  const ready = found !== null && found.query === current ? found : null;
  return { query: current, items: ready ? ready.items : undefined, builds: ready ? ready.builds : [] };
}
