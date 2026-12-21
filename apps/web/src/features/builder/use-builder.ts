"use client";

import { useStoreChanges } from "@/lib/use-store-changes";
import { useCallback, useEffect, useRef, useState } from "react";
import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { EMPTY_EVALUATION, type Evaluation } from "./builder-summary";
import {
  builderPath,
  cleanShareName,
  clearSlot,
  parsePartsParam,
  partsOf,
  partsParam,
  pickInSlot,
  removeCode,
  resolveBuilderEvaluation,
  setQuantity,
  type BuilderParams,
  type EvaluatedBuild,
  type PartInput
} from "./builder-state";
import { DEFAULT_VISIBILITY, type Visibility } from "./build-visibility";
import { createShareLink, type ShareLink } from "./share-link";

export type Unmatched = Schemas["UnmatchedPartView"];

/** The builder's whole state: chosen parts (mirrored to the URL), their evaluation, and the link actions. */
export function useBuilder(start: BuilderParams) {
  const opensExisting = start.saved !== null || start.from !== null;
  const [parts, setParts] = useState<PartInput[]>(start.parts);
  const [ready, setReady] = useState(!opensExisting);
  const [openFailed, setOpenFailed] = useState(false);
  const [unmatched, setUnmatched] = useState<Unmatched[]>([]);
  const [evaluated, setEvaluated] = useState<EvaluatedBuild<Evaluation> | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useStoreChanges((areas) => {
    if (!areas.has("catalog") || !parts.length) return;
    setFailedKey(null);
    setAttempt((value) => value + 1);
  });
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<Visibility>(DEFAULT_VISIBILITY);
  const [shareFailedKey, setShareFailedKey] = useState<string | null>(null);
  const [share, setShare] = useState<(ShareLink & { key: string }) | null>(null);
  const knownSlots = useRef(new Map<string, string>());
  const key = partsParam(parts);
  // A copied link is only the current one for the same parts, name and visibility.
  const shareKey = `${key}|${cleanShareName(name) ?? ""}|${visibility}`;

  useEffect(() => {
    if (!opensExisting) return;
    let cancelled = false;
    const api = browserApi();
    const opening = start.saved
      ? required(unwrap(api.GET("/api/v1/builder/saved/{token}", { params: { path: { token: start.saved } } }))).then((view) => ({ evaluation: view.evaluation, unmatched: [] as Unmatched[], name: view.name }))
      : required(unwrap(api.GET("/api/v1/builder/from-build/{code}", { params: { path: { code: start.from ?? "" } } }))).then((view) => ({ evaluation: view.evaluation, unmatched: view.unmatched, name: null }));
    opening
      .then((opened) => {
        if (cancelled) return;
        if (opened.name) setName(opened.name);
        for (const part of opened.evaluation.parts) knownSlots.current.set(part.item.code, part.slot);
        const openedParts = partsOf(opened.evaluation);
        setEvaluated({ key: partsParam(openedParts), attempt: 0, evaluation: opened.evaluation });
        setParts(openedParts);
        setUnmatched(opened.unmatched);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setOpenFailed(true);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [opensExisting, start.saved, start.from]);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    required(unwrap(browserApi().POST("/api/v1/builder/check", { body: { parts: parsePartsParam(key) } })))
      .then((evaluation) => {
        if (cancelled) return;
        for (const part of evaluation.parts) knownSlots.current.set(part.item.code, part.slot);
        setEvaluated({ key, attempt, evaluation });
        setFailedKey(null);
      })
      .catch(() => {
        if (!cancelled) setFailedKey(key);
      });
    return () => {
      cancelled = true;
    };
  }, [key, attempt]);

  useEffect(() => {
    if (!ready) return;
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${key ? `?parts=${encodeURIComponent(key)}` : ""}`);
  }, [ready, key]);

  const pick = useCallback((slot: string, code: string, available?: number) => {
    knownSlots.current.set(code, slot);
    setParts((current) => pickInSlot(current, knownSlots.current, slot, code, available));
  }, []);

  const clear = useCallback((slot: string) => setParts((current) => clearSlot(current, knownSlots.current, slot)), []);

  const changeQuantity = useCallback(
    (slot: string, code: string, quantity: number) => setParts((current) => setQuantity(current, knownSlots.current, slot, code, quantity)),
    []
  );

  const remove = useCallback((code: string) => setParts((current) => removeCode(current, code)), []);

  const copyLink = useCallback(async () => {
    setShareFailedKey(null);
    try {
      const link = await createShareLink(parts, name, visibility);
      setShare({ ...link, key: shareKey });
      await navigator.clipboard.writeText(link.url).catch(() => undefined);
    } catch {
      setShareFailedKey(shareKey);
    }
  }, [parts, name, visibility, shareKey]);

  const { evaluation, checking, checkFailed } = resolveBuilderEvaluation(key, attempt, evaluated, failedKey, EMPTY_EVALUATION);

  return {
    parts,
    ready,
    openFailed,
    unmatched,
    evaluation,
    checking,
    checkFailed,
    retryCheck() {
      setFailedKey(null);
      setAttempt((value) => value + 1);
    },
    name,
    setName,
    visibility,
    setVisibility,
    share: share?.key === shareKey ? share : null,
    shareFailed: shareFailedKey === shareKey,
    pick,
    clear,
    changeQuantity,
    remove,
    copyLink,
    path: builderPath(parts)
  };
}
