import { expect, test, type Page } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { ar, en } from "./support/copy";

test.use({ storageState: { cookies: [], origins: [] } });

const path = "**/api/v1/admin/retail";
const returnId = "0f6e64ce-2577-4c25-9bf8-980d6e8c641c";
const orderId = "cb702aac-c5ab-49b5-90aa-b9e50d8fc573";
const unitId = "73f62ef4-46fa-4dd5-9db2-d2616c9442a8";
const inspectedAt = "2026-12-19T10:00:00Z";
const cashId = "14726f01-fa43-4d47-8426-80c92924d1fc";
const bankId = "884e340e-7426-447f-921e-d67fde51bb51";
const returns = ar.admin.returns;

async function staff(page: Page, permissions: string[]) {
  await page.route("**/api/v1/admin/badges*", (route) => route.fulfill({ json: { orders: 0, requests: null, asOf: inspectedAt } }));
  await page.route("**/api/v1/identity/me", (route) => route.fulfill({ json: {
    username: "phase07-review", fullName: "Review staff", email: "phase07@example.test",
    phoneNumber: null, avatarStorageKey: null, isEmailVerified: true, roles: ["Review"], permissions
  } satisfies Schemas["CurrentIdentityUser"] }));
}

async function pendingReturn(page: Page, refundAmount: number) {
  await page.route(path + "/returns?*", (route) => route.fulfill({ json: [{
    id: returnId, orderId, unitId, createdAtUtc: inspectedAt, status: "PendingInspection",
    category: "Damaged", refundAmount, reason: "Screen QA", rowVersion: 5, canReject: true
  }] }));
}

test("paid inspection selects an active vault and retries with the emailed step-up header", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await staff(page, ["Sales.ViewOrders", "Sales.ProcessReturn", "Finance.ViewVaults", "Finance.Disburse"]);
  await pendingReturn(page, 200);
  await page.route(path + "/money/accounts", (route) => route.fulfill({ json: [
    { id: cashId, name: "Cash desk", balance: 1000, isActive: true },
    { id: bankId, name: "Inactive account", balance: 1000, isActive: false }
  ] }));
  await page.route("**/api/v1/identity/step-up/request", (route) => route.fulfill({ json: {} }));
  const submissions: { code?: string; data: unknown }[] = [];
  await page.route(path + `/returns/${returnId}/inspect`, (route) => {
    const request = route.request();
    const code = request.headers()["x-step-up-code"];
    submissions.push({ code, data: request.postDataJSON() });
    return code === "123456" ? route.fulfill({ json: { id: returnId } }) : route.fulfill({
      status: 403, json: { title: "Verification required", status: 403, errors: { stepUpCode: ["Verification required"] } }
    });
  });
  await page.goto("/ar/admin/returns");
  await page.getByRole("button", { name: returns.inspect.action, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: returns.inspect.title });
  const confirm = dialog.getByRole("button", { name: returns.inspect.confirm, exact: true });
  const account = dialog.getByLabel(returns.inspect.account);
  await expect(account.locator("option")).toHaveCount(2);
  await expect(account).toHaveValue("");
  await expect(confirm).toBeDisabled();
  await account.selectOption(cashId);
  await dialog.getByLabel(returns.inspect.notes).fill("Checked");
  await confirm.click();
  const stepUp = page.getByRole("dialog", { name: ar.account.stepUp.title });
  await stepUp.getByRole("button", { name: ar.account.stepUp.send, exact: true }).click();
  await stepUp.locator("input[name=stepUpCode]").fill("123456");
  await stepUp.getByRole("button", { name: ar.account.stepUp.confirm, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(submissions.map(({ code }) => code)).toEqual([undefined, "123456"]);
  expect(submissions[1]?.data).toEqual(submissions[0]?.data);
  expect(submissions[1]?.data).toEqual({ condition: "Used", refundAccountId: cashId, notes: "Checked", rowVersion: 5 });
});

test("sales staff can reject a paid return and can inspect a zero refund without loading vaults", async ({ page }) => {
  await staff(page, ["Sales.ViewOrders", "Sales.ProcessReturn"]);
  await pendingReturn(page, 200);
  let accountRequests = 0;
  await page.route(path + "/money/accounts", (route) => {
    accountRequests++;
    return route.fulfill({ json: [] });
  });
  await page.goto("/ar/admin/returns");
  await expect(page.getByText(returns.inspect.financeRequired).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: returns.inspect.action, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: returns.reject.action, exact: true })).toBeVisible();
  await pendingReturn(page, 0);
  await page.route(path + `/returns/${returnId}/inspect`, (route) => {
    expect(route.request().postDataJSON().refundAccountId).toBeNull();
    expect(route.request().headers()["x-step-up-code"]).toBeUndefined();
    return route.fulfill({ json: { id: returnId } });
  });
  await page.reload();
  await page.getByRole("button", { name: returns.inspect.action, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: returns.inspect.title });
  await expect(dialog.getByLabel(returns.inspect.account)).toHaveCount(0);
  await dialog.getByRole("button", { name: returns.inspect.confirmWithoutRefund, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(accountRequests).toBe(0);
});

for (const locale of ["en", "ar"] as const) {
  test(`stock adjustment role can relist a returned unit in ${locale}`, async ({ page }) => {
    const arabic = locale === "ar";
    const t = (arabic ? ar : en).admin.inventory.stockReview;
    await page.setViewportSize({ width: arabic ? 360 : 1440, height: 800 });
    await page.emulateMedia({ colorScheme: arabic ? "dark" : "light", reducedMotion: "reduce" });
    await staff(page, ["Inventory.StockAdjust"]);
    const original = { id: cashId, code: "MA-0099", condition: "New", modelName: "Review GPU", rowVersion: 8, price: 1000 };
    const used = { id: bankId, code: "MA-0100", condition: "Used", modelName: "Review GPU", rowVersion: 9, price: 875 };
    const entry = { returnId, unitId, rowVersion: 5, modelName: original.modelName,
      sourceStockItemCode: original.code, inspectionCondition: "Open Box", inspectedAtUtc: inspectedAt };
    let completed = false;
    await page.route(path + "/returns/stock-review?*", (route) => route.fulfill({ json: {
      items: completed ? [] : [entry], total: completed ? 0 : 1, page: 1, pageSize: 50
    } }));
    await page.route(path + `/returns/${returnId}/relist-options`, (route) => route.fulfill({ json: {
      returnId, rowVersion: 5, original, matches: [used]
    } }));
    await page.route(path + `/returns/${returnId}/relist`, (route) => {
      expect(route.request().postDataJSON()).toEqual({
        rowVersion: 5, templateStockItemId: arabic ? original.id : used.id,
        templateRowVersion: arabic ? original.rowVersion : used.rowVersion, price: arabic ? 750.25 : used.price
      });
      completed = true;
      return route.fulfill({ json: { returnId, unitId, stockItemId: orderId, stockItemCode: "MA-0101", price: 875 } });
    });
    await page.goto(`${arabic ? "/ar" : ""}/admin/stock-review`);
    await expect(page.getByRole("heading", { name: t.title })).toBeVisible();
    await page.getByRole("button", { name: t.action, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: t.dialogTitle });
    const select = dialog.getByLabel(t.template);
    const price = dialog.getByLabel(t.price);
    const create = dialog.getByRole("button", { name: t.confirm, exact: true });
    await expect(create).toBeDisabled();
    await select.selectOption(used.id);
    await expect(dialog.getByText(t.listedPrice)).toBeVisible();
    await expect(price).toHaveCount(0);
    if (arabic) {
      await select.selectOption(original.id);
      await price.fill("٠");
      await expect(create).toBeDisabled();
      await price.fill("٧٥٠٫٢٥");
    }
    expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await dialog.getByRole("button", { name: arabic ? t.confirm : t.confirmListedPrice, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(t.doneHint)).toBeVisible();
    await expect(page.getByText(t.empty, { exact: true }).filter({ visible: true })).toBeVisible();
    expect(await page.locator("html").evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  });
}
