import { expect, test, type Page } from "@playwright/test";
import { newPurchaseDraft } from "./support/purchase";
import { sellAtCounter } from "./support/pos";
import { uniqueName, uniquePhone } from "./support/names";
import type { Schemas } from "@mas/api-client";
import { getJson, postJson } from "./support/api";
import { BASE_URL } from "./support/env";
import { ar } from "./support/copy";
import { requestStepUpHeaders } from "./support/step-up";

const t = ar.admin.commissions;
const { actions, batch } = ar.admin.purchases;
const root = "/api/v1/admin/retail/commissions";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function choose(page: Page, label: string, value: string) {
  await page.getByRole("dialog").last().getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("option", { name: value, exact: true }).click();
}

async function createPerson(page: Page, name: string) {
  const form = page.getByRole("dialog", { name: t.newPerson });
  await form.getByLabel(t.name, { exact: true }).fill(name);
  await choose(page, t.kind, t.Broker);
  await form.getByRole("button", { name: t.save, exact: true }).click();
  await expect(form).toHaveCount(0);
}

async function noOverflow(page: Page) {
  const size = await page.evaluate(() => {
    const el = document.querySelector("dialog[open]") ?? document.documentElement;
    return el.scrollWidth - el.clientWidth;
  });
  expect(size).toBeLessThanOrEqual(1);
}

async function agreement(page: Page, name: string, rate: string, existing?: string) {
  await button(page, t.add).click();
  const dialog = page.getByRole("dialog", { name: t.add });
  await dialog.getByRole("button", { name: t.newPerson }).click();
  await createPerson(page, name);
  await choose(page, t.basis, t.PurchaseNetPercent);
  await dialog.getByLabel(t.rate, { exact: true }).fill("101");
  await expect(button(page, t.preview)).toBeDisabled();
  await dialog.getByLabel(t.rate, { exact: true }).fill(rate);
  await button(page, t.preview).click();
  await expect(dialog.getByText(t.total)).toBeVisible();
  if (existing) await expect(dialog.getByText(existing, { exact: false })).toBeVisible();
  await noOverflow(page);
  await button(page, t.confirm).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

async function supplierReturn(page: Page, sellerId: string, model: string) {
  const fields = ar.admin.returns.supplierDialog;
  await page.goto("/ar/admin/suppliers/" + sellerId);
  await button(page, ar.admin.suppliers.returnToSupplier).click();
  const dialog = page.getByRole("dialog", { name: fields.title });
  await dialog.getByLabel(fields.unitSearch).fill(model);
  await button(page, fields.searchAction).click();
  await expect(dialog.getByLabel(fields.itemName, { exact: true })).toHaveValue(model);
  await dialog.getByLabel(fields.settlement).selectOption("CreditNote");
  await dialog.getByLabel(fields.reason).fill("QA commission");
  await button(page, fields.confirm).click();
  await expect(dialog).toHaveCount(0);
}

test("two direct agreements, receipt, reversal before and after one retried cash payout", async ({ page }) => {
  test.setTimeout(150000);
  const model = await newPurchaseDraft(page, { quantity: 2, paid: 0 });
  const purchaseUrl = page.url();
  const endpoint = "/api/v1/admin/purchasing/purchases/" + purchaseUrl.split("/").pop();
  const sellerId = (await (await page.request.get(endpoint)).json()).seller.id;
  const broker = uniqueName("وسيط");
  const second = uniqueName("مورد");
  const dialog = page.getByRole("dialog");
  await page.setViewportSize({ width: 360, height: 800 });
  await agreement(page, broker, "١٠");
  await agreement(page, second, "5", broker);
  const people: { name: string; id: string }[] = await (await page.request.get(root + "/beneficiaries")).json();
  const id = people.find(person => person.name === broker)!.id;
  const otherId = people.find(person => person.name === second)!.id;
  const read = async (key = id) => (await page.request.get(root + "/beneficiaries/" + key + "/statement")).json();
  expect((await read()).outstandingTotal).toBe(0);
  await button(page, batch.pick).click();
  await dialog.getByLabel(batch.quantity).fill("1");
  await button(page, batch.submit.replace("{count}", "1")).click();
  await expect(button(page, batch.remaining)).toBeVisible();
  await expect.poll(read).toMatchObject({ outstandingTotal: 100, paidTotal: 0 });
  await supplierReturn(page, sellerId, model);
  await expect.poll(read).toMatchObject({ outstandingTotal: 0, reversedTotal: 100 });
  await page.goto(purchaseUrl);
  await button(page, batch.remaining).click();
  await dialog.getByRole("button", { name: actions.receive, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(read).toMatchObject({ accruedTotal: 200, outstandingTotal: 100, reversedTotal: 100 });
  await page.goto("/ar/admin/commissions");
  await page.getByLabel(t.search).fill(broker);
  await page.getByText(broker, { exact: true }).click();
  await expect(button(page, t.pay)).toBeVisible();
  await noOverflow(page);
  await button(page, t.filters).click();
  await choose(page, t.status, t.Accrued);
  await button(page, t.apply).click();
  await expect(page.getByText(t.filtered)).toBeVisible();
  await expect(button(page, t.pay)).toHaveCount(0);
  await button(page, t.clear).click();
  const accounts = async (): Promise<{ id: string; name: string; kind: string; balance: number; isActive: boolean }[]> =>
    (await page.request.get("/api/v1/admin/retail/money/accounts")).json();
  const cash = (await accounts()).find(a => a.kind === "Cash" && a.isActive && a.balance >= 100)!;
  const keys: string[] = [];
  await page.route("**" + root + "/beneficiaries/" + id + "/payouts", async route => {
    keys.push(route.request().postDataJSON().idempotencyKey);
    if (keys.length > 1) return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort("connectionreset");
  });
  await button(page, t.pay).click();
  await choose(page, t.debit, cash.name);
  await dialog.getByLabel(t.amount, { exact: true }).fill("100.01");
  await expect(button(page, t.reviewPay)).toBeDisabled();
  await dialog.getByLabel(t.amount, { exact: true }).fill("100");
  await button(page, t.reviewPay).click();
  await noOverflow(page);
  await button(page, t.confirmPay).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await button(page, t.retry).click();
  await expect(dialog).toHaveCount(0);
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0]]);
  expect((await accounts()).find(a => a.id === cash.id)?.balance).toBeCloseTo(cash.balance - 100, 2);
  expect((await read()).payouts).toHaveLength(1);
  await supplierReturn(page, sellerId, model);
  await expect.poll(read).toMatchObject({ outstandingTotal: 0, reversedTotal: 100, pendingAfterPayoutReviewTotal: 100 });
  expect(await read(otherId)).toMatchObject({ outstandingTotal: 0, reversedTotal: 100, paidTotal: 0 });
  expect((await accounts()).find(a => a.id === cash.id)?.balance).toBeCloseTo(cash.balance - 100, 2);
  await page.goto("/ar/admin/commissions");
  await page.getByLabel(t.search).fill(broker);
  await page.getByText(broker, { exact: true }).click();
  await expect(page.getByText(t.ReversedAfterPayoutReview, { exact: false }).first()).toBeVisible();
  await noOverflow(page);
});

test("saving a draft cannot detach an agreement and simultaneous payout confirmations move money once", async ({ page, context }) => {
  test.setTimeout(100000);
  await newPurchaseDraft(page, { quantity: 1, paid: 0 });
  const broker = uniqueName("وسيط صرف");
  await agreement(page, broker, "2.5");
  const purchaseUrl = page.url();
  const purchasing = "/api/v1/admin/purchasing/purchases/" + purchaseUrl.split("/").pop();
  const before = await (await page.request.get(purchasing)).json();
  await page.getByLabel(ar.admin.purchases.lines.price, { exact: true }).fill("1725");
  await Promise.all([
    page.waitForResponse(r => r.url().endsWith(purchasing) && r.request().method() === "PUT" && r.ok()),
    button(page, actions.saveDraft).click()
  ]);
  const initial = await (await page.request.get(purchasing)).json();
  expect(initial.lines[0]).toMatchObject({ id: before.lines[0].id, price: 1725 });
  await page.getByLabel(ar.admin.purchases.lines.unitCost).fill("1100");
  await button(page, actions.saveDraft).click();
  await expect(page.getByText(t.locked, { exact: true }).first()).toBeVisible();
  const after = await (await page.request.get(purchasing)).json();
  expect(after.lines).toEqual(initial.lines);
  await expect(page.getByLabel(ar.admin.purchases.lines.unitCost)).toHaveValue("1100");
  await page.reload();
  await button(page, actions.receive).click();
  await page.getByRole("dialog").getByRole("button", { name: actions.receive, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const accounts = async (): Promise<{ id: string; name: string; kind: string; isActive: boolean; balance: number }[]> =>
    (await page.request.get("/api/v1/admin/retail/money/accounts")).json();
  const cash = (await accounts()).find(a => a.kind === "Cash" && a.isActive && a.balance >= 25)!;
  const another = await context.newPage();
  const pages = [page, another];
  try {
    await Promise.all(pages.map(async current => {
      await current.goto("/ar/admin/commissions");
      await current.getByLabel(t.search).fill(broker);
      await current.getByText(broker, { exact: true }).click();
      await button(current, t.pay).click();
      await choose(current, t.debit, cash.name);
      const amount = current.getByRole("dialog").getByLabel(t.amount, { exact: true });
      await amount.fill("1e2");
      await expect(button(current, t.reviewPay)).toBeDisabled();
      await amount.fill("٢٥");
      await button(current, t.reviewPay).click();
    }));
    const responses = pages.map(current => current.waitForResponse(response =>
      response.request().method() === "POST" && response.url().endsWith("/payouts")));
    await Promise.all(pages.map(current => button(current, t.confirmPay).click()));
    const results = await Promise.all(responses);
    expect(results.filter(response => response.ok())).toHaveLength(1);
    expect(results.filter(response => [400, 409].includes(response.status()))).toHaveLength(1);
    const people: { name: string; id: string }[] = await (await page.request.get(root + "/beneficiaries")).json();
    const id = people.find(person => person.name === broker)!.id;
    const ledger = await (await page.request.get(root + "/beneficiaries/" + id + "/statement")).json();
    expect(ledger).toMatchObject({ outstandingTotal: 0, paidTotal: 25 });
    expect(ledger.payouts).toHaveLength(1);
    expect((await accounts()).find(a => a.id === cash.id)?.balance).toBeCloseTo(cash.balance - 25, 2);
  } finally {
    await another.close();
  }
});

test("an agreement can be cancelled and a broker retired without losing history", async ({ page }) => {
  test.setTimeout(90000);
  await newPurchaseDraft(page, { quantity: 1, paid: 0 });
  const name = uniqueName("QA Broker");
  await agreement(page, name, "12");
  await button(page, t.cancelAgreement).click();
  await page.getByRole("dialog").getByRole("button", { name: t.cancelAgreement, exact: true }).click();
  await expect(page.getByText(t.Cancelled, { exact: false })).toBeVisible();
  await button(page, actions.receive).click();
  await page.getByRole("dialog").getByRole("button", { name: actions.receive, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/ar/admin/commissions");
  await page.getByLabel(t.search).fill(name);
  await page.getByText(name, { exact: true }).click();
  await expect(page.getByText(t.noEntries)).toBeVisible();
  await expect(button(page, t.pay)).toHaveCount(0);
  await button(page, t.editPerson).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: t.active, exact: true }).uncheck();
  await button(page, t.save).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: t.includeInactive })).toBeChecked();
  await button(page, t.agreements).click();
  await expect(page.getByText(t.Cancelled, { exact: false })).toBeVisible();
  await noOverflow(page);
});

test("non-receipt agreements preview but never trigger at receipt", async ({ page }) => {
  test.setTimeout(90000);
  await newPurchaseDraft(page, { quantity: 1, paid: 0 });
  const broker = uniqueName("QA Future");
  await button(page, t.add).click();
  const dialog = page.getByRole("dialog", { name: t.add });
  await dialog.getByRole("button", { name: t.newPerson }).click();
  await createPerson(page, broker);
  for (const basis of [t.PurchaseProfitPercent, t.SaleNetPercent, t.SaleFixedAmount]) {
    await choose(page, t.basis, basis);
    const timing = basis === t.SaleFixedAmount ? t.onFixedSale : t.future;
    await expect(dialog.getByText(timing)).toBeVisible();
    await dialog.getByLabel(basis === t.SaleFixedAmount ? t.amount : t.rate, { exact: true }).fill("15");
    await button(page, t.preview).click();
    await expect(dialog.getByText(t.total)).toBeVisible();
    await expect(dialog.getByText(timing)).toBeVisible();
    await expect(dialog.getByText(t.priceHint)).toHaveCount(basis === t.SaleFixedAmount ? 0 : 1);
    if (basis !== t.SaleFixedAmount) await button(page, t.edit).click();
  }
  await button(page, t.confirm).click();
  await expect(dialog).toHaveCount(0);
  await button(page, actions.receive).click();
  await page.getByRole("dialog").getByRole("button", { name: actions.receive, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/ar/admin/commissions");
  await page.getByLabel(t.search).fill(broker);
  await page.getByText(broker, { exact: true }).click();
  await expect(page.getByText(t.noEntries)).toBeVisible();
  await expect(button(page, t.pay)).toHaveCount(0);
  await button(page, t.agreements).click();
  await expect(page.getByText(t.SaleFixedAmount, { exact: false })).toBeVisible();
});

test("fixed sale commission follows the retained unit, never renews on resale and flags a paid return", async ({ page, request }) => {
  test.skip(process.env.P05_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
    !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Disposable local preview only");
  test.setTimeout(390000);
  await page.setViewportSize({ width: 360, height: 800 });
  const model = await newPurchaseDraft(page, { quantity: 2, paid: 0 });
  const broker = uniqueName("QA Fixed");
  const dialog = page.getByRole("dialog");
  await button(page, t.add).click();
  await dialog.getByRole("button", { name: t.newPerson }).click();
  await createPerson(page, broker);
  await choose(page, t.basis, t.SaleFixedAmount);
  await dialog.getByLabel(t.amount, { exact: true }).fill("50");
  await button(page, t.preview).click();
  await expect(dialog.getByText(t.onFixedSale)).toBeVisible();
  await expect(dialog.getByText(t.priceHint)).toHaveCount(0);
  await noOverflow(page);
  await button(page, t.confirm).click();
  await expect(dialog).toHaveCount(0);
  await button(page, actions.receive).click();
  await dialog.getByRole("button", { name: actions.receive, exact: true }).click();
  await expect(page.getByRole("status").getByRole("link", { name: new RegExp(model) })).toBeVisible();

  const retail = "/api/v1/admin/retail";
  const stock = await getJson<Schemas["PagedResultOfStockItemAdminView"]>(request,
    retail + "/stock-items?search=" + encodeURIComponent(model));
  const stockItemId = stock.items.find(item => item.modelName === model)!.id;
  const people = await getJson<Schemas["CommissionBeneficiaryView"][]>(request, root + "/beneficiaries");
  const beneficiaryId = people.find(person => person.name === broker)!.id;
  // Exercise the nested search sheet even when this runs alone on a fresh database.
  for (let i = people.length; i < 6; i++) {
    await postJson(request, root + "/beneficiaries", {
      name: uniqueName("QA Picker"), kind: "Broker", isActive: true, idempotencyKey: crypto.randomUUID()
    });
  }
  const read = () => getJson<Schemas["CommissionStatementView"]>(request, root + "/beneficiaries/" + beneficiaryId + "/statement");
  type Order = Schemas["OrderView"];
  const sell = async (quantity: number) => {
    let order = await postJson<Order>(request, retail + "/pos/sales", {
      customer: { name: "QA Customer", phone: uniquePhone(), phoneHasWhatsApp: true },
      fulfillmentMethod: "Pickup", items: [{ stockItemId, quantity, priceOption: "Alone" }],
      payments: [{ method: "Cash", amount: 1500 * quantity }], confirm: true
    });
    for (const status of ["Preparing", "Delivered"]) {
      order = await postJson<Order>(request, retail + "/orders/" + order.id + "/status", { status, rowVersion: order.rowVersion });
    }
    expect(order.paymentStatus).toBe("Paid");
    return order;
  };
  const complete = async (order: Order) => {
    const path = retail + "/orders/" + order.id;
    const fresh = await getJson<Schemas["AdminOrderDetailView"]>(request, path);
    const result = await postJson<Order>(request, path + "/complete", { rowVersion: fresh.order.rowVersion });
    expect(result.status).toBe("Completed");
  };
  const inspect = async (order: Order, unitId: string) => {
    const entry = await postJson<Schemas["ReturnView"]>(request, retail + "/returns", {
      orderId: order.id, orderItemId: order.items[0]!.id, unitId, refundAmount: 1500, reason: "QA fixed sale"
    });
    const accounts = await getJson<Schemas["MoneyAccountView"][]>(request, retail + "/money/accounts");
    const cash = accounts.find((account) => account.isActive && account.kind === "Cash");
    expect(cash).toBeDefined();
    await postJson(request, retail + "/returns/" + entry.id + "/inspect",
      { condition: "New", notes: "QA restock", rowVersion: entry.rowVersion, refundAccountId: cash!.id },
      await requestStepUpHeaders(request));
  };
  const openStatement = async () => {
    await page.goto("/ar/admin/commissions");
    await page.getByLabel(t.search).fill(broker);
    await page.getByText(broker, { exact: true }).click();
    await expect(page.getByText(t.due, { exact: true })).toBeVisible();
    await noOverflow(page);
  };

  const original = await sell(2);
  const [returned, retained] = original.items[0]!.components;
  await inspect(original, returned!.unitId);
  expect((await read()).entries).toHaveLength(0);
  await complete(original);
  await complete(original);
  expect(await read()).toMatchObject({ payableBalance: 50, entries: [{ amount: 50, unitId: retained!.unitId }] });
  const resale = await sell(1);
  expect(resale.items[0]!.components[0]!.unitId).toBe(returned!.unitId);
  await complete(resale);
  expect(await read()).toMatchObject({ payableBalance: 50, entriesTotalCount: 1 });
  await openStatement();
  await page.locator("summary").filter({ hasText: t.SaleFixedAmount }).click();
  await expect(page.getByText(retained!.unitId.slice(-8).toUpperCase(), { exact: false })).toBeVisible();
  const accounts = await getJson<{ kind: string; isActive: boolean; name: string; balance: number }[]>(request, retail + "/money/accounts");
  const cash = accounts.find(account => account.kind === "Cash" && account.isActive && account.balance >= 50)!;
  await button(page, t.pay).click();
  await choose(page, t.debit, cash.name);
  await dialog.getByLabel(t.amount, { exact: true }).fill("50");
  await button(page, t.reviewPay).click();
  await button(page, t.confirmPay).click();
  await expect(dialog).toHaveCount(0);
  expect(await read()).toMatchObject({ paidTotal: 50, payableBalance: 0 });
  await inspect(original, retained!.unitId);
  const next = await sell(1);
  expect(next.items[0]!.components[0]!.unitId).toBe(retained!.unitId);
  await complete(next);
  expect(await read()).toMatchObject({ paidTotal: 50, pendingAfterPayoutReviewTotal: 50, payableBalance: 0, entriesTotalCount: 2 });
  await openStatement();
  await expect(page.getByText(t.ReversedAfterPayoutReview, { exact: false }).first()).toBeVisible();
  await expect(button(page, t.pay)).toHaveCount(0);

  // A historical return must never be mistaken for an available unit.
  const openReturn = async (id: string) => {
    await page.goto("/ar/admin/returns?status=Inspected");
    await expect(page.getByText(ar.admin.returns.inspect.conditions.New, { exact: true }).first()).toBeVisible();
    await button(page, t.resaleAction.replace("{unit}", id.slice(-8).toUpperCase())).first().click();
  };
  await openReturn(retained!.unitId);
  await expect(dialog.getByText(t.resaleUnavailable)).toBeVisible();
  await expect(button(page, t.confirm)).toHaveCount(0);
  await page.keyboard.press("Escape");
  const previewResale = async () => {
    await openReturn(retained!.unitId);
    await expect(dialog.getByText(t.resaleScope)).toBeVisible();
    await button(page, t.pickPerson).click();
    await expect(page.locator("dialog[open]")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await expect(dialog.getByText(t.resaleScope)).toBeVisible();
    await choose(page, t.pickPerson, broker);
    await dialog.getByLabel(t.amount, { exact: true }).fill("30");
    await button(page, t.preview).click();
    await expect(dialog.getByText(t.unitTotal)).toBeVisible();
    await noOverflow(page);
  };
  await inspect(next, retained!.unitId);
  await previewResale();
  const created = page.waitForResponse(r => r.url().endsWith(root + "/agreements") && r.request().method() === "POST");
  await button(page, t.confirm).click();
  const response = await created;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({ unitId: retained!.unitId, purchaseLineId: null,
    basis: "SaleFixedAmount", fixedAmount: 30, beneficiaryId });
  await expect(dialog).toHaveCount(0);
  const agreed = await sell(1);
  expect(agreed.items[0]!.components[0]!.unitId).toBe(retained!.unitId);
  expect((await read()).payableBalance).toBe(0);
  await complete(agreed);
  expect(await read()).toMatchObject({ payableBalance: 30, pendingAfterPayoutReviewTotal: 50, entriesTotalCount: 3 });
  await openStatement();
  await expect(button(page, t.pay)).toBeVisible();
  await button(page, t.agreements).click();
  await expect(page.getByText(retained!.unitId.slice(-8).toUpperCase(), { exact: true })).toBeVisible();

  // A second operator sells the unit between preview and confirmation.
  await inspect(agreed, retained!.unitId);
  await previewResale();
  const writes: string[] = [];
  page.on("request", req => {
    if (req.method() === "POST" && req.url().endsWith(root + "/agreements")) writes.push(req.url());
  });
  const soldElsewhere = await sell(1);
  await button(page, t.confirm).click();
  await expect(dialog.getByRole("alert")).toHaveText(t.resaleChanged);
  await expect(button(page, t.confirm)).toHaveCount(0);
  expect(writes).toEqual([]);
  await complete(soldElsewhere);
  expect(await read()).toMatchObject({ payableBalance: 0, pendingAfterPayoutReviewTotal: 50, entriesTotalCount: 4 });
});

test("a capped statement cannot be paid from and masked purchasing terms stay hidden", async ({ page }) => {
  const person = { id: "demo", name: "QA Read", kind: "Broker", isActive: true };
  const row = { amount: 10, paidAmount: 0, createdAtUtc: "2026-12-19T09:00:00Z", agreementId: "agreement",
    entryType: "Accrual", basis: "PurchaseNetPercent", status: "Accrued" };
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown = {};
    if (path.endsWith("/identity/me")) json = { permissions: ["Finance.ViewReports", "Finance.Disburse"],
      username: "qa", fullName: "QA", roles: ["Staff"] };
    if (path.endsWith("/beneficiaries")) json = [person];
    if (path.endsWith("/statement")) json = { beneficiary: person, outstandingTotal: 5000, accruedTotal: 5000,
      paidTotal: 0, reversedTotal: 0, pendingAfterPayoutReviewTotal: 0,
      entries: Array.from({ length: 500 }, (_, i) => ({ ...row, id: String(i) })), payouts: [] };
    if (path.endsWith("/agreements/paged")) json = { total: 1, page: 1, pageSize: 20, items: [{ id: "agreement", basis: "PurchaseNetPercent", ratePercent: 73.21,
      createdAtUtc: row.createdAtUtc, status: "Active" }] };
    return route.fulfill({ json });
  });
  await page.goto("/ar/admin/commissions");
  await page.getByText(person.name, { exact: true }).click();
  await expect(page.getByText(t.limited)).toBeVisible();
  await expect(page.getByText(t.shownBalance, { exact: true })).toBeVisible();
  await expect(page.getByText(t.due, { exact: true })).toHaveCount(0);
  await expect(button(page, t.pay)).toHaveCount(0);
  await expect(button(page, t.editPerson)).toHaveCount(0);
  await button(page, t.agreements).click();
  await expect(page.getByText(t.hidden, { exact: true })).toBeVisible();
  await expect(page.getByText(/73\.21%/)).toHaveCount(0);
  await expect(button(page, t.cancelAgreement)).toHaveCount(0);
});

test("a commissioned item can resume a failed handover without leaking the agreement on its invoice", async ({ page, browser }) => {
  test.setTimeout(90000);
  const broker = uniqueName("QA Private Broker");
  const model = await newPurchaseDraft(page, { quantity: 1, paid: 0 });
  await agreement(page, broker, "7.5");
  await button(page, actions.receive).click();
  await page.getByRole("dialog").getByRole("button", { name: actions.receive, exact: true }).click();
  const link = page.getByRole("status").getByRole("link", { name: new RegExp(model) });
  const code = (await link.locator("span").first().innerText()).trim();
  await sellAtCounter(page, code);
  const transitions: string[] = [];
  await page.route("**/api/v1/admin/retail/orders/*/status", route => {
    const status = route.request().postDataJSON().status;
    transitions.push(status);
    if (status === "Delivered" && transitions.length === 2) return route.abort();
    return route.continue();
  });
  const sold = ar.admin.pos.sold;
  const serials = ar.admin.serialReview;
  await page.getByLabel(serials.absent).check();
  await expect(button(page, sold.deliver)).toBeDisabled();
  const reason = "QA unnumbered part";
  await page.locator('input[name^="reason-"]').fill(reason);
  const delivered = page.waitForResponse(r => r.url().endsWith("/status") && r.request().postDataJSON().status === "Delivered" && r.ok());
  await button(page, sold.deliver).click();
  await button(page, sold.resumeDelivery).click();
  const handover = await (await delivered).json();
  expect(handover.events.at(-1).notes).toBeFalsy();
  const detail = await (await page.request.get("/api/v1/admin/retail/orders/" + handover.id)).json();
  expect(detail.units).toHaveLength(1);
  expect(detail.units[0]).toMatchObject({ serialState: "Missing", missingSerialReason: reason });
  expect(detail.serialSummary.documentedMissingCount).toBe(1);
  expect(detail.units[0].missingSerialRecordedAtUtc).toBeTruthy();
  const invoice = page.getByRole("link", { name: ar.admin.orders.actions.invoice.open, exact: true });
  await expect(invoice).toBeVisible();
  expect(transitions).toEqual(["Preparing", "Delivered", "Delivered"]);
  const guest = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 800 } });
  try {
    const customer = await guest.newPage();
    const href = await invoice.getAttribute("href");
    if (!href) throw new Error("Missing invoice link");
    await customer.goto(new URL(href, page.url()).href);
    await expect(customer.getByText(model, { exact: false }).first()).toBeVisible();
    for (const medium of ["screen", "print"] as const) {
      await customer.emulateMedia({ media: medium });
      const text = await customer.locator("body").innerText();
      expect(text.includes(model)).toBe(true);
      expect(text.includes(reason)).toBe(false);
      expect(text.includes(ar.invoice.missingSerial)).toBe(true);
      expect(text.includes(broker)).toBe(false);
      expect(text.includes("7.5%")).toBe(false);
      expect(text.includes(t.itemCommissions)).toBe(false);
    }
  } finally {
    await guest.close();
  }
});

test("mobile pages through a complete large statement and uses the payable balance", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const person = { id: "pages", name: "QA Pages", kind: "Broker", isActive: true };
  const createdAtUtc = "2026-12-19T09:00:00Z";
  await page.route("**/api/v1/**", route => {
    const { pathname, searchParams } = new URL(route.request().url());
    let json: unknown = {};
    if (pathname.endsWith("/identity/me")) json = { permissions: ["Finance.ViewReports", "Finance.Disburse"],
      username: "qa", fullName: "QA", roles: ["Staff"] };
    if (pathname.endsWith("/beneficiaries")) json = [person];
    if (pathname.endsWith("/statement")) {
      const entriesPage = Number(searchParams.get("entriesPage"));
      const payoutsPage = Number(searchParams.get("payoutsPage"));
      json = { beneficiary: person, outstandingTotal: 0, payableBalance: 30, accruedTotal: 7000,
        paidTotal: 6000, reversedTotal: 600, totalReversedAccrual: 1000, pendingAfterPayoutReviewTotal: 400,
        totalsComplete: true, entriesPage, payoutsPage, entriesTotalCount: 1041, payoutsTotalCount: 501,
        entriesPageSize: Number(searchParams.get("entriesPageSize")), payoutsPageSize: Number(searchParams.get("payoutsPageSize")),
        payoutsTotalAmount: 6000, entries: [{ id: "entry", amount: -1000, createdAtUtc, agreementId: "agreement",
          agreementReference: "AGR-" + entriesPage, itemName: "Model X", itemCode: "GPU", unitId: "unit",
          reversedPaidAmount: 400, reversedUnpaidAmount: 600, entryType: "Reversal", basis: "PurchaseNetPercent",
          status: "ReversedAfterPayoutReview" }],
        payouts: [{ id: "paid", occurredOn: "2026-12-19", method: "Cash", amount: 20, reference: "PAY-" + payoutsPage }] };
    }
    if (pathname.endsWith("/agreements/paged")) {
      const index = Number(searchParams.get("page"));
      json = { total: 501, page: index, pageSize: Number(searchParams.get("pageSize")),
        items: [{ id: "agreement", agreementReference: "PLAN-" + index, basis: "PurchaseNetPercent", createdAtUtc, status: "Active" }] };
    }
    return route.fulfill({ json });
  });
  await page.goto("/ar/admin/commissions");
  await page.getByText(person.name, { exact: true }).click();
  await expect(button(page, t.pay)).toBeVisible();
  await expect(page.getByText(t.reviewTitle, { exact: true })).toBeVisible();
  await expect(page.getByText(t.due, { exact: true })).toBeVisible();
  await button(page, "53").click();
  await page.locator("summary").filter({ hasText: t.Reversal }).click();
  await expect(page.getByText("AGR-53", { exact: true })).toBeVisible();
  await expect(page.getByText(t.paidReversal)).toContainText("400");
  await expect(page.getByText(t.unpaidReversal)).toContainText("600");
  await noOverflow(page);
  await button(page, t.payments).click();
  await button(page, "26").click();
  await expect(page.getByText("PAY-26")).toBeVisible();
  await button(page, t.agreements).click();
  await button(page, "26").click();
  await expect(page.getByText("PLAN-26")).toBeVisible();
  await noOverflow(page);
  await button(page, t.back).click();
  await expect(page.getByRole("button", { name: /QA Pages/ })).toBeFocused();
});

test("a lost agreement confirmation retries the original request exactly once", async ({ page }) => {
  const broker = uniqueName("QA Retry");
  await newPurchaseDraft(page, { quantity: 1, paid: 0 });
  const id = page.url().split("/").pop();
  const attempts: Record<string, unknown>[] = [];
  await page.route("**/commissions/agreements", async route => {
    attempts.push(route.request().postDataJSON());
    if (attempts.length > 1) return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort();
  });
  await button(page, t.add).click();
  const dialog = page.getByRole("dialog", { name: t.add });
  await dialog.getByRole("button", { name: t.newPerson }).click();
  await createPerson(page, broker);
  await choose(page, t.basis, t.PurchaseNetPercent);
  await dialog.getByLabel(t.rate, { exact: true }).fill("5");
  await button(page, t.preview).click();
  await button(page, t.confirm).click();
  await expect(dialog.getByText(t.unknownResult)).toBeVisible();
  await dialog.getByRole("button", { name: t.retry }).click();
  await expect(dialog).toHaveCount(0);
  expect(attempts).toHaveLength(2);
  expect(attempts[0]?.idempotencyKey).toBeTruthy();
  expect(attempts[0]?.purchaseRowVersion).toBeDefined();
  expect(attempts[1]).toEqual(attempts[0]);
  const list = await page.request.get(root + "/agreements/paged?purchaseId=" + id);
  expect((await list.json()).total).toBe(1);
});
