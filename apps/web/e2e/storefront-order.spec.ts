import { expect, test, type Page } from "@playwright/test";
import { newApi } from "./support/api";
import { ar } from "./support/copy";
import { SIGNED_OUT } from "./support/env";
import { uniqueEmail, uniqueName, uniquePhone } from "./support/names";
import { signIn } from "./support/sign-in";

test.use({ storageState: SIGNED_OUT });

async function reachPayment(page: Page) {
  const api = await newApi();
  // Exercise the signed-in flow regardless of whether guest checkout is enabled.
  try {
    await signIn(page, api, uniqueEmail(), "/products");
  } finally {
    await api.dispose();
  }
  await expect(page).toHaveURL(/\/products$/);

  const card = page.getByRole("article").filter({ has: page.getByRole("button", { name: ar.cart.add }) }).first();
  const link = card.getByRole("link").first();
  const model = (await link.innerText()).trim();
  await link.click();
  // Readable product address: the model name as a slug, no MA code.
  await expect(page).toHaveURL(/\/p\/[a-z0-9]+(?:-[a-z0-9]+)*$/);
  await expect(page.getByRole("heading", { level: 1, name: model })).toBeVisible();

  await page.getByRole("button", { name: ar.cart.add, exact: true }).first().click();
  await expect(page.getByRole("button", { name: ar.site.toast.viewCart })).toBeVisible();

  await page.goto("/ar/cart");
  await expect(page.getByText(model).first()).toBeVisible();
  await page.getByRole("link", { name: ar.cart.checkout }).click();

  await page.getByRole("textbox", { name: ar.checkout.customer.name, exact: true }).fill(uniqueName("عميل اختبار"));
  await page.getByRole("textbox", { name: ar.checkout.customer.phone, exact: true }).fill(uniquePhone());
  await page.getByRole("button", { name: ar.checkout.wizard.continueDelivery }).click();
  await page.getByRole("radio", { name: /^الاستلام من المتجر/ }).check({ force: true });
  await page.getByRole("button", { name: ar.checkout.wizard.continuePayment }).click();
  return model;
}

test("a new customer orders a part for pickup and follows it from the tracking link", async ({ page }) => {
  const model = await reachPayment(page);
  await page.getByRole("radio", { name: ar.checkout.payment.methods.CashOnDelivery }).check({ force: true });
  await page.getByRole("checkbox", { name: /^أوافق على/ }).check({ force: true });
  await page.getByRole("button", { name: ar.checkout.summary.confirm }).click();

  await expect(page).toHaveURL(/\/checkout\/success/);
  await expect(page.getByRole("heading", { level: 1, name: ar.orderSuccess.title })).toBeVisible();
  await expect(page.getByText(model).first()).toBeVisible();
  await page.getByRole("link", { name: ar.orderSuccess.track }).click();

  await expect(page).toHaveURL(/\/t\//);
  await expect(page.getByRole("heading", { level: 1, name: ar.tracking.headings.New })).toBeVisible();
  await expect(page.getByText(model).first()).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
  await page.goto("/ar/account");
  await page.locator('a[href*="/account/orders/"]').filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/account\/orders\//);
  await expect(page.getByText(model).first()).toBeVisible();
  const cancel = ar.account.order.cancel;
  const open = page.getByRole("button", { name: cancel.button, exact: true });
  await open.click();
  const dialog = page.getByRole("dialog", { name: cancel.title });
  await dialog.getByRole("button", { name: cancel.keep, exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 760 });
  const brand = page.locator("header a").filter({ hasText: "Mohamed Ali" }).filter({ visible: true }).first();
  await expect(brand).toBeVisible();
  expect(await brand.evaluate(link => link.scrollWidth - link.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.locator("html").evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
});

test("failed receipt upload leaves one confirmed order with a tracking link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 870 });
  await reachPayment(page);
  let orders = 0;
  let uploads = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/v1/orders") orders++;
  });
  await page.route("**/transfer-receipt", async (route) => {
    uploads++;
    await route.fulfill({ status: 503, json: {} });
  });
  const select = (value: string) => page.locator('input[name="paymentMethod"][value="' + value + '"]').check({ force: true });
  await select("InstaPay");
  const image = await page.screenshot();
  const upload = () => page.locator('main input[type="file"]').first().setInputFiles({
    name: "trial.png", mimeType: "image/png", buffer: image
  });
  await upload();
  await expect(page.getByText("trial.png")).toBeVisible();
  await select("CashOnDelivery");
  await select("InstaPay");
  await expect(page.getByText("trial.png")).toHaveCount(0);
  await upload();
  await page.getByRole("checkbox", { name: /^أوافق على/ }).check({ force: true });
  await page.getByRole("button", { name: ar.checkout.summary.confirm }).click();
  await expect(page.getByText(ar.orderSuccess.receiptFailed, { exact: true })).toBeVisible();
  await expect(page.getByText(ar.orderSuccess.receiptSent)).toHaveCount(0);
  await expect(page.getByRole("link", { name: ar.orderSuccess.track })).toBeVisible();
  expect(orders).toBe(1);
  expect(uploads).toBe(1);
});
