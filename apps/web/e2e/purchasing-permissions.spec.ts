import { expect, test, type Page } from "@playwright/test";
import { ar } from "./support/copy";

// UI fixtures only. Backend authorization and ledger integration are verified independently.
const id = "11111111-1111-4111-8111-111111111111";
const seller = { id, name: "Preview Hardware", phone: "01000000000", kind: "Individual" };
const profile = { seller, totalPaid: 120, totalPurchased: 8600, totalOwed: 8480, purchases: [], purchaseCount: 1 };
const row = { id: "row", modelName: "Demo GPU", quantity: 1, serialNumber: "PREVIEW-SERIAL", unitCost: 8600, price: 9500 };
const options = ar.admin.suppliers;
const actions = ar.admin.purchases.actions;

async function preview(page: Page, permissions: string[]) {
  const calls: string[] = [];
  const purchase = { id, code: "PO-216", seller, total: 8600, remaining: 8480, purchaseDate: "2026-12-18",
    isBillPosted: true, status: "Draft", lines: [row], payFromCash: true, paidAmount: 120, paymentMethod: "Cash", rowVersion: 1 };
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const url = new URL(request.url());
    calls.push(request.method() + " " + url.pathname + url.search);
    const path = url.pathname;
    let json: unknown = {};
    if (path.endsWith("/identity/me")) json = { permissions, username: "demo", email: "qa@example.com", fullName: "Preview", roles: ["Staff"] };
    if (path.endsWith("/shipping-rates")) json = { governorates: [] };
    if (path.endsWith("/profile")) json = profile;
    if (path.endsWith("/purchases/" + id)) json = purchase;
    if (path.endsWith("/purchases")) json = { items: [], page: 1, total: 0, pageSize: 25 };
    if (path.endsWith("/supplier-returns/paged")) {
      const page = Number(url.searchParams.get("page"));
      const pageSize = Number(url.searchParams.get("pageSize"));
      const method = url.searchParams.get("settlement");
      const rows = url.searchParams.get("sellerId") !== id ? [] : Array.from({ length: 305 }, (_, i) => ({
        id: "ret-" + i, sellerId: id, purchaseId: id, purchaseCode: purchase.code, itemName: "Returned GPU " + i,
        serialNumber: row.serialNumber, settlement: ["NewType", "RefundToAccount", "CreditNote", "DeductFromOwed"][i % 4],
        reason: "Demo", createdAtUtc: "2026-12-18T12:00:00Z", refundAmount: 371
      })).filter(row => !method || row.settlement === method);
      const totals = { refundToAccountTotal: 28196, deductFromOwedTotal: 28196, creditNoteTotal: 28196 };
      json = { page, pageSize, items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, totals };
    }
    return route.fulfill({ json });
  });
  return { purchase, calls };
}

test("the supplier profile requests returns on demand and labels only recorded settlements", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { calls } = await preview(page, ["Purchasing.View", "Inventory.ViewCosts", "Inventory.ViewSerials"]);
  await page.goto("/ar/admin/suppliers/" + id);
  const returns = page.getByRole("button", { name: options.activityTabs.returns, exact: true });
  await expect(returns).toBeVisible();
  expect(calls.filter(call => call.includes("/supplier-returns") || call.includes("/shipping-rates"))).toHaveLength(0);
  await returns.click();
  await expect(page.getByText(options.historyReturn.matches.replace("{count}", "305"))).toBeVisible();
  await expect(page.getByText(ar.admin.returns.unknownSettlement).filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "31", exact: true }).click();
  await expect(page.getByText("Returned GPU 304", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole("combobox", { name: options.historyReturn.settlement }).selectOption("CreditNote");
  await expect(page.getByText("Returned GPU 2", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText(ar.admin.returns.unknownSettlement)).toHaveCount(0);
  await expect(page.getByText(row.serialNumber).filter({ visible: true }).first()).toBeVisible();
  expect(calls.filter(call => call.includes("/supplier-returns/paged"))).toHaveLength(3);
  await expect(page.getByText(/28,196/)).toHaveCount(1);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
});

test("stock receipt can be reviewed without prices, serials or payment controls", async ({ page }) => {
  const { purchase, calls } = await preview(page, ["Purchasing.View", "Purchasing.ReceiveGoods"]);
  await page.goto("/ar/admin/suppliers/" + id);
  await page.getByRole("button", { name: options.activityTabs.returns, exact: true }).click();
  await expect(page.getByText(options.historyReturn.matches.replace("{count}", "305"))).toBeVisible();
  await expect(page.getByText(/28,196/)).toHaveCount(0);
  await expect(page.getByText(options.profileStats.totalOwed)).toHaveCount(0);
  await expect(page.getByText(options.historyReturn.amount)).toHaveCount(0);
  await expect(page.getByText(row.serialNumber)).toHaveCount(0);
  await page.goto("/ar/admin/purchases?owed=1");
  await expect(page.getByRole("heading", { name: ar.admin.purchases.title }).first()).toBeVisible();
  await expect.poll(() => calls.some(call => call.includes("/purchases?"))).toBe(true);
  expect(calls.some(call => call.includes("owed-summary") || call.includes("owed=true"))).toBe(false);
  await page.goto("/ar/admin/purchases/" + id);
  await expect(page.getByText(row.modelName)).toBeVisible();
  await expect(page.getByText(row.serialNumber)).toHaveCount(0);
  await expect(page.getByText(actions.needsDisburse)).toBeVisible();
  await expect(page.getByRole("button", { name: actions.receive, exact: true })).toHaveCount(0);
  purchase.paidAmount = 0;
  await page.reload();
  await expect(page.getByRole("button", { name: actions.receive, exact: true })).toBeVisible();
  expect(calls.some(call => call.startsWith("PUT ") || call.startsWith("POST "))).toBe(false);
});

test("the stock receipt permission alone does not permit payment of a received invoice", async ({ page }) => {
  const permissions = ["Purchasing.View", "Purchasing.ReceiveGoods", "Inventory.ViewCosts"];
  const { purchase, calls } = await preview(page, permissions);
  purchase.status = "Received";
  const credit = page.getByRole("button", { name: ar.admin.purchases.credit.open, exact: true });
  await page.goto("/ar/admin/purchases/" + id);
  const pay = page.getByRole("button", { name: ar.admin.purchases.sellerPayment.button, exact: true });
  await expect(page.getByText(row.modelName)).toBeVisible();
  await expect(pay).toHaveCount(0);
  permissions.splice(permissions.indexOf("Purchasing.ReceiveGoods"), 1, "Finance.Disburse");
  await page.reload();
  await expect(pay).toBeVisible();
  await expect(credit).toHaveCount(0);
  purchase.isBillPosted = false;
  await page.reload();
  await expect(page.getByText(ar.admin.purchases.sellerPayment.needsPosting)).toBeVisible();
  await expect(pay).toHaveCount(0);
  permissions.splice(permissions.indexOf("Finance.Disburse"), 1, "Purchasing.PostBill");
  await page.reload();
  await expect(credit).toBeVisible();
  await expect(pay).toHaveCount(0);
  permissions.splice(permissions.indexOf("Inventory.ViewCosts"), 1);
  await page.reload();
  await expect(page.getByText(row.modelName)).toBeVisible();
  await expect(credit).toHaveCount(0);
  expect(calls.some(call => call.endsWith("/credits") || call.endsWith("/apply-credit"))).toBe(false);
});
