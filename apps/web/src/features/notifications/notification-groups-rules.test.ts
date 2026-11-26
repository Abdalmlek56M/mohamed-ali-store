import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupNotificationsByDay } from "./notification-groups-rules.ts";

describe("notification day grouping rules", () => {
  it("groups entries into today, yesterday and older in Cairo time and omits empty groups", () => {
    const now = new Date("2026-11-26T12:00:00Z"); // 2026-11-26 14:00 Cairo
    const entries = [
      { id: "1", createdAtUtc: "2026-11-26T08:30:00Z" },
      { id: "2", createdAtUtc: "2026-11-25T19:00:00Z" },
      { id: "3", createdAtUtc: "2026-11-20T10:00:00Z" }
    ];

    const grouped = groupNotificationsByDay(entries, now);
    assert.deepEqual(
      grouped.map((g) => ({ bucket: g.bucket, ids: g.items.map((i) => i.id) })),
      [
        { bucket: "today", ids: ["1"] },
        { bucket: "yesterday", ids: ["2"] },
        { bucket: "older", ids: ["3"] }
      ]
    );
  });

  it("omits empty buckets when all notifications are from today", () => {
    const now = new Date("2026-11-26T12:00:00Z");
    const grouped = groupNotificationsByDay([{ id: "1", createdAtUtc: "2026-11-26T09:00:00Z" }], now);
    assert.deepEqual(grouped.map((g) => g.bucket), ["today"]);
  });
});
