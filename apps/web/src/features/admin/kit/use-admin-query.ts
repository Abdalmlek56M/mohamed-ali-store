"use client";

import { useEffect, useState } from "react";
import type { Load } from "@/lib/hooks/use-load";

/** The request callback is the query identity. Hide old results immediately when it changes. */
export function useAdminQuery<T>(request: ((signal: AbortSignal) => Promise<T>) | null) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ request: typeof request; revision: number; state: Load<T> } | null>(null);
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const commit = (state: Load<T>) => {
      if (!controller.signal.aborted) setResult({ request, revision, state });
    };
    request(controller.signal).then(
      (data) => commit({ status: "ready", data }),
      () => commit({ status: "error" })
    );
    return () => controller.abort();
  }, [request, revision]);
  const state: Load<T> = request && result?.request === request && revision === result.revision
    ? result.state : { status: "loading" };
  return { state, retry: () => setRevision((old) => old + 1) };
}
