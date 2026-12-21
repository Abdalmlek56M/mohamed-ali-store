import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { getJson, newApi } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL, OWNER_EMAIL, SIGNED_OUT } from "./support/env";
import { uniqueName, uniquePhone } from "./support/names";
import { signIn } from "./support/sign-in";

// Use --no-deps against a pre-seeded disposable preview. The test consumes one stock unit.
test.use({ storageState: SIGNED_OUT, viewport: { width: 360, height: 800 }, actionTimeout: 10_000 });
test.skip(process.env.A12_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
  !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Isolated A12 preview only");

test("mobile cashier preserves the draft when going back from payment and records a cash sale", async ({ page }) => {
  test.setTimeout(120_000);
  const inbox = await newApi();
  try {
    await signIn(page, inbox, OWNER_EMAIL, "/cashier");
    await expect(page).toHaveURL(/\/ar\/cashier$/);
  } finally {
    await inbox.dispose();
  }

  const { items } = await getJson<Schemas["PagedResultOfStockItemAdminView"]>(page.request,
    "/api/v1/admin/retail/stock-items?inStock=true&pageSize=50");
  const item = items.find(({ availableCount, prices }) =>
    availableCount > 0 && prices.alone > 1 && prices.withBoard > 1 && prices.inBuild > 1);
  if (!item) throw new Error("The isolated preview must contain an available priced stock item.");

  const pos = ar.admin.pos;
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const checkWidth = async (step: string) => {
    const overflow = await page.locator("html").evaluate((node) => node.scrollWidth - node.clientWidth);
    expect(overflow, `Horizontal overflow at ${step}`).toBeLessThanOrEqual(0);
  };

  const search = page.getByRole("searchbox", { name: pos.picker.search });
  const quote = "**/api/v1/admin/retail/pos/preview";
  await page.route(quote, route => route.abort());
  await search.fill(item.code);
  await page.getByRole("listitem").filter({ hasText: item.code }).getByRole("button", { name: pos.picker.add, exact: true }).click();
  await expect(button(pos.mobile.openCart)).toBeVisible();
  await expect(page.getByText(pos.mobile.unavailable, { exact: true })).toBeVisible();
  await checkWidth("failed preview");
  await page.unroute(quote);
  const recovered = page.waitForResponse(quote);
  await button(ar.admin.kit.retry).click();
  expect((await recovered).ok()).toBe(true);
  await expect(page.getByText(pos.mobile.unavailable, { exact: true })).toBeHidden();
  await checkWidth("item picker");

  await button(pos.mobile.openCart).click();
  await expect(page.getByRole("heading", { name: pos.mobile.details, exact: true })).toBeVisible();
  const customerName = uniqueName("QA Counter Customer");
  const customerPhone = uniquePhone();
  const name = page.getByRole("textbox", { name: pos.customer.name, exact: true });
  const phone = page.getByRole("textbox", { name: pos.customer.phone, exact: true });
  const price = page.getByLabel(pos.cart.saleOf.replace("{name}", item.code), { exact: true });
  await expect(price).toHaveAttribute("placeholder", /^[1-9]\d*(?:\.\d+)?$/);
  await name.fill(customerName);
  await phone.fill(customerPhone);
  await checkWidth("customer details");

  await button(pos.mobile.review).click();
  await expect(page.getByRole("heading", { name: pos.mobile.payment, exact: true })).toBeVisible();
  const cash = button(ar.admin.orders.methods.Cash);
  const amount = page.getByRole("textbox", { name: pos.payments.amount, exact: true });
  const settled = page.getByText(pos.payments.settled, { exact: true });
  await cash.click();
  await button(pos.payments.fill).click();
  await expect(settled).toBeVisible();
  const paid = await amount.inputValue();
  expect(Number(paid)).toBeGreaterThan(0);
  await checkWidth("payment");

  await button(pos.mobile.backDetails).click();
  await expect(name).toHaveValue(customerName);
  await expect(phone).toHaveValue(customerPhone);
  await expect(price).toBeVisible();
  await checkWidth("reopened customer details");
  await button(pos.mobile.review).click();
  await expect(cash).toHaveAttribute("aria-pressed", "true");
  await expect(amount).toHaveValue(paid);
  await expect(settled).toBeVisible();
  await checkWidth("reopened payment");
  await expect(button(pos.payments.fill)).toBeDisabled();
  await amount.fill("1");
  await button(pos.payments.add).click();
  const split = page.getByRole("list", { name: pos.payments.methods }).getByRole("listitem").last();
  await split.getByRole("button", { name: ar.admin.orders.methods.InstaPay, exact: true }).click();
  await button(pos.payments.fill).click();
  await expect(amount.first()).toHaveValue("1");
  await expect(amount.last()).toHaveValue(String(Math.round((Number(paid) - 1) * 100) / 100));
  await expect(settled).toBeVisible();
  await checkWidth("split payment");
  await split.getByRole("button", { name: pos.payments.remove }).click();
  await button(pos.payments.fill).click();
  await expect(amount).toHaveValue(paid);

  const sale = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/admin/retail/pos/sales" &&
    response.request().method() === "POST");
  await button(pos.summary.confirm).click();
  const response = await sale;
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({
    status: "Confirmed", customerName, phoneNumber: customerPhone,
    paidAmount: Number(paid), remaining: 0, payments: [{ method: "Cash", amount: Number(paid) }]
  });
  await expect(page.getByRole("heading", { name: pos.sold.confirmed, exact: true })).toBeVisible();
  await checkWidth("sale confirmation");
});
