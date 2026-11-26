# UI brief — Mohamed Ali Computer Store

> **26 Nov 2026:** the UI restarts on `docs/ui/design-system.md` (English first at `/`, Arabic at `/ar`, light store theme with navy bars, Inter + Montserrat + Noto Kufi Arabic, `lucide-react` icons). That file wins over §2 and §4.1 below; the store structure (§3–§4), pages (§7) and business rules here still apply.

The screens in `apps/web` come from **another store's design**. This site must not look or feel like that store in any way: someone who opens both must think they are two unrelated sites built by two different teams. Same data and routes, **different product**: new layout, new navigation, new page structure, new components, new interactions, new design system.

**Restyling is not enough.** Recolouring an old component, renaming it, or keeping its structure with new tokens counts as a failure. Each screen is designed again from the customer's task, then built with new components; the old view component is deleted once nothing uses it. §5 lists the old design's signatures: none of them may survive.

## 1. Who the shop is
A computer shop in the computer market in Smouha, Alexandria, that sells new and used PC parts, ready builds and **bundles** (board + processor + cooler at one price, "available with this offer: 128 GB M.2 for 700"). It sells mostly on Facebook and WhatsApp today; the site must feel like the same shop, only easier: find the part, see the price, order or ask on WhatsApp. Customers are mostly young gamers and people upgrading a used PC on a budget, on mid-range Android phones.

What sells: **the price and the deal**. The shop's posts put the product name and the price huge, the rest small. The site keeps that energy without looking like a flyer.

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

- **Dark theme is the default.** Light theme stays available and equally finished. Admin defaults to light.
- **Type:** Montserrat for Latin, numbers and prices (800–900 for prices and headings); Alexandria for Arabic. Prices use tabular figures.
- **Shape language from the mark:** the thick-outlined monitor frame and the 45° strokes of the M. The diagonal is the one signature detail (ticket corners, deal tags, dividers).
- One icon set, 2 px stroke, rounded caps. Payment methods shown as real marks: cash, InstaPay, wallet, bank transfer, Visa / Mastercard (only those enabled in settings).

## 3. Concept: "the counter"
The site is the shop's counter: things are laid out like **price tags and tickets**, dense and readable, the way a good shop shows stock, not like a magazine. Lists over card grids, numbers big, words few. Every screen answers one question fast: *what is it, is it new or used, how much, how do I get it.*

**Different does not mean plain.** Every page must look finished and premium: strong hierarchy, real product photos treated well (consistent tiles, good cropping), rich detail in the small things (tabular prices, aligned numbers, careful spacing, the diagonal used with intent), several clearly different section formats on a page instead of one repeated block. A customer should find it the best-looking computer shop site in Egypt, and unlike any other.

## 4. Experience (the new structure)
- **Navigation (store):**
  - Desktop ≥ 1024 px: a **category rail** fixed on the start side (vertical list of top categories with counts, the current one marked; collapses to icons). Header is one line: logo, a wide search field, account, and the **cart as a total in EGP** (not an icon with a count). No dropdown menus in the header.
  - Phone: bottom tab bar (الرئيسية · الأقسام · البيلدر · السلة · حسابي). The header shrinks to the search field after the first scroll. Categories open as a full screen list.
- **Item display = price tag:**
  - Phone: **rows**, not cards — photo 88 px at the start, name (2 lines), condition as text (جديد / مستعمل), price large at the end, one add button.
  - Desktop: a dense grid **without boxes** — photo on a flat tile, name under it, a price bar with the condition. No hover effects that move or swap anything.
  - Sold out: greyed with the price struck, kept in lists after available items.
- **Deals and bundles = tickets:** a ticket shape (diagonal cut corner) with the bundle name, its parts as a short list, one total, and the optional add-ons as small lines with their own price ("+ 128 GB M.2 — 700").
- **Home** (a full, rich page — every section a different format, none from the old home):
  1. **Deals board**: one large featured ticket (the main offer or bundle: photo, parts list, total, add-ons, real end date from the API if it has one) beside a column of smaller tickets.
  2. **"وصل النهاردة / الأسبوع ده"**: a dated feed of new arrivals as price-tag rows grouped by day.
  3. **Shop by budget**: price bands ("أقل من 2,000" · "2,000–5,000" · …) each showing its count and three cheapest items; each band opens the catalog with that price filter.
  4. **Ready builds as spec sheets**: builds side by side as comparison columns (processor, graphics, memory, storage, price) with the cheapest and the strongest marked.
  5. **Brands**: a strip of brand logos from the API that opens the catalog by brand.
  6. **Category directory**: text columns with counts.
  7. **The shop**: address, hours, WhatsApp and Facebook as one band with a map link.
- **Search:** results appear in a full-width panel under the field (items as price-tag rows, categories as text), with recent searches.
- **Catalog:** a **filter bar** across the top (each filter is a button that opens a small panel: condition, price, brand, category specs); active filters show as removable pills in the same bar; result count and sort at the end of the bar. Phone: one "تصفية" button opens a full screen filter page. Items load more on scroll over API paging; the URL keeps the state.
- **Product page:** phone is one column with a **fixed bottom bar** (price + add to cart + WhatsApp). Desktop: large gallery on the start side, a **ticket** purchase panel on the end side (price, condition, warranty from the item, stock, context prices as plain choices), then a full-width spec table, FAQs and related items as price-tag rows.
- **Builder:** a vertical **checklist** (one line per slot: empty, chosen with price, or not compatible), choosing a slot opens a full screen picker with price-tag rows; the total, power estimate and compatibility state stay in a bar at the bottom. No drawing of the PC case: delete the old drawing completely (`CaseBlueprint.tsx`, `blueprint-geometry.ts`, `blueprint-shapes.ts`, `blueprint-state.ts`, their tests, `app/blueprint.css` and every reference). Saved/shared builds, the quote page and "add all to cart" stay.
- **Cart:** a page, not a side drawer. Adding an item shows a short bar at the bottom ("أُضيفت للسلة · عرض السلة"). Checkout is one page with numbered sections and a fixed total bar on phone.
- **Account:** horizontal tabs at the top (scroll on phone), an overview first (latest order and its tracking, warranties ending soon, saved builds). **Orders** as a list of receipt rows (date, number, total, state square); **order detail** looks like a receipt (lines, totals, payment, delivery) with its tracking timeline beside it. **Warranties** as rows with the end date and days left in numbers.
- **Account settings and security** (profile, photo, addresses, sign-in methods, devices and sessions, new-device alerts, email change with the code step): the same functions, a new design — one settings page per topic as clear sections with a short line explaining each, devices as rows (device, place, last seen, "تسجيل الخروج"), sign-in methods as rows with their state; the code step as one inline field, not a dialog.
- **Warranty is hidden from customers for now** (`controls.warrantyEnabled` from `GET /api/v1/storefront/settings`, default false). It only affects the store side; **the admin keeps every warranty screen and action as normal**. While it is false, nothing about warranty appears on the customer side: no `/warranty` page (render not found), no warranties tab or overview block in the account, no warranty line on product, build, cart, checkout, invoice or tracking, no footer link. Build every warranty piece behind that one flag (one helper), so switching it on in the admin brings everything back without code changes. Keep the warranty components; do not delete them.
- **Tracking** `/t/[token]`: a large current state at the top (what happens next, when), then the vertical timeline, then the items as a receipt.
- **Builds** (`/builds`, `/builds/[code]`, `/customer-builds`, `/b/[token]`): list = spec-sheet columns or rows (never picture cards); build page = a ticket with every part as a price-tag row and one total, plus the comparison with similar builds.
- **Footer:** one compact band: the shop (address, hours, WhatsApp, map link, Facebook and Instagram from settings), payment marks, then a small line with policies and FAQ links, and the credit line **"Developed by 3bdalmlek"** linking to `https://www.facebook.com/3bdalmlekz` (opens in a new tab, `rel="noopener"`), in both languages as written.
- **Documents:** invoice and quote print well on A4 in black and white, with the logo.
- **States:** skeletons shaped like the real rows, empty and error states with one action.
- **Motion:** minimal and instant-feeling (≤ 150 ms fades and colour changes). No sliding indicators, no lifts, no parallax, nothing that loops.
- **Admin:** its own new layout — an **icon rail** on the start side with labels on hover, a top bar with the page title, search and the user; full-width tables with sticky headers; forms as full pages with a fixed save bar. Same workflows and permissions, new look and structure.
  - **Dashboard**: today first (new orders, waiting payment, to prepare, cash per account) as large numbers, then the period figures, then lists of what needs action.
  - **Orders**: a **board by status** (New → Confirmed → Preparing → Shipped → Delivered) on desktop with cards you open into a full order page; a status-tabbed list on phone. The order page is a receipt with the next action as the main button.
  - **Customers**: a searchable table; the customer page is a profile header (name, phone, totals, blacklist state) with tabs for orders, warranties, requests, builds and notes.
  - **Inventory and products**: the table with photo, name, condition, price, stock age; item page as a full form with photos at the top.
  - **POS**: a two-pane screen (search and price-tag rows on one side, the receipt on the other) built for a keyboard and a scanner.
  - **Cashier mode — its own route `/[locale]/cashier`** (new route, noindex, disallowed in `robots.ts`, needs `Sales.CreatePOS`): its own layout, not the admin shell. A built-in role `كاشير` exists (POS, pickup hand-over, orders, customer contact, stock without costs); a user with that role signing in, or opening `/admin`, is sent to `/cashier`. Owners and managers can open it too (a link in the admin). The screen is a **full-screen POS**: big search, the receipt, payment, and a small top bar (user, today's sales count and total, pickup orders waiting, sign out). Inside `/cashier` there are only three tabs: بيع · تسليم طلبات الاستلام · بحث عن طلب. Designed for a touch screen and a barcode scanner: big targets, the search always focused, keyboard shortcuts shown on the buttons.

## 4.1 Every element is new (not only pages)
Phase 0 restyled the old primitives in place; that is not enough. Each element below gets a new shape and behaviour. The old version of the whole UI is the commit `08e15c9` (`git show 08e15c9:<path>`, or run it in a separate worktree): before closing a phase, put the old and new screens side by side; if an element reads as "the same thing, recoloured", redo it.

| Element | New design |
|---|---|
| Radius scale | 6 px controls · 12 px surfaces · 20 px sheets. No pills anywhere (no fully rounded buttons, chips or badges). |
| Buttons | Rectangular, 6 px radius, 44 px high. Primary: solid blue, dark text, icon after the label. Secondary: 2 px outline (the monitor frame). Tertiary: plain text with an underline on hover. Icon buttons are 40 px squares. |
| Fields | Filled (`--panel-raised`), no border at rest, a 2 px bottom line; on focus a full 2 px blue outline. Label above, small and muted; help and error text under it. |
| Selects, checkboxes, radios | Choices as full-width rows with a square marker (a diagonal tick for checked), never round radios or square tiles. Long lists open the full-screen picker on phone. |
| Badges / tags | Text tags with one diagonal cut corner, no icons inside. "جديد": cyan fill, dark text. "مستعمل": outline only. Order and warranty states: a small coloured square + plain text. |
| Price | Montserrat 800–900, the currency small after it; deal price in cyan with the old price struck beside it. |
| Toasts | One line in a bar at the bottom (full width on phone, bottom-start on desktop), a coloured stripe at the start for the state, no icon, gone after 3 s, one optional action ("تراجع", "عرض السلة"). |
| Notifications (bell) | The bell opens a full-height panel on the end side (full screen on phone): rows grouped by "اليوم / أمس / أقدم", unread rows with a blue bar at the start, "تعليم الكل كمقروء" at the top. No dropdown card. |
| Notify me (بلغني لما يتوفر) | Inside the product ticket in place of the add button: phone field + one button on one line; after sending, the line becomes a plain confirmation. No dialog. |
| Dialogs and confirm | Low-risk actions confirm inline (the action row turns into "متأكد؟ نعم / لا"). Destructive actions: a plain centred dialog, title + one sentence + two buttons, no icon art. |
| Sheets | Bottom sheet on phone, end-side panel on desktop; header with title and a close button, fixed action row at the bottom. |
| Tabs | Text tabs with a static diagonal marker under the active one; nothing slides. |
| Product lists | Phone: price-tag rows. Desktop: flat tile grid with no boxes. One layout per screen; no grid/list toggle. Paging: "اعرض المزيد (24 من 310)". |
| Product gallery | Desktop: vertical thumbnail strip at the start, large photo beside it. Phone: swipe with a "3 / 7" counter; tap opens a full-screen viewer. |
| Breadcrumbs | A back link plus the category path as one small text line. |
| Quantity | `[-] n [+]` with square buttons. |
| Empty / error / loading | Empty: one line + one action, no illustration. Error: one line + "إعادة المحاولة". Loading: skeletons shaped like the real rows. |
| Order tracking | Vertical timeline with squares on a line, dates in Montserrat. |
| Admin navigation | Icon rail (labels on hover) + top bar (page title, search that opens items, orders and customers, the user). No grouped foldable sidebar, no separate command-palette look. |
| Admin lists and tables | Full width, sticky header, no zebra, no density switch; filters use the store's filter bar; selecting rows shows a bulk-action bar at the bottom; each row has one "⋯" menu; opening a row goes to a full page, not a side drawer. |
| Admin forms | Full pages in sections with a fixed save bar at the bottom. |
| Admin charts | Horizontal bar lists with numbers, no donuts. |

**Copy and motion are new too.** Every customer-facing sentence in `messages/ar.json` and `en.json` is rewritten in new words (same meaning, formal Arabic, short): page titles, buttons, empty states, errors, emails shown in the UI. No sentence may stay as it was in `08e15c9`. Same for motion: no transition, hover or loading effect may be the old one.

## 5. The old design — none of this may survive
Light "workshop white" look, IBM Plex fonts, orange accent · top info strip / news ticker · header with an icon cluster and a mega menu dropdown · draggable horizontal rails · category cards with pictures · a GPU rail · the "من أين تبدأ؟" recommender cards · the hero headline with a subline and two buttons · service cards · FAQ block on the home page · catalog filter sidebar with "إزالة الكل" beside its title · square all / new / used tiles · grid / list toggle · hover photo swap, card lift, tilt · quick view modal · product page info-box grid and accordion description card · the warranty "battery" · account side navigation with a sliding indicator · square choice tiles · the PC case drawing · circuit canvas, glows, atmosphere backgrounds · side cart drawer · admin foldable grouped sidebar · floating pulse buttons.

If a screen still has one of these after its phase, the phase is not done.

## 6. Anti-patterns (reject your own work if you see these)
- Purple/indigo gradients, gradient text, glassmorphism, glow, blurred blobs, particles.
- A hero with a big headline + subline + two buttons + a stock photo.
- Rows of identical feature cards with an icon in a circle.
- Emoji, sparkle icons, fake testimonials, fake counters.
- Everything centred; everything in cards; shadows stacked on borders.
- Copy that explains instead of informs.

## 7. Pages (all exist; redesign each)
Store (`app/[locale]/(store)`): home `/`, catalog `/products`, product `/p/[slug]`, builds `/builds`, build `/builds/[code]`, builder `/builder` + `/builder/quote`, shared build `/b/[token]`, community builds `/customer-builds`, cart `/cart`, checkout `/checkout` + `/checkout/success`, tracking `/t/[token]`, invoice `/i/[token]`, login `/login`, account (`/account`, orders/[id], addresses, builds, favourites, invoices, profile, requests, warranties), warranty lookup `/warranty`, services `/services`, feedback `/feedback`, FAQ `/faq`, policies `/policies/[kind]`, not found.
Admin (`app/[locale]/admin`): ~25 screens, new layout and look (phase 5).

## 8. Phases (one branch and one session each)
| # | Scope | Done when |
|---|---|---|
| 0 ✓ | Tokens, fonts, first primitives, kit page | merged |
| 0b | **Structure and elements**: category rail, one-line header with cart total, phone header shrink, price-tag row and flat grid tile, ticket, filter bar, bottom add-to-cart bar, account top tabs; **every primitive redone per §4.1** (buttons, fields, choices, tags, toasts, bell panel, dialogs, sheets, tabs, quantity, states); delete old layout pieces (top strip, mega menu, cart drawer, sliding tab indicator, tilt, atmosphere) | kit page shows every §4.1 element; side-by-side with `08e15c9` shows nothing recoloured; no §5 item left in the shell |
| 0c | **Owner approval**: home, catalog and product page as finished static designs on `/[locale]/kit/pages` with realistic demo data (long names, real photos, sold-out items). Nothing else starts until the owner approves them. | owner approved |
| 1 | Home, catalog, product page, search | §4 for these pages; 360 / 768 / 1440 px, both themes, AR + EN |
| 2 | Builds, build page, builder (no drawing), quote, shared and community builds | builder flow done end to end |
| 3 | Cart page, checkout, success, tracking, invoice, login | an order can be placed and tracked on a phone width |
| 4 | Account, warranty, services, feedback, FAQ, policies, 404 | no page left in the old look |
| 5 | Admin: new layout (icon rail, top bar, full-page forms) and look | no admin screen left in the old look |
| 6 | Polish: accessibility, Lighthouse mobile (performance ≥ 90, accessibility and SEO 100 on home, catalog, product), Playwright e2e green | reviewed and merged |

## 9. Checks at the end of every phase
Run from `apps/web`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. Then open the pages of the phase at 360 and 1440 px in dark and light, Arabic and English, check §4.1 and §5 item by item against the old version (`08e15c9`), and fix what is wrong before writing `docs/ui/progress.md`. Local run: `docs/06-operations.md`. If port 3100 is busy on this machine, use 3190.
