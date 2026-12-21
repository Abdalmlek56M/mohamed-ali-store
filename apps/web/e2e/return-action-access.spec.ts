import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { ar } from "./support/copy";

// UI only. The PG17 HTTP tests cover the actual role checks and transitions.
test.use({ storageState: { cookies: [], origins: [] } });

for (const width of [360, 1440]) {
  test(`return inspection stays available when rejection is blocked at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    let canReject: boolean | undefined = false;
    let canProcess = true;
    const copy = ar.admin.returns;
    const reason = "Shipment review";
    await page.route("**/api/v1/admin/badges*", (route) => route.fulfill({ json: { orders: 0, requests: null, asOf: "2026-12-19T10:00:00Z" } }));
    await page.route("**/api/v1/identity/me", route => route.fulfill({ json: {
      username: "return-review", fullName: "Returns staff", email: "returns@example.test",
      phoneNumber: null, avatarStorageKey: null, isEmailVerified: true, roles: ["Returns"], permissions: [
        "Sales.ViewOrders", ...(canProcess ? ["Sales.ProcessReturn"] : [])
      ]
    } satisfies Schemas["CurrentIdentityUser"] }));
    await page.route("**/api/v1/admin/retail/returns?*", route => route.fulfill({ json: [{
      id: "0f6e64ce-2577-4c25-9bf8-980d6e8c641c", orderId: "cb702aac-c5ab-49b5-90aa-b9e50d8fc573",
      createdAtUtc: "2026-12-19T10:00:00Z", status: "PendingInspection", category: "NotReceived",
      refundAmount: 0, reason, canReject
    }] }));
    const open = async () => {
      await page.goto("/ar/admin/returns");
      await expect(page.getByText(reason, { exact: true }).filter({ visible: true })).toBeVisible();
    };
    const inspect = page.getByRole("button", { name: copy.inspect.action, exact: true });
    const reject = page.getByRole("button", { name: copy.reject.action, exact: true });
    await open();
    await expect(inspect).toBeVisible();
    await expect(reject).toHaveCount(0);
    canReject = undefined;
    await open();
    await expect(inspect).toBeVisible();
    await expect(reject).toHaveCount(0);
    canReject = true;
    await open();
    await expect(inspect).toBeVisible();
    await expect(reject).toBeVisible();
    canProcess = false;
    await open();
    await expect(inspect).toHaveCount(0);
    await expect(reject).toHaveCount(0);
  });
}
