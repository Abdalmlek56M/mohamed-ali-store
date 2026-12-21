import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";
import { newApi } from "./support/api";
import { BASE_URL } from "./support/env";
import { approve } from "./support/step-up";
import { signIn } from "./support/sign-in";
import { receiveNewPart } from "./support/purchase";
import { sellAtCounter } from "./support/pos";
import { uniqueEmail } from "./support/names";

// Opt in only in a disposable preview. The owner must be able to receive two step-up codes.
const isolated = process.env.E2E_ISOLATED_STAFF === "1" && ["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname);
const t = ar.admin.users;
const c = ar.admin.commissions;

test("an invited purchasing reader can review commissions without managing them or disbursing money", async ({ page, browser }) => {
  test.skip(!isolated, "Disposable local preview and its in-memory inbox required");
  test.setTimeout(185000);
  const role = "Review" + Date.now();
  const email = uniqueEmail("purchasing");
  await page.goto("/ar/admin/users?view=roles&role=new");
  await page.locator('input[name="name"]').fill(role);
  await page.locator('input[name="code"]').fill(role);
  await page.getByRole("checkbox", { name: /Purchasing\.View/ }).check();
  await page.getByRole("button", { name: t.roleEditor.create, exact: true }).click();
  await approve(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/users");
  await page.getByRole("button", { name: t.invite.open, exact: true }).click();
  const invite = page.getByRole("dialog", { name: t.invite.title });
  await invite.getByLabel(t.invite.fullName, { exact: true }).fill("QA Reader");
  await invite.getByLabel(t.invite.email, { exact: true }).fill(email);
  await invite.getByRole("checkbox", { name: new RegExp(role) }).check();
  await invite.getByRole("button", { name: t.invite.submit, exact: true }).click();
  await approve(page);
  await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]{36}$/);
  const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 360, height: 800 }, storageState: { cookies: [], origins: [] } });
  const api = await newApi();
  try {
    const reader = await context.newPage();
    await signIn(reader, api, email, "/admin/commissions");
    await expect(reader).toHaveURL(url => url.pathname.endsWith("/admin/commissions"));
    await expect(reader.getByRole("heading", { name: c.title, exact: true })).toBeVisible();
    await expect(reader.getByRole("button", { name: c.newPerson, exact: true })).toHaveCount(0);
    const people = await reader.request.get("/api/v1/admin/retail/commissions/beneficiaries");
    expect(people.ok()).toBe(true);
    const row = (await people.json())[0];
    if (row) {
      await reader.getByLabel(c.search).fill(row.name);
      await reader.getByText(row.name, { exact: true }).first().click();
      await expect(reader.getByText(c.due, { exact: true })).toBeVisible();
      await expect(reader.getByRole("button", { name: c.pay, exact: true })).toHaveCount(0);
      await expect(reader.getByRole("button", { name: c.editPerson, exact: true })).toHaveCount(0);
    }
  } finally {
    await api.dispose();
    await context.close();
  }
});

test("cashier reviews actual pickup units without seeing serials or editing inventory", async ({ page, browser }) => {
  test.skip(!isolated, "Disposable preview with test inbox required");
  test.setTimeout(160000);
  const email = uniqueEmail("pickup");
  const serial = "SN-" + crypto.randomUUID();
  const recorded = await receiveNewPart(page, { serial });
  const sale = page.waitForResponse(res => res.url().endsWith("/pos/sales") && res.ok());
  await sellAtCounter(page, recorded.code);
  const first = await (await sale).json();
  const missing = await receiveNewPart(page);
  const other = page.waitForResponse(res => res.url().endsWith("/pos/sales") && res.ok());
  await sellAtCounter(page, missing.code);
  const second = await (await other).json();

  await page.goto("/ar/admin/users");
  await page.getByRole("button", { name: t.invite.open, exact: true }).click();
  const invite = page.getByRole("dialog", { name: t.invite.title });
  await invite.getByLabel(t.invite.fullName, { exact: true }).fill("QA Pickup");
  await invite.getByLabel(t.invite.email, { exact: true }).fill(email);
  await invite.getByRole("checkbox", { name: t.builtInRoles.Cashier }).check();
  await invite.getByRole("button", { name: t.invite.submit, exact: true }).click();
  await approve(page);
  await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]{36}$/);
  const context = await browser.newContext({ baseURL: BASE_URL, storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 800 } });
  const api = await newApi();
  try {
    const cashier = await context.newPage();
    await signIn(cashier, api, email, "/cashier");
    await cashier.getByRole("tab", { name: new RegExp(ar.cashier.tabs.pickup) }).click();
    const dialog = cashier.getByRole("dialog");
    const serials = ar.admin.serialReview;
    const open = async (reference: string) => {
      await cashier.getByRole("listitem").filter({ hasText: reference })
        .getByRole("button", { name: ar.cashier.pickup.previewAndHandOver }).click();
      await expect(dialog.getByRole("region", { name: serials.title })).toBeVisible();
      await expect(dialog.getByText(serial, { exact: false })).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: serials.save })).toHaveCount(0);
    };
    await open(first.reference);
    await expect(dialog.getByLabel(serials.absent)).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: ar.cashier.pickup.confirmAction })).toBeEnabled();
    await dialog.getByRole("button", { name: ar.common.close, exact: true }).last().click();
    await open(second.reference);
    await dialog.getByLabel(serials.absent).check();
    const deliver = dialog.getByRole("button", { name: ar.cashier.pickup.confirmAction });
    await expect(deliver).toBeDisabled();
    const reason = "No manufacturer serial on label";
    await dialog.locator('input[name^="reason-"]').fill(reason);
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await deliver.click();
    await expect(dialog).toHaveCount(0);
    const detail = await (await page.request.get("/api/v1/admin/retail/orders/" + second.id)).json();
    expect(detail.order.status).toBe("Delivered");
    expect(detail.units[0].missingSerialReason).toBe(reason);
    expect(detail.units[0].missingSerialRecordedByUserAccountId).toBeTruthy();
  } finally {
    await api.dispose();
    await context.close();
  }
});
