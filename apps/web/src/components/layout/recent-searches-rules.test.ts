import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchBuilds, matchCategories, parseRecentSearches, pushRecentSearch } from "./recent-searches-rules.ts";

describe("recent-searches-rules", () => {
  it("parses valid stored arrays and ignores corrupt JSON", () => {
    assert.deepEqual(parseRecentSearches('["RTX 4060","Ryzen 5"]'), ["RTX 4060", "Ryzen 5"]);
    assert.deepEqual(parseRecentSearches("not-json"), []);
    assert.deepEqual(parseRecentSearches(null), []);
  });

  it("prepends, deduplicates case-insensitively, and caps at 5 entries", () => {
    const list = ["A1", "B2", "C3", "D4", "E5"];
    assert.deepEqual(pushRecentSearch(list, "c3"), ["c3", "A1", "B2", "D4", "E5"]);
    assert.deepEqual(pushRecentSearch(list, "F6"), ["F6", "A1", "B2", "C3", "D4"]);
    assert.deepEqual(pushRecentSearch(list, "x"), list);
  });

  it("matches categories in both Arabic and English", () => {
    const tree = [
      {
        id: "1",
        name: "كروت الشاشة",
        nameEn: "Graphics Cards",
        slug: "gpus",
        image: null,
        icon: "gpu",
        children: [{ id: "2", name: "كروت مستعملة", nameEn: "Used GPUs", slug: "used-gpus", image: null, icon: null, children: [] }]
      }
    ];
    assert.equal(matchCategories(tree, "كرت").length, 0);
    assert.equal(matchCategories(tree, "كروت").length, 2);
    assert.equal(matchCategories(tree, "graphics")[0]?.slug, "gpus");
  });

  it("matches builds by title, code, or usage description", () => {
    const builds = [
      { code: "BLD-01", titleAr: "تجميعة ألعاب اقتصادية", titleEn: "Budget Gaming Rig", suitableForAr: "فورتنايت", suitableForEn: "Valorant", salePrice: 18500, copies: 2 },
      { code: "BLD-02", titleAr: "جهاز مونتاج", titleEn: "Creator Workstation", suitableForAr: null, suitableForEn: null, salePrice: 34000, copies: 1 }
    ];
    assert.equal(matchBuilds(builds, "ألعاب")[0]?.code, "BLD-01");
    assert.equal(matchBuilds(builds, "creator")[0]?.code, "BLD-02");
  });
});
