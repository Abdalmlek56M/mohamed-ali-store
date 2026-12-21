import { expect, test, type Page } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { ar } from "./support/copy";
import { getJson, postJson } from "./support/api";
import { BASE_URL, SIGNED_OUT } from "./support/env";
import { receiveNewPart } from "./support/purchase";
import { sellAtCounter } from "./support/pos";
import { requestStepUpHeaders } from "./support/step-up";

const retail = "/api/v1/admin/retail";
const sold = ar.admin.pos.sold;

async function deliver(page: Page) {
  const done = page.waitForResponse(r => r.url().endsWith("/status") &&
    r.request().postDataJSON().status === "Delivered");
  await page.getByRole("button", { name: sold.deliver, exact: true }).click();
  const response = await done;
  expect(response.ok()).toBe(true);
  const order = await response.json();
  const invoice = page.getByRole("link", { name: ar.admin.orders.actions.invoice.open, exact: true });
  const href = await invoice.getAttribute("href");
  if (!href) throw new Error("Missing invoice link");
  const detail = await (await page.request.get(retail + "/orders/" + order.id)).json();
  return { href: new URL(href, page.url()).href, unit: detail.units[0] };
}

async function checkInvoice(guest: Page, href: string, expected: string, excluded: string) {
  await guest.emulateMedia({ media: "screen" });
  await guest.goto(href);
  const visible = guest.locator("[data-unit-serial]:visible");
  await expect(visible.first()).toContainText(expected);
  await expect(guest.locator("body")).not.toContainText(excluded);
  for (const size of ["a4", "80", "58"]) {
    await guest.emulateMedia({ media: "screen" });
    await guest.getByRole("combobox", { name: ar.invoice.paper }).selectOption(size);
    await guest.emulateMedia({ media: "print" });
    const paper = guest.locator("[data-print-invoice]");
    await expect(paper.locator("[data-unit-serial]")).toContainText(expected);
    await expect(paper).not.toContainText(excluded);
  }
}

test("return, inspection and resale preserve each customer's invoice and serial in all paper sizes", async ({ page, browser }) => {
  test.skip(!process.env.E2E_PREVIEW_KEY || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
    "Only run the return and resale in a disposable local preview");
  test.setTimeout(155000);
  const original = "FIRST-" + crypto.randomUUID();
  const replacement = "SECOND-" + crypto.randomUUID();
  const { code } = await receiveNewPart(page, { serial: original });
  await sellAtCounter(page, code);
  await expect(page.getByText(ar.admin.serialReview.saved, { exact: true })).toBeVisible();
  const first = await deliver(page);
  await page.getByRole("link", { name: sold.openOrder, exact: true }).click();
  await page.getByRole("tab", { name: ar.admin.orders.detail.tabs.items }).click();
  await page.getByRole("button", { name: ar.admin.orders.detail.units.return, exact: true }).click();
  const copy = ar.admin.returns.open;
  const dialog = page.getByRole("dialog", { name: copy.title });
  await dialog.getByLabel(copy.reason).fill("Returned sealed");
  const opening = page.waitForResponse(r => r.url().endsWith(retail + "/returns") && r.request().method() === "POST");
  await dialog.getByRole("button", { name: copy.confirm, exact: true }).click();
  const response = await opening;
  expect(response.ok()).toBe(true);
  const returned = await response.json();
  const accounts = await getJson<Schemas["MoneyAccountView"][]>(page.request, retail + "/money/accounts");
  const cash = accounts.find((account) => account.isActive && account.kind === "Cash");
  expect(cash).toBeDefined();
  await postJson(page.request, retail + "/returns/" + returned.id + "/inspect", {
    condition: "New", notes: "Sealed", rowVersion: returned.rowVersion, refundAccountId: cash!.id
  }, await requestStepUpHeaders(page.request));

  await sellAtCounter(page, code);
  await expect(page.getByText(ar.admin.serialReview.saved, { exact: true })).toBeVisible();
  const csrf = await (await page.request.get("/api/v1/identity/antiforgery")).json();
  const change = await page.request.put(retail + "/units/" + first.unit.unitId + "/serial", {
    headers: { "X-CSRF-TOKEN": csrf.requestToken }, data: { serialNumber: replacement }
  });
  expect(change.ok()).toBe(true);
  await page.getByRole("button", { name: ar.admin.serialReview.retry, exact: true }).click();
  await page.getByText(ar.admin.serialReview.review, { exact: true }).click();
  await expect(page.getByText(replacement, { exact: true })).toBeVisible();
  const second = await deliver(page);
  expect(second.unit.unitId).toBe(first.unit.unitId);
  const guest = await browser.newPage({ storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  try {
    await checkInvoice(guest, first.href, original, replacement);
    await checkInvoice(guest, second.href, replacement, original);
  } finally { await guest.close(); }
});
