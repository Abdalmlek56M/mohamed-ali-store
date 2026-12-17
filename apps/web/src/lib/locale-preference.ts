import type { Locale } from "../i18n/routing.ts";

/** Cookie name used to remember the user's explicit language choice across Store, Admin, and Cashier. */
export const LOCALE_COOKIE = "mas_locale";

const MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/** Parses a stored locale cookie value into a valid Locale or `null`. */
export function parseLocaleCookie(value: string | undefined | null): Locale | null {
  if (value === "ar" || value === "en") return value;
  return null;
}

/**
 * Computes whether a request without an explicit `/ar` or `/en` URL prefix should redirect to `/ar/...`
 * based on the user's saved locale cookie. First-time visitors (no cookie) always stay on English at `/`.
 */
export function resolvePreferredRedirect(pathname: string, search: string, cookieValue: string | undefined | null): string | null {
  const preferred = parseLocaleCookie(cookieValue);
  if (preferred !== "ar") return null;
  if (pathname === "/ar" || pathname.startsWith("/ar/") || pathname === "/en" || pathname.startsWith("/en/")) {
    return null;
  }
  const normalized = pathname === "/" ? "/ar" : `/ar${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
  return `${normalized}${search}`;
}

/** Persists the user's explicit language selection in a first-party cookie for 1 year. */
export function persistLocalePreference(locale: Locale): void {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${MAX_AGE_SECONDS}; SameSite=Lax`;
}
