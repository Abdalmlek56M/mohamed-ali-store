import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveBrandLogo, SHOWCASE_BRANDS } from "./brand-logo-rules.ts";

describe("resolveBrandLogo", () => {
  it("prefers a real owner-uploaded logo URL over bundled logos", () => {
    assert.equal(resolveBrandLogo("asus", "ASUS", "brands/custom/asus.webp", "/media/brands/custom/asus.webp"), "/media/brands/custom/asus.webp");
  });

  it("replaces seeded demo placeholder rectangles with verified official brand logos", () => {
    assert.equal(
      resolveBrandLogo("intel", "Intel", "brands/01a236ec8d777603ad0577ee94148c3b/59da860aa9c67514842cd64db2f281b4.webp", "/media/old.webp"),
      "/images/brands/intel.svg"
    );
    assert.equal(
      resolveBrandLogo("lian-li", "Lian Li", "brands/01a236ec8d78714c9bc7a6581bceca7e/f36d08a98fa57627ac8a56eaa6eb38eb.webp", "/media/old.webp"),
      "/images/brands/lian-li.png"
    );
  });

  it("matches official bundled logos across catalog and extended PC hardware brands", () => {
    assert.equal(resolveBrandLogo("msi", "MSI"), "/images/brands/msi.svg");
    assert.equal(resolveBrandLogo("amd-ryzen", "AMD"), "/images/brands/amd.svg");
    assert.equal(resolveBrandLogo("nvidia", "NVIDIA"), "/images/brands/nvidia.svg");
    assert.equal(resolveBrandLogo("cooler-master", "Cooler Master"), "/images/brands/coolermaster.svg");
    assert.equal(resolveBrandLogo("gigabyte", "Gigabyte"), "/images/brands/gigabyte.png");
    assert.equal(resolveBrandLogo("logitech", "Logitech"), "/images/brands/logitech.svg");
    assert.equal(resolveBrandLogo("hyperx", "HyperX"), "/images/brands/hyperx.svg");
    assert.equal(resolveBrandLogo("western-digital", "Western Digital"), "/images/brands/western-digital.svg");
    assert.equal(resolveBrandLogo("be-quiet", "be quiet!"), "/images/brands/be-quiet.png");
    assert.equal(resolveBrandLogo("xigmatek", "Xigmatek"), "/images/brands/xigmatek.png");
    assert.equal(resolveBrandLogo("cougar", "Cougar"), "/images/brands/cougar.png");
  });

  it("returns undefined for unknown custom brands without an upload", () => {
    assert.equal(resolveBrandLogo("custom-local-brand", "Custom Brand"), undefined);
  });

  it("provides at least 15 flagship showcase brands", () => {
    assert.ok(SHOWCASE_BRANDS.length >= 15);
  });
});
