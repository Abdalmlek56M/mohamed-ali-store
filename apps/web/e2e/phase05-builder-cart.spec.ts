import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ar } from "./support/copy";

const en = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8")) as typeof ar;
const ramPhoto = readFileSync(new URL("../public/images/categories/ram-v2.png", import.meta.url));
const ram = {
  kind: "Item", code: "MA-92001", modelName: "Kingston FURY Beast 16GB DDR5", condition: "New",
  warrantyLabel: null, thumbnailStorageKey: "qa-ram.png", maxQuantity: 3, quantity: 1, priceOption: "Alone", unitPrice: 1200
};
const board = { ...ram, code: "MA-92002", modelName: "B650 Motherboard", thumbnailStorageKey: null, unitPrice: 3000 };

function checked(quantity: number) {
  const unitPrice = quantity === 1 ? 900 : 1200;
  const total = quantity * unitPrice;
  const item = { ...ram, available: 3, prices: { alone: 1200, withBoard: 1000, inBuild: 950 }, specs: {} };
  return {
    parts: [{ item, quantity, slot: "RAM", unitPrice, lineTotal: total, isAvailable: true }],
    missingCodes: [], issues: [], powerEstimateWatts: null, psuCapacityWatts: null,
    usesBuildPrice: false, priceOption: "Alone", total, canOrder: true,
    cartLines: [{ code: ram.code, priceOption: "Alone", quantity }]
  };
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

for (const locale of ["ar", "en"] as const) {
  const t = locale === "ar" ? ar : en;
  const prefix = locale === "ar" ? "/ar" : "";
  for (const width of [360, 375, 768, 1440]) for (const theme of ["light", "dark"] as const) {
    test.describe(`${locale} ${width} ${theme}`, () => {
      test.use({ storageState: { cookies: [], origins: [] }, viewport: { width, height: width < 640 ? 800 : 940 }, reducedMotion: "reduce" });
      test.beforeEach(async ({ page }) => {
        await page.addInitScript(value => localStorage.setItem("mas.theme", value), theme);
        await page.route("**/api/v1/catalog/media/qa-ram.png", route => route.fulfill({ contentType: "image/png", body: ramPhoto }));
        await page.route("**/api/v1/identity/me", route => route.fulfill({ status: 401, json: { title: "Guest" } }));
        await page.route("**/api/v1/store/changes", route => route.fulfill({ contentType: "text/event-stream", body: "data: 1.1.1.\n\n" }));
        await page.route("**/api/v1/identity/antiforgery", route => route.fulfill({ json: { requestToken: "fixture" } }));
      });

      test("builder waits for a fresh RAM price, recovers and transfers both units to the cart", async ({ page }) => {
        let release!: () => void;
        const pending = new Promise<void>(resolve => { release = resolve; });
        let fail = true;
        await page.route("**/api/v1/builder/check", async route => {
          const quantity = route.request().postDataJSON().parts[0].quantity;
          if (quantity === 2 && fail) {
            await pending;
            fail = false;
            return route.fulfill({ status: 503, json: { title: "Offline" } });
          }
          return route.fulfill({ json: checked(quantity) });
        });
        const requests: unknown[] = [];
        await page.route("**/api/v1/store/cart/evaluate", route => {
          requests.push(route.request().postDataJSON().lines);
          return route.fulfill({ json: {
            lines: [{ ...ram, quantity: 2, requestedQuantity: 2, reasons: [], priceChanged: false }],
            removedLines: [], subtotal: 2400, total: 2400, bundleConditionLost: false
          } });
        });
        await page.goto(prefix + "/builder?parts=" + ram.code);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const add = page.getByRole("button", { name: width < 1024 ? t.builder.actions.addAllShort : t.builder.actions.addAll, exact: true });
        await expect(add).toBeEnabled();
        await page.getByRole("button", { name: t.builder.workspace.list, exact: true }).click();
        await page.getByRole("button", { name: t.ds.increase, exact: true }).click();
        await expect(page.getByText(t.builder.summary.checking, { exact: true }).filter({ visible: true })).toBeVisible();
        await expect(page.getByRole("button", { name: t.builder.actions.addAllShort, exact: true, disabled: false })).toHaveCount(0);
        await expect(page.getByRole("button", { name: t.builder.actions.addAll, exact: true, disabled: false })).toHaveCount(0);
        await expect(page.getByRole("link", { name: t.builder.actions.whatsApp, exact: true })).toHaveCount(0);
        release();
        await page.getByRole("button", { name: t.builder.summary.retryCheck }).click();
        await expect(add).toBeEnabled();
        await expect(page.locator("bdi:visible").filter({ hasText: /^2,400$/ })).toHaveCount(2);
        await noOverflow(page);
        await add.click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByText("2,400", { exact: true }).first()).toBeVisible();
        await expect.poll(() => requests.length).toBeGreaterThan(0);
        expect(requests[0]).toEqual([{ code: ram.code, priceOption: "Alone", expectedPriceOption: "Alone", quantity: 2, expectedUnitPrice: 1200 }]);
        await expect(dialog.getByText("1,800", { exact: true })).toHaveCount(0);
        expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      });

      test("a catalog revision refreshes the checked price and image before adding both RAM units", async ({ page }) => {
        let publish!: () => void;
        const changed = new Promise<void>(resolve => { publish = resolve; });
        await page.route("**/api/v1/store/changes", async route => {
          await changed;
          await route.fulfill({ contentType: "text/event-stream", body: "data: 1.1.1.\n\ndata: 2.1.1.\n\n" });
        });
        let checks = 0;
        await page.route("**/api/v1/builder/check", route => {
          const view = checked(2);
          if (++checks === 1) {
            view.total = 1800;
            view.parts[0]!.unitPrice = 900;
            view.parts[0]!.lineTotal = 1800;
          }
          return route.fulfill({ json: view });
        });
        const expectedPrices: number[] = [];
        await page.route("**/api/v1/store/cart/evaluate", route => {
          expectedPrices.push(route.request().postDataJSON().lines[0].expectedUnitPrice);
          return route.fulfill({ json: {
            lines: [{ ...ram, quantity: 2, requestedQuantity: 2, reasons: [], priceChanged: false }],
            removedLines: [], subtotal: 2400, total: 2400, bundleConditionLost: false
          } });
        });
        await page.goto(prefix + "/builder?parts=" + ram.code + ":2");
        await page.getByRole("button", { name: t.builder.workspace.list, exact: true }).click();
        await expect(page.getByText("1,800", { exact: true }).filter({ visible: true })).toHaveCount(2);
        const photo = page.locator('img[src$="qa-ram.png"]:visible').first();
        await photo.scrollIntoViewIfNeeded();
        await expect.poll(() => photo.evaluate(el => el instanceof HTMLImageElement ? el.naturalWidth : 0)).toBeGreaterThan(0);
        publish();
        await expect(page.getByText("2,400", { exact: true }).filter({ visible: true })).toHaveCount(2);
        await expect(page.getByText("1,800", { exact: true })).toHaveCount(0);
        expect(checks).toBe(2);
        await page.getByRole("button", { name: width < 1024 ? t.builder.actions.addAllShort : t.builder.actions.addAll, exact: true }).click();
        await expect.poll(() => expectedPrices[0]).toBe(1200);
        const drawer = page.getByRole("dialog");
        await expect(drawer.getByText("2,400", { exact: true }).first()).toBeVisible();
        await expect.poll(() => drawer.locator("img").first().evaluate(el => el instanceof HTMLImageElement ? el.naturalWidth : 0)).toBeGreaterThan(0);
      });

      test("quote exports require the same two RAM units and price as the check", async ({ page }) => {
        let current = false;
        await page.route("**/api/v1/builder/check", route => route.fulfill({ json: checked(2) }));
        await page.route("**/api/v1/builder/quote", route => {
          const unitPrice = current ? 1200 : 900;
          return route.fulfill({ json: { quote: {
            title: null, usage: null, pricedAtUtc: "2026-12-19T10:30:00Z", total: 2 * unitPrice,
            lines: [{ code: ram.code, name: ram.modelName, condition: ram.condition, unitPrice, lineTotal: unitPrice * 2, quantity: 2, parts: [] }]
          } } });
        });
        await page.goto(prefix + "/builder/quote?parts=" + ram.code + ":2");
        await expect(page.getByText(t.builder.quote.changed)).toBeVisible();
        await expect(page.locator("[data-print-document]")).toHaveCount(0);
        const recovery = page.getByRole("link", { name: t.builder.quote.backToBuilder });
        expect(decodeURIComponent(await recovery.getAttribute("href") ?? "")).toContain(ram.code + ":2");
        current = true;
        await page.reload();
        const sheet = page.locator("[data-print-document]");
        await expect(sheet.getByText("2,400", { exact: true })).toHaveCount(2);
        await expect(sheet.getByText(ram.modelName)).toBeVisible();
        await noOverflow(page);
      });

      test("adding a build to an existing cart reports the combined stock limit in the drawer", async ({ page }) => {
        await page.addInitScript(line => localStorage.setItem("mas.cart.v1", JSON.stringify([line])), { ...ram, quantity: 2 });
        await page.route("**/api/v1/builder/check", route => route.fulfill({ json: checked(2) }));
        const quantities: number[] = [];
        await page.route("**/api/v1/store/cart/evaluate", route => {
          const quantity = route.request().postDataJSON().lines[0].quantity;
          quantities.push(quantity);
          return route.fulfill({ json: {
            lines: [{ ...ram, requestedQuantity: quantity, quantity, reasons: [], priceChanged: false }],
            removedLines: [], subtotal: 1200 * quantity, total: 1200 * quantity, bundleConditionLost: false
          } });
        });
        await page.goto(prefix + "/builder?parts=" + ram.code + ":2");
        if (width < 1024) await page.getByText(t.builder.summary.viewSummary, { exact: true }).click();
        await page.getByRole("button", { name: t.builder.actions.addAll, exact: true }).click();
        await expect.poll(() => quantities.at(-1)).toBe(3);
        await expect(page.locator("dialog[open]")).toHaveCount(1);
        const dialog = page.getByRole("dialog", { name: t.cart.title });
        await expect(dialog.getByRole("alert")).toContainText(t.cart.quantityReduced.replace("{original}", "4").replace("{quantity}", "3"));
        await expect(dialog.getByText("3,600", { exact: true }).first()).toBeVisible();
        await dialog.getByRole("button", { name: t.ds.decrease, exact: true }).click();
        await expect.poll(() => quantities.at(-1)).toBe(2);
        await expect(dialog.getByRole("alert")).toHaveCount(0);
      });

      test("large prices leave room for model names and quantity controls", async ({ page }) => {
        const view = checked(2);
        const item = view.parts[0]!;
        item.item.modelName = "Kingston FURY Beast RGB 64GB DDR5 6000MT/s KF560C36BBEAK2-64";
        item.unitPrice = 61345.75;
        item.lineTotal = view.total = 122691.50;
        await page.route("**/api/v1/builder/check", route => route.fulfill({ json: view }));
        await page.route("**/api/v1/store/cart/evaluate", route => route.fulfill({ json: {
          lines: [{ ...ram, modelName: item.item.modelName, quantity: 2, unitPrice: item.unitPrice, requestedQuantity: 2, reasons: [], priceChanged: false }],
          removedLines: [], subtotal: view.total, total: view.total, bundleConditionLost: false
        } }));
        await page.goto(prefix + "/builder?parts=" + ram.code + ":2");
        await page.getByRole("button", { name: t.builder.workspace.list, exact: true }).click();
        const verifyRow = async (container: Locator) => {
          const increase = container.getByRole("button", { name: t.ds.increase, exact: true });
          await expect(increase).toBeVisible();
          const bounds = await increase.evaluate(el => {
            const rect = el.getBoundingClientRect();
            const row = el.closest("li")!;
            const price = Array.from(row.querySelectorAll("bdi")).find(node => node.textContent === "122,691.5")!;
            const amount = price.getBoundingClientRect();
            const group = el.closest('[role="group"]')!.getBoundingClientRect();
            return {
              width: rect.width, height: rect.height, overflow: row.scrollWidth - row.clientWidth,
              overlaps: amount.left < group.right && amount.right > group.left && amount.top < group.bottom && amount.bottom > group.top
            };
          });
          expect(bounds.overflow).toBeLessThanOrEqual(1);
          expect(bounds.overlaps).toBe(false);
          if (width < 640) {
            expect(bounds.width).toBeGreaterThanOrEqual(44);
            expect(bounds.height).toBeGreaterThanOrEqual(44);
          }
          await noOverflow(page);
        };
        await verifyRow(page.locator("#builder-slot-RAM"));
        await page.getByRole("button", { name: width < 1024 ? t.builder.actions.addAllShort : t.builder.actions.addAll, exact: true }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await verifyRow(page.getByRole("dialog", { name: t.cart.title }));
      });

      test("a partial motherboard split and lower stock both reach the cart and checkout", async ({ page }) => {
        const original = [{ ...ram, quantity: 3, priceOption: "WithBoard", unitPrice: 1000 }, board];
        await page.addInitScript(lines => {
          if (!localStorage.getItem("mas.cart.v1")) localStorage.setItem("mas.cart.v1", JSON.stringify(lines));
        }, original);
        const calls: { code: string; priceOption: string; quantity: number }[][] = [];
        await page.route("**/api/v1/store/cart/evaluate", route => {
          const lines = route.request().postDataJSON().lines;
          calls.push(lines);
          const changed = lines[0].quantity === 3;
          return route.fulfill({ json: {
            lines: [
              { ...ram, priceOption: "WithBoard", unitPrice: 1000, requestedQuantity: 1, reasons: [], priceChanged: false },
              { ...ram, requestedQuantity: changed ? 2 : 1, reasons: changed ? ["WithBoardConditionLost", "QuantityReduced"] : [], priceChanged: changed },
              { ...board, requestedQuantity: 1, reasons: [], priceChanged: false }
            ], removedLines: [], subtotal: 5200, total: 5200, bundleConditionLost: false, withBoardConditionLost: changed
          } });
        });
        await page.goto(prefix + "/cart");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const reduced = t.cart.quantityReduced.replace("{original}", "3").replace("{quantity}", "2");
        const check = async () => {
          const alert = page.getByRole("alert").filter({ hasText: t.cart.boardLost });
          await expect(alert).toContainText(reduced);
          await expect(alert).toContainText(ram.modelName);
          await expect(alert).not.toContainText(ram.code);
          await expect(alert.getByText(t.cart.boardLost)).toHaveCount(1);
          await noOverflow(page);
        };
        await check();
        await page.getByRole("link", { name: t.cart.checkout, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(prefix + "/checkout$"));
        await expect.poll(() => calls.length).toBeGreaterThan(1);
        await check();
        expect(calls.at(-1)?.map(row => [row.code, row.priceOption, row.quantity])).toEqual([
          [ram.code, "WithBoard", 1], [ram.code, "Alone", 1], [board.code, "Alone", 1]
        ]);
      });
    });
  }
}
