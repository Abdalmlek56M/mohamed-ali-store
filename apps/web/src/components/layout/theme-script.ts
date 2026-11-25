export const THEME_STORAGE_KEY = "mas.theme";
export const THEME_COOKIE = "mas.theme";

/** A year: the choice is a preference, not a session. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export type Theme = "light" | "dark";

/** Matches `/admin`, `/ar/admin`, `/en/admin` and any route underneath them. */
export function isAdminPath(pathname: string): boolean {
  return /^\/(?:(?:ar|en)\/)?admin(?:\/|$)/.test(pathname);
}

/** Storefront defaults to dark (`#03080F`); admin defaults to light (`#F5F8FC`). */
export function defaultThemeForPath(pathname: string): Theme {
  return isAdminPath(pathname) ? "light" : "dark";
}

/** Reads an explicit `"light"` or `"dark"` choice; anything else falls back (`"dark"` for the storefront). */
export function parseTheme(value: string | null | undefined, fallback: Theme = "dark"): Theme {
  if (value === "light" || value === "dark") return value;
  return fallback;
}

/** The cookie text that remembers a theme for the server (it writes `data-theme` into the page, so a language switch never flashes). */
export function themeCookie(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`;
}

/**
 * Runs in `<head>` before first paint:
 * 1. Explicit cookie (`mas.theme=light|dark`) wins.
 * 2. Else explicit localStorage (`light|dark`) is applied and copied to the cookie once.
 * 3. Else defaults to `light` on `/admin` routes and `dark` everywhere on the storefront.
 */
export const THEME_INIT_SCRIPT =
  `try{var d=document.documentElement,m=document.cookie.match(/(?:^|; )${THEME_COOKIE.replaceAll(".", "\\.")}=(light|dark)/),` +
  `s=m?null:localStorage.getItem("${THEME_STORAGE_KEY}"),` +
  `v=m?m[1]:(s==="light"||s==="dark"?s:null),` +
  `a=/^\\/(?:(?:ar|en)\\/)?admin(?:\\/|$)/.test(location.pathname),` +
  `t=v||(a?"light":"dark");` +
  `d.dataset.theme=t;` +
  `if(!m&&v)document.cookie=v==="light"?"${themeCookie("light")}":"${themeCookie("dark")}"` +
  `}catch(e){}`;
