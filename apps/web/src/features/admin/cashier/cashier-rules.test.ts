import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPickupWaiting, matchesOrderQuery, todayPosSummary, type CashierOrderLike } from "./cashier-rules.ts";

function sample(extra: Partial<CashierOrderLike> = {}): CashierOrderLike {
  return {
    reference: "ORD-1001",
    channel: "Online",
    customerName: "Ahmed Ali",
    phoneNumber: "01012345678",
    fulfillmentMethod: "Pickup",
    status: "Preparing",
    total: 5000,
    createdAtUtc: "2026-11-27T09:00:00Z",
    ...extra
  };
}

describe("isPickupWaiting", () => {
  it("matches Confirmed and Preparing pickup orders only", () => {
    assert.equal(isPickupWaiting(sample({ fulfillmentMethod: "Pickup", status: "Confirmed" })), true);
    assert.equal(isPickupWaiting(sample({ fulfillmentMethod: "Pickup", status: "Preparing" })), true);
    assert.equal(isPickupWaiting(sample({ fulfillmentMethod: "Pickup", status: "Delivered" })), false);
    assert.equal(isPickupWaiting(sample({ fulfillmentMethod: "Delivery", status: "Preparing" })), false);
  });
});

describe("matchesOrderQuery", () => {
  it("matches reference, customer name, or phone case-insensitively", () => {
    const order = sample();
    assert.equal(matchesOrderQuery(order, ""), true);
    assert.equal(matchesOrderQuery(order, "ord-1001"), true);
    assert.equal(matchesOrderQuery(order, "ahmed"), true);
    assert.equal(matchesOrderQuery(order, "12345"), true);
    assert.equal(matchesOrderQuery(order, "zzzz"), false);
  });
});

describe("todayPosSummary", () => {
  it("sums only today's non-cancelled POS sales", () => {
    const orders = [
      sample({ channel: "POS", status: "Completed", total: 3000, createdAtUtc: "2026-11-27T08:00:00Z" }),
      sample({ channel: "POS", status: "Delivered", total: 4500, createdAtUtc: "2026-11-27T10:00:00Z" }),
      sample({ channel: "POS", status: "Cancelled", total: 9000, createdAtUtc: "2026-11-27T11:00:00Z" }),
      sample({ channel: "Online", status: "Completed", total: 2000, createdAtUtc: "2026-11-27T11:00:00Z" }),
      sample({ channel: "POS", status: "Completed", total: 1000, createdAtUtc: "2026-11-26T15:00:00Z" })
    ];
    assert.deepEqual(todayPosSummary(orders, "2026-11-27"), { count: 2, total: 7500 });
  });
});
