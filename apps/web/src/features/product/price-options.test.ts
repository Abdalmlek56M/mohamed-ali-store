import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tierText, cardPrice, defaultOption, isBuildOnly, offeredOptions, priceChoices, priceOf, resolvePriceLabels } from "./price-options.ts";

const prices = { inBuild: 80, withBoard: 90, alone: 100 };
const all = offeredOptions(["Alone", "WithBoard", "InBuild"]);

describe("offered options", () => {
  it("keeps the order the API sent and ignores names it does not know", () => {
    assert.deepEqual(offeredOptions(["WithBoard", "InBuild"]), ["WithBoard", "InBuild"]);
    assert.deepEqual(offeredOptions(["InBuild", "Mystery", "Alone"]), ["InBuild", "Alone"]);
  });
  it("offers everything when the answer carries no list", () => {
    assert.deepEqual(offeredOptions(undefined), ["Alone", "WithBoard", "InBuild"]);
    assert.deepEqual(offeredOptions(null), ["Alone", "WithBoard", "InBuild"]);
  });
  it("starts with the first offered option, Alone when everything is offered", () => {
    assert.equal(defaultOption(all), "Alone");
    assert.equal(defaultOption(["WithBoard", "InBuild"]), "WithBoard");
    assert.equal(defaultOption([]), "Alone");
  });
  it("knows a part that is sold inside a build only", () => {
    assert.equal(isBuildOnly(["InBuild"]), true);
    assert.equal(isBuildOnly(["WithBoard", "InBuild"]), false);
    assert.equal(isBuildOnly(all), false);
    assert.equal(isBuildOnly([]), false);
  });
});

describe("price choices", () => {
  it("lists the three options, cheapest context first", () => {
    assert.deepEqual(priceChoices(prices, all).map((choice) => choice.option), ["InBuild", "WithBoard", "Alone"]);
  });
  it("leaves out the options the category switched off", () => {
    assert.deepEqual(priceChoices(prices, ["WithBoard", "InBuild"]).map((choice) => choice.option), ["InBuild", "WithBoard"]);
  });
  it("offers no choice when one option is left or all the offered prices are the same", () => {
    assert.deepEqual(priceChoices(prices, ["InBuild"]), []);
    assert.deepEqual(priceChoices({ inBuild: 100, withBoard: 100, alone: 100 }, all), []);
    assert.deepEqual(priceChoices({ inBuild: 100, withBoard: 90, alone: 100 }, ["InBuild", "Alone"]), []);
  });
  it("reads the price of an option", () => {
    assert.equal(priceOf(prices, "WithBoard"), 90);
  });
});

describe("card price", () => {
  it("is the price of the default offered option", () => {
    assert.equal(cardPrice({ prices, priceOptions: ["Alone", "WithBoard", "InBuild"] }), 100);
    assert.equal(cardPrice({ prices, priceOptions: ["WithBoard", "InBuild"] }), 90);
    assert.equal(cardPrice({ prices, priceOptions: ["InBuild"] }), 80);
  });
  it("is the standalone price when the answer carries no list", () => {
    assert.equal(cardPrice({ prices }), 100);
  });
});

describe("resolvePriceLabels", () => {
  const defaults = { Alone: "Standalone", WithBoard: "With motherboard", InBuild: "Inside a build" };

  it("prefers category label over store global label and falls back to defaults", () => {
    assert.deepEqual(
      resolvePriceLabels(
        "en",
        { withBoardEn: "With PSU" },
        { aloneEn: "Single item", withBoardEn: "Bundle price" },
        defaults
      ),
      { Alone: "Single item", WithBoard: "With PSU", InBuild: "Inside a build" }
    );
  });

  it("selects Arabic labels on ar locale and falls back cleanly", () => {
    assert.deepEqual(
      resolvePriceLabels(
        "ar",
        { withBoardAr: "مع باور سبلاي" },
        { inBuildAr: "مع تجميعة كاملة" },
        { Alone: "القطعة وحدها", WithBoard: "مع لوحة أم", InBuild: "داخل تجميعة" }
      ),
      { Alone: "القطعة وحدها", WithBoard: "مع باور سبلاي", InBuild: "مع تجميعة كاملة" }
    );
  });
});

it("never borrows another language or renders invalid labels from browser storage", () => {
  const labels = { withBoardAr: "  مع اللوحة  ", aloneEn: "Standalone" };
  assert.equal(tierText(labels, "WithBoard", "ar"), "مع اللوحة");
  assert.equal(tierText(labels, "WithBoard", "en"), null);
  assert.equal(tierText(labels, "Unknown", "ar"), null);
  assert.equal(tierText({ aloneEn: 2 as unknown as string }, "Alone", "en"), null);
});
