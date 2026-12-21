import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { getJson, latestCode, postJson } from "./support/api";
import { BASE_URL, OWNER_EMAIL } from "./support/env";
import { requestStepUpHeaders } from "./support/step-up";
import { catalogImageTraffic } from "./support/a14-images";

// Explicit opt-in only. Seed a new a14_drill preview and run with --project=flows --no-deps.
const origin = new URL(BASE_URL);
const retail = "/api/v1/admin/retail";
const load = fileURLToPath(new URL("../../../scripts/phase12/catalog-load.mjs", import.meta.url));
type Order = Schemas["OrderView"];
type Account = Schemas["MoneyAccountView"];
type Entry = Schemas["ReturnView"];
type Route = { ok: number; errorCount: number; empty: number; p95Ms: number };

test.use({ storageState: { cookies: [], origins: [] } });
test("A14 isolated cashier, collection, invoice and returns during catalog reads", async ({ request }) => {
  test.skip(process.env.A14_POS_DRILL !== "1" || !process.env.E2E_PREVIEW_KEY ||
    origin.origin !== "http://127.0.0.1:" + origin.port || OWNER_EMAIL !== "owner@example.com");
  test.setTimeout(160_000);
  const first = Number(process.env.A14_FIRST_ITEM ?? "12");
  const readers = Number(process.env.A14_READERS ?? "100");
  expect([100, 200, 300]).toContain(readers);
  expect([12, 44, 76, 108, 140, 172]).toContain(first);
  const numbers = Array.from({ length: 4 }, (_, i) => first + i);
  const item = async (i: number) => {
    // No cookies, including antiforgery cookies. Exercise the public output cache.
    const response = await fetch(BASE_URL + "/api/v1/store/items/a14-sample-" + i, { redirect: "error" });
    expect(response.status).toBe(200);
    return response.json() as Promise<{ code: string; available: number; prices: { alone: number } }>;
  };
  for (const i of numbers) {
    expect(await item(i)).toMatchObject({ code: "MA-" + (200000 + i), available: 1, prices: { alone: 1000 + i } });
  }

  const previous = await latestCode(request, OWNER_EMAIL);
  await postJson(request, "/api/v1/identity/email-code/request", { email: OWNER_EMAIL });
  let code = "";
  await expect.poll(async () => {
    const mail = await latestCode(request, OWNER_EMAIL);
    code = mail && mail.expiresAtUtc !== previous?.expiresAtUtc ? mail.code : "";
    return !!code;
  }, { timeout: 15_000 }).toBe(true);
  await postJson(request, "/api/v1/identity/email-code/verify", { email: OWNER_EMAIL, code, rememberDevice: false });
  const accounts = () => getJson<Account[]>(request, retail + "/money/accounts");
  const initial = await accounts();
  const cash = initial.find(a => a.isActive && a.kind === "Cash")!;
  const instant = initial.find(a => a.isActive && a.kind === "InstaPay")!;
  expect(cash).toBeDefined();
  expect(instant).toBeDefined();
  async function reconcile(netCash: number, netTransfer: number) {
    const current = await accounts();
    for (const account of initial) {
      const delta = account.id === cash.id ? netCash : account.id === instant.id ? netTransfer : 0;
      expect(current.find(a => a.id === account.id)?.balance).toBe(account.balance + delta);
    }
  }
  const timings: Record<string, number[]> = {};
  async function record<T>(name: string, action: () => Promise<T>) {
    const before = performance.now();
    const result = await action();
    (timings[name] ??= []).push(Math.round(performance.now() - before));
    return result;
  }
  const send = <T>(path: string, data: unknown, headers = {}) => postJson<T>(request, retail + path, data, headers);
  const path = (order: Order) => "/orders/" + order.id;
  const create = async (i: number, index: number) => {
    const amount = 1000 + i;
    const key = "a14-pos-" + randomUUID();
    const payments = index === 0 ? [] : index === 1
      ? [{ method: "Cash", amount: amount - 400 }, { method: "InstaPay", amount: 400 }]
      : [{ method: "Cash", amount }];
    const sale = {
      customer: { name: "A14 POS " + i, phone: "0101111" + String(i).padStart(4, "0"), phoneHasWhatsApp: true },
      fulfillmentMethod: "Pickup", items: [{ code: "MA-" + (200000 + i), quantity: 1, priceOption: "Alone" }],
      confirm: true, payments, expectedSubtotal: amount
    };
    const submit = (id = key) => send<Order>("/pos/sales", sale, { "Idempotency-Key": id });
    let winner = key;
    let order: Order;
    if (index === 3) {
      // Two different cash sales for the last physical unit. Only the winner may post money.
      const keys = [key, "a14-pos-" + randomUUID()];
      const csrf = await getJson<{ requestToken: string }>(request, "/api/v1/identity/antiforgery");
      const attempts = await record("lastUnitPair", () => Promise.all(keys.map(id =>
        request.post(retail + "/pos/sales", { data: sale, headers: {
          "Idempotency-Key": id, "X-CSRF-TOKEN": csrf.requestToken
        } }))));
      expect(attempts.map(response => response.status()).sort()).toEqual([200, 409]);
      const success = attempts.findIndex(response => response.ok());
      winner = keys[success]!;
      order = await attempts[success]!.json() as Order;
    } else {
      order = await record("sale", submit);
    }
    expect(order).toMatchObject({ status: "Confirmed", total: amount });
    expect((await record("saleRetry", () => submit(winner))).id).toBe(order.id);
    return order;
  };
  async function finish(order: Order) {
    for (const status of ["Preparing", "Delivered"]) {
      const current = order;
      order = await record(status, () => send<Order>(path(current) + "/status", { status, rowVersion: current.rowVersion }));
    }
    const detail = await getJson<Schemas["AdminOrderDetailView"]>(request, retail + path(order));
    const completed = await record("complete", () =>
      send<Order>(path(order) + "/complete", { rowVersion: detail.order.rowVersion }));
    expect(completed).toMatchObject({ status: "Completed", paymentStatus: "Paid", remaining: 0 });
    expect((await request.get(retail + path(order) + "/invoice")).status()).toBe(200);
    return completed;
  }
  async function openReturn(order: Order) {
    const line = order.items[0]!;
    return record("return", () => send<Entry>("/returns", {
      orderId: order.id, orderItemId: line.id, unitId: line.components[0]!.unitId,
      refundAmount: order.total, reason: "A14 inspection"
    }));
  }
  const imageTraffic = await catalogImageTraffic(request, origin);
  const stepUp = await requestStepUpHeaders(request);
  let ended = false;
  const reading = promisify(execFile)(process.execPath, [load, "--port", origin.port, "--vus", String(readers),
    "--max-requests", String(readers * 40 + 4),
    "--iterations", "10", "--page-count", "25", "--think-ms", "650", "--timeout-ms", "15000",
    "--search", "Ryzen", "--search", "RTX"]).finally(() => { ended = true; });
  async function operations() {
    await delay(4500);
    expect(ended).toBe(false);
    for (const i of numbers) expect((await item(i)).available).toBe(1);
    const sales = await Promise.all(numbers.map(create));
    expect(new Set(sales.map(s => s.id)).size).toBe(4);
    for (const i of numbers) expect((await item(i)).available).toBe(0);
    const total = sales.reduce((sum, sale) => sum + sale.total, 0);
    const unpaid = sales[0]!;
    await reconcile(total - unpaid.total - 400, 400);
    const payment = { method: "Cash", amount: unpaid.total, rowVersion: unpaid.rowVersion,
      moneyAccountId: cash.id, idempotencyKey: "a14-cash-" + randomUUID() };
    const collect = () => record("collect", () => send<Order>(path(unpaid) + "/payments", payment));
    const receipts = await Promise.all([collect(), collect()]);
    for (const receipt of receipts) expect(receipt.paidAmount).toBe(unpaid.total);
    sales[0] = receipts[0]!;
    await reconcile(total - 400, 400);
    const completed = await Promise.all(sales.map(finish));
    const [refund, reject] = await Promise.all(completed.slice(0, 2).map(openReturn));
    expect(refund!.status).toBe("PendingInspection");
    await reconcile(total - 400, 400);
    const [inspected, rejected] = await Promise.all([
      record("inspect", () => send<Entry>("/returns/" + refund!.id + "/inspect",
        { condition: "New", notes: "A14 sealed", rowVersion: refund!.rowVersion, refundAccountId: cash.id }, stepUp)),
      record("reject", () => send<Entry>("/returns/" + reject!.id + "/reject",
        { notes: "A14 rejected", rowVersion: reject!.rowVersion }))
    ]);
    expect(inspected.status).toBe("Inspected");
    expect(rejected.status).toBe("Rejected");
    await reconcile(total - unpaid.total - 400, 400);
    for (const i of numbers) expect((await item(i)).available).toBe(i === first ? 1 : 0);
    expect(ended).toBe(false);
  }
  const [reads, writes, photos] = await Promise.allSettled([reading, operations(), imageTraffic()]);
  console.log("A14 operations ms", JSON.stringify(timings));
  if (reads.status === "rejected") {
    console.error("A14 interrupted catalog load", reads.reason.stdout);
    throw reads.reason;
  }
  if (writes.status === "rejected") throw writes.reason;
  if (photos.status === "rejected") throw photos.reason;
  const summary = JSON.parse(reads.value.stdout).measured as { routes: Record<string, Route>; listLatency: unknown };
  console.log("A14 list latency", JSON.stringify(summary.listLatency));
  console.log("A14 routes", JSON.stringify(summary.routes));
  for (const route of Object.values(summary.routes)) {
    expect(route).toMatchObject({ ok: readers * 10, errorCount: 0, empty: 0 });
  }
});
