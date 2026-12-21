import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  backupFileName, backupState, backupStatusKey, backupSucceeded, backupTriggerKey, canReset, exportableDatasets, exportFileName, formatBytes, googleState, resetWarnings, toggleResetSection, trashKindKey
} from "./system-rules.ts";

describe("trash kinds", () => {
  it("knows the kinds and leaves others as they are", () => {
    assert.equal(trashKindKey("faq"), "faq");
    assert.equal(trashKindKey("future-kind"), null);
  });
});

describe("reset sections", () => {
  it("changes only the section explicitly selected by the owner", () => {
    assert.deepEqual(toggleResetSection([], "customers"), ["customers"]);
    assert.deepEqual(toggleResetSection([], "stock"), ["stock"]);
    assert.deepEqual(toggleResetSection(["customers", "stock", "orders", "finance"], "orders"), ["customers", "stock", "finance"]);
    assert.deepEqual(toggleResetSection(["orders", "customers"], "customers"), ["orders"]);
    assert.deepEqual(toggleResetSection(["orders"], "content"), ["orders", "content"]);
  });

  it("explains linked records in both directions without expanding the deletion", () => {
    const links = { orderFinance: true, stockFinance: true, customerSupplier: true };
    assert.deepEqual(resetWarnings(["customers"], links), ["ordersDependencyNote", "customerSupplier"]);
    assert.deepEqual(resetWarnings(["finance"], links), ["orderFinance", "stockFinance"]);
    assert.deepEqual(resetWarnings(["orders", "stock"], links), ["orderFinance", "stockFinance"]);
    assert.deepEqual(resetWarnings(["content"], links), []);
    assert.deepEqual(resetWarnings(["orders", "finance", "stock", "customers"], links), []);
  });

  it("needs a section and the exact word", () => {
    assert.equal(canReset(["content"], "تصفير"), true);
    assert.equal(canReset(["content"], " Reset "), true);
    assert.equal(canReset(["content"], "RESET"), true);
    assert.equal(canReset(["content"], "صفر"), false);
    assert.equal(canReset(["content"], "res"), false);
    assert.equal(canReset([], "تصفير"), false);
  });
});

describe("export", () => {
  it("lists only the datasets the person may export", () => {
    assert.deepEqual(exportableDatasets((permission) => ["Sales.ViewOrders", "Customers.View"].includes(permission)), ["orders", "returns", "customers"]);
    assert.deepEqual(exportableDatasets((permission) => permission === "Finance.ViewReports"), ["expenses"]);
    assert.deepEqual(exportableDatasets((permission) => permission === "Inventory.ViewCosts"), []);
    assert.deepEqual(exportableDatasets((permission) => ["Finance.ViewReports", "Inventory.ViewCosts"].includes(permission)), ["expenses", "business-report"]);
    assert.deepEqual(exportableDatasets(() => false), []);
  });

  it("builds the file name, leaving out empty dates", () => {
    assert.equal(exportFileName("orders", "2026-11-01", "2026-11-30", "xlsx"), "mas-orders-2026-11-01-2026-11-30.xlsx");
    assert.equal(exportFileName("audit", "", "", "csv"), "mas-audit.csv");
  });
});

describe("backups", () => {
  it("names the download and formats the size", () => {
    assert.equal(backupFileName("a.zip", "1"), "a.zip");
    assert.equal(backupFileName(null, "1"), "mas-backup-1.zip");
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
    assert.equal(formatBytes(120 * 1024 * 1024), "120 MB");
  });
});

describe("backup runs", () => {
  it("labels known triggers and statuses and offers actions only on a finished backup", () => {
    assert.equal(backupTriggerKey("BeforeReset"), "BeforeReset");
    assert.equal(backupTriggerKey("Later"), null);
    assert.equal(backupStatusKey("Failed"), "Failed");
    assert.equal(backupStatusKey("Running"), null);
    assert.equal(backupSucceeded({ status: "Succeeded" }), true);
    assert.equal(backupSucceeded({ status: "Failed" }), false);
  });
});

describe("connections", () => {
  it("needs the client id on the API and in the web build for Google sign-in", () => {
    assert.equal(googleState(true, true), "connected");
    assert.equal(googleState(true, false), "needsRebuild");
    assert.equal(googleState(false, true), "needsServer");
    assert.equal(googleState(false, false), "off");
  });

  it("asks for a second backup folder before calling backups safe", () => {
    assert.equal(backupState(0), "off");
    assert.equal(backupState(1), "oneCopy");
    assert.equal(backupState(2), "connected");
  });
});
