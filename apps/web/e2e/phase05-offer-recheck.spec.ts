import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 800 } });

for (const operation of ["publish", "approve-below-cost"] as const) {
  test(`stale ${operation} reloads the same draft, drops old consent and requires a fresh review`, async ({ page }) => {
    const t = ar.admin.offers;
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const id = "00000000-0000-4000-8000-000000000055";
    const period = { startsAtUtc: "2026-01-01T12:00:00Z", endsAtUtc: "2036-01-02T12:00:00Z" };
    let lists = 0;
    let previews = 0;
    const attempts: string[] = [];
    const submitted: unknown[] = [];
    await page.route("**/api/v1/**", route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path.endsWith("/identity/me")) return route.fulfill({ json: {
        roles: ["Staff"], username: "preview", fullName: "Preview",
        permissions: ["System.StoreSettings", "Sales.ApproveBelowCostOffer", "Inventory.ViewCosts"]
      } });
      if (path.endsWith("/antiforgery")) return route.fulfill({ json: { requestToken: "fixture" } });
      if (path.endsWith("/content/offers")) {
        lists++;
        return route.fulfill({ json: [{
          id, ...period, titleAr: "عرض تجريبي", titleEn: "Test offer", priority: 0, status: "Draft",
          rowVersion: 7, belowCostApproved: operation === "publish", items: []
        }] });
      }
      if (path.endsWith("/below-cost-preview")) {
        previews++;
        const cost = attempts.length ? 1400 : 1000;
        return route.fulfill({ json: {
          ...period, offerId: id, rowVersion: 7, status: "Draft", alreadyApproved: false, hasBoundedWindow: true,
          scopeHash: "scope-" + cost, totalAffectedUnits: 1, totalMaxExposure: cost - 900, hasPartnerFinancedUnits: true,
          items: [{ targetId: id, targetName: "RAM " + cost, itemKind: "StockItem", maxUnitCost: cost, offerPrice: 900,
            affectedUnitsCount: 1, availableUnits: 1, maxTotalExposure: cost - 900, partnerFinancedUnitsCount: 1 }]
        } });
      }
      if (path.endsWith("/publish") || path.endsWith("/approve-below-cost")) {
        attempts.push(path.split("/").pop()!);
        submitted.push(request.postDataJSON());
        return route.fulfill({ status: 409, json: { title: "Changed", status: 409, code: "BELOW_COST_SCOPE_CHANGED" } });
      }
      return route.fulfill({ json: {} });
    });
    await page.goto("/ar/admin/offers?id=" + id);
    if (operation === "publish") await button(t.actions.publish).click();
    else {
      await button(t.loss.preview).click();
      await page.getByLabel(t.loss.reason).fill("اختبار المراجعة");
      await button(t.loss.approve).click();
      await button(ar.account.stepUp.send).click();
      await page.locator("input[name=stepUpCode]").fill("123456");
      await button(ar.account.stepUp.confirm).click();
    }
    await expect(page.getByText(t.loss.reviewChanged)).toBeVisible();
    await expect(page.getByText("RAM 1400")).toBeVisible();
    await expect(page.getByText(t.loss.partner)).toBeVisible();
    await expect(page.getByLabel(t.loss.reason)).toHaveValue("");
    await expect(button(t.loss.approve)).toBeDisabled();
    await expect(button(t.actions.publish)).toBeDisabled();
    expect(lists).toBeGreaterThanOrEqual(2);
    expect(previews).toBe(operation === "publish" ? 1 : 2);
    expect(attempts).toEqual([operation]);
    if (operation === "approve-below-cost") expect(submitted[0]).toMatchObject({ scopeHash: "scope-1000", rowVersion: 7 });
  });
}
