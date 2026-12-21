"use client";

export interface ScannerSessionResponse {
  token: string;
  expiresAtUtc: string;
}

export interface ScannerStatusResponse {
  active: boolean;
  expiresAtUtc: string;
}

export interface ScannerEventItem {
  seq: number;
  code: string;
  receivedAtUtc: string;
}

export interface ScannerEventsResponse {
  active: boolean;
  expiresAtUtc: string;
  mobileConnected: boolean;
  events: ScannerEventItem[];
}

export interface ScannerPushResponse {
  seq: number;
  code: string;
  receivedAtUtc: string;
}

let cachedCsrf: string | null = null;

async function csrfToken(force = false): Promise<string> {
  if (cachedCsrf && !force) return cachedCsrf;
  const res = await fetch("/api/v1/identity/antiforgery", { credentials: "same-origin", cache: "no-store" });
  if (!res.ok) throw new Error("Failed to obtain CSRF token.");
  const data = (await res.json()) as { token?: string; requestToken?: string };
  const token = data.token ?? data.requestToken ?? "";
  cachedCsrf = token;
  return token;
}

async function unsafeFetch(url: string, method: "POST" | "DELETE", body?: unknown): Promise<Response> {
  const send = async (token: string) =>
    fetch(url, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "X-CSRF-TOKEN": token,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {})
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });

  let res = await send(await csrfToken(false));
  if (res.status === 400) {
    res = await send(await csrfToken(true));
  }
  return res;
}

/** Staff PC: opens a short-lived 256-bit paired Phone-to-PC scanning session (15-min TTL). */
export async function createPhoneScannerSession(): Promise<ScannerSessionResponse> {
  const res = await unsafeFetch("/api/v1/admin/scanner-sessions", "POST");
  if (!res.ok) throw new Error(`Create session failed (${res.status})`);
  return (await res.json()) as ScannerSessionResponse;
}

/** Staff PC: long-polls for scans pushed from the paired phone (returns within <50ms when a scan arrives). */
export async function pollPhoneScannerEvents(
  token: string,
  sinceSeq: number,
  signal?: AbortSignal
): Promise<ScannerEventsResponse | null> {
  const res = await fetch(
    `/api/v1/admin/scanner-sessions/${encodeURIComponent(token)}/events?sinceSeq=${sinceSeq}`,
    { credentials: "same-origin", cache: "no-store", signal }
  );
  if (res.status === 404 || res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`Poll failed (${res.status})`);
  return (await res.json()) as ScannerEventsResponse;
}

/** Staff PC: immediately revokes the pairing session when closing the scanner modal. */
export async function closePhoneScannerSession(token: string): Promise<void> {
  await unsafeFetch(`/api/v1/admin/scanner-sessions/${encodeURIComponent(token)}`, "DELETE").catch(() => undefined);
}

/** Mobile phone: validates pairing token and notifies PC that the phone is connected. */
export async function checkPhoneScannerStatus(token: string): Promise<ScannerStatusResponse | null> {
  const res = await fetch(`/api/v1/scanner-sessions/${encodeURIComponent(token)}/status`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Scanner status unavailable");
  return (await res.json()) as ScannerStatusResponse;
}

/** Mobile phone: pushes one scanned serial code directly into the paired PC session. */
export async function pushCodeToPc(token: string, code: string): Promise<ScannerPushResponse | "invalid" | "full" | "expired"> {
  const res = await unsafeFetch(`/api/v1/scanner-sessions/${encodeURIComponent(token)}/push`, "POST", { code });
  if (res.status === 400) return "invalid";
  if (res.status === 409) return "full";
  if (res.status === 404) return "expired";
  if (!res.ok) throw new Error("Scanner push unavailable");
  return (await res.json()) as ScannerPushResponse;
}
