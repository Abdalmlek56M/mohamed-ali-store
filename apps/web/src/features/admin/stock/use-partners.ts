"use client";

import { useCallback } from "react";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { fetchPartners, type Partner } from "../expenses/expenses-api";

import { PARTNERS_ENABLED } from "../partner-feature";

export interface PartnerSource {
  state: Load<readonly Partner[]>;
  reload: () => void;
}

const NONE: readonly Partner[] = [];

/** The partners a screen shows or picks from, with their own loading, failure and reload; `null` when paused or the person may not read them. */
export function usePartners(canSee: boolean): PartnerSource | null {
  const active = canSee && PARTNERS_ENABLED;
  const { state, reload } = useLoad(useCallback(() => (active ? fetchPartners() : Promise.resolve(NONE)), [active]));
  return active ? { state, reload } : null;
}

/** The loaded partners; empty while loading, after a failure or without permission. */
export const loadedPartners = (source: PartnerSource | null): readonly Partner[] => (source?.state.status === "ready" ? source.state.data : NONE);
