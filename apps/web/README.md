# @mas/web

Mohamed Ali Computer Store web app: Next.js 16 (App Router), React 19, Tailwind CSS v4, `next-intl` (English default at `/`, Formal Arabic at `/ar`).

## Scripts (run from the repo root)
- `npm run dev -w @mas/web` / `npm run build -w @mas/web` / `npm run lint -w @mas/web` / `npm run typecheck -w @mas/web`
- `npm test -w @mas/web` runs the pure-logic unit tests (`node --test`).
- `npm run e2e -w @mas/web` runs Playwright E2E tests against a local stack.

## Environment
- `MAS_API_ORIGIN` (default `http://localhost:8180`): the API. `/api/*` is rewritten to it so the browser sees one origin; server components call it directly. See `.env.example`.

## Structure
- `src/app/[locale]` routes and layouts (`(store)`, `admin`, `cashier`); `src/proxy.ts` locale routing.
- `src/components/ds` design system primitives; `src/components/site` storefront frame (top bar, header, footer, maintenance gate); `src/components/document` print invoice helpers.
- `src/features/*` feature views, rules (`*-rules.ts` + tests), and API wrappers.
- `src/lib/api` server and browser API clients (`@mas/api-client`); `src/lib/storefront.ts` layout data with safe fallbacks.
- `messages/{en,ar}.json` every UI string; design tokens in `src/app/globals.css`.
