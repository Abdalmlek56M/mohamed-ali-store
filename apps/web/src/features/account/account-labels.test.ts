import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  batteryProgressTone, filterBuildSharingNav, invoiceKindKey, invoiceTokenFor, isActiveNav, paymentMethodKey, requestBadgeTone, requestItemName, requestStatusKey, requestTypeKey, warrantyBadgeTone, warrantyStatusKey
} from "./account-labels.ts";

describe("label keys", () => {
  it("maps known request types and statuses, with safe fallbacks", () => {
    assert.equal(requestTypeKey("TradeIn"), "TradeIn");
    assert.equal(requestTypeKey("Whatever"), "Other");
    assert.equal(requestStatusKey("Offered"), "Offered");
    assert.equal(requestStatusKey("???"), "New");
  });
  it("maps warranty status, invoice kind and payment method", () => {
    assert.equal(warrantyStatusKey("Void"), "Void");
    assert.equal(warrantyStatusKey("Weird"), null);
    assert.equal(invoiceKindKey("Parts"), "Parts");
    assert.equal(invoiceKindKey("x"), null);
    for (const method of ["Cash", "CashOnDelivery", "InstaPay", "Wallet", "BankTransfer", "Split"]) {
      assert.equal(paymentMethodKey(method), method);
    }
    assert.equal(paymentMethodKey("Card"), null);
  });
});

describe("invoiceTokenFor", () => {
  const invoices = [
    { number: "INV-1", orderReference: "MAS-1", accessToken: "t1" },
    { number: "INV-2", orderReference: "MAS-1", accessToken: "t2" }
  ];
  it("prefers the invoice number, then the order", () => {
    assert.equal(invoiceTokenFor({ invoiceNumber: "INV-2", orderReference: "MAS-1" }, invoices), "t2");
    assert.equal(invoiceTokenFor({ invoiceNumber: null, orderReference: "MAS-1" }, invoices), "t1");
    assert.equal(invoiceTokenFor({ invoiceNumber: null, orderReference: "MAS-9" }, invoices), null);
  });
});

describe("isActiveNav", () => {
  it("highlights the overview for order pages only", () => {
    assert.equal(isActiveNav("/account", "/account/orders/abc"), true);
    assert.equal(isActiveNav("/account", "/account/profile"), false);
    assert.equal(isActiveNav("/account/profile", "/account/profile"), true);
    assert.equal(isActiveNav("/account/builds", "/account/addresses"), false);
  });
});

describe("filterBuildSharingNav", () => {
  const nav = [{ key: "orders" }, { key: "builds" }, { key: "profile" }];
  it("drops My Builds while build sharing is off and keeps everything while it is on", () => {
    assert.deepEqual(filterBuildSharingNav(nav, false).map((item) => item.key), ["orders", "profile"]);
    assert.deepEqual(filterBuildSharingNav(nav, true).map((item) => item.key), ["orders", "builds", "profile"]);
  });
});

describe("badge tones", () => {
  it("colours request states and falls back for an unknown one", () => {
    assert.equal(requestBadgeTone("Offered"), "warning");
    assert.equal(requestBadgeTone("Accepted"), "success");
    assert.equal(requestBadgeTone("Rejected"), "danger");
    assert.equal(requestBadgeTone("???"), "brand");
  });
  it("colours warranty states and the warranty bar", () => {
    assert.equal(warrantyBadgeTone("Active"), "success");
    assert.equal(warrantyBadgeTone("Void"), "danger");
    assert.equal(warrantyBadgeTone("Weird"), "neutral");
    assert.equal(batteryProgressTone("good"), "success");
    assert.equal(batteryProgressTone("warn"), "warning");
    assert.equal(batteryProgressTone("empty"), "danger");
  });
});

describe("requestItemName", () => {
  it("shows a model name and never an item code", () => {
    assert.equal(requestItemName("Redragon K552"), "Redragon K552");
    assert.equal(requestItemName("MA-0123"), null);
    assert.equal(requestItemName(null), null);
  });
});
