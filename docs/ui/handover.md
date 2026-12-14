# UI rebuild: handover (Historical archive — completed Dec 2026)

> **Status (Dec 2026 — COMPLETED):** All UI phases (0–8), redesign passes (1–18), Master Upgrade Plan batches (Batch 1 + 2.1–2.10), dead-code cleanup, and end-to-end human QA are **100% completed, merged to `main`, and deployed live**.
> For the current architecture, roadmap, and detailed change log, read `docs/02-architecture.md`, `docs/05-roadmap.md`, and `docs/ui/progress.md`. The sections below are preserved as historical context from 27 Nov 2026.

Read this first if you are an AI (or a person) picking up the storefront and admin rebuild. It records where the work stopped, the rules the owner set, how the work is done, and what comes next. Read it together with `docs/ui/design-system.md` (the rules for every screen) and `docs/ui/progress.md` (what each phase built, deleted and decided).

## 1. Where it stopped

- `main` (also on GitHub) has phases 0 to 5 merged, the last merge being `3faa3e4` ("Merge ui/phase-5-account-auth …").
- Nothing is uncommitted. No phase 6 branch exists yet.
- Done and owner-approved, on the design system:

| Phase | Scope | Branch (merged) |
|---|---|---|
| DS | Tokens, type scale, components in `apps/web/src/components/ds/`, live showcase `/kit`, spec `docs/ui/design-system.md` | `ui/ds-foundation` |
| 1 | Site frame (`components/site/`) and home (`features/home/`) | `ui/phase-1-shell-home` |
| 2 | Catalog, search and product page | `ui/phase-2-catalog-product` |
| 3 | Mini cart, cart, checkout and success | `ui/phase-3-cart-checkout` |
| 4 | PC builder, quote, shared build, ready builds, build-sharing switch | `ui/phase-4-builder-builds` |
| 5 | Sign-in, account frame, orders, order page, tracking `/t/[token]`, favourites, invoices, requests, addresses, settings and security | `ui/phase-5-account-auth` |

- Store switches added so far (store settings → `controls`, every one off by default, admin keeps its own screens):
  - `warrantyEnabled`: warranty is hidden for customers only.
  - `servicesEnabled`: "Sell your device" and "Our services" requests, page and links.
  - `buildSharingEnabled`: saving and sharing builds, `/b/[token]`, `/customer-builds`, "My Builds" and reactions. The API answers 404 while it is off.

## 2. Owner rules (must hold on every screen)

1. The site is English-first: `/` is English, `/ar` is Arabic. Arabic copy is formal, never colloquial. The store name "Mohamed Ali Computer Store" is never translated, also on Arabic pages. The builder is "Build Your PC" / "جمّع جهازك" (never "ابنِ جهازك").
2. It looks like a normal full-width commercial hardware store: top bar, mega menu, banner slider, product rails, product cards. It is not app-like and not plain.
3. Follow the design system: semantic tokens only (no hard-coded colors), light and dark, LTR and RTL with logical properties, no horizontal scroll at 375 px.
4. Never show item codes (MA-xxxx) to customers. Condition is only New/Used (جديد/مستعمل), with no grades.
5. Payment methods are shown as marks/chips, never listed in a sentence.
6. Auth is email code + Google only. No passwords, no SMS.
7. A feature the owner does not want is turned off by a settings switch (default off, admin form switch, API 404 for customers, hidden page, links, sitemap and llms entries). It is never deleted.
8. Footer credit is "Developed by 3bdalmlek", linking to https://www.facebook.com/3bdalmlekz.
9. Never commit secrets, archives, logs, screenshots or generated output. `apps/web/public/kit-demo/` (demo photos) and `brand/*.pdf` are git-ignored.
10. If a business decision is missing, ask the owner; don't invent one. Reply to the owner in Egyptian Arabic, short.
11. Change presentation only. Keep data loading, hooks, `lib/**`, URL params, metadata, SEO, JSON-LD and noindex as they are. If a screen needs data the API does not send, don't fake it: list it under "Needs backend".
12. Leave no dead code: delete old presentation components a phase stops using (grep the whole `src` first).

## 3. How the work is done

**Roles.**
- **Lead (Claude Opus):** plans each phase, writes the brief, does the backend changes, and reviews every phase in the browser before the owner sees it.
- **Builder (Claude Sonnet subagents):** builds each phase from the brief.
- Only one writer works on the same files at a time.

**Per phase:**
1. Branch from `main`: `ui/phase-N-<name>`.
2. Write the brief for the builder:
   - files and routes;
   - which ds components to reuse;
   - the owner rules above;
   - the checks to run;
   - what to report (commits, built, deleted, decisions, needs backend, checked / not checked).
3. The builder commits on the branch and adds a "Phase N" entry to `docs/ui/progress.md`.
4. The lead reviews in the browser:
   - views: English and `/ar`, at 1440 and 375 width;
   - checks: no horizontal scroll, no console errors, a real sign-in for account screens, owner-rule violations;
   - then fixes what it finds and commits.
5. Push the branch and ask the owner: "Approved, continue" or "I have notes".
6. After approval, merge into `main` and push:
   ```
   git checkout main && git merge --no-ff ui/phase-N-... -m "Merge ...: ... (owner approved)" && git push origin main
   ```

**Web checks** (from `apps/web`): `npm run typecheck`, `npm run lint` (must be 0 errors / 0 warnings), `npm test` (Node test runner, 935 tests at the end of phase 5). Pure logic lives in `*-rules.ts` files with a `*.test.ts` next to it.

**Backend changes** (.NET 10 modular monolith, PostgreSQL, EF Core):
- **Where:** in a temporary git worktree on `main` (outside the web working copy), then fast-forward `main`, push, and merge `main` into the open UI branch.
- **Typed client:** after an API contract change, regenerate it: `npm run generate` in `packages/api-client` writes `src/generated/schema.d.ts` (not committed).
- **Contract file:** `UPDATE_API_CONTRACT=1` rewrites `packages/api-client/openapi.v1.json` during the test run.
- **Arabic error messages** live in `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`.
- **Running tests:** on this machine `dotnet test` started from an AI tool aborts with "Access is denied" (testhost). Run them in the .NET SDK container instead, from the repo or worktree root:
  ```
  docker run --rm -v "<repo>:/src" -v mas-nuget:/root/.nuget/packages \
    -v //var/run/docker.sock:/var/run/docker.sock \
    -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -e TESTCONTAINERS_RYUK_DISABLED=true \
    [-e UPDATE_API_CONTRACT=1] -w /src mcr.microsoft.com/dotnet/sdk:10.0 \
    dotnet test tests/HardwareStore.Api.Tests --artifacts-path /src/tb -v q -nologo [--filter ...]
  ```
  - `--artifacts-path` must be inside `/src`.
  - Delete `tb/` before committing; it is not ignored.
  - The full suite has 1300 tests and takes about 10 minutes.
  - **Test gotcha:** creating an account with a new permission role bumps the permission revision and signs out sessions already open, so create admin clients before customer clients.

**Local review stack** (for browser checks):
- **Database and API:** `docker compose -p mas-review` runs PostgreSQL (port 5533) and the API (port 8180, Development).
  - Started with `--env-file <env> -f compose.yaml -f <override>`.
  - The env file defines `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `POSTGRES_PORT`, `API_PORT` and `PREVIEW_KEY`.
  - The override sets `ConnectionStrings__Migrations` and `Preview__Enabled/BootstrapKey/OwnerEmail/OwnerUsername/OwnerFullName` for the api service.
  - These two files hold passwords and keys, so they live outside the repo. If they are gone, recreate them with new values; never commit them.
- **Web:** the Next dev server on port 3190 with `MAS_API_ORIGIN=http://127.0.0.1:8180`. Port 8085 belongs to a different, older preview API; don't use it.
- **Seed demo data:**
  1. GET `/api/v1/identity/antiforgery` with a cookie jar.
  2. POST `/api/v1/development/preview/initialize` with headers `X-Preview-Bootstrap-Key` and `X-CSRF-TOKEN`.
- **Sign in for review (local Development only):**
  1. On `/login`, enter `demoN@example.com` (N = 1…10).
  2. Read the code from GET `http://127.0.0.1:8180/api/v1/development/preview/email-code?email=…` with header `X-Preview-Bootstrap-Key`. The JSON field is `code`.
  - Each email allows only a few attempts. demo1 and demo2 were used on 27 Nov.

## 4. Next steps (in order)

### Phase 6: content and info pages (branch `ui/phase-6-content-pages`)
Rebuild on the ds, inside the site frame. These pages still import from `components/store/`, `components/ui/` or `components/layout/`:
- `/faq` (`features/faq/`): an `Accordion` grouped by topic. The warranty FAQ entry only shows while `warrantyEnabled`; the owner has not confirmed this, so ask.
- `/policies/[kind]`: shipping and deposit, returns, exchanges, terms. A readable article layout with a side table of contents on desktop.
- `/feedback` (`features/feedback/FeedbackForm.tsx`): complaints and suggestions, with a ds form and a success state.
- `/p/[slug]` (articles / CMS pages) and the `/[...rest]` catch-all.
- `/warranty` and `/services`: restyle them, but they stay `notFound()` while their switches are off.
- `/customer-builds` and `CommunityBuildCard`: restyle them, but they stay `notFound()` while `buildSharingEnabled` is off.
- `not-found.tsx`: a proper ds 404 with search, popular categories and a home link.
- Leftovers outside the account area that still use old components:
  - `features/home/CategoryShelf.tsx` and `HomeFaq.tsx`;
  - `features/cart/AddToCartButton.tsx`;
  - `features/favourites/FavouriteButton.tsx`;
  - `components/layout/BackToTop.tsx`;
  - `app/[locale]/layout.tsx`;
  - `app/sitemap.ts` (check what it imports);
  - `/kit` (`KitBars.tsx`, `KitControls.tsx`).
- Leave `/i/[token]` (the formal invoice) as it is. It is a print document, and `components/document/` belongs to it.

### Phase 7: admin redesign and cashier
- The whole admin (`app/[locale]/admin/**`, `features/admin/**`, 31 pages) moves to the ds `AdminShell`, `DataTable`, forms and dialogs.
- Order of work, by size: settings, orders, inventory, purchases, builds, users and roles, POS, partners, expenses, audit, requests, customers, content, customer-builds moderation, trash, data reset.
- Add a separate cashier route `/cashier` for the built-in "كاشير" role, with a POS-first screen.
- The admin keeps warranty screens and the customer-builds queue even when the customer switches are off. The store-controls form must send the current value of every switch on save.
- Split it into sub-phases (7a, 7b, …), each reviewed and approved like the storefront phases.

### Phase 8: cleanup
- Delete `components/store/`, `components/ui/`, `components/layout/` and the legacy CSS aliases in `globals.css` once nothing imports them.
- Run a full audit: no hard-coded colors, no item codes on customer screens, both locales complete, unused message keys removed.

## 5. Backend follow-ups (not done yet)
- **Docker:** the local Docker image store has a corrupted layer (`unpigz … crc32 mismatch`), so the review API image can't be rebuilt. Restart Docker Desktop (or reset its image store), then rebuild the api service. Until then the local API runs an image from before the demo-data fix (`913bea8`), so the builder doesn't show clashes or a power estimate on demo data yet.
- **Admin:** home-banner management (the recommended next backend step).
- **Catalog and builds:**
  - Category counts.
  - Offer item slugs.
  - A slug on `CartLine`.
  - Ready builds: a build condition, sort and paging on `/store/assemblies`, part photos and specs in `PublicUnitView`, compatibility and power for ready builds, and a title for every build (today `buildTitle` can fall back to the code).
- **Orders and tracking:**
  - A cancel-order endpoint.
  - Paging on `/orders/mine`.
  - An invoice id on the order.
  - Item photos, unit prices, subtotal, shipping and discount in `TrackingView`.
  - The order's delivery time is saved in Arabic only.
- **Requests:** `MyRequestView.item` should send a model name, never the item code.

## 6. Open owner questions
- Should the admin manage the home banners?
- Do offers or bundles get their own pages?
- Show category counts?
- Does the warranty FAQ entry follow the warranty switch?
- Should the cart page have a coupon box?
- Guest checkout is off in the demo. Is that intended?
- Confirm the logo clear-space and minimum size (page 4 of the design-system PDF).
