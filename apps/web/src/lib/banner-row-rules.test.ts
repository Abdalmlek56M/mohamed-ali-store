import { it } from "node:test";
import assert from "node:assert/strict";
import { planBannerRows, normalizeBannerRows, changeRowLayout, placeBanner, type BannerRow } from "./banner-row-rules.ts";

const ads = ["b","a","c","d","e"].map(id => ({ id }));
const rows: BannerRow[] = [
  { layout: "wideFirst", bannerIds: ["a", "b"], reverseMobile: true },
  { layout: "thirds", bannerIds: ["d", "e", "gone"], reverseMobile: false }
];

it("keeps old layouts and unassigned ads in original order", () => {
  assert.deepEqual(planBannerRows(normalizeBannerRows(null), ads), { groups: [], remaining: ads });
  assert.deepEqual(planBannerRows(rows, ads).remaining, [{ id: "c" }]);
});
it("expands survivors, drops empty rows and never moves an unrelated campaign", () => {
  const plan = planBannerRows(rows, ads.slice(1));
  assert.deepEqual(plan.groups.map(g => g.layout), ["full", "equal"]);
  assert.deepEqual(plan.groups[0]?.items, [{ id: "a" }]);
  assert.equal(planBannerRows(rows, ads.slice(2)).groups.length, 1);
  assert.equal(planBannerRows(rows, []).groups.length, 0);
});
it("uses explicit desktop order and per-row mobile settings without mutating the draft", () => {
  const first = planBannerRows(rows, ads).groups[0]!;
  assert.deepEqual(first.items.map(b => b.id), ["a","b"]);
  assert.equal(first.reverseMobile, true);
  assert.deepEqual(changeRowLayout(rows[0]!, "full").bannerIds, ["a"]);
  assert.equal(rows[0]!.bannerIds.length, 2);
});
it("does not repeat a placement even with a stale duplicate reference", () => {
  assert.equal(planBannerRows([...rows, ...rows], ads).groups.length, 2);
});
it("swaps assigned slots within and across rows and never steals a banner into an empty slot", () => {
  assert.deepEqual(placeBanner(rows, 0, 0, "b")[0]!.bannerIds, ["b","a"]);
  const moved = placeBanner(rows, 1, 0, "a");
  assert.deepEqual(moved.map(row => row.bannerIds), [["d","b"],["a","e","gone"]]);
  const detached = placeBanner(rows, 0, 1, "");
  assert.deepEqual(placeBanner(detached, 0, 1, "d"), detached);
  assert.deepEqual(placeBanner(detached, 0, 1, "c")[0]!.bannerIds, ["a","c"]);
  assert.deepEqual(rows[0]!.bannerIds, ["a","b"]);
});
