export type NotificationDayBucket = "today" | "yesterday" | "older";

export interface NotificationGroup<T> {
  bucket: NotificationDayBucket;
  items: T[];
}

const CAIRO_DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

function cairoDayKey(isoOrDate: string | Date): string | null {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return null;
  return CAIRO_DAY_FORMATTER.format(date);
}

function previousCairoDayKey(now: Date): string | null {
  const todayKey = cairoDayKey(now);
  if (!todayKey) return null;
  const [y, m, d] = todayKey.split("-").map(Number);
  if (!y || !m || !d) return null;
  const utcPrev = new Date(Date.UTC(y, m - 1, d - 1, 12, 0, 0));
  return utcPrev.toISOString().slice(0, 10);
}

/**
 * Groups notifications into `"today"` (`اليوم`), `"yesterday"` (`أمس`), and `"older"` (`أقدم`)
 * in Cairo time (`brief.md §4.1`), returning only non-empty buckets in display order.
 */
export function groupNotificationsByDay<T extends { createdAtUtc: string }>(
  items: readonly T[],
  now: Date = new Date()
): NotificationGroup<T>[] {
  const todayKey = cairoDayKey(now);
  const yesterdayKey = previousCairoDayKey(now);

  const today: T[] = [];
  const yesterday: T[] = [];
  const older: T[] = [];

  for (const item of items) {
    const key = cairoDayKey(item.createdAtUtc);
    if (todayKey && key === todayKey) today.push(item);
    else if (yesterdayKey && key === yesterdayKey) yesterday.push(item);
    else older.push(item);
  }

  const groups: NotificationGroup<T>[] = [];
  if (today.length > 0) groups.push({ bucket: "today", items: today });
  if (yesterday.length > 0) groups.push({ bucket: "yesterday", items: yesterday });
  if (older.length > 0) groups.push({ bucket: "older", items: older });
  return groups;
}
