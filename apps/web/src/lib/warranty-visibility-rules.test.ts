import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterCustomerWarrantyNav, isCustomerWarrantyVisible } from "./warranty-visibility-rules.ts";

describe("customer warranty visibility rules", () => {
  it("defaults to hidden unless warrantyEnabled is strictly true", () => {
    assert.equal(isCustomerWarrantyVisible(false), false);
    assert.equal(isCustomerWarrantyVisible(null), false);
    assert.equal(isCustomerWarrantyVisible(undefined), false);
    assert.equal(isCustomerWarrantyVisible(true), true);
  });

  it("removes warranty items from customer navigation while disabled and restores them when enabled", () => {
    const nav = [
      { key: "orders", href: "/account" },
      { key: "warranties", href: "/account/warranties" },
      { key: "invoices", href: "/account/invoices" }
    ];
    assert.deepEqual(
      filterCustomerWarrantyNav(nav, false).map((item) => item.key),
      ["orders", "invoices"]
    );
    assert.deepEqual(
      filterCustomerWarrantyNav(nav, true).map((item) => item.key),
      ["orders", "warranties", "invoices"]
    );
  });
});
