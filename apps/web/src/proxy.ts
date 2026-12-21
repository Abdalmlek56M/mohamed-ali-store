import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { createServerApi } from "./lib/api/server";
import { LOCALE_COOKIE, resolvePreferredRedirect } from "./lib/locale-preference";
import { localizedPath, parseLegacyProductPath, productPath } from "./lib/seo/urls";

const handleI18nRouting = createMiddleware(routing);
const MOVED_PERMANENTLY = 301;
const TEMPORARY_REDIRECT = 307;

/** The current slug of a published item by its old MA code; `null` when it is unknown, hidden or the API fails. */
async function slugForCode(code: string): Promise<string | null> {
  try {
    const { data } = await createServerApi({ fresh: true }).GET("/api/v1/store/items/{key}", { params: { path: { key: code } } });
    return data?.slug ?? null;
  } catch {
    return null;
  }
}

/** Old `/products/MA-0142` links answer 301 to `/p/<slug>`; saved Arabic preference persists across Store, Admin, and Cashier. */
export default async function proxy(request: NextRequest) {
  const legacy = parseLegacyProductPath(request.nextUrl.pathname);
  const slug = legacy ? await slugForCode(legacy.code) : null;
  if (legacy && slug) return NextResponse.redirect(new URL(localizedPath(legacy.locale, productPath(slug)), request.url), MOVED_PERMANENTLY);

  const preferredPath = resolvePreferredRedirect(
    request.nextUrl.pathname,
    request.nextUrl.search,
    request.cookies.get(LOCALE_COOKIE)?.value
  );
  if (preferredPath && request.nextUrl.pathname !== "/store-preview") {
    return NextResponse.redirect(new URL(preferredPath, request.url), TEMPORARY_REDIRECT);
  }

  return handleI18nRouting(request);
}

export const config = {
  // Everything except the API, Next internals, the share image and files with an extension.
  matcher: ["/((?!api|_next|_vercel|opengraph-image|.*\\..*).*)"]
};
