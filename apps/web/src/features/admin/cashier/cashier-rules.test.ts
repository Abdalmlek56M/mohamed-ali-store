import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPickupWaiting, matchesLookupFilter, matchesOrderQuery, sortCashierOrders, todayPosSummary, type CashierOrderLike } from "./cashier-rules.ts";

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
  it("removes refunded orders from handover while cancellation is pending", () => {
    for (const status of ["New", "Confirmed", "Preparing"]) {
      assert.equal(isPickupWaiting({ ...sample({ status }), paymentStatus: "Refunded" }), false);
    }
  });

  it("matches New, Confirmed, and Preparing pickup orders only", () => {
    assert.equal(isPickupWaiting(sample({ fulfillmentMethod: "Pickup", status: "New" })), true);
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
  it("sums only today's non-cancelled Store/POS sales in Cairo time", () => {
    const orders = [
      sample({ channel: "POS", status: "Completed", total: 3000, createdAtUtc: "2026-11-27T08:00:00Z" }),
      sample({ channel: "Store", status: "Delivered", total: 4500, createdAtUtc: "2026-11-27T10:00:00Z" }),
      sample({ channel: "Store", status: "Delivered", total: 2000, createdAtUtc: "2026-11-26T22:15:00Z" }),
      sample({ channel: "POS", status: "Cancelled", total: 9000, createdAtUtc: "2026-11-27T11:00:00Z" }),
      sample({ channel: "Online", status: "Completed", total: 2000, createdAtUtc: "2026-11-27T11:00:00Z" }),
      sample({ channel: "Store", status: "Completed", total: 1000, createdAtUtc: "2026-11-26T15:00:00Z" })
    ];
    assert.deepEqual(todayPosSummary(orders, "2026-11-27"), { count: 3, total: 9500 });
  });
});

describe("matchesLookupFilter", () => {
  it("keeps the recent sales tab inside the cashier and excludes online orders", () => {
    assert.equal(matchesLookupFilter(sample({ channel: "Store" }), "store"), true);
    assert.equal(matchesLookupFilter(sample({ channel: "POS" }), "store"), true);
    assert.equal(matchesLookupFilter(sample({ channel: "Online" }), "store"), false);
  });

  it("groups orders into active, completed, cancelled, and all", () => {
    const pending = sample({ status: "Pending" });
    const preparing = sample({ status: "Preparing" });
    const delivered = sample({ status: "Delivered" });
    const completed = sample({ status: "Completed" });
    const cancelled = sample({ status: "Cancelled" });

    assert.equal(matchesLookupFilter(pending, "active"), true);
    assert.equal(matchesLookupFilter(preparing, "active"), true);
    assert.equal(matchesLookupFilter(delivered, "active"), false);
    assert.equal(matchesLookupFilter(cancelled, "active"), false);

    assert.equal(matchesLookupFilter(delivered, "completed"), true);
    assert.equal(matchesLookupFilter(completed, "completed"), true);
    assert.equal(matchesLookupFilter(preparing, "completed"), false);

    assert.equal(matchesLookupFilter(cancelled, "cancelled"), true);
    assert.equal(matchesLookupFilter(delivered, "cancelled"), false);

    assert.equal(matchesLookupFilter(cancelled, "all"), true);
    assert.equal(matchesLookupFilter(pending, "all"), true);
  });
});

describe("sortCashierOrders", () => {
  it("sorts newest orders first without mutating the input array", () => {
    const older = sample({ reference: "ORD-1", createdAtUtc: "2026-11-27T08:00:00Z" });
    const newer = sample({ reference: "ORD-2", createdAtUtc: "2026-11-27T12:00:00Z" });
    const input = [older, newer];
    const sorted = sortCashierOrders(input);
    assert.deepEqual(sorted.map((o) => o.reference), ["ORD-2", "ORD-1"]);
    assert.deepEqual(input.map((o) => o.reference), ["ORD-1", "ORD-2"]);
  });
});
