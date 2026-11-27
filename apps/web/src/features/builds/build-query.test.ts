import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { activeBuildFilters, buildsHref, EMPTY_BUILDS_STATE, isBudget, parseBuildsParams, toApiQuery } from "./build-query.ts";

describe("parseBuildsParams", () => {
  it("reads filters, sort and page and ignores unknown values", () => {
    assert.deepEqual(parseBuildsParams({ usage: "Gaming", budget: "mid", condition: "Used", sort: "price_asc", page: "3" }), {
      usage: "Gaming", budget: "mid", condition: "Used", sort: "price_asc", page: 3
    });
    assert.deepEqual(parseBuildsParams({ usage: "nope", budget: "huge", condition: "Like new", sort: "best", page: "0" }), EMPTY_BUILDS_STATE);
    assert.deepEqual(parseBuildsParams({ page: "2.5" }), EMPTY_BUILDS_STATE);
    assert.deepEqual(parseBuildsParams({}), EMPTY_BUILDS_STATE);
  });
  it("takes the first of repeated params", () => {
    const state = parseBuildsParams({ usage: ["Editing", "Gaming"], budget: ["low", "high"] });
    assert.equal(state.usage, "Editing");
    assert.equal(state.budget, "low");
  });
});

describe("isBudget", () => {
  it("accepts only the known budgets", () => {
    assert.equal(isBudget("high"), true);
    assert.equal(isBudget("medium"), false);
  });
});

describe("toApiQuery", () => {
  it("leaves absent bounds out", () => {
    assert.deepEqual(toApiQuery(EMPTY_BUILDS_STATE), {});
    assert.deepEqual(toApiQuery({ ...EMPTY_BUILDS_STATE, usage: "Gaming", budget: "low" }), { usage: "Gaming", maxPrice: 20000 });
    assert.deepEqual(toApiQuery({ ...EMPTY_BUILDS_STATE, budget: "high" }), { minPrice: 35000 });
  });
  it("gives both bounds for the middle budget", () => {
    assert.deepEqual(toApiQuery({ ...EMPTY_BUILDS_STATE, usage: "Streaming", budget: "mid" }), { usage: "Streaming", minPrice: 20000, maxPrice: 35000 });
  });
});

describe("activeBuildFilters", () => {
  it("lists the narrowing filters only", () => {
    assert.deepEqual(activeBuildFilters(EMPTY_BUILDS_STATE), []);
    assert.deepEqual(activeBuildFilters({ ...EMPTY_BUILDS_STATE, condition: "New", usage: "Gaming", sort: "price_desc", page: 2 }), ["usage", "condition"]);
  });
});

describe("buildsHref", () => {
  it("leaves defaults out and round-trips through the parser", () => {
    assert.equal(buildsHref(EMPTY_BUILDS_STATE), "/builds");
    const href = buildsHref(EMPTY_BUILDS_STATE, { usage: "StudyWork", budget: "mid", condition: "New", sort: "price_desc", page: 2 });
    assert.equal(href, "/builds?usage=StudyWork&budget=mid&condition=New&sort=price_desc&page=2");
    const params = Object.fromEntries(new URLSearchParams(href.split("?")[1]));
    assert.deepEqual(parseBuildsParams(params), { usage: "StudyWork", budget: "mid", condition: "New", sort: "price_desc", page: 2 });
  });
  it("clears a filter when patched to null", () => {
    assert.equal(buildsHref({ ...EMPTY_BUILDS_STATE, usage: "Gaming", budget: "low" }, { budget: null }), "/builds?usage=Gaming");
  });
  it("goes back to the first page when a filter or the sort changes, but keeps a page that is asked for", () => {
    const state = { ...EMPTY_BUILDS_STATE, usage: "Gaming" as const, page: 3 };
    assert.equal(buildsHref(state, { sort: "price_asc" }), "/builds?usage=Gaming&sort=price_asc");
    assert.equal(buildsHref(state, { page: 2 }), "/builds?usage=Gaming&page=2");
  });
});
