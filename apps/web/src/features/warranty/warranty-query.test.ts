import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { daysLeftToShow, displayLookupQuery, lookupHref, MAX_QUERY_LENGTH, parseLookupQuery } from "./warranty-query.ts";

describe("parseLookupQuery", () => {
  it("trims, takes the first value and caps the length", () => {
    assert.equal(parseLookupQuery("  MA-0154 "), "MA-0154");
    assert.equal(parseLookupQuery(["a", "b"]), "a");
    assert.equal(parseLookupQuery(undefined), "");
    assert.equal(parseLookupQuery("x".repeat(200)).length, MAX_QUERY_LENGTH);
  });

  it("preserves complete explicit serials for API length validation", () => {
    const serial = "0".repeat(MAX_QUERY_LENGTH);
    assert.equal(parseLookupQuery(`SN:${serial}`), `SN:${serial}`);
    assert.equal(parseLookupQuery(`sn:${serial}1`), `sn:${serial}1`);
  });
});

describe("lookupHref", () => {
  it("encodes the text and drops an empty one", () => {
    assert.equal(lookupHref(" 0128 918 "), "/warranty?q=0128%20918");
    assert.equal(lookupHref("  "), "/warranty");
  });

  it("encodes all-digit serials explicitly and preserves leading zeros", () => {
    assert.equal(lookupHref(" 00128918 "), "/warranty?q=SN%3A00128918");
    assert.equal(lookupHref("SN:00128918"), "/warranty?q=SN%3A00128918");
    assert.equal(lookupHref("MA-0154"), "/warranty?q=MA-0154");
    assert.equal(lookupHref("ABC-0123"), "/warranty?q=ABC-0123");
  });
});

describe("displayLookupQuery", () => {
  it("shows a numeric serial without the URL prefix", () => {
    assert.equal(displayLookupQuery("SN:00128918"), "00128918");
    assert.equal(displayLookupQuery("sn: 0001"), "0001");
    assert.equal(displayLookupQuery("MA-0154"), "MA-0154");
    assert.equal(displayLookupQuery("SN-ABC-0123"), "SN-ABC-0123");
  });
});

describe("daysLeftToShow", () => {
  it("shows days only for an active warranty", () => {
    assert.equal(daysLeftToShow("Active", 28), 28);
    assert.equal(daysLeftToShow("Expired", 0), null);
    assert.equal(daysLeftToShow("Active", null), null);
  });
});
