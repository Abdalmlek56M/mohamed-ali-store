import { expect, test, type Page } from "@playwright/test";
import { newApi } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL, OWNER_EMAIL, SIGNED_OUT } from "./support/env";
import { uniqueEmail, uniqueName, uniquePhone } from "./support/names";
import { sellAtCounter } from "./support/pos";
import { receivePublishedUnit } from "./support/published-unit";
import { signIn } from "./support/sign-in";

// Use --no-deps against a pre-seeded disposable preview. The fixture creates a receipt and a real sale.
test.use({ storageState: SIGNED_OUT, actionTimeout: 10_000 });
test.skip(process.env.P12_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
  !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Isolated Phase 12 preview only");

async function reachCheckoutConfirmation(customer: Page, slug: string) {
  await customer.goto(`/ar/p/${slug}`);
  const panel = customer.locator(".mas-product-detail");
  await expect(panel).toHaveAttribute("data-mas-stock", "in");
  await expect(panel).toHaveAttribute("data-mas-price", "1500");
  await panel.getByRole("button", { name: ar.cart.add, exact: true }).click();
  await expect(customer.getByRole("button", { name: ar.site.toast.viewCart })).toBeVisible();
  await customer.goto("/ar/checkout");
  await customer.getByRole("textbox", { name: ar.checkout.customer.name, exact: true }).fill(uniqueName("عميل اختبار"));
  await customer.getByRole("textbox", { name: ar.checkout.customer.phone, exact: true }).fill(uniquePhone());
  await customer.getByRole("button", { name: ar.checkout.wizard.continueDelivery }).click();
  await customer.locator('input[name="fulfillment"][value="Pickup"]').check({ force: true });
  await customer.getByRole("button", { name: ar.checkout.wizard.continuePayment }).click();
}

test("an open checkout follows a real price update and loses confirmation when POS sells the last unit", async ({ page: owner, browser }) => {
  test.setTimeout(180_000);
  const inbox = await newApi();
  const customerContext = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 360, height: 800 } });
  try {
    await signIn(owner, inbox, OWNER_EMAIL);
    await expect(owner).toHaveURL(url => /^\/ar\/admin(?:\/|$)/.test(url.pathname));
    const { item, apiPath, href } = await receivePublishedUnit(owner);
    const customer = await customerContext.newPage();
    await signIn(customer, inbox, uniqueEmail("p12"), "/products");
    await expect(customer).toHaveURL(url => url.pathname === "/ar/products");
    await reachCheckoutConfirmation(customer, item.slug);
    const confirm = customer.getByRole("button", { name: ar.checkout.summary.confirm, exact: true });
    const line = customer.getByRole("main").getByRole("listitem").filter({ hasText: item.modelName });
    await expect(confirm).toBeEnabled();
    await expect(line.getByText("1,500", { exact: true })).toBeVisible();

    await owner.goto(href);
    await owner.getByLabel(ar.admin.inventory.form.price, { exact: true }).fill("1750");
    const saved = owner.waitForResponse(response => new URL(response.url()).pathname === apiPath && response.request().method() === "PUT");
    await owner.getByRole("button", { name: ar.admin.inventory.form.save, exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await expect(line.getByText("1,750", { exact: true })).toBeVisible({ timeout: 12_000 });
    await expect(line.getByText("1,500", { exact: true })).toHaveCount(0);
    await expect(confirm).toBeEnabled();

    await sellAtCounter(owner, item.code);
    await expect(customer.getByText(ar.checkout.removedNotice, { exact: true })).toBeVisible({ timeout: 12_000 });
    await expect(customer.getByRole("heading", { name: ar.checkout.empty, exact: true })).toBeVisible();
    await expect(confirm).toHaveCount(0);
    await expect(customer).toHaveURL(/\/ar\/checkout$/);
  } finally {
    await customerContext.close();
    await inbox.dispose();
  }
});
