import { expect, test } from "@playwright/test";
import { ar, en } from "./support/copy";
import { BASE_URL } from "./support/env";

test.skip(process.env.A12_ISOLATED !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
  "Disposable local preview only");

test("audit-only staff can read a long product price change via direct link without a restore control", async ({ page }) => {
  const id = "11111111-1111-4111-8111-111111111111";
  const model = "RTX 4060 " + "X".repeat(88);
  await page.setViewportSize({ width: 320, height: 740 });
  // UI fixture. The permission checks against the real server are in AuditLogTests.
  await page.route("**/api/v1/identity/me", route => route.fulfill({ json: {
    permissions: ["System.ViewAuditLogs"], username: "viewer", email: "viewer@example.test", fullName: "Viewer", roles: ["Staff"]
  } }));
  await page.route("**/api/v1/admin/audit/entries/" + id, route => route.fulfill({ json: {
    id, entity: "stock_items", entityId: id, module: "Retail", actorName: "Ahmed", actorKind: "User",
    action: "Updated", occurredAtUtc: "2026-12-21T05:00:00Z", canRestore: true, linkedNames: { [id]: model },
    changes: [{ field: "Price", before: 5000, after: 4800 }, { field: "TokenHash", after: "hidden-value" }]
  } }));
  await page.goto("/ar/admin/audit?entry=" + id);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading").filter({ hasText: "Ahmed" })).toContainText(/RTX 4060.*5,000.*4,800/);
  await expect(dialog.getByRole("button", { name: ar.admin.audit.restore.button })).toHaveCount(0);
  await dialog.locator("summary").last().click();
  await expect(dialog).not.toContainText("hidden-value");
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
});

for (const { prefix, copy, width } of [
  { prefix: "/ar", copy: ar, width: 360 },
  { prefix: "", copy: en, width: 1440 }
]) {
  test(`one scan keeps one line and a pasted batch skips duplicates at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(prefix + "/admin/purchases/new");
    const lines = copy.admin.purchases.lines;
    const serials = page.locator("input[name$='-serialNumber']");
    await serials.first().fill("SN-1");
    await serials.first().press("Enter");
    await expect(serials).toHaveCount(1);
    await expect(serials.first()).toHaveValue("SN-1");
    await page.getByRole("button", { name: lines.openBatch }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("[name=batch-modelName]").fill("QA-4060");
    await dialog.locator("[name=batch-unitCost]").fill("12000");
    const paste = async (text: string) => dialog.getByLabel(lines.batchEditor.serialInput, { exact: true }).evaluate((input, raw) => {
      const data = new DataTransfer();
      data.setData("text/plain", raw);
      // Firefox drops clipboardData from synthetic ClipboardEvent constructors.
      const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", { value: data });
      input.dispatchEvent(event);
    }, text);
    const remove = (serial: string) => dialog.getByRole("button", { name: lines.batchEditor.remove.replace("{serial}", serial) });
    await paste("SN-1\nSN-2\nsn-2\r\nSN-3");
    await expect(remove("SN-2")).toHaveCount(1);
    await expect(remove("SN-3")).toHaveCount(1);
    await expect(dialog.getByText(/24,000/)).toBeVisible();
    await paste("SN-4\n" + "Z".repeat(65));
    await expect(dialog.getByText(/64/)).toBeVisible();
    await expect(remove("SN-4")).toHaveCount(0);
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await dialog.getByRole("button", { name: lines.batchEditor.commit.replace("{count}", "2") }).click();
    await expect(serials).toHaveCount(3);
    expect(await serials.evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value)))
      .toEqual(["SN-1", "SN-2", "SN-3"]);
    await expect(page.locator("[name=line1-quantity]")).not.toBeEditable();
    await serials.nth(1).clear();
    await expect(page.locator("[name=line1-quantity]")).toBeEditable();
  });

  test(`seal preview and actual print document use the same reference at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const inventory = copy.admin.inventory;
    const labels = inventory.stickers;
    await page.goto(prefix + "/admin/inventory");
    if (width < 1024) await page.getByRole("button", { name: inventory.tools }).click();
    await page.getByRole("button", { name: inventory.printSticker }).filter({ visible: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: new RegExp(labels.seal) }).click();
    const serial = dialog.getByLabel(labels.row.replace("{index}", "1"), { exact: true });
    await serial.fill("QA-ABC123");
    await expect(dialog.getByAltText("ABC123")).toBeVisible();
    const print = dialog.getByRole("button", { name: labels.print.replace("{count}", "1"), exact: true });
    await serial.fill("X".repeat(58) + "END123");
    await expect(dialog.getByAltText("END123")).toBeVisible();
    await serial.fill("X".repeat(65));
    await expect(dialog.getByRole("alert")).toContainText(labels.invalidSeal);
    await expect(dialog.getByRole("button", { name: labels.print.replace("{count}", "0"), exact: true })).toBeDisabled();
    await serial.fill("QA-ABC123");
    await print.click();
    const seal = page.frameLocator("iframe").locator(".sticker-seal");
    await expect(seal).toContainText("ABC123");
    const size = await seal.evaluate(el => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]
      .map(px => Math.round(px * 25.4 / 96)));
    expect(size).toEqual([15, 8]);
  });
}
