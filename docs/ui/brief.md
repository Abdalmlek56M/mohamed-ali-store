# UI brief — Mohamed Ali Computer Store

The current screens in `apps/web` are a **placeholder from an earlier design**. They work and are wired to the API; their look must be **replaced completely** — layout, navigation, components, type, colour, motion. Keep the data flow, routes and logic files; rebuild what the customer sees.

## 1. Who the shop is
A computer shop in Egypt that sells new and used PC parts, ready builds and **bundles** (board + processor + cooler at one price, "available with this offer: 128 GB M.2 for 700"). It sells mostly on Facebook and WhatsApp today; the site must feel like the same shop, only easier: find the part, see the price, order or ask on WhatsApp. Payments: cash, InstaPay, wallets, cards, Fawry. Customers are mostly young gamers and people upgrading a used PC on a budget, on mid-range Android phones.

What sells: **the price and the deal**. The shop's own posts put the product name and the price huge, the rest small. The site keeps that energy without looking like a flyer.

## 2. Identity (from the logo — `brand/logo-mark.svg`, `brand/logo-full.svg`)
| Token | Value | Use |
|---|---|---|
| `--ink` | `#03080F` | dark background (dark theme base) |
| `--panel` | `#0A1422` | dark surfaces |
| `--line` | `#16263A` | dark borders |
| `--blue` | `#1B8FFF` | primary: actions, links, focus, active states |
| `--cyan` | `#86DCFF` | the second logo colour: prices, highlights, "deal" moments only |
| `--paper` | `#F5F8FC` | light background |
| `--text` | `#E8F1FB` (dark) / `#0B1422` (light) | body text |
| success / warning / danger | pick AA-contrast greens, ambers, reds that sit with the blues | status only |

- **Dark theme is the default** (the brand is a monitor glowing in a dark room). Light theme stays available and must be equally finished. Admin defaults to light.
- **Type:** Latin and all numbers/prices in **Montserrat** (the logo face; 800–900 for prices and headings, 500–600 for UI). Arabic in **Alexandria** (geometric, matches Montserrat; 700–800 headings, 400–500 body). Both via `next/font/google`. Prices use tabular figures.
- **Shape language from the mark:** rounded rectangles with a thick outline (the monitor), and the 45° diagonal strokes of the M. Use the diagonal as the one signature detail: a diagonal cut on the deal badge, a diagonal divider, the active-tab marker. Corner radius one scale only (e.g. 10 / 16 / 24). Outlines over shadows.
- One icon set, 2 px stroke, rounded caps (match the logo strokes). Payment-method logos as real marks in the footer and checkout.

## 3. Anti-patterns (reject your own work if you see these)
- Purple/indigo gradients, gradient text, "glassmorphism" panels, glow on everything, floating blurred blobs, starfield or particle backgrounds.
- A hero with a big headline + subline + two buttons + a stock photo. The home page opens on **products and deals**, not a slogan.
- Rows of identical feature cards with an icon in a circle ("Fast delivery / Best prices / Support 24/7").
- Emoji, sparkle icons ✨, "AI" decoration, fake testimonials, fake counters ("+10,000 customers").
- Everything centred; everything in cards; shadows stacked on borders; five font sizes on one card.
- Copy that explains instead of informs. One short line beats a paragraph.

## 4. Experience — what is new
- **Navigation:** sticky slim header (logo, search field always visible on desktop, cart, account). On phones a **bottom tab bar**: الرئيسية · الأقسام · البيلدر · السلة · حسابي (cart count on the tab). Categories open as a full-height sheet on phone, a two-column panel on desktop.
- **Search first:** search suggests items, categories and builds as you type (use the existing search API), shows price and condition in the suggestion, remembers recent searches locally.
- **Product card:** photo on a neutral tile, name (2 lines max), condition chip (جديد / مستعمل), price large in Montserrat, out-of-stock clearly struck; one action (add to cart). No codes, no star ratings.
- **Deal / bundle presentation:** offers and builds show what is inside as a compact list of parts with a single total; the "available with this offer" add-ons appear as optional chips with their own price.
- **Catalog:** filters as chips over the grid on phone (open a sheet for more), a side column on desktop; result count and sort always visible; grid/list toggle; infinite "load more" on top of API paging, URL keeps the state.
- **Product page:** gallery (swipe on phone), price block (context prices shown as plain choices when the API returns them), condition, warranty, stock state, add to cart + WhatsApp ask button, specs as a clean two-column table, FAQs, related items.
- **Builder:** a plain, fast guided step list (one slot per step) with a sticky summary that shows total, power estimate and compatibility state from the API. Each step lists compatible options as compact rows (photo, name, condition, price). Saved/shared builds, quote page and "add all to cart" stay. **No drawing of the PC case** (owner decision): delete the old case drawing completely — `CaseBlueprint.tsx`, `blueprint-geometry.ts`, `blueprint-shapes.ts`, `blueprint-state.ts`, their tests, `app/blueprint.css` and every import or reference to them (layout, globals.css, kit-rules test, slot-names test). This is the one allowed deletion of `*-rules`/logic files; nothing else in `features/builder` that the builder still uses is removed.
- **Cart and checkout:** cart as a side sheet + full page; checkout in one page with clear sections (contact, address with the governorate list, delivery, payment method, review), sticky total on phone, coupon field, WhatsApp fallback.
- **Account:** one overview screen (latest order with its tracking state, warranties ending soon, saved builds) then sections. Tracking page `/t/[token]` as a clear vertical timeline.
- **Documents:** invoice `/i/[token]` and build quote print well on A4 in black and white, with the logo.
- **Empty, loading and error states** designed for every list and page (skeletons, not spinners).
- **Motion:** short (150–250 ms), CSS only, purposeful: sheets slide, tabs move their marker, cards lift 2 px on hover (desktop only). Nothing loops.

## 5. Pages (all exist; redesign each)
Store (`app/[locale]/(store)`): home `/`, catalog `/products`, product `/p/[slug]`, builds `/builds`, build `/builds/[code]`, builder `/builder` + `/builder/quote`, shared build `/b/[token]`, community builds `/customer-builds`, cart `/cart`, checkout `/checkout` + `/checkout/success`, tracking `/t/[token]`, invoice `/i/[token]`, login `/login`, account (`/account`, orders/[id], addresses, builds, favourites, invoices, profile, requests, warranties), warranty lookup `/warranty`, services (sell / trade-in) `/services`, feedback `/feedback`, FAQ `/faq`, policies `/policies/[kind]`, not found.
Admin (`app/[locale]/admin`): ~25 screens — **reskin only** (phase 5): new tokens, fonts, logo and sidebar styling through the shared admin kit in `features/admin/kit/`; no layout rewrites.

## 6. Phases (one branch and one session each)
| # | Scope | Done when |
|---|---|---|
| 0 | Design system: tokens (dark + light), fonts, icon set, primitives in `components/ui` (button, field, select, chip, badge, price, card, sheet, tabs, skeleton, empty/error), header, bottom tab bar, footer, theme toggle. A hidden `/[locale]/kit` page (noindex, dev only) that shows every primitive in both themes and both directions. | The kit page is complete and every existing page still renders with the new primitives |
| 1 | Home, catalog, product page, search | All three work at 360 / 768 / 1440 px, both themes, AR + EN |
| 2 | Builds, build page, builder, quote, shared and community builds | Builder flow done end to end against the local API |
| 3 | Cart, checkout, success, tracking, invoice, login | An order can be placed and tracked on a phone width |
| 4 | Account (all sections), warranty, services, feedback, FAQ, policies, 404 | No page left in the old look |
| 5 | Admin reskin through the kit | Admin uses the new tokens, fonts and logo everywhere |
| 6 | Polish: motion pass, accessibility pass, Lighthouse mobile (performance ≥ 90, accessibility and SEO 100 on home, catalog, product), Playwright e2e green | Reviewed and merged |

## 7. Checks at the end of every phase
Run from `apps/web`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Then open the pages of the phase at 360 and 1440 px in dark and light, Arabic and English, and fix what looks wrong before writing `docs/ui/progress.md`. Local run (API + database + web): `docs/06-operations.md`.
