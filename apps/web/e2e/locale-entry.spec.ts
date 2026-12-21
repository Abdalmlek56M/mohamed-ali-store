import { expect, test } from "@playwright/test";
import { SIGNED_OUT } from "./support/env";

test.use({ storageState: SIGNED_OUT });

test("store, cashier and admin entry URLs serve the requested language without a redirect loop", async ({ request }) => {
  for (const path of ["/", "/products", "/cashier", "/admin/settings?section=sales"]) {
    for (const lang of ["en", "ar"]) {
      const url = lang === "en" ? path : "/ar" + (path === "/" ? "" : path);
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.status(), url + " redirected to " + (response.headers().location ?? "")).toBe(200);
      expect(await response.text()).toContain('lang="' + lang + '"');
    }
  }
});
