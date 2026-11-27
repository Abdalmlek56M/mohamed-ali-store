import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOpenOrder, onReceipt, orderBadgeTone, orderStats, pageOf, paymentMark, pieceCount } from "./order-view-rules.ts";

describe("order status", () => {
  it("picks a badge tone per status, Completed reading as Delivered", () => {
    assert.equal(orderBadgeTone("New"), "warning");
    assert.equal(orderBadgeTone("Shipped"), "brand");
    assert.equal(orderBadgeTone("Completed"), "success");
    assert.equal(orderBadgeTone("Cancelled"), "danger");
  });
  it("knows which orders are still open", () => {
    assert.equal(isOpenOrder("Preparing"), true);
    assert.equal(isOpenOrder("Delivered"), false);
    assert.equal(isOpenOrder("Completed"), false);
    assert.equal(isOpenOrder("Cancelled"), false);
  });
  it("counts orders, open ones and delivered ones", () => {
    const stats = orderStats([{ status: "New" }, { status: "Delivered" }, { status: "Completed" }, { status: "Cancelled" }]);
    assert.deepEqual(stats, { total: 4, inProgress: 1, delivered: 2 });
  });
});

describe("pieceCount and pageOf", () => {
  it("adds quantities", () => {
    assert.equal(pieceCount([{ quantity: 2 }, { quantity: 1 }]), 3);
    assert.equal(pieceCount([]), 0);
  });
  it("slices a page and clamps one outside the range", () => {
    const items = [1, 2, 3, 4, 5];
    assert.deepEqual(pageOf(items, 2, 2), { rows: [3, 4], page: 2 });
    assert.deepEqual(pageOf(items, 9, 2), { rows: [5], page: 3 });
    assert.deepEqual(pageOf(items, 0, 2), { rows: [1, 2], page: 1 });
    assert.deepEqual(pageOf([], 1, 2), { rows: [], page: 1 });
  });
});

describe("paymentMark", () => {
  it("maps the order's method to a mark", () => {
    assert.equal(paymentMark("CashOnDelivery"), "cash");
    assert.equal(paymentMark("InstaPay"), "instaPay");
    assert.equal(paymentMark("Wallet"), "wallet");
    assert.equal(paymentMark("Card"), null);
  });
});

describe("onReceipt", () => {
  it("takes a deposit still due off what is paid on receipt", () => {
    assert.equal(onReceipt({ remaining: 13440, upfrontDue: 1380 }), 12060);
    assert.equal(onReceipt({ remaining: 13440, upfrontDue: 0 }), 13440);
    assert.equal(onReceipt({ remaining: 0, upfrontDue: 0 }), 0);
  });
});
