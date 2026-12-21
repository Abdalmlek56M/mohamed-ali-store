import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("supplier return searches beyond the first 50 and clears the previous unit", async ({ page }) => {
  const t = ar.admin.returns.supplierDialog;
  const sellers = Array.from({ length: 51 }, (_, index) => ({
    id: String(index + 1), name: "Supplier " + (index + 1), phone: "01000000" + String(index + 1).padStart(3, "0")
  }));
  let searchedSeller: string | null = null;
  let writes = 0;
  page.on("request", req => {
    if (req.url().includes("/supplier-returns/units")) searchedSeller = new URL(req.url()).searchParams.get("sellerId");
    if (req.method() === "POST" && req.url().endsWith("/supplier-returns")) writes++;
  });
  await page.route(/\/purchasing\/sellers(\?.*)?$/, route => {
    const query = new URL(route.request().url()).searchParams.get("q") ?? "";
    return route.fulfill({ json: sellers.filter(row => row.phone.includes(query) || row.name.includes(query)).slice(0, 50) });
  });
  await page.route("**/supplier-returns/units*", route => route.fulfill({ json: [{
    unitId: "unit", purchaseId: "purchase", stockItemCode: "TestStock", name: "Test unit", acquisitionCost: 400
  }] }));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/returns?tab=suppliers");
  await page.getByRole("button", { name: t.openAction }).click();
  const dialog = page.getByRole("dialog", { name: t.title });
  await expect(dialog.getByText(t.refine)).toBeVisible();
  const search = dialog.locator('input[name="sellerSearch"]');
  await search.fill("٠٥١");
  const pick = dialog.getByRole("combobox", { name: t.supplier, exact: true });
  await pick.selectOption("51");
  await dialog.getByRole("button", { name: t.searchAction, exact: true }).click();
  await expect(dialog.getByText(/TestStock/)).toBeVisible();
  expect(searchedSeller).toBe("51");
  await search.fill("Supplier 2");
  await pick.selectOption("2");
  await expect(dialog.getByText(/TestStock/)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: t.confirm, exact: true })).toBeDisabled();
  expect(writes).toBe(0);
});
