import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveBrandLogo, SHOWCASE_BRANDS } from "./brand-logo-rules.ts";

describe("resolveBrandLogo", () => {
  it("prefers an explicitly uploaded logo URL", () => {
    assert.equal(resolveBrandLogo("asus", "ASUS", "/media/custom-asus.webp"), "/media/custom-asus.webp");
  });

  it("matches official bundled SVG logos by slug or brand name", () => {
    assert.equal(resolveBrandLogo("msi", "MSI"), "/images/brands/msi.svg");
    assert.equal(resolveBrandLogo("amd-ryzen", "AMD"), "/images/brands/amd.svg");
    assert.equal(resolveBrandLogo("intel", "Intel"), "/images/brands/intel.svg");
    assert.equal(resolveBrandLogo("nvidia", "NVIDIA"), "/images/brands/nvidia.svg");
  });

  it("provides at least 10 flagship showcase brands", () => {
    assert.ok(SHOWCASE_BRANDS.length >= 10);
  });
});
