import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  columnKey, computeSheetTotals, defaultVisibleColumnIndices, displayCell, isNumeric, isSummableColumn, parseCsv, printColumnKind, statusBadgeTone
} from "./export-sheet.ts";

it("treats business report money as EGP and leaves counts out of monetary totals", () => {
  const totals = computeSheetTotals(parseCsv("gross sales,item direct expenses,general overhead,store net result,partner recoverable,completed orders,returns\n900,20,120,-50.25,45,3,1"));
  assert.deepEqual(totals.filter(total => total.isMoney).map(total => total.sum), [900, 20, 120, -50.25, 45]);
});

describe("parseCsv", () => {
  it("reads the server's CSV: byte-order mark, quotes, commas and line breaks inside cells", () => {
    const sheet = parseCsv('﻿code,name,note\r\nMA-1,"Ryzen 5, box","said ""hi""\r\nthen left"\r\nMA-2,كارت,\r\n');
    assert.deepEqual(sheet.columns, ["code", "name", "note"]);
    assert.deepEqual(sheet.rows, [["MA-1", "Ryzen 5, box", 'said "hi"\r\nthen left'], ["MA-2", "كارت", ""]]);
  });
  it("drops the spreadsheet formula guard", () => {
    assert.deepEqual(parseCsv("note\r\n'=SUM(A1)\r\n'-5 off\r\n").rows, [["=SUM(A1)"], ["-5 off"]]);
  });
  it("handles an empty file and a last row without a line break", () => {
    assert.deepEqual(parseCsv(""), { columns: [], rows: [] });
    assert.deepEqual(parseCsv("a,b\r\n1,2").rows, [["1", "2"]]);
  });
});

describe("columnKey", () => {
  it("turns server column names into message keys", () => {
    assert.equal(columnKey("price with board"), "priceWithBoard");
    assert.equal(columnKey("trade-in"), "tradeIn");
    assert.equal(columnKey("code"), "code");
  });
});

describe("displayCell", () => {
  const words = { yes: "نعم", no: "لا" };
  it("writes yes/no in words", () => {
    assert.equal(displayCell("yes", "ar", words), "نعم");
    assert.equal(displayCell("no", "ar", words), "لا");
  });
  it("puts business times on the 12-hour clock and dates day first", () => {
    assert.equal(displayCell("2026-11-14 09:30", "ar", words), "14/11/2026، 9:30 ص");
    assert.equal(displayCell("2026-11-14 00:05", "ar", words), "14/11/2026، 12:05 ص");
    assert.equal(displayCell("2026-11-14 12:00", "en", words), "14/11/2026, 12:00 PM");
    assert.equal(displayCell("2026-11-14 21:45", "en", words), "14/11/2026, 9:45 PM");
    assert.equal(displayCell("2026-11-14", "ar", words), "14/11/2026");
  });
  it("leaves other text as it is", () => {
    assert.equal(displayCell("MA-12", "ar", words), "MA-12");
  });
});

describe("isNumeric", () => {
  it("knows numbers and never mistakes leading-zero phone numbers for numbers", () => {
    assert.equal(isNumeric("1500.5"), true);
    assert.equal(isNumeric("0"), true);
    assert.equal(isNumeric("0.5"), true);
    assert.equal(isNumeric("-20"), true);
    assert.equal(isNumeric("01012345678"), false);
    assert.equal(isNumeric("MA-1"), false);
    assert.equal(isNumeric(""), false);
  });
});

describe("computeSheetTotals & statusBadgeTone", () => {
  it("sums money and quantity columns while ignoring IDs and phones", () => {
    const totals = computeSheetTotals({
      columns: ["code", "phone", "total", "quantity"],
      rows: [
        ["ORD-1", "01012345678", "1500.5", "2"],
        ["ORD-2", "01099998888", "499.5", "3"]
      ]
    });
    assert.equal(isSummableColumn("phone"), false);
    assert.equal(isSummableColumn("total"), true);
    assert.deepEqual(totals, [
      { columnIndex: 2, column: "total", sum: 2000, count: 2, isMoney: true },
      { columnIndex: 3, column: "quantity", sum: 5, count: 2, isMoney: false }
    ]);
  });

  it("assigns tones to known workflow statuses", () => {
    assert.equal(statusBadgeTone("Completed"), "success");
    assert.equal(statusBadgeTone("Pending"), "warning");
    assert.equal(statusBadgeTone("Missing"), "danger");
    assert.equal(statusBadgeTone("New"), "info");
    assert.equal(statusBadgeTone("Ryzen 7"), null);
  });
});

describe("print column layout rules", () => {
  it("classifies money, date, status, compact and wide columns accurately", () => {
    assert.equal(printColumnKind("total"), "money");
    assert.equal(printColumnKind("created"), "date");
    assert.equal(printColumnKind("payment status"), "status");
    assert.equal(printColumnKind("phone"), "compact");
    assert.equal(printColumnKind("customer"), "wide");
    assert.equal(printColumnKind("model"), "wide");
  });

  it("keeps all columns when <= 9 and picks spacious key columns for wide 21-column orders exports", () => {
    assert.deepEqual(defaultVisibleColumnIndices("money-movements", ["date", "account", "amount", "source", "reference", "note"]), [0, 1, 2, 3, 4, 5]);
    const ordersCols = [
      "reference", "created", "channel", "status", "payment status", "payment method", "fulfillment", "customer",
      "phone", "email", "governorate", "area", "street", "building", "lead source", "subtotal", "delivery fee",
      "total", "paid", "refunded", "blacklisted"
    ];
    const picked = defaultVisibleColumnIndices("orders", ordersCols);
    assert.equal(picked.length, 9);
    assert.deepEqual(picked.map((i) => ordersCols[i]), [
      "reference", "created", "channel", "status", "payment status", "customer", "phone", "total", "paid"
    ]);
  });
});
