# Mohamed Ali Computer Store — rules for the UI agent

You are rebuilding the **user interface** of a working online store for a computer shop in Egypt (new and used PC parts, bundles, ready builds, a PC builder, an admin with POS and inventory). The backend is finished and tested. Your job is the look and the experience, not the business rules.

Read before any work, in this order:
1. This file.
2. `docs/ui/brief.md` — the design direction, the page list and the phases. **This is your spec.**
3. `docs/01-business.md` — what the shop sells and how it talks to customers.
4. `docs/04-engineering-standards.md` and `docs/02-architecture.md §7 Frontend`.
5. `apps/web/AGENTS.md` if present — Next.js 16 differs from older versions; read the guide in `node_modules/next/dist/docs/` before using an API you are not sure about.

## Skills (in `.gemini/skills/`)
- `frontend-design`: use for every visual decision. The identity in `docs/ui/brief.md §2` is fixed and wins over any suggestion in the skill (colours, fonts, shape).
- `vercel-react-best-practices`: use when writing or reviewing React / Next.js code (server vs client components, data fetching, bundle size, re-renders).

## What you may change
- Everything that decides how the web app **looks and feels**: `apps/web/src/app/**` page markup, `apps/web/src/components/**`, the `*.tsx` view files in `apps/web/src/features/**`, `apps/web/src/app/globals.css`, fonts, icons, motion, `apps/web/messages/*.json` (text).
- New presentational components, as long as each one has one job and is reused instead of copied.

## What you must not change
- The backend (`src/`, `tests/`), the API contract `packages/api-client/openapi.v1.json`, generated types, `deploy/`, `docker/`, `.env*`, migrations.
- Logic files in the web app: `*-api.ts`, `*-rules.ts`, `lib/**`, hooks (`use-*.ts`), `proxy.ts`, SEO helpers, analytics rules. Use them as they are. If a view really needs a new pure helper, add a new `*-rules.ts` with a `node --test` test next to it — never put rules inside a component.
- Routes and URLs (they are indexed by Google). You may redesign every page, not rename or remove one.
- Auth: email code + Google only. Never add passwords or SMS.

If a screen needs data the API does not return, **stop and write it in `docs/ui/progress.md` under "Needs backend"**. Do not fake it, do not hard-code it.

## Product text (English first)
- English is the default locale at `/`; Arabic is complete at `/ar`. Every string lives in `messages/en.json` and `messages/ar.json`. Never hard-code text in a component. The store name "Mohamed Ali Computer Store" is never translated.
- The design system is `docs/ui/design-system.md`; it wins over the brief on tokens, type and components.
- Customer text is plain short English, and **clear formal Arabic** on `/ar`, short, concrete, like a good shop assistant. Condition is only "New"/"Used" ("جديد"/"مستعمل") — no grades, no "حالة ممتازة", no explanations of how the price was made.
- Banned: hype and filler ("اكتشف عالم", "تجربة لا مثيل لها", "ارتقِ بتجربتك", "Unleash", "Elevate", "seamless"), emoji in UI text, exclamation marks in labels, invented numbers or reviews.

## Rebuild, never restyle
- The existing screens belong to another store's design. The result must not resemble it at all (see `docs/ui/brief.md §5`).
- Do not edit an old view component into a new one. Design the screen again from the brief, build it with new components, then delete the old component and its CSS once nothing uses it.
- You may drop purely decorative home-page sections. You may not drop a feature that has its own route or API.

## Quality bar
- Must look like a real, confident shop — not a template, not "AI-made". See the anti-patterns list in the brief. When in doubt, choose less decoration and better typography.
- Icons over words where the icon is obvious; one icon set, one stroke width.
- Use logical CSS (`ms-`, `me-`, `start`, `end`), never `left/right` for layout. Check every screen in English, then Arabic (RTL).
- Phone first (most customers are on Android phones, mid-range). Every screen must work at 360 px wide and look intentional at 1440 px.
- Built to grow: thousands of items and customers. Lists come from paged API calls (never load "all"), images go through `next/image` with real sizes, server components by default, client components only where there is interaction. No layout shift, no heavy animation libraries, all motion off under `prefers-reduced-motion`.
- Accessibility: real buttons and links, visible focus, labels on every field, contrast AA in both themes.

## How to work
- One phase from the brief per session, on its own branch `ui/phase-N-short-name`. Never work on `main`, never push to `main`, never force-push.
- Small commits with clear messages. Do not commit secrets, logs, screenshots, `node_modules`, build output.
- At the end of every phase run `/check` (or the commands in `.gemini/commands/check.toml`) and make all of it green: typecheck, lint, unit tests, production build. Fix, don't silence (no `eslint-disable`, no `any`, no `@ts-ignore`).
- Then add a short entry to `docs/ui/progress.md`: what was done, what is left, anything that needs the owner or the backend. The lead engineer reviews the branch before it is merged.
- Missing business decision → write the question in `progress.md` and pick nothing. Missing design decision → follow the brief; if the brief is silent, choose the simpler option and note it.
