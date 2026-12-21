import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("budget guidance survives a failed next page and a filter round trip", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const pages: number[] = [];
  const { options, workspace } = ar.builder;
  await page.route("**/api/v1/identity/antiforgery", route => route.fulfill({ json: { requestToken: "fixture" } }));
  await page.route("**/api/v1/builder/options", route => {
    const { page: number, condition } = route.request().postDataJSON();
    pages.push(number);
    if (pages.length === 2 || condition === "New") return route.fulfill({ status: 503, json: { title: "Offline" } });
    const price = number === 1 ? 4000 : 3500;
    const item = {
      condition: "New", available: 1, code: "MA-000" + number, modelName: number === 1 ? "Ryzen 9 7900X" : "Ryzen 7 1800X",
      prices: { alone: price, inBuild: price }, specs: { socket: number === 1 ? "AM5" : "AM4" }
    };
    return route.fulfill({ json: { total: 2, items: [{ item, isAvailable: true, isCompatible: true, issues: [] }] } });
  });
  await page.goto("/ar/builder");
  await page.getByRole("button", { name: workspace.budgetToggle, exact: true }).click();
  await page.getByPlaceholder(workspace.budget).fill("12,34");
  await expect(page.getByText(workspace.invalidBudget)).toBeVisible();
  await page.getByPlaceholder(workspace.budget).fill("٣٨٠٠");
  await expect(page.getByText(workspace.invalidBudget)).toHaveCount(0);
  await page.getByRole("button", { name: workspace.next.replace("{slot}", "معالج"), exact: true }).click();
  const dialog = page.getByRole("dialog");
  const gap = dialog.getByText(options.budgetGap.split("{amount}")[0]!.trim(), { exact: false });
  await expect(gap).toBeVisible();
  await expect(dialog.getByText(workspace.suggested)).toHaveCount(0);
  await dialog.getByRole("button", { name: options.more }).click();
  await expect(dialog.getByText("Ryzen 9 7900X")).toBeVisible();
  await dialog.getByRole("button", { name: options.retry }).click();
  await expect(dialog.getByText(workspace.suggested)).toBeVisible();
  await expect(gap).toHaveCount(0);
  await expect(dialog.getByText("Ryzen 7 1800X")).toBeVisible();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: ar.ds.new, exact: true }).click();
  await expect(dialog.getByRole("button", { name: options.retry })).toBeVisible();
  await dialog.getByRole("button", { name: options.all, exact: true }).click();
  await expect(gap).toBeVisible();
  expect(pages).toEqual([1, 2, 2, 1, 1]);
});
