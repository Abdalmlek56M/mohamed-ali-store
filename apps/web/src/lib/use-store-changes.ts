"use client";

import { useEffect, useEffectEvent } from "react";
import { changedAreas, reconnectDelayMs, STORE_AREAS, type StoreArea } from "./store-change-rules";

type Listener = (areas: ReadonlySet<StoreArea>) => void;
const listeners = new Set<Listener>();
const pending = new Set<StoreArea>();
let stream: EventSource | null = null;
let previous: string | null = null;
let flushTimer: number | undefined;
let fallback: number | undefined;
let reconnectTimer: number | undefined;
let reconnectFailures = 0;

function flushNow() {
  flushTimer = undefined;
  if (document.hidden || !pending.size) return;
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
  stream?.close();
  stream = null;
  window.clearInterval(fallback);
  window.clearTimeout(flushTimer);
  clearReconnect();
  fallback = flushTimer = undefined;
}

function enableFallback() {
  if (fallback === undefined) fallback = window.setInterval(() => enqueue(STORE_AREAS), 45_000);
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
  if (document.hidden) { stop(); return; }
  if (pending.size && flushTimer === undefined) {
    flushTimer = window.setTimeout(flushNow, 180 + Math.random() * 180);
  }
  if (stream && stream.readyState !== EventSource.CLOSED) return;
  if (stream) {
    stream.close();
    stream = null;
  }
  clearReconnect();
  if (typeof EventSource === "undefined") { enableFallback(); return; }
  const connection = new EventSource("/api/v1/store/changes");
  stream = connection;
  connection.onmessage = (event) => {
    if (connection !== stream) return;
    reconnectFailures = 0;
    window.clearInterval(fallback);
    fallback = undefined;
    enqueue(changedAreas(previous, event.data));
    previous = event.data;
  };
  connection.onerror = () => {
    if (connection !== stream) return;
    enableFallback();
    if (connection.readyState === EventSource.CLOSED) {
      connection.close();
      stream = null;
      scheduleReconnect();
    }
  };
}

function onOnline() {
  if (document.hidden || !listeners.size) return;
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
      window.addEventListener("online", onOnline);
      connect();
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size) return;
      document.removeEventListener("visibilitychange", connect);
      window.removeEventListener("pageshow", connect);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("online", onOnline);
      stop();
      previous = null;
      reconnectFailures = 0;
      pending.clear();
    };
  }, [enabled]);
}
