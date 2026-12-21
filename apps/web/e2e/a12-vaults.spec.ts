import { expect, test, type Page } from "@playwright/test";
import { ar, en } from "./support/copy";
import { SIGNED_OUT } from "./support/env";

test.use({ storageState: SIGNED_OUT });

// A role and balances for UI checks only. No transfer should reach the server.
const accountName = (index: number) => "Warehouse" + "X".repeat(48) + "-" + index;
const accounts = Array.from({ length: 7 }, (_, index) => ({
  id: `00000000-0000-4000-8000-00000000000${index}`,
  name: accountName(index),
  kind: "Cash", isActive: index !== 6, balance: 12700.25
}));

async function openVaults(page: Page, prefix: string, disburse: boolean) {
  let writes = 0;
  await page.route("**/api/v1/identity/me", route => route.fulfill({ json: {
    username: "qa", fullName: "QA", roles: ["Staff"],
    permissions: disburse ? ["Finance.ViewVaults", "Finance.Disburse"] : ["Finance.ViewVaults"]
  } }));
  await page.route("**/api/v1/admin/retail/money/**", route => {
    if (route.request().method() !== "GET") {
      writes++;
      return route.abort();
    }
    return route.fulfill({ json: accounts });
  });
  await page.goto(prefix + "/admin/accounts");
  await expect(page.getByText(accountName(0), { exact: true }).filter({ visible: true }).first()).toBeVisible();
  return () => writes;
}

test("vault viewers can read long account names without receiving cash controls", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const writes = await openVaults(page, "/ar", false);
  const t = ar.admin.accounts;
  for (const name of [t.transfer.open, t.add, t.edit.replace("{name}", accountName(0)), t.delete.replace("{name}", accountName(0))]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  const name = page.getByText(accountName(0), { exact: true }).filter({ visible: true }).first();
  expect(await name.evaluate(el => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth)).toBe(true);
  expect(writes()).toBe(0);
});

test("Escape closes only the inline picker, leaving the transfer and draft in place", async ({ page }) => {
  const writes = await openVaults(page, "", true);
  const t = en.admin.accounts.transfer;
  const open = page.getByRole("button", { name: t.open, exact: true });
  await open.click();
  const amount = page.locator('input[name="amount"]');
  await amount.fill("16.50");
  const from = page.getByRole("button", { name: t.from, exact: true });
  await from.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(from).toBeFocused();
  await expect(amount).toHaveValue("16.50");
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  expect(writes()).toBe(0);
});

test("keyboard navigation selects a vault and announces the choice without submitting", async ({ page }) => {
  const writes = await openVaults(page, "/ar", true);
  const t = ar.admin.accounts.transfer;
  await page.getByRole("button", { name: t.open, exact: true }).click();
  const from = page.getByRole("button", { name: t.from, exact: true });
  await from.press("ArrowDown");
  const options = page.getByRole("option");
  await expect(options.first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(options.last()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(options.filter({ hasText: accountName(4) })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(from).toBeFocused();
  await expect(from).toHaveAccessibleDescription(new RegExp(accountName(4)));
  await from.press("Space");
  await expect(options.filter({ hasText: accountName(4) })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: t.to, exact: true })).toBeFocused();
  expect(writes()).toBe(0);
});

test("picker search reports no results and Enter cannot confirm a transfer", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const writes = await openVaults(page, "/ar", true);
  const t = ar.admin.accounts.transfer;
  await page.getByRole("button", { name: t.open, exact: true }).click();
  for (const [label, index] of [[t.from, 0], [t.to, 1]] as const) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.getByRole("option", { name: new RegExp(accountName(index)) }).click();
  }
  await page.locator('input[name="amount"]').fill("24");
  const from = page.getByRole("button", { name: t.from, exact: true });
  await from.click();
  const picker = page.getByRole("dialog", { name: t.from, exact: true });
  const search = picker.getByRole("searchbox");
  await search.fill("no such account");
  await search.press("Enter");
  await expect(page.getByRole("dialog", { name: t.confirm.title })).toHaveCount(0);
  await expect(picker.getByRole("status")).toBeVisible();
  await search.fill("-3");
  await search.press("ArrowDown");
  await expect(picker.getByRole("option")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(from).toBeFocused();
  await expect(from).toContainText(accountName(3));
  expect(writes()).toBe(0);
});

test("rotating with the account picker open preserves search, focus and the transfer draft", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const writes = await openVaults(page, "/ar", true);
  const t = ar.admin.accounts.transfer;
  await page.getByRole("button", { name: t.open, exact: true }).click();
  const amount = page.locator('input[name="amount"]');
  await amount.fill("12.25");
  const from = page.getByRole("button", { name: t.from, exact: true });
  await from.click();
  const picker = page.getByRole("dialog", { name: t.from, exact: true });
  const search = picker.getByRole("searchbox");
  await search.fill("-2");
  await expect(picker.getByRole("option")).toHaveCount(1);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(picker).toBeVisible();
  await expect(search).toHaveValue("-2");
  await expect(search).toBeFocused();
  await picker.getByRole("option").click();
  await expect(from).toBeFocused();
  await expect(from).toContainText(accountName(2));
  await expect(amount).toHaveValue("12.25");
  expect(writes()).toBe(0);
});

for (const [copy, prefix, width] of [[ar, "/ar", 320], [en, "", 1440]] as const) {
  test(`long vault names fit confirmation and Escape returns to the draft at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    const writes = await openVaults(page, prefix, true);
    const t = copy.admin.accounts.transfer;
    const open = page.getByRole("button", { name: t.open, exact: true });
    await open.click();
    for (const [label, index] of [[t.from, 0], [t.to, 1]] as const) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await expect(page.getByRole("option", { name: new RegExp(accountName(6)) })).toHaveCount(0);
      await page.getByRole("option", { name: new RegExp(accountName(index)) }).click();
    }
    const amount = page.locator('input[name="amount"]');
    await amount.fill("12.25");
    const review = page.getByRole("button", { name: t.save, exact: true });
    await review.click();
    const confirm = page.getByRole("dialog", { name: t.confirm.title, exact: true });
    await expect(confirm).toContainText(accountName(0));
    await expect(confirm).toContainText(accountName(1));
    expect(await confirm.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(review).toBeFocused();
    await expect(amount).toHaveValue("12.25");
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
    expect(writes()).toBe(0);
  });
}
