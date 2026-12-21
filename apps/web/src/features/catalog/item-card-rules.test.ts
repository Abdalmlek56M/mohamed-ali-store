import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CategoryNode } from "../../lib/categories.ts";
import { LOW_STOCK_MAX, toItemCard, type CardContext, type CardItem } from "./item-card-rules.ts";

const tree: CategoryNode[] = [
  {
    id: "gpu", parentId: null, name: "Graphics Cards", slug: "graphics-cards", children: [],
    specs: [
      { key: "vram", name: "Memory", options: [], unit: "GB", isFilter: true, type: "Number" },
      { key: "bus", name: "Bus", options: [], unit: null, isFilter: false, type: "Text" },
      { key: "chipset", name: "Chipset", options: [], unit: null, isFilter: false, type: "Text" }
    ]
  }
];
const context: CardContext = { tree, brandNames: { b1: "MSI" }, warrantyEnabled: false };

const item = (patch: Partial<CardItem> = {}): CardItem => ({
  code: "MA-0007", slug: "msi-rtx-4060", modelName: "MSI RTX 4060", condition: "New", categoryId: "gpu",
  prices: { alone: 20000, withBoard: 19000, inBuild: 18000 }, available: 5, thumbnailStorageKey: "p/a-thumb.webp",
  warrantyLabel: "6 months", priceOptions: ["Alone", "WithBoard", "InBuild"], specs: { vram: "8", bus: "128-bit", chipset: "AD107" }, brandId: "b1", ...patch
});

describe("toItemCard", () => {
  it("maps name, brand, condition, photo, spec line and the default option's price", () => {
    const model = toItemCard(item(), context);
    assert.ok(model);
    assert.equal(model.card.name, "MSI RTX 4060");
    assert.equal(model.card.brand, "MSI");
    assert.equal(model.card.condition, "new");
    assert.equal(model.card.price, 20000);
    assert.equal(model.card.comparison?.category, "graphics-cards");
    assert.equal(model.card.comparison?.standalone?.price, 20000);
    assert.equal(model.card.href, "/p/msi-rtx-4060");
    assert.equal(model.card.imageSrc, "/api/v1/catalog/media/p/a-thumb.webp");
    assert.equal(model.card.spec, "8 GB · 128-bit");
    assert.equal(model.card.previousPrice, undefined);
  });

  it("never exposes the item code or a warranty on the card", () => {
    const model = toItemCard(item(), { ...context, warrantyEnabled: true });
    assert.ok(model);
    assert.equal(JSON.stringify(model.card).includes("MA-"), false);
    assert.equal(JSON.stringify(model.card).toLowerCase().includes("warranty"), false);
  });

  it("starts the cart line with the first offered option, and carries the warranty only while it is on", () => {
    const off = toItemCard(item({ priceOptions: ["InBuild", "Alone"] }), context);
    assert.ok(off && off.action.kind === "cart");
    assert.equal(off.card.comparison?.standalone?.price, 20000);
    assert.equal(off.card.comparison?.option, "InBuild");
    assert.deepEqual([off.action.line.priceOption, off.action.line.unitPrice, off.action.line.warrantyLabel], ["InBuild", 18000, null]);
    const on = toItemCard(item(), { ...context, warrantyEnabled: true });
    assert.ok(on && on.action.kind === "cart");
    assert.equal(on.action.line.warrantyLabel, "6 months");
    assert.equal(on.action.line.maxQuantity, 5);
  });

  it("sends a part sold only inside a build to the builder", () => {
    const model = toItemCard(item({ priceOptions: ["InBuild"] }), context);
    assert.deepEqual(model?.action, { kind: "build", href: "/builder?parts=MA-0007" });
  });

  it("offers notify-me when sold out and says so on the card", () => {
    const model = toItemCard(item({ available: 0 }), context);
    assert.equal(model?.card.stock, "out");
    assert.deepEqual(model?.action, { kind: "notify", itemCode: "MA-0007", modelName: "MSI RTX 4060" });
  });

  it("marks low stock with the count, up to the threshold", () => {
    assert.deepEqual([toItemCard(item({ available: LOW_STOCK_MAX }), context)?.card.stock, toItemCard(item({ available: LOW_STOCK_MAX }), context)?.card.stockCount], ["low", LOW_STOCK_MAX]);
    assert.equal(toItemCard(item({ available: LOW_STOCK_MAX + 1 }), context)?.card.stock, "in");
  });

  it("never warns about low stock on a used part (always one piece)", () => {
    assert.equal(toItemCard(item({ available: 1, condition: "Used" }), context)?.card.stock, "in");
  });

  it("copes with no photo, no brand, no category and used items", () => {
    const model = toItemCard(item({ thumbnailStorageKey: null, brandId: null, categoryId: null, condition: "Used" }), context);
    assert.ok(model);
    assert.deepEqual([model.card.imageSrc, model.card.brand, model.card.spec, model.card.condition], [undefined, undefined, undefined, "used"]);
  });

  it("gives no card to an unknown condition", () => {
    assert.equal(toItemCard(item({ condition: "Refurbished" }), context), null);
  });

  it("applies an active lower offerPrice and shows the regular price as previousPrice", () => {
    const model = toItemCard(item({ offerPrice: 17500 }), context);
    assert.ok(model);
    assert.equal(model.card.price, 17500);
    assert.equal(model.card.previousPrice, 20000);
    assert.ok(model.action.kind === "cart");
    assert.equal(model.action.line.unitPrice, 17500);
  });

  it("ignores an offerPrice that is not lower than the regular price", () => {
    const model = toItemCard(item({ offerPrice: 22000 }), context);
    assert.ok(model);
    assert.equal(model.card.price, 20000);
    assert.equal(model.card.previousPrice, undefined);
  });
});
