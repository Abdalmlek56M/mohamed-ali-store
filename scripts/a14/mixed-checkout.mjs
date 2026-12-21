// Run once on a fresh, isolated preview after seed-mixed.sql. Never accepts a remote URL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const port = Number(process.argv[2]);
assert(Number.isInteger(port) && port >= 1024 && port <= 65535);
const base = "http://127.0.0.1:" + port + "/api/v1";
const options = () => ({ redirect: "error", signal: AbortSignal.timeout(15000) });

async function prepare(i) {
  const response = await fetch(base + "/store/items/a14-sample-" + i, options());
  assert.equal(response.status, 200);
  const item = await response.json();
  assert.equal(item.code, "MA-" + (200000 + i));
  assert.equal(item.prices.alone, 1000 + i);
  assert.equal(item.available, 1);
  const csrf = await fetch(base + "/identity/antiforgery", options());
  assert.equal(csrf.status, 200);
  const { requestToken } = await csrf.json();
  const cookie = csrf.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  assert(cookie && requestToken);
  const body = JSON.stringify({
    customer: { name: "A14 Preview " + i, phone: "0101111222" + i, phoneHasWhatsApp: true },
    fulfillmentMethod: "Pickup", paymentMethod: "CashOnDelivery", termsAccepted: true,
    items: [{ code: item.code, quantity: 1, priceOption: "Alone" }],
    expectedSubtotal: item.prices.alone, idempotencyKey: "a14-" + randomUUID(),
  });
  return async () => {
    const start = performance.now();
    const result = await fetch(base + "/orders", {
      ...options(), method: "POST", body,
      headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": requestToken, cookie },
    });
    const json = await result.json();
    if (!result.ok) throw new Error("Checkout " + result.status + " " + (json.code ?? json.title));
    assert(json.id);
    assert.equal(json.total, item.prices.alone);
    return { id: json.id, ms: Math.round(performance.now() - start) };
  };
}

const shoppers = await Promise.all([1, 2, 3, 4].map(prepare));
const reader = fileURLToPath(new URL("../phase12/catalog-load.mjs", import.meta.url));
let finished = false;
const browsing = promisify(execFile)(process.execPath, [
  reader, "--port", String(port), "--vus", "100", "--iterations", "8", "--page-count", "25",
  "--think-ms", "650", "--timeout-ms", "15000", "--search", "Ryzen", "--search", "RTX",
]).finally(() => { finished = true; });

async function purchase() {
  await delay(4500);
  assert(!finished, "Catalog run ended before checkout");
  const sales = await Promise.all(shoppers.map(submit => submit()));
  assert.equal(new Set(sales.map(s => s.id)).size, shoppers.length);
  const retries = await Promise.all(shoppers.map(submit => submit()));
  assert.deepEqual(retries.map(r => r.id), sales.map(s => s.id));
  assert(!finished, "Checkout retries did not finish under load");
  return { salesMs: sales.map(s => s.ms), retriesMs: retries.map(r => r.ms) };
}

const [read, write] = await Promise.allSettled([browsing, purchase()]);
if (read.status === "rejected") throw read.reason;
const summary = JSON.parse(read.value.stdout);
console.log(JSON.stringify(summary.measured));
if (write.status === "rejected") throw write.reason;
console.log(JSON.stringify(write.value));
for (const route of Object.values(summary.measured.routes)) assert.equal(route.empty, 0);
