import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ADMIN_NAV, areaFor, firstAreaHref, isCashierOnly, isStaff, visibleNav } from "./admin-nav.ts";
import { PARTNERS_ENABLED } from "./partner-feature.ts";

describe("visibleNav", () => {
  it("shows only the areas the permissions open and drops empty groups", () => {
    const nav = visibleNav(["Sales.ViewOrders", "Requests.View"]);
    assert.deepEqual(nav.map((group) => group.key), ["sales", "customers"]);
    assert.deepEqual(nav.flatMap((group) => group.areas.map((area) => area.key)), ["orders", "returns", "requests", "warranties"]);
  });
  it("keeps every destination unique and its route stable after grouping", () => {
    const areas = ADMIN_NAV.flatMap((group) => group.areas);
    assert.equal(new Set(areas.map((area) => area.key)).size, areas.length);
    assert.equal(new Set(areas.map((area) => area.href)).size, areas.length);
    for (const area of areas) assert.equal(areaFor(area.href)?.key, area.key);
    assert.equal(firstAreaHref(["Customers.View", "Sales.CreatePOS"]), "/admin/pos");
    assert.equal(firstAreaHref(["Purchasing.View", "Catalog.View"]), "/admin/purchases");
    assert.deepEqual(visibleNav(["Purchasing.View"]).map((group) => group.key), ["purchasing", "money"]);
  });
  it("hides partners from the sidebar while PARTNERS_ENABLED is false", () => {
    const keys = visibleNav(["Finance.ViewReports"]).flatMap((group) => group.areas.map((area) => area.key));
    assert.equal(keys.includes("partners"), PARTNERS_ENABLED);
  });
  it("opens an area with any one of its permissions", () => {
    const keys = visibleNav(["System.ManageBackups"]).flatMap((group) => group.areas.map((area) => area.key));
    assert.deepEqual(keys, ["system"]);
  });
});

describe("isStaff", () => {
  it("is false for a customer (no permissions) and unknown permissions", () => {
    assert.equal(isStaff([]), false);
    assert.equal(isStaff(["Something.Else"]), false);
  });
  it("is true with any admin permission", () => {
    assert.equal(isStaff(["Catalog.View"]), true);
  });
});

describe("areaFor", () => {
  it("matches the dashboard only on /admin itself", () => {
    assert.equal(areaFor("/admin")?.key, "dashboard");
    assert.equal(areaFor("/admin/orders")?.key, "orders");
  });
  it("finds the brands page next to the categories, opened by the catalog permission", () => {
    assert.equal(areaFor("/admin/brands")?.key, "brands");
    assert.deepEqual(visibleNav(["Catalog.View"]).flatMap((group) => group.areas.map((area) => area.key)), ["categories", "brands"]);
  });
  it("finds the stock import page, which only the receive-goods permission opens", () => {
    assert.equal(areaFor("/admin/stock/import")?.key, "stockImport");
    assert.equal(areaFor("/admin/stocktake")?.key, "stocktake");
    assert.equal(areaFor("/admin/stocktake/abc")?.key, "stocktake");
    assert.equal(areaFor("/admin/suppliers")?.key, "suppliers");
    assert.equal(areaFor("/admin/suppliers/123")?.key, "suppliers");
    assert.deepEqual(visibleNav(["Purchasing.ReceiveGoods"]).flatMap((group) => group.areas.map((area) => area.key)), ["stockImport"]);
    assert.deepEqual(visibleNav(["Purchasing.View"]).flatMap((group) => group.areas.map((area) => area.key)), ["purchases", "suppliers", "commissions"]);
  });
  it("finds the customizer, policies and banners pages in the content group, opened by the store-settings permission", () => {
    assert.equal(areaFor("/admin/customizer")?.key, "customizer");
    assert.equal(areaFor("/admin/banners")?.key, "banners");
    assert.equal(areaFor("/admin/policies")?.key, "policies");
    assert.equal(areaFor("/admin/payroll")?.key, "payroll");
    assert.deepEqual(visibleNav(["System.StoreSettings"]).find((group) => group.key === "content")?.areas.map((area) => area.key), ["customizer", "banners", "articles", "faq", "policies"]);
  });
  it("puts detail pages under their list", () => {
    assert.equal(areaFor("/admin/orders/123")?.key, "orders");
  });
  it("does not match a longer name or an unknown path", () => {
    assert.equal(areaFor("/admin/ordersx"), null);
    assert.equal(areaFor("/admin/nope"), null);
  });
});

describe("firstAreaHref", () => {
  it("is the first visible area, or null", () => {
    assert.equal(firstAreaHref(["Inventory.View", "Sales.ViewOrders"]), "/admin/orders");
    assert.equal(firstAreaHref([]), null);
  });
});

describe("isCashierOnly", () => {
  it("is true for the built-in كاشير role with Sales.CreatePOS", () => {
    assert.equal(isCashierOnly(["كاشير"], ["Sales.CreatePOS", "Sales.ViewOrders"]), true);
    assert.equal(isCashierOnly(["Cashier"], ["Sales.CreatePOS"]), true);
  });
  it("is false for owners/managers or users without POS permission", () => {
    assert.equal(isCashierOnly(["Owner", "كاشير"], ["Sales.CreatePOS"]), false);
    assert.equal(isCashierOnly(["كاشير"], ["Sales.ViewOrders"]), false);
    assert.equal(isCashierOnly(["Owner"], ["Sales.CreatePOS"]), false);
  });
});
