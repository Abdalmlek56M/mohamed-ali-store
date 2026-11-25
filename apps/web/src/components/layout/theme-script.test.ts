import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  THEME_COOKIE,
  THEME_INIT_SCRIPT,
  defaultThemeForPath,
  isAdminPath,
  parseTheme,
  themeCookie
} from "./theme-script.ts";

/** Runs the head script against a fake page and returns what it left behind. */
function run(cookie: string, stored: string | null, pathname = "/") {
  const root = { dataset: {} as Record<string, string> };
  const written: string[] = [];
  const document = {
    documentElement: root,
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      written.push(value);
    }
  };
  const location = { pathname };
  new Function("document", "localStorage", "location", THEME_INIT_SCRIPT)(
    document,
    { getItem: () => stored },
    location
  );
  return { theme: root.dataset.theme, written };
}

describe("theme", () => {
  it("recognises explicit light and dark values and defaults storefront to dark", () => {
    assert.equal(parseTheme("dark"), "dark");
    assert.equal(parseTheme("light"), "light");
    assert.equal(parseTheme("blue"), "dark");
    assert.equal(parseTheme(undefined), "dark");
    assert.equal(parseTheme(undefined, "light"), "light");
  });

  it("detects admin paths across locales for the default theme", () => {
    assert.equal(isAdminPath("/admin"), true);
    assert.equal(isAdminPath("/admin/orders"), true);
    assert.equal(isAdminPath("/en/admin"), true);
    assert.equal(isAdminPath("/ar/admin/pos"), true);
    assert.equal(isAdminPath("/products"), false);
    assert.equal(isAdminPath("/admin-help"), false);
    assert.equal(defaultThemeForPath("/"), "dark");
    assert.equal(defaultThemeForPath("/en/products"), "dark");
    assert.equal(defaultThemeForPath("/admin"), "light");
    assert.equal(defaultThemeForPath("/en/admin/stock"), "light");
  });

  it("writes a year-long cookie the server can read", () => {
    assert.equal(themeCookie("dark"), `${THEME_COOKIE}=dark; path=/; max-age=31536000; samesite=lax`);
    assert.equal(themeCookie("light"), `${THEME_COOKIE}=light; path=/; max-age=31536000; samesite=lax`);
  });

  it("head script: the cookie wins over the stored choice on both storefront and admin", () => {
    assert.deepEqual(run("a=1; mas.theme=dark", "light", "/admin"), { theme: "dark", written: [] });
    assert.deepEqual(run("mas.theme=light", "dark", "/"), { theme: "light", written: [] });
  });

  it("head script: an old stored choice is copied into the cookie once", () => {
    assert.deepEqual(run("", "dark", "/admin"), { theme: "dark", written: [themeCookie("dark")] });
    assert.deepEqual(run("", "light", "/"), { theme: "light", written: [themeCookie("light")] });
  });

  it("head script: nothing saved defaults storefront to dark and admin to light without writing a cookie", () => {
    assert.deepEqual(run("", null, "/"), { theme: "dark", written: [] });
    assert.deepEqual(run("other=1", "weird", "/en/products"), { theme: "dark", written: [] });
    assert.deepEqual(run("", null, "/admin"), { theme: "light", written: [] });
    assert.deepEqual(run("", null, "/en/admin/orders"), { theme: "light", written: [] });
  });
});
