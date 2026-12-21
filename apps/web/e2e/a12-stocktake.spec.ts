import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { ar } from "./support/copy";
import { BASE_URL } from "./support/env";
import { uniqueName } from "./support/names";

// Use the authenticated owner from the Playwright setup on a disposable, seeded preview.
test.use({ viewport: { width: 360, height: 800 }, hasTouch: true });
test.skip(process.env.A12_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
  !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Isolated A12 preview only");

test("Arabic mobile owner can create and reopen a stocktake and dismiss cancellation", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/ar/admin/stocktake");

  const copy = ar.admin.stocktake;
  const html = page.locator("html");
  const checkWidth = async (step: string) => {
    await expect.poll(
      () => html.evaluate((node) => node.scrollWidth - node.clientWidth),
      { message: `Horizontal overflow at ${step}` }
    ).toBeLessThanOrEqual(0);
  };
  await expect(html).toHaveAttribute("lang", "ar");
  await expect(html).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: copy.title, exact: true })).toBeVisible();
  await checkWidth("session list");

  const start = page.getByRole("button", { name: copy.newAction, exact: true });
  const create = page.getByRole("dialog", { name: copy.create.title, exact: true });
  await start.click();
  await expect(create).toBeVisible();
  const name = create.getByRole("textbox", { name: copy.create.nameLabel, exact: true });
  await name.fill("مسودة جرد");
  await page.keyboard.press("Escape");
  await expect(create).toBeHidden();
  await expect(start).toBeFocused();

  await start.click();
  await expect(name).toHaveValue("");
  const title = uniqueName("جرد اختبار الهاتف");
  const notes = "جلسة اختبار محلية";
  await name.fill(title);
  await create.getByRole("textbox", { name: copy.create.notesLabel, exact: true }).fill(notes);
  await checkWidth("creation dialog");
  const creation = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/v1/admin/retail/stocktakes" &&
    response.request().method() === "POST");
  await create.getByRole("button", { name: copy.create.confirm, exact: true }).click();
  const response = await creation;
  expect(response.ok()).toBe(true);
  const session: Schemas["StocktakeSummaryView"] = await response.json();
  expect(session).toMatchObject({ title, notes, status: "Open", matchedCount: 0 });
  const detailPath = `/ar/admin/stocktake/${session.id}`;
  await expect(page).toHaveURL(new URL(detailPath, BASE_URL).href);
  const heading = page.getByRole("heading", { name: title, exact: true });
  await expect(heading).toBeVisible();
  await expect(page.getByText(session.code, { exact: true }).filter({ visible: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole("textbox", { name: copy.scanLabel, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: copy.scanAction, exact: true })).toBeDisabled();
  await checkWidth("session detail");

  const tablist = page.getByRole("tablist", { name: copy.tabsLabel });
  const scans = tablist.getByRole("tab", { name: `${copy.tabs.scans} 0`, exact: true });
  await tablist.getByRole("tab", { selected: true }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(scans).toBeFocused();
  await expect(scans).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel").getByText(copy.emptyScans, { exact: true }).filter({ visible: true })).toBeVisible();
  await checkWidth("scan history");

  await page.keyboard.press("Home");
  await expect(tablist.getByRole("tab").first()).toHaveAttribute("aria-selected", "true");
  await page.getByText(copy.reportTools, { exact: true }).click();
  await expect(page.getByRole("button", { name: ar.admin.reports.printPdf })).toBeVisible();
  await checkWidth("report tools");
  await page.getByText(copy.reportTools, { exact: true }).click();

  const cancelSession = page.getByRole("button", { name: copy.cancelAction, exact: true });
  await cancelSession.click();
  const confirmation = page.getByRole("dialog", { name: copy.cancelConfirm.title, exact: true });
  await expect(confirmation.getByText(copy.cancelConfirm.body, { exact: true })).toBeVisible();
  await checkWidth("cancellation confirmation");
  await confirmation.getByRole("button", { name: ar.ds.cancel, exact: true }).click();
  await expect(confirmation).toBeHidden();
  await expect(cancelSession).toBeFocused();

  await page.getByRole("link", { name: copy.backToList, exact: true }).click();
  await page.getByRole("link", { name: session.code, exact: true }).click();
  await expect(page).toHaveURL(new URL(detailPath, BASE_URL).href);
  await expect(heading).toBeVisible();
  await expect(page.getByText(copy.statuses.Open, { exact: true })).toBeVisible();

  const record = page.getByRole("button", { name: copy.markFound, exact: true }).first();
  const recorded = page.waitForResponse(response => response.url().endsWith(`/stocktakes/${session.id}/scan`));
  await record.click();
  expect((await recorded).ok()).toBe(true);
  await expect(tablist.getByRole("tab", { name: `${copy.tabs.scans} 1`, exact: true })).toBeVisible();
  const input = page.getByRole("textbox", { name: copy.scanLabel, exact: true });
  await input.fill("QA-" + "X".repeat(125));
  await input.press("Enter");
  await expect(page.getByText(copy.unknownScan, { exact: true })).toBeVisible();
  await tablist.getByRole("tab", { name: `${copy.tabs.scans} 2`, exact: true }).click();
  await checkWidth("128-character scan");
  await page.getByRole("button", { name: copy.completeAction, exact: true }).click();
  const finish = page.getByRole("dialog", { name: copy.completeConfirm.title, exact: true });
  await expect(finish).toBeVisible();
  await finish.getByRole("button", { name: copy.completeAction, exact: true }).click();
  await expect(page.getByText(copy.statuses.Completed, { exact: true })).toBeVisible();
  await expect(input).toHaveCount(0);
  await expect(cancelSession).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(copy.statuses.Completed, { exact: true })).toBeVisible();
});
