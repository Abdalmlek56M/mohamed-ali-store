import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AUDIT_FILTERS,
  actorsLine,
  auditOutcomeKey,
  auditRangeUtc,
  auditStory,
  auditGroup,
  auditValue,
  auditView,
  computeNumericDelta,
  dayWhen,
  defaultOpenMonth,
  deviceOf,
  diffRows,
  diffStructuredData,
  diffWords,
  entryTitle,
  isMoneyField,
  monthOfDate,
  groupByKind,
  shortId
} from "./audit-rules.ts";

describe("audit filters and labels", () => {
  it("opens on the changes view and maps the outcome with a fallback", () => {
    assert.equal(auditView(undefined), "changes");
    assert.equal(auditView("security"), "security");
    assert.equal(auditView("weird"), "changes");
    assert.equal(auditOutcomeKey("Succeeded"), "Succeeded");
    assert.equal(auditOutcomeKey("Failed"), "Failed");
    assert.equal(auditOutcomeKey("Something"), "Other");
  });

  it("has empty date filters and no entry by default", () => {
    assert.deepEqual(
      [AUDIT_FILTERS.view, AUDIT_FILTERS.from, AUDIT_FILTERS.to, AUDIT_FILTERS.page, AUDIT_FILTERS.entry],
      ["changes", "", "", "1", ""]
    );
  });
});

describe("audit Cairo day range", () => {
  it("converts the Cairo start and end of the days to UTC instants", () => {
    assert.deepEqual(auditRangeUtc("2026-11-20", "2026-11-21"), {
      fromUtc: "2026-11-19T22:00:00.000Z",
      toUtc: "2026-11-21T21:59:59.999Z"
    });
    assert.deepEqual(auditRangeUtc("2026-07-01", "2026-07-01"), {
      fromUtc: "2026-06-30T21:00:00.000Z",
      toUtc: "2026-07-01T20:59:59.999Z"
    });
  });

  it("sends null for an empty or malformed date", () => {
    assert.deepEqual(auditRangeUtc("", ""), { fromUtc: null, toUtc: null });
    assert.deepEqual(auditRangeUtc("20/11/2026", "2026-11-20"), { fromUtc: null, toUtc: "2026-11-20T21:59:59.999Z" });
  });
});

describe("audit change values", () => {
  it("never shows ids or masked secrets as they are, and keeps times and nested data apart", () => {
    assert.deepEqual(
      [
        auditValue(null), auditValue(""), auditValue([]), auditValue(true), auditValue(false), auditValue(12.5), auditValue("نص"),
        auditValue("***"), auditValue("0199a000-0000-7000-8000-000000000001"), auditValue(["0199a000-0000-7000-8000-000000000001"]),
        auditValue("2026-11-19T10:00:00+00:00"), auditValue("2026-11-19"), auditValue(["a", "b"]), auditValue({ role: "Owner" })
      ],
      [
        { kind: "empty" }, { kind: "empty" }, { kind: "empty" }, { kind: "yes" }, { kind: "no" }, { kind: "text", text: "12.5" }, { kind: "text", text: "نص" },
        { kind: "masked" }, { kind: "linked", ids: ["0199a000-0000-7000-8000-000000000001"] }, { kind: "linked", ids: ["0199a000-0000-7000-8000-000000000001"] },
        { kind: "time", iso: "2026-11-19T10:00:00+00:00" }, { kind: "text", text: "2026-11-19" }, { kind: "text", text: "a، b" },
        { kind: "data", text: JSON.stringify({ role: "Owner" }, null, 2) }
      ]
    );
  });

  it("marks each field added, changed or removed, changed first, and skips fields empty on both sides", () => {
    assert.deepEqual(
      diffRows([
        { field: "Note", before: null, after: "جديد" },
        { field: "Price", before: 1000, after: 1200 },
        { field: "Barcode", before: "123", after: null },
        { field: "Empty", before: null, after: "" }
      ]).map((row) => [row.field, row.status]),
      [["Price", "changed"], ["Note", "added"], ["Barcode", "removed"]]
    );
  });

  it("leaves out the technical fields the database keeps for itself", () => {
    assert.deepEqual(
      diffRows([
        { field: "CreatedAtUtc", before: null, after: "2026-11-23T10:00:00Z" },
        { field: "RowVersion", before: 1, after: 2 },
        { field: "ModelKey", before: "rtx3060", after: "rtx3060ti" },
        { field: "ModelName", before: "RTX 3060", after: "RTX 3060 Ti" }
      ]).map((row) => row.field),
      ["ModelName"]
    );
  });

  it("names the record from its best title field, never from an id", () => {
    assert.equal(entryTitle([{ field: "Price", before: 1, after: 2 }, { field: "Name", before: "قديم", after: "RTX 3060" }]), "RTX 3060");
    assert.equal(entryTitle([{ field: "Code", before: "A-1", after: null }]), "A-1");
    assert.equal(entryTitle([{ field: "Name", before: null, after: "0199a000-0000-7000-8000-000000000001" }]), null);
    assert.equal(entryTitle([{ field: "Price", before: 1, after: 2 }]), null);
  });

  it("shortens ids for the security table only", () => {
    assert.equal(shortId("0199a000-0000-7000-8000-000000000001"), "0199a000");
    assert.equal(shortId(null), "");
  });
});

describe("audit grouping", () => {
  it("puts every table under a kind of work", () => {
    assert.deepEqual(
      ["invoices", "stock_items", "partner_settlements", "partners", "retail_expenses", "products", "store_settings", "roles", "persons", "mystery"].map(auditGroup),
      ["sales", "stock", "partners", "partners", "money", "catalog", "settings", "accounts", "customers", "other"]
    );
  });

  it("groups a day's entries by kind in a fixed order and keeps their order inside a kind", () => {
    const entry = (id: string, entity: string) => ({ id, entity });
    const groups = groupByKind([entry("1", "store_settings"), entry("2", "invoices"), entry("3", "store_settings"), entry("4", "stock_items")]);
    assert.deepEqual(
      groups.map((group) => [group.group, group.entries.map((item) => item.id)]),
      [["sales", ["2"]], ["stock", ["4"]], ["settings", ["1", "3"]]]
    );
    assert.deepEqual(groupByKind([]), []);
  });
});

describe("audit month and day browsing", () => {
  it("tells today, yesterday and older days apart", () => {
    assert.deepEqual(["2026-11-19", "2026-11-18", "2026-11-10", "2026-10-31"].map((day) => dayWhen(day, "2026-11-19")), ["today", "yesterday", "earlier", "earlier"]);
    assert.equal(dayWhen("2026-10-31", "2026-11-01"), "yesterday");
  });

  it("reads the month of a date", () => {
    assert.equal(monthOfDate("2026-11-19"), "2026-11");
    assert.equal(monthOfDate(""), "");
  });

  it("opens the month of a linked day, else the newest month, else none", () => {
    const months = [{ month: "2026-11" }, { month: "2026-09" }];
    assert.equal(defaultOpenMonth(months, ""), "2026-11");
    assert.equal(defaultOpenMonth(months, "2026-09-03"), "2026-09");
    assert.equal(defaultOpenMonth(months, "2026-07-03"), "2026-11");
    assert.equal(defaultOpenMonth([], "2026-09-03"), "");
  });

  it("shows the first two people of a day and counts the rest", () => {
    assert.deepEqual(actorsLine(["Sara", "Omar", "Mona", "Ali"]), { shown: ["Sara", "Omar"], more: 2 });
    assert.deepEqual(actorsLine(["Sara"]), { shown: ["Sara"], more: 0 });
    assert.deepEqual(actorsLine([]), { shown: [], more: 0 });
  });

  it("keeps the day and entry in the URL and the month list needs no dates", () => {
    assert.deepEqual([AUDIT_FILTERS.day, AUDIT_FILTERS.entry], ["", ""]);
  });
});

describe("audit device", () => {
  it("names the browser and the system, not the raw user agent", () => {
    const ua = {
      chromeWindows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      safariIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      chromeAndroid: "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      firefoxMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:132.0) Gecko/20100101 Firefox/132.0"
    };
    assert.deepEqual(deviceOf(ua.chromeWindows), { browser: "Chrome", os: "Windows" });
    assert.deepEqual(deviceOf(ua.edge), { browser: "Edge", os: "Windows" });
    assert.deepEqual(deviceOf(ua.safariIphone), { browser: "Safari", os: "iPhone" });
    assert.deepEqual(deviceOf(ua.chromeAndroid), { browser: "Chrome", os: "Android" });
    assert.deepEqual(deviceOf(ua.firefoxMac), { browser: "Firefox", os: "Mac" });
    assert.deepEqual(deviceOf("curl/8.4.0"), null);
    assert.equal(deviceOf(null), null);
  });
});


describe("pro audit content diffs", () => {
  it("detects money fields and computes exact numeric deltas", () => {
    assert.equal(isMoneyField("SalePrice"), true);
    assert.equal(isMoneyField("ModelName"), false);
    assert.equal(computeNumericDelta({ kind: "text", text: "32000" }, { kind: "text", text: "30500" }), -1500);
    assert.equal(computeNumericDelta({ kind: "text", text: "abc" }, { kind: "text", text: "100" }), null);
  });

  it("diffs structured JSON objects into added, removed, and changed sub-keys", () => {
    const entries = diffStructuredData(
      { Socket: "AM4", Tdp: "65W", RemovedKey: "old" },
      { Socket: "AM5", Tdp: "65W", Boost: "5.0GHz" }
    );
    assert.deepEqual(entries, [
      { key: "Socket", status: "changed", before: "AM4", after: "AM5" },
      { key: "RemovedKey", status: "removed", before: "old", after: null },
      { key: "Boost", status: "added", before: null, after: "5.0GHz" }
    ]);
  });

  it("computes word-level in-place diff spans for prose", () => {
    const spans = diffWords("RTX 4070 with 1 year warranty", "RTX 4070 Super with 3 year warranty");
    assert.deepEqual(spans, [
      { kind: "same", text: "RTX 4070" },
      { kind: "added", text: "Super" },
      { kind: "same", text: "with" },
      { kind: "removed", text: "1" },
      { kind: "added", text: "3" },
      { kind: "same", text: "year warranty" }
    ]);
  });
});

describe("audit sentences", () => {
  const item = { action: "Updated", entity: "stock_items", entityId: "abc", linkedNames: { abc: "GPU", other: "CPU" } };
  it("selects the price even when a technical stamp and status come first", () => {
    const story = auditStory({ ...item, changes: [{ field: "UpdatedAtUtc", after: 1 }, { field: "Status", after: "Active" }, { field: "Price", before: 5000, after: 0 }] });
    assert.equal(story.key, "edit");
    assert.equal(story.primary?.field, "Price");
    assert.equal(story.rows.length, 2);
    assert.equal(story.title, "GPU");
    assert.equal(story.current, true);
  });
  it("keeps historical names and separates restoring values from deleting a record", () => {
    for (const action of ["Restored", "ValuesRestored", "SoftDeleted", "Deleted", "Created"]) {
      const story = auditStory({ ...item, action, changes: [{ field: "ModelName", before: "Old" }] });
      assert.equal(story.title, "Old");
      assert.equal(story.current, false);
      assert.equal(story.key, action);
    }
  });
  it("keeps masked, structured and unrecognized changes out of sentence values", () => {
    for (const before of ["***", { nested: "private" }, '["internal"]', "x".repeat(140)]) {
      assert.equal(auditStory({ ...item, changes: [{ field: "Price", before, after: 12 }] }).primary, undefined);
    }
    assert.equal(auditStory({ ...item, linkedNames: {}, changes: [] }).title, null);
  });
});
