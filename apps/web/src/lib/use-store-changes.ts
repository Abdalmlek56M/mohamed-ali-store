"use client";

import { useEffect, useEffectEvent } from "react";
import { changedAreas, validStoreRevision, reconnectDelayMs, STORE_AREAS, type StoreArea } from "./store-change-rules";

type Listener = (areas: ReadonlySet<StoreArea>) => void;
const listeners = new Set<Listener>();
const pending = new Set<StoreArea>();
let stream: EventSource | null = null;
let previous: string | null = null;
let missedBaseline = false;
// StoreChanges.Listen emits a heartbeat every 20s. Allow two missed heartbeats plus scheduling slack.
const SILENCE_MS = 45_000;
let flushTimer: number | undefined;
let fallback: number | undefined;
let reconnectTimer: number | undefined;
let reconnectFailures = 0;

function flushNow() {
  flushTimer = undefined;
  if (document.hidden || !navigator.onLine || !pending.size) return;
  const batch = new Set(pending);
  pending.clear();
  listeners.forEach((notify) => notify(batch));
}

// A single connection per visible tab, independent of how many widgets use it.
function enqueue(areas: StoreArea[]) {
  areas.forEach((area) => pending.add(area));
  if (!pending.size || document.hidden || flushTimer !== undefined) return;
  flushTimer = window.setTimeout(flushNow, 180 + Math.random() * 180);
}

function clearReconnect() {
  window.clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
}

function stop() {
  if (!previous) missedBaseline = true;
  stream?.close();
  stream = null;
  window.clearTimeout(fallback);
  window.clearTimeout(flushTimer);
  clearReconnect();
  fallback = flushTimer = undefined;
}

function watchSilence() {
  if (fallback !== undefined) return;
  fallback = window.setTimeout(() => {
    fallback = undefined;
    if (document.hidden || !navigator.onLine || !listeners.size) return;
    enqueue(STORE_AREAS);
    if (stream) {
      // A proxy can leave a stream open but stop delivering frames. Replace only this tab's connection.
      stream.close();
      stream = null;
      if (!previous) missedBaseline = true;
      scheduleReconnect();
    }
    watchSilence();
  }, SILENCE_MS);
}

function scheduleReconnect() {
  if (document.hidden || !listeners.size || reconnectTimer !== undefined) return;
  const delay = reconnectDelayMs(reconnectFailures++, Math.random());
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = undefined;
    connect();
  }, delay);
}

function connect() {
  if (document.hidden || !navigator.onLine) { stop(); return; }
  if (pending.size && flushTimer === undefined) {
    flushTimer = window.setTimeout(flushNow, 180 + Math.random() * 180);
  }
  if (stream && stream.readyState !== EventSource.CLOSED) return;
  if (stream) {
    stream.close();
    stream = null;
  }
  clearReconnect();
  watchSilence();
  if (typeof EventSource === "undefined") {
    if (missedBaseline) enqueue(STORE_AREAS);
    missedBaseline = false;
    return;
  }
  const connection = new EventSource("/api/v1/store/changes");
  stream = connection;
  connection.onmessage = (event) => {
    if (connection !== stream || !validStoreRevision(event.data)) return;
    reconnectFailures = 0;
    window.clearTimeout(fallback);
    fallback = undefined;
    watchSilence();
    enqueue(changedAreas(previous, event.data, missedBaseline));
    missedBaseline = false;
    previous = event.data;
  };
  connection.onerror = () => {
    if (connection !== stream) return;
    if (!previous) missedBaseline = true;
    if (connection.readyState === EventSource.CLOSED) {
      connection.close();
      stream = null;
      scheduleReconnect();
    }
  };
}

function onOnline() {
  if (!listeners.size) return;
  // Keep a single catch-up batch for a tab that came back online while hidden.
  if (document.hidden) {
    enqueue(STORE_AREAS);
    return;
  }
  reconnectFailures = 0;
  clearReconnect();
  if (stream && stream.readyState === EventSource.CLOSED) {
    stream.close();
    stream = null;
  }
  connect();
  enqueue(STORE_AREAS);
}

export function useStoreChanges(callback: Listener, enabled = true) {
  const notify = useEffectEvent(callback);
  useEffect(() => {
    if (!enabled) return;
    const listener: Listener = (areas) => notify(areas);
    listeners.add(listener);
    if (listeners.size === 1) {
      document.addEventListener("visibilitychange", connect);
      window.addEventListener("pageshow", connect);
      window.addEventListener("pagehide", stop);
      window.addEventListener("offline", stop);
      window.addEventListener("online", onOnline);
      connect();
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size) return;
      document.removeEventListener("visibilitychange", connect);
      window.removeEventListener("pageshow", connect);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("offline", stop);
      window.removeEventListener("online", onOnline);
      stop();
      previous = null;
      missedBaseline = false;
      reconnectFailures = 0;
      pending.clear();
    };
  }, [enabled]);
}
