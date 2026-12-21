"use client";

import { useStoreChanges } from "../use-store-changes";
import { shouldRefetchOnReturn, type StoreArea } from "../store-change-rules";
import { useCallback, useEffect, useRef, useState } from "react";

export type Load<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

const LOADING = { status: "loading" } as const;

export interface UseLoadOptions {
  /** Quietly refresh private views when returning to a tab hidden for at least 15 seconds. */
  refetchOnReturn?: boolean;
}

/** Runs `load` on mount (and again after `reload()`); `load` must be stable (module-level or `useCallback`). */
export function useLoad<T>(load: () => Promise<T>, area?: StoreArea, options?: UseLoadOptions): { state: Load<T>; reload: () => void; updateData: (patch: (data: T) => T) => void } {
  const [attempt, setAttempt] = useState(0);
  const [revision, setRevision] = useState(0);
  const refetchOnReturn = options?.refetchOnReturn === true;
  const hiddenAt = useRef<number | null>(null);

  useStoreChanges((areas) => {
    if (area && areas.has(area)) setRevision((value) => value + 1);
  }, !!area);

  useEffect(() => {
    if (!refetchOnReturn) return;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt.current = Date.now();
      } else if (shouldRefetchOnReturn(hiddenAt.current, Date.now())) {
        hiddenAt.current = null;
        setRevision((value) => value + 1);
      } else {
        hiddenAt.current = null;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [refetchOnReturn]);

  const [result, setResult] = useState<{ attempt: number; state: Load<T> } | null>(null);

  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setResult({ attempt, state: { status: "ready", data } }),
      () => current && setResult({ attempt, state: { status: "error" } })
    );
    return () => {
      current = false;
    };
  }, [attempt, load, revision]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  // Apply an acknowledged mutation without unmounting sibling forms or patching a newer load.
  const updateData = useCallback((patch: (data: T) => T) => {
    setResult(current => current?.attempt === attempt && current.state.status === "ready"
      ? { attempt, state: { status: "ready", data: patch(current.state.data) } }
      : current);
  }, [attempt]);
  return { state: result && result.attempt === attempt ? result.state : LOADING, reload, updateData };
}
