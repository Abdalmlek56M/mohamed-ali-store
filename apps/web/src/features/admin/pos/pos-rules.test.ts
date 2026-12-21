import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  priceContext, confirmedAmounts, usablePreview,
  moneyValid,
  groupedPrices,
  saleUnitCount,
  addToCart,
  customerSearchReady,
  buildLine,
  EMPTY_POS_FORM,
  fillRemaining,
  itemLine,
  offeredOptions,
  paidTotal,
  paymentState,
  posPhone,
  soleMatch,
  toBuildPick,
  toItemPick,
  toSaleRequest,
  validateSale,
  withCustomer,
  type BuildLine,
  type BuildPick,
  type ItemPick,
  type PosForm
} from "./pos-rules.ts";

const item: ItemPick = {
  stockItemId: "s1", code: "MA-0153", name: "Ryzen 5 5600", condition: "Used", warrantyLabel: null,
  prices: { alone: 4000, withBoard: 3800, inBuild: 3600 }, available: 2, priceOptions: ["Alone", "WithBoard", "InBuild"]
};
const build: BuildPick = {
  assemblyId: "a1", code: "BLD-07", name: "Gaming build", salePrice: 30000, splittable: true,
  parts: [
    { unitId: "u1", name: "CPU", code: "MA-0153", condition: "Used", warrantyLabel: null, partPrice: 4000 },
    { unitId: "u2", name: "Board", code: "MA-0146", condition: "Used", warrantyLabel: null, partPrice: 3000 }
  ]
};
const form: PosForm = { ...EMPTY_POS_FORM, name: "Ahmed", phone: "+20 101 234 5772" };

describe("mobile sale summary", () => {
  it("counts quantities and whole assemblies independently of line count", () => {
    const line = itemLine(item);
    assert.equal(saleUnitCount([]), 0);
    assert.equal(saleUnitCount([...addToCart([line], line), buildLine(build)]), 3);
  });
});

describe("search results", () => {
  it("groups identical POS prices without losing sale conditions", () => {
    assert.equal(groupedPrices(item).length, 3);
    assert.deepEqual(groupedPrices({ ...item, prices: { alone: 40, withBoard: 40, inBuild: 40 } }), [[40, item.priceOptions]]);
    assert.deepEqual(groupedPrices({ ...item, priceOptions: ["InBuild"] }), [[3600, ["InBuild"]]]);
  });
  it("keeps the stock item id from the inventory and sends public items by code", () => {
    const fromStore = toItemPick({
      code: "MA-1", slug: "gpu", modelName: "GPU", condition: "New", categoryId: null, warrantyLabel: "سنة",
      prices: { alone: 1, withBoard: 1, inBuild: 1 }, available: 3, thumbnailStorageKey: null, secondThumbnailStorageKey: null, listedAtUtc: "", specs: {}, priceOptions: ["Alone", "WithBoard", "InBuild"]
    });
    assert.equal(fromStore.stockItemId, null);
    assert.equal(fromStore.available, 3);
  });

  it("offers only the prices the category offers and starts the line at the first one", () => {
    const card = {
      code: "MA-1", slug: "gpu", modelName: "GPU", condition: "New", categoryId: null, warrantyLabel: null,
      prices: { alone: 1000, withBoard: 900, inBuild: 800 }, available: 3, thumbnailStorageKey: null, secondThumbnailStorageKey: null, listedAtUtc: "", specs: {},
      priceOptions: ["WithBoard", "InBuild"]
    };
    const pick = toItemPick(card);
    assert.deepEqual(pick.priceOptions, ["WithBoard", "InBuild"]);
    const line = itemLine(pick);
    assert.deepEqual([line.priceOption, line.salePrice], ["WithBoard", ""]);
    assert.deepEqual(offeredOptions(["InBuild", "Alone"]), ["Alone", "InBuild"]);
    assert.deepEqual(offeredOptions([]), ["Alone", "WithBoard", "InBuild"]);
    assert.deepEqual(toItemPick({ ...card, priceOptions: [] }).priceOptions, ["Alone", "WithBoard", "InBuild"]);
  });

  it("sells a public build whole only (its parts are not known)", () => {
    const pick = toBuildPick({
      id: "a1", code: "BLD-07", titleAr: "تجميعة", titleEn: null, salePrice: 30000, usage: null, sellMode: "FullOrSplit",
      copies: 1, warrantyLabel: null, suitableForAr: null, suitableForEn: null, photos: [], units: [], stockMode: "Reserved"
    });
    assert.equal(pick.splittable, false);
    assert.equal(pick.parts, null);
  });
});

describe("cart", () => {
  it("adds one more piece of the same item up to what is available", () => {
    let cart = addToCart([], itemLine(item));
    cart = addToCart(cart, itemLine(item));
    cart = addToCart(cart, itemLine(item));
    assert.equal(cart.length, 1);
    assert.equal(cart[0]!.kind === "item" && cart[0]!.quantity, 2);
  });
});

describe("sale request", () => {
  it("leaves untouched prices to the server, but keeps a manual price even if identical to list", () => {
    const lines = [itemLine(item), buildLine(build)];
    for (const preview of [true, false]) {
      assert.deepEqual(toSaleRequest(lines, form, preview).items?.map(line => line.salePrice), [null, null]);
      const manual = { ...itemLine(item), salePrice: "4000" };
      assert.equal(toSaleRequest([manual], form, preview).items?.[0]?.salePrice, 4000);
      assert.equal(toSaleRequest([{ ...manual, salePrice: "" }], form, preview).items?.[0]?.salePrice, null);
    }
    assert.ok(!validateSale(lines, form, null).includes("salePrice"));
    const split: BuildLine = { ...buildLine(build), mode: "split", parts: { u1: { selected: true, salePrice: "" } } };
    assert.ok(validateSale([split], form, null).includes("salePrice"));
  });

  it("sends the item's id, price option and typed sale price; the phone in its local form", () => {
    const line = { ...itemLine(item), priceOption: "WithBoard" as const, salePrice: "3700" };
    const request = toSaleRequest([line], form, true);
    assert.deepEqual(request.items, [{
      stockItemId: "s1", assemblyId: null, code: null, quantity: 1, priceOption: "WithBoard", salePrice: 3700, parts: null
    }]);
    assert.equal(request.customer?.phone, "01012345772");
    assert.equal(request.address, null);
    assert.equal(request.deliveryFee, null);
    assert.equal(request.confirm, true);
  });

  it("sends a split build's chosen parts with their own prices", () => {
    const line: BuildLine = { ...buildLine(build), mode: "split", parts: { u1: { selected: true, salePrice: "3900" }, u2: { selected: false, salePrice: "3000" } } };
    const request = toSaleRequest([line], form, false);
    assert.deepEqual(request.items?.[0]?.parts, [{ unitId: "u1", salePrice: 3900 }]);
    assert.equal(request.items?.[0]?.salePrice, null);
    assert.equal(request.confirm, false);
  });

  it("sends the coupon code upper-cased, or null when empty", () => {
    assert.equal(toSaleRequest([itemLine(item)], form, true).couponCode, null);
    assert.equal(toSaleRequest([itemLine(item)], { ...form, couponCode: " ahmed10 " }, true).couponCode, "AHMED10");
  });

  it("sends only filled payments and an empty delivery fee as the settings' fee", () => {
    const request = toSaleRequest([itemLine(item)], {
      ...form, fulfillment: "Delivery", governorate: "C", area: "Nasr City", street: "Abbas",
      payments: [{ key: "a", method: "Cash", amount: "1000" }, { key: "b", method: "InstaPay", amount: "" }]
    }, true);
    assert.deepEqual(request.payments, [{ method: "Cash", amount: 1000, moneyAccountId: null }]);
    assert.equal(request.deliveryFee, null);
    assert.equal(request.address?.governorate, "C");
  });
});

describe("checks", () => {
  it("needs lines, a name, a valid phone and the delivery address", () => {
    assert.deepEqual(validateSale([], { ...EMPTY_POS_FORM, fulfillment: "Delivery" }, null),
      ["lines", "name", "phone", "governorate", "area", "street"]);
  });

  it("refuses a bad sale price, a split build with no part and payments above the total", () => {
    const bad = { ...itemLine(item), salePrice: "12.345" };
    const split: BuildLine = { ...buildLine(build), mode: "split" };
    assert.deepEqual(validateSale([bad, split], form, null), ["salePrice", "parts"]);
    assert.deepEqual(validateSale([itemLine(item)], { ...form, payments: [{ key: "a", method: "Cash", amount: "5000" }] }, 4000), ["overpaid"]);
    assert.deepEqual(validateSale([itemLine(item)], { ...form, payments: [{ key: "a", method: "Cash", amount: "0" }] }, 4000), ["payments"]);
  });

  it("reads +20 and 0020 as a local mobile", () => {
    assert.equal(posPhone("00201012345772"), "01012345772");
    assert.equal(posPhone("4915112345678"), "4915112345678");
  });
});

describe("payments", () => {
  it("keeps the cash already received and fills the empty transfer row to the piastre", () => {
    const rows = fillRemaining([{ key: "a", method: "Cash", amount: "100.20" }, { key: "b", method: "InstaPay", amount: "" }], 199.99);
    assert.deepEqual(rows.map(row => [row.method, row.amount]), [["Cash", "100.20"], ["InstaPay", "99.79"]]);
    assert.equal(paidTotal(rows), 199.99);
  });
  it("fills the first row with what the other rows leave", () => {
    const rows = fillRemaining([{ key: "a", method: "Cash", amount: "" }, { key: "b", method: "InstaPay", amount: "1500.5" }], 4000);
    assert.equal(rows[0]!.amount, "2499.5");
    assert.equal(paidTotal(rows), 4000);
  });
});

describe("POS customer", () => {
  it("searches from 4 phone digits or 2 letters of a name", () => {
    assert.equal(customerSearchReady("010"), false);
    assert.equal(customerSearchReady(" 0100 "), true);
    assert.equal(customerSearchReady("+20 1"), false);
    assert.equal(customerSearchReady("م"), false);
    assert.equal(customerSearchReady("مني"), true);
  });

  it("takes the picked customer's phone and fills only the empty fields", () => {
    const form: PosForm = { ...EMPTY_POS_FORM, name: "Mona A.", phone: "0100", governorate: "" };
    const next = withCustomer(form, {
      name: "Mona Adel", phone: "01007771234", phoneHasWhatsApp: false, email: "mona@example.com", orderCount: 2, isBlacklisted: false,
      address: { governorate: "CAIRO", area: "Nasr City", street: "Abbas", building: null, landmark: null }
    });
    assert.deepEqual(
      [next.name, next.phone, next.phoneHasWhatsApp, next.email, next.governorate, next.area, next.building],
      ["Mona A.", "01007771234", false, "mona@example.com", "CAIRO", "Nasr City", ""]
    );
  });
});

describe("POS payment state", () => {
  it("compares what was paid with the total", () => {
    assert.deepEqual(paymentState(null, 100), { kind: "unpriced" });
    assert.deepEqual(paymentState(1000, 400.5), { kind: "due", amount: 599.5 });
    assert.deepEqual(paymentState(1000, 1000), { kind: "settled" });
    assert.deepEqual(paymentState(1000, 1200), { kind: "over", amount: 200 });
  });
});

describe("soleMatch", () => {
  const pick = (code: string): ItemPick => ({ ...item, code });
  it("takes the item whose code is exactly what was typed, even among several", () => {
    assert.equal(soleMatch([pick("MA-10"), pick("MA-1")], " ma-1 ")?.code, "MA-1");
  });
  it("takes the only item found", () => {
    assert.equal(soleMatch([pick("MA-7")], "gpu")?.code, "MA-7");
  });
  it("adds nothing when several items could be meant or none was found", () => {
    assert.equal(soleMatch([pick("MA-1"), pick("MA-2")], "ma"), null);
    assert.equal(soleMatch([], "ma"), null);
  });
});

describe("till amounts", () => {
  it("accepts every two-decimal amount in the first 100 pounds and rejects invalid prices", () => {
    for (let i = 0; i <= 10000; i++) assert.ok(moneyValid((i / 100).toFixed(2)));
    for (const value of ["", ".", "-0.1", "1.001", "1e2", "0x10", "Infinity", "10000000000000000"]) {
      assert.equal(moneyValid(value), false, value);
    }
  });
  it("keeps split payments and the quote accurate to the piastre", () => {
    const payments: PosForm["payments"] = [{ key: "a", method: "Cash", amount: "19.90" }, { key: "b", method: "InstaPay", amount: ".29" }];
    assert.equal(paidTotal(payments), 20.19);
    assert.equal(fillRemaining(payments, 20.19)[0]?.amount, "19.9");
    const request = toSaleRequest([{ ...itemLine(item), salePrice: "20.19" }], { ...form, payments }, true);
    assert.equal(request.items?.[0]?.salePrice, 20.19);
    assert.deepEqual(request.payments?.map(row => row.amount), [19.9, 0.29]);
  });
});

describe("POS pricing response", () => {
  const valid = { total: 25, linesTotal: 25, subtotal: 25, deliveryFee: 0, discount: 0, profit: null, costTotal: null,
    warnings: [], lines: [{ quantity: 1, salePrice: 25 }] };
  it("accepts hidden costs and valid warnings", () => {
    assert.equal(usablePreview(valid), true);
    assert.equal(usablePreview({ ...valid, profit: -5, costTotal: 30, warnings: ["review"] }), true);
  });
  it("rejects missing totals or warnings and incomplete lines", () => {
    for (const partial of [null, { total: 25, lines: [] }, { ...valid, warnings: undefined }, { ...valid, lines: [null] },
      { ...valid, total: NaN }, { ...valid, lines: [] }, { ...valid, lines: [{ quantity: 1 }] }]) {
      assert.equal(usablePreview(partial), false);
    }
  });
});

it("compares corrected customer details against the same quote but resets for another basket", () => {
  const request = toSaleRequest([itemLine(item)], form, true);
  assert.equal(priceContext(request), priceContext(toSaleRequest([itemLine(item)], { ...form, phone: "01012345678" }, false)));
  assert.notEqual(priceContext(request), priceContext({ ...request, couponCode: "SAVE" }));
  assert.notEqual(priceContext(request), priceContext(toSaleRequest([buildLine(build)], form, true)));
  assert.deepEqual(confirmedAmounts({ subtotal: 35, coupon: null, evaluatedPhone: "01012345678" }), {
    previousPhone: "01012345678", expectedSubtotal: 35, expectedCouponDiscount: 0
  });
});
