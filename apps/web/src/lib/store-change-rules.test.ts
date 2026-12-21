import assert from "node:assert/strict";
import { it } from "node:test";
import { STORE_AREAS, validStoreRevision, changedAreas, needsStoreRender, reconnectDelayMs, shouldRefetchOnReturn, storeRefreshDelayMs } from "./store-change-rules.ts";

it("does not reload for the first frame or an unchanged heartbeat", () => {
  assert.deepEqual(changedAreas(null, "a.b.c."), []);
  assert.deepEqual(changedAreas("a.b.c.", "a.b.c."), []);
  assert.deepEqual(changedAreas("a.b.c.", "broken"), []);
});

it("distinguishes a staff update, a public stock change and a promotion", () => {
  assert.deepEqual(changedAreas("a.b.c.d", "a.b.c.e"), ["orders"]);
  assert.deepEqual(changedAreas("a.b.c.", "f.b.c."), ["catalog"]);
  assert.deepEqual(changedAreas("a.b.c.", "f.g.c."), ["catalog", "content"]);
});

it("refreshes the relevant storefront without navigating away from an active checkout or builder", () => {
  for (const path of ["/", "/p/item", "/products", "/builds/BLD-1", "/offers"])
    assert.equal(needsStoreRender(path, new Set(["catalog"])), true);
  for (const path of ["/checkout", "/builder", "/cart", "/account/profile"])
    assert.equal(needsStoreRender(path, new Set(["catalog"])), false);
  assert.equal(needsStoreRender("/products", new Set(["content"])), false);
  assert.equal(needsStoreRender("/", new Set(["content"])), true);
  assert.equal(needsStoreRender("/checkout", new Set(["settings"])), true);
});

it("backs off exponentially with bounded jitter after closed SSE streams", () => {
  assert.equal(reconnectDelayMs(0, 0), 2000);
  assert.equal(reconnectDelayMs(1, 0), 4000);
  assert.equal(reconnectDelayMs(2, 0.5), 8250);
  assert.equal(reconnectDelayMs(10, 1), 30_500);
});

it("refreshes immediately when idle and coalesces continuous write bursts", () => {
  assert.equal(storeRefreshDelayMs(0, 10_000, 0.5), 0);
  assert.equal(storeRefreshDelayMs(5_000, 7_000, 0.5), 0);
  assert.equal(storeRefreshDelayMs(10_000, 10_400, 0), 1100);
  assert.equal(storeRefreshDelayMs(10_000, 10_400, 1), 1450);
});

it("refetches private views only when returning after a meaningful hidden interval", () => {
  assert.equal(shouldRefetchOnReturn(null, 50_000), false);
  assert.equal(shouldRefetchOnReturn(45_000, 50_000), false);
  assert.equal(shouldRefetchOnReturn(35_000, 50_000), true);
});

it("recovers a missed first update once without reloading on heartbeats or losing the last known revision", () => {
  assert.equal(validStoreRevision("a.b.c."), true);
  assert.equal(validStoreRevision("a.b.c.d"), true);
  for (const frame of ["", "a.b.c", "a..c.", "...", "a.b.c.d.e"]) {
    assert.equal(validStoreRevision(frame), false);
    assert.deepEqual(changedAreas(null, frame, true), []);
  }
  assert.deepEqual(changedAreas(null, "a.b.c.", true), STORE_AREAS);
  assert.deepEqual(changedAreas("a.b.c.", "a.b.c.", true), []);
  assert.deepEqual(changedAreas("a.b.c.", "new.b.c.", true), ["catalog"]);
});
