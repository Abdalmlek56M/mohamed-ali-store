/** Pure queue, duplicate-detection, and resolution-check rules for high-throughput product photo uploads. */

export type UploadStatus = "queued" | "uploading" | "done" | "failed";

export interface UploadQueueItem {
  id: string;
  fileName: string;
  sizeBytes: number;
  status: UploadStatus;
  hash: string | null;
  duplicate: boolean;
  error?: string;
}

export interface QueueSummary {
  total: number;
  done: number;
  failed: number;
  inFlight: number;
  percent: number;
}

/** Minimum recommended side length in px before warning staff about soft/blurry product photos. */
export const MIN_RECOMMENDED_PHOTO_PX = 600;

export function isLowResolution(width: number | null | undefined, height: number | null | undefined): boolean {
  if (!width || !height) return false;
  return Math.max(width, height) < MIN_RECOMMENDED_PHOTO_PX;
}

/** Flags files whose SHA-256 hash matches an already-uploaded photo or an earlier file in the same batch. */
export function markDuplicateFiles<T extends { hash: string | null }>(
  incoming: readonly T[],
  existingHashes: readonly (string | null | undefined)[]
): (T & { duplicate: boolean })[] {
  const seen = new Set(
    existingHashes
      .filter((h): h is string => Boolean(h && h.trim()))
      .map((h) => h.trim().toLowerCase())
  );
  return incoming.map((entry) => {
    const normalized = entry.hash?.trim().toLowerCase() ?? null;
    if (!normalized) return { ...entry, duplicate: false };
    if (seen.has(normalized)) return { ...entry, duplicate: true };
    seen.add(normalized);
    return { ...entry, duplicate: false };
  });
}

/** Resets failed items back to queued so staff can retry with a single tap on flaky mobile networks. */
export function retryFailedItems<T extends { status: UploadStatus; error?: string }>(items: readonly T[]): T[] {
  return items.map((item) =>
    item.status === "failed" ? { ...item, status: "queued" as const, error: undefined } : item
  );
}

/** Computes aggregate progress across a multi-photo upload batch. */
export function summarizeUploadQueue(items: readonly Pick<UploadQueueItem, "status">[]): QueueSummary {
  const total = items.length;
  let done = 0;
  let failed = 0;
  let inFlight = 0;
  for (const item of items) {
    if (item.status === "done") done++;
    else if (item.status === "failed") failed++;
    else inFlight++;
  }
  const percent = total === 0 ? 0 : Math.round(((done + failed) / total) * 100);
  return { total, done, failed, inFlight, percent };
}

/** Computes lowercase hex SHA-256 of a browser File (returns null cleanly if Web Crypto is unavailable). */
export async function hashFileSha256(file: File): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}
