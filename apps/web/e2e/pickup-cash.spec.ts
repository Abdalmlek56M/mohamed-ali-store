import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";
import { newApi } from "./support/api";
import { placePickupOrder } from "./support/catalog";
import { receivePublishedUnit } from "./support/published-unit";
import { BASE_URL, SIGNED_OUT } from "./support/env";
import { uniqueEmail } from "./support/names";
import { signIn } from "./support/sign-in";
import { approve } from "./support/step-up";

test("a pickup cash role can record cash without vault balances, handover or transfer approval", async ({ page, browser }) => {
  test.skip(process.env.P06_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
    !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Isolated preview and owner inbox required");
  test.setTimeout(260000);
  const { item } = await receivePublishedUnit(page);
  const { reference } = await placePickupOrder(page.request, item);
  const role = "Pickup" + Date.now();
  const email = uniqueEmail("pickup");
  const t = ar.admin.users;
  await page.goto("/ar/admin/users?view=roles&role=new");
  await page.locator('input[name="name"]').fill(role);
  await page.locator('input[name="code"]').fill(role);
  for (const permission of ["Sales.ViewOrders", "Sales.CreatePOS", "Sales.CollectPickupCash"]) {
    await page.getByRole("checkbox", { name: new RegExp(permission.replace(".", "\\.")) }).check();
  }
  await page.getByRole("button", { name: t.roleEditor.create, exact: true }).click();
  await approve(page);
  await page.goto("/ar/admin/users");
  await page.getByRole("button", { name: t.invite.open, exact: true }).click();
  const invite = page.getByRole("dialog", { name: t.invite.title });
  await invite.getByLabel(t.invite.fullName, { exact: true }).fill("QA Pickup Cash");
  await invite.getByLabel(t.invite.email, { exact: true }).fill(email);
  await invite.getByRole("checkbox", { name: new RegExp(role) }).check();
  await invite.getByRole("button", { name: t.invite.submit, exact: true }).click();
  await approve(page);
  await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]{36}$/);
  const cashier = await browser.newPage({ baseURL: BASE_URL, viewport: { width: 360, height: 800 }, storageState: SIGNED_OUT });
  const api = await newApi();
  try {
    const record = ar.admin.orders.payment.record;
    const button = (name: string) => cashier.getByRole("button", { name, exact: true });
    const vaultRequests: string[] = [];
    cashier.on("request", req => { if (req.url().includes("/money/accounts")) vaultRequests.push(req.url()); });
    await signIn(cashier, api, email, "/cashier");
    await cashier.getByRole("tab", { name: new RegExp(ar.cashier.tabs.pickup) }).click();
    await cashier.getByRole("listitem").filter({ hasText: reference }).getByRole("button").last().click();
    await expect(button(ar.cashier.pickup.confirmForReview)).toHaveCount(0);
    const drawers = cashier.waitForResponse(r => r.url().endsWith("/orders/pickup-cash-accounts"));
    await button(record.pickup).click();
    const res = await drawers;
    expect(res.ok()).toBeTruthy();
    expect(res.headers()["cache-control"]).toContain("no-store");
    const accounts = await res.json();
    expect(accounts.length).toBeGreaterThan(0);
    expect(Object.keys(accounts[0]).sort()).toEqual(["id", "name", "sortOrder"]);
    await expect(button(record.method)).toHaveCount(0);
    await expect(button(record.review)).toBeDisabled();
    await button(record.account).click();
    await cashier.getByRole("option", { name: accounts[0].name, exact: true }).click();
    await cashier.getByRole("dialog").last().getByLabel(record.amount, { exact: true }).fill("15");
    await button(record.review).click();
    const result = cashier.waitForResponse(r => r.url().endsWith("/payments") && r.request().method() === "POST");
    await button(record.confirm).click();
    const response = await result;
    expect(response.request().postDataJSON()).toMatchObject({ method: "Cash", amount: 15, moneyAccountId: accounts[0].id });
    expect(response.ok()).toBeTruthy();
    expect(await response.json()).toMatchObject({ paidAmount: 15, status: "New" });
    await cashier.goto("/ar/admin/orders?q=" + reference);
    await button(reference).click();
    await expect(button(record.pickup)).toBeVisible();
    await expect(button(record.button)).toHaveCount(0);
    await expect(button(ar.admin.orders.refund.start)).toHaveCount(0);
    await expect(cashier.getByText(ar.admin.orders.payment.waiversTitle)).toHaveCount(0);
    expect(vaultRequests).toEqual([]);
  } finally {
    await api.dispose();
    await cashier.close();
  }
});
