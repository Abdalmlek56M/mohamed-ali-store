"use client";

import { useEffect, useState } from "react";
import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import type { Condition } from "@/lib/condition";
import { useStoreChanges } from "@/lib/use-store-changes";
import { parsePartsParam } from "./builder-state";

type Option = Schemas["BuilderOptionView"];

interface Results {
  options: Option[];
  total: number;
  failed: boolean;
  loading: boolean;
}

const initial: Results = { options: [], total: 0, failed: false, loading: true };

/** The slot's options for the chosen parts (`partsKey`), a page at a time; `more()` appends the next page. */
export function useOptions(slot: string, partsKey: string, condition: Condition | null, search: string) {
  const [revision, setRevision] = useState(0);
  useStoreChanges((areas) => {
    if (areas.has("catalog")) setRevision((current) => current + 1);
  });
  const key = [revision, slot, partsKey, condition ?? "", search].join("|");
  const [requestPage, setRequestPage] = useState({ key, number: 1 });
  const [results, setResults] = useState(initial);
  // A → B → A must start at page one, even if B failed before returning anything.
  if (requestPage.key !== key) {
    setRequestPage({ key, number: 1 });
    setResults(initial);
  }

  useEffect(() => {
    const { number } = requestPage;
    const request = new AbortController();
    required(unwrap(browserApi().POST("/api/v1/builder/options", { signal: request.signal, body: { slot, parts: parsePartsParam(partsKey), condition, q: search || null, page: number } })))
      .then((result) => {
        if (request.signal.aborted) return;
        setResults((previous) => ({
          failed: false,
          loading: false,
          options: number > 1 ? [...previous.options, ...result.items] : result.items,
          total: result.total
        }));
      })
      .catch(() => {
        if (!request.signal.aborted) setResults(previous => ({ ...previous, failed: true, loading: false }));
      });
    return () => {
      request.abort();
    };
  }, [requestPage, slot, partsKey, condition, search]);

  const hasMore = results.options.length < results.total;
  return {
    ...results,
    hasMore,
    more: () => {
      if (results.loading || (!hasMore && !results.failed)) return;
      setResults({ ...results, loading: true, failed: false });
      setRequestPage({ key, number: results.failed ? requestPage.number : requestPage.number + 1 });
    }
  };
}
