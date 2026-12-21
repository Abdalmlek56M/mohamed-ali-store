import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("a delayed barcode result preserves the next query and an orders filter survives clearing search", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  let compared = false;
  const overrides: (number | null)[] = [];
  let scans = 0;
  let lookups = 0;
  await page.route("**/api/v1/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let json: unknown = [];
    if (path.endsWith("/identity/me")) json = { permissions: ["Sales.CreatePOS", "Sales.ViewOrders"], username: "demo", fullName: "Demo", roles: ["Staff"] };
    if (path.endsWith("/identity/antiforgery")) json = { requestToken: "fixture" };
    if (path.endsWith("/shipping-rates")) json = { governorates: [] };
    if (path.endsWith("/store/items")) {
      if (url.searchParams.get("search") === "MA-0001") {
        scans++;
        await waiting;
      }
      if (url.searchParams.get("search") === "Ryzen") lookups++;
      json = { items: [{ code: "MA-0001", modelName: "Ryzen", condition: "New", available: 2, prices: { alone: 50, withBoard: 50, inBuild: 50 } }] };
    }
    if (path.endsWith("/preview")) {
      const { quantity, salePrice } = route.request().postDataJSON().items[0];
      overrides.push(salePrice);
      const { previousPhone, customer, expectedSubtotal, expectedCouponDiscount } = route.request().postDataJSON();
      const changed = customer?.phone === "01022222222";
      if (changed && previousPhone === "01011111111" && expectedSubtotal === 90 && expectedCouponDiscount === 0) compared = true;
      const unit = salePrice ?? (changed ? 44 : 45);
      json = { lines: [{ name: "Ryzen", code: "MA-0001", quantity, shownPrice: 50, salePrice: unit, offerUnitPrice: salePrice == null ? unit : null, cost: null, belowCost: false }],
        evaluatedPhone: customer?.phone, requiresConfirmation: changed && expectedSubtotal === 90,
        warnings: [], linesTotal: 50 * quantity, total: unit * quantity, subtotal: unit * quantity,
        discount: (50 - unit) * quantity, offerDiscountTotal: (50 - unit) * quantity, staffDiscount: 0,
        deliveryFee: 0, costTotal: null, profit: null, returningToStock: [] };
    }
    return route.fulfill({ json });
  });
  await page.goto("/ar/cashier");
  const search = page.getByRole("searchbox", { name: ar.admin.pos.picker.search });
  await search.fill("MA-0001");
  await search.press("Enter");
  await expect.poll(() => scans).toBe(1);
  await search.fill("Ryzen");
  await expect.poll(() => lookups).toBe(1);
  release();
  await expect(page.getByRole("button", { name: ar.admin.pos.mobile.openCart })).toBeVisible();
  await expect(search).toHaveValue("Ryzen");
  expect(scans).toBe(1);
  const add = page.getByRole("button", { name: ar.admin.pos.picker.add, exact: true });
  await expect(page.getByText(ar.admin.pos.picker.inCart.replace("{count}", "1"))).toBeVisible();
  await add.click();
  await expect(page.getByText(ar.admin.pos.picker.inCart.replace("{count}", "2"))).toBeVisible();
  await expect(add).toBeDisabled();
  await expect(page.getByRole("searchbox", { name: ar.admin.pos.picker.search })).toBeVisible();
  const workspace = page.getByRole("tablist", { name: ar.cashier.tabsLabel });
  const tabs = workspace.getByRole("tab");
  await tabs.first().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: ar.cashier.pickup.title })).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.press("Space");
  await expect(page.getByRole("searchbox", { name: ar.cashier.lookup.label })).toBeVisible();
  const filters = page.getByRole("tablist", { name: ar.cashier.lookup.label }).getByRole("tab");
  await filters.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(filters.last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(filters.last()).toHaveAttribute("aria-selected", "true");
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
  await tabs.last().focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(search).toHaveValue("Ryzen");
  await expect(page.getByText(ar.admin.pos.picker.inCart.replace("{count}", "2"))).toBeVisible();
  await page.getByRole("button", { name: ar.admin.pos.mobile.openCart }).click();
  const price = page.getByLabel(ar.admin.pos.cart.saleOf.replace("{name}", "MA-0001"), { exact: true });
  await expect(price).toHaveAttribute("placeholder", "45");
  expect(overrides.at(-1)).toBeNull();
  await price.fill("50");
  await expect.poll(() => overrides.at(-1)).toBe(50);
  await expect(page.getByText(ar.admin.pos.cart.manual, { exact: true })).toBeVisible();
  await price.clear();
  await expect(price).toHaveAttribute("placeholder", "45");
  expect(overrides.at(-1)).toBeNull();
  await expect(price).not.toHaveAttribute("aria-invalid", "true");
  const pos = ar.admin.pos;
  await expect(page.getByText(pos.cart.offer, { exact: true })).toBeVisible();
  await page.getByLabel(pos.customer.name, { exact: true }).fill("عميل تجريبي");
  const phone = page.getByLabel(pos.customer.phone, { exact: true });
  await phone.fill("01011111111");
  await expect(price).toHaveAttribute("placeholder", "45");
  await phone.fill("01022222222");
  await expect(price).toHaveAttribute("placeholder", "44");
  expect(compared).toBe(true);
  await page.getByRole("button", { name: pos.mobile.review, exact: true }).click();
  const confirm = page.getByRole("button", { name: pos.summary.confirm, exact: true });
  await expect(confirm).toBeDisabled();
  await expect(page.getByText(pos.summary.offers, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: pos.summary.acceptPrice, exact: true }).click();
  await expect(confirm).toBeEnabled();
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
  expect(errors).toEqual([]);
  await page.goto("/ar/admin/orders?q=Ryzen");
  const orders = ar.admin.orders;
  const status = page.getByRole("combobox", { name: orders.tabsLabel });
  await status.selectOption("New");
  await expect(page).toHaveURL(/status=New/);
  await page.getByRole("button", { name: ar.ds.clear + " · " + orders.search }).click();
  await expect(page).not.toHaveURL(/q=Ryzen/);
  await expect(status).toHaveValue("New");
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
});
