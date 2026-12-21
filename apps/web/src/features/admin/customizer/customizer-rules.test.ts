import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultStorefrontLayout, responsiveGridClass, sectionVisibilityClass, stripBannerGridClass } from "../../../lib/storefront-layout.ts";
import {
  MAX_CUSTOM_SECTIONS,
  addManualCode,
  createCustomSection,
  layoutsEqual,
  moveItemById,
  patchSection,
  removeCustomSection,
  removeManualCode,
  stepItem,
  toggleHeaderNavLink
} from "./customizer-rules.ts";

describe("customizer-rules", () => {
  it("creates unique custom productCollection sections up to the cap", () => {
    let sections = defaultStorefrontLayout().homepage.sections;
    for (let i = 0; i < MAX_CUSTOM_SECTIONS; i++) {
      const next = createCustomSection(sections);
      assert.ok(next);
      assert.equal(next.type, "productCollection");
      sections = [...sections, next];
    }
    assert.equal(createCustomSection(sections), null);
  });

  it("reorders sections by drag id and keyboard step without mutating", () => {
    const sections = defaultStorefrontLayout().homepage.sections;
    const dragged = moveItemById(sections, (s) => s.id, "faq", "hero");
    assert.equal(dragged[0]?.id, "faq");
    assert.equal(sections[0]?.id, "hero");

    const stepped = stepItem(sections, 1, -1);
    assert.equal(stepped[0]?.id, sections[1]?.id);
    assert.equal(stepped[1]?.id, sections[0]?.id);
  });

  it("refuses to delete built-in sections but removes custom ones", () => {
    const base = defaultStorefrontLayout().homepage.sections;
    const custom = createCustomSection(base)!;
    const withCustom = [...base, custom];

    assert.equal(removeCustomSection(withCustom, "hero").length, withCustom.length);
    assert.equal(removeCustomSection(withCustom, custom.id).length, base.length);
  });

  it("patches sections, manages manual item codes, toggles nav links, and detects dirty changes", () => {
    const a = defaultStorefrontLayout();
    const b = defaultStorefrontLayout();
    assert.equal(layoutsEqual(a, b), true);

    const updatedSections = patchSection(a.homepage.sections, "latest", { mobileVisible: false });
    assert.equal(layoutsEqual(a, { ...a, homepage: { ...a.homepage, sections: updatedSections } }), false);

    const toggled = toggleHeaderNavLink(a.header.navLinks, "offers");
    assert.equal(toggled.find((l) => l.key === "offers")?.visible, false);

    const codes = addManualCode(addManualCode(["MA-0001"], "ma-0001"), "MA-0002");
    assert.deepEqual(codes, ["MA-0001", "MA-0002"]);
    assert.deepEqual(removeManualCode(codes, "MA-0001"), ["MA-0002"]);
  });

  it("computes responsive visibility and grid classes cleanly", () => {
    assert.equal(sectionVisibilityClass(false, false), null);
    assert.equal(sectionVisibilityClass(true, true), "");
    assert.equal(sectionVisibilityClass(true, false), "hidden md:block");
    assert.equal(sectionVisibilityClass(false, true), "md:hidden");
    assert.equal(responsiveGridClass(4, 2), "grid-cols-2 md:grid-cols-3 lg:grid-cols-4");
    assert.equal(responsiveGridClass(3, 1), "grid-cols-1 md:grid-cols-3");
    assert.match(stripBannerGridClass(3, 2, 1), /md:.*col-span-full/);
    assert.doesNotMatch(stripBannerGridClass(4, 2, 2), /col-span-full/);
    assert.match(stripBannerGridClass(3, 3, 2), /max-md:.*col-span-full/);
    assert.match(stripBannerGridClass(5, 4, 1), /lg:.*col-span-full/);
    assert.equal(stripBannerGridClass(2, 3, 2), "grid gap-4 grid-cols-2 md:grid-cols-2");
  });
});
