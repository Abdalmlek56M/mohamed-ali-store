import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isToggleableColumn, parseTablePrefs, toggleHiddenColumn, visibleColumns } from "./table-prefs.ts";

describe("table-prefs", () => {
  const cols = [
    { key: "select", header: "" },
    { key: "code", header: "Code" },
    { key: "name", header: "Name" },
    { key: "cost", header: "Cost" },
    { key: "price", header: "Price" },
    { key: "actions", header: "", pinned: true }
  ];

  it("identifies toggleable data columns and excludes pinned/structural ones", () => {
    assert.deepEqual(
      cols.filter(isToggleableColumn).map((c) => c.key),
      ["code", "name", "cost", "price"]
    );
  });

  it("hides and restores columns while never hiding the last visible data column", () => {
    const keys = ["code", "name", "cost"];
    let hidden = toggleHiddenColumn([], "cost", keys);
    assert.deepEqual(hidden, ["cost"]);
    hidden = toggleHiddenColumn(hidden, "name", keys);
    assert.deepEqual(hidden, ["cost", "name"]);
    // Attempting to hide the last remaining column ("code") is ignored.
    hidden = toggleHiddenColumn(hidden, "code", keys);
    assert.deepEqual(hidden, ["cost", "name"]);
    // Toggling an already-hidden column shows it again.
    hidden = toggleHiddenColumn(hidden, "cost", keys);
    assert.deepEqual(hidden, ["name"]);
  });

  it("filters visible columns while preserving pinned actions and select", () => {
    const shown = visibleColumns(cols, ["cost"]);
    assert.deepEqual(
      shown.map((c) => c.key),
      ["select", "code", "name", "price", "actions"]
    );
  });

  it("parses valid prefs and falls back cleanly on invalid JSON", () => {
    assert.deepEqual(parseTablePrefs(null), { hidden: [], view: "table" });
    assert.deepEqual(parseTablePrefs("{bad"), { hidden: [], view: "table" });
    assert.deepEqual(parseTablePrefs(JSON.stringify({ hidden: ["cost", 123], view: "cards" })), {
      hidden: ["cost"],
      view: "cards"
    });
  });
});
