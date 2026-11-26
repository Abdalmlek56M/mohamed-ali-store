import assert from "node:assert/strict";
import { test } from "node:test";
import { categoryCatalogHref, isNavLinkActive, toSiteCategories, truncateText, type CategorySource } from "./site-nav-rules.ts";

const params = (query: string) => new URLSearchParams(query);

test("catalog links carry the category and the condition", () => {
  assert.equal(categoryCatalogHref("gpu"), "/products?category=gpu");
  assert.equal(categoryCatalogHref("gpu", "New"), "/products?category=gpu&condition=New");
  assert.equal(categoryCatalogHref("gpu", "Used"), "/products?category=gpu&condition=Used");
});

test("a quick link is active on its own path and query only", () => {
  assert.equal(isNavLinkActive("/builds", "/builds", params("")), true);
  assert.equal(isNavLinkActive("/builds", "/builder", params("")), false);
  assert.equal(isNavLinkActive("/products?condition=Used", "/products", params("condition=used")), true);
  assert.equal(isNavLinkActive("/products?condition=Used", "/products", params("condition=New")), false);
  assert.equal(isNavLinkActive("/products?condition=Used", "/products", params("")), false);
  assert.equal(isNavLinkActive("/services#sell", "/services", params("")), true);
});

test("truncateText keeps short text and cuts long text with an ellipsis", () => {
  assert.equal(truncateText("  Smouha,   Alexandria ", 40), "Smouha, Alexandria");
  assert.equal(truncateText("abcdefghij", 5), "abcd\u2026");
});

const node = (id: string, slug: string, name: string, children: CategorySource[] = []): CategorySource => ({ id, slug, name, nameEn: null, icon: null, children });

test("site categories list sub-categories from the tree, then New and Used", () => {
  const menu = [node("1", "graphics-cards", "Graphics Cards")];
  const tree = [node("1", "graphics-cards", "Graphics Cards", [node("2", "nvidia", "NVIDIA")])];
  const [category] = toSiteCategories(menu, tree, {
    name: (item) => item.name,
    newIn: (name) => `New ${name}`,
    usedIn: (name) => `Used ${name}`
  });
  assert.equal(category?.iconKey, "gpu");
  assert.deepEqual(category?.children.map((child) => child.label), ["NVIDIA", "New Graphics Cards", "Used Graphics Cards"]);
  assert.equal(category?.children[0]?.href, "/products?category=nvidia");
});
