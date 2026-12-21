import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blacklistEntry, canConfirmCustomerMerge, canOpenCustomerMerge, customerMergeProblem, customerTab, governorateName, monthYear, orderChannelKey, warrantyStateKey } from "./customer-rules.ts";

describe("customer helpers", () => {
  it("falls back to the first tab for an unknown one", () => {
    assert.equal(customerTab("warranties"), "warranties");
    assert.equal(customerTab("weird"), "orders");
    assert.equal(customerTab("coupons"), "coupons");
  });

  it("names the month and year in the visitor's language", () => {
    assert.equal(monthYear("2026-03-14T10:00:00Z", "en"), "March 2026");
    assert.match(monthYear("2026-03-14T10:00:00Z", "ar"), /2026/);
  });

  it("maps a governorate code to its name and leaves a saved name alone", () => {
    const rates = [{ code: "C", name: "القاهرة" }, { code: "ALX", name: "الإسكندرية" }];
    assert.equal(governorateName(rates, "ALX"), "الإسكندرية");
    assert.equal(governorateName(rates, "الإسكندرية"), "الإسكندرية");
    assert.equal(governorateName(rates, null), null);
  });

  it("finds the blacklist entry by phone digits or email", () => {
    const entries = [
      { phoneNumber: null, email: "a@example.com" },
      { phoneNumber: "0100 000 0001", email: null }
    ];
    assert.equal(blacklistEntry(entries, "01000000001", null), entries[1]);
    assert.equal(blacklistEntry(entries, null, "A@EXAMPLE.COM"), entries[0]);
    assert.equal(blacklistEntry(entries, "01000000009", "x@example.com"), null);
  });

  it("maps the order channel and warranty state with a fallback", () => {
    assert.equal(orderChannelKey("Online"), "Online");
    assert.equal(orderChannelKey("Pickup"), "Other");
    assert.equal(warrantyStateKey("Active"), "Active");
    assert.equal(warrantyStateKey("Something"), "Other");
  });
});

describe("customer merge", () => {
  it("requires both permissions and an active account that has not been merged", () => {
    const active = { isActive: true, mergedIntoAccountId: null };
    const hasBoth = () => true;
    assert.equal(canOpenCustomerMerge(active, hasBoth), true);
    assert.equal(canOpenCustomerMerge(active, (permission) => permission === "Customers.View"), false);
    assert.equal(canOpenCustomerMerge(active, (permission) => permission === "Customers.Manage"), false);
    assert.equal(canOpenCustomerMerge({ ...active, isActive: false }, hasBoth), false);
    assert.equal(canOpenCustomerMerge({ ...active, mergedIntoAccountId: "other" }, hasBoth), false);
  });

  it("requires a different source and explicit acknowledgement", () => {
    assert.equal(canConfirmCustomerMerge("keep", "duplicate", true), true);
    assert.equal(canConfirmCustomerMerge("keep", "duplicate", false), false);
    assert.equal(canConfirmCustomerMerge("keep", "keep", true), false);
    assert.equal(canConfirmCustomerMerge("keep", undefined, true), false);
  });

  it("maps both server refusals without treating other failures as business decisions", () => {
    assert.equal(customerMergeProblem("CUSTOMER_MERGE_SUPPLIER_SOURCE"), "supplierSource");
    assert.equal(customerMergeProblem("CUSTOMER_MERGE_ACTIVE_RESTRICTION"), "activeRestriction");
    assert.equal(customerMergeProblem("OTHER_CONFLICT"), "failed");
    assert.equal(customerMergeProblem(undefined), "failed");
  });
});
