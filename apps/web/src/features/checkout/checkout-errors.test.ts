import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { badRequestOutcome, humanizeCheckoutDetail } from "./checkout-errors.ts";

describe("badRequestOutcome", () => {
  it("maps a coupon failure to its problem, never to the raw text", () => {
    assert.deepEqual(badRequestOutcome({ couponCode: ["Expired"] }), { status: "coupon", problem: "Expired" });
  });
  it("lists other field messages", () => {
    assert.deepEqual(badRequestOutcome({ items: ["Sold out"], phone: ["Bad"] }), { status: "invalid", messages: ["Sold out", "Bad"] });
  });
  it("surfaces ProblemDetails detail when field errors are empty", () => {
    assert.deepEqual(badRequestOutcome({}, "A part is listed twice."), { status: "invalid", messages: ["A part is listed twice."] });
  });
  it("fails when there is nothing to show", () => {
    assert.deepEqual(badRequestOutcome({}), { status: "failed" });
  });
  it("translates known backend checkout reasons into clear Arabic", () => {
    assert.match(humanizeCheckoutDetail("A part is listed twice.", "ar"), /قطعة مكررة/);
    assert.match(humanizeCheckoutDetail("The in-build price requires a processor and a motherboard.", "ar"), /سعر التجميعة الكاملة/);
  });
});
