import { expect, test } from "@playwright/test";
import { getJson } from "./support/api";
import { ar, en } from "./support/copy";
import { BASE_URL } from "./support/env";
import { approve } from "./support/step-up";
import type { CustomerPage } from "../src/features/admin/customers/customers-api";

test("review duplicate accounts on desktop, then merge on mobile with explicit consent and a fresh code", async ({ page }) => {
  test.skip(process.env.E2E_ISOLATED_MERGE !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
    "Closes a seeded account in a disposable local preview only");
  test.setTimeout(175_000);
  const endpoint = "/api/v1/admin/customers";
  const lookup = (email: string) => getJson<CustomerPage>(page.request, endpoint + "?search=" + encodeURIComponent(email));
  const demo = async (email: string) => {
    const matches = (await lookup(email)).items.filter(row => row.customer.email === email);
    if (matches.length !== 1 || !matches[0]) throw new Error("Expected one matching seeded customer.");
    return matches[0].customer;
  };
  const target = await demo("demo1@example.com");
  const source = await demo("demo2@example.com");
  for (const mobile of [false, true]) {
    const width = mobile ? 360 : 1440;
    const t = (mobile ? ar : en).admin.customers.merge;
    await page.setViewportSize({ width, height: 800 });
    await page.goto((mobile ? "/ar" : "") + "/admin/customers/" + target.id);
    await page.getByRole("button", { name: t.title }).click();
    const dialog = page.getByRole("dialog", { name: t.title });
    await dialog.getByRole("searchbox", { name: t.search }).fill(source.email);
    await dialog.getByRole("button").filter({ hasText: source.email }).click();
    await expect(dialog.getByText(target.email, { exact: true })).toBeVisible();
    await expect(dialog.getByText(source.email, { exact: true })).toBeVisible();
    const next = dialog.getByRole("button", { name: t.continue });
    await expect(next).toBeDisabled();
    await dialog.getByRole("checkbox").check();
    await expect(next).toBeEnabled();
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    if (!mobile) {
      await dialog.getByRole("button", { name: t.change }).click();
      await dialog.getByRole("button").filter({ hasText: source.email }).click();
      await expect(next).toBeDisabled();
      await dialog.getByRole("button", { name: en.admin.kit.cancel }).click();
      await expect(dialog).toHaveCount(0);
      continue;
    }
    await next.click();
    // A preceding sensitive operation may still have up to 60 seconds of resend cooldown.
    const [result] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith(endpoint + "/" + target.id + "/merge") && r.request().method() === "POST", { timeout: 100_000 }),
      approve(page)
    ]);
    expect(result.status()).toBe(200);
    expect(result.request().postDataJSON()).toEqual({ sourceAccountId: source.id });
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: target.name, exact: true })).toBeVisible();
    expect((await lookup(source.email)).items).toHaveLength(0);
    expect((await demo(target.email)).id).toBe(target.id);
  }
});
