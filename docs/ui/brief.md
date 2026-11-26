# UI brief — Mohamed Ali Computer Store

The screens in `apps/web` started from **another store's design**. This site is a full, rich, full-width commercial hardware store (§3) with its **own identity**: it may use the patterns every Egyptian hardware store uses, but it must never look like that other store's skin (§5). Build with the new components; delete an old view component once nothing uses it.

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

## 3. Concept: a full commercial hardware store (owner decision 26 Nov 2026)
The site is a **normal, full-width commercial web store**, built the way Egyptian hardware stores are (Sigma Computer and similar): a customer who knows those sites feels at home at once. It is **not** a mobile app on a big screen, **not** minimal, **not** a narrow centred column. It must look rich, busy in the right places and premium: banners, product photos, carousels, icons, hover effects, badges, counts, offers everywhere a shop would put them.

What makes it ours (and different from any other store) is the identity, not an unusual structure: the dark navy + electric blue + cyan palette, Montserrat/Alexandria type, the monitor-frame outline, the 45 degree cut from the logo, **tickets** for deals and bundles, big Montserrat prices, and very good photo treatment.

## 4. Experience (store)
- **Width:** desktop is **full width**: header, nav bar, banners and section backgrounds span the screen; content sits in a wide container (max 1600 px, 24-32 px side padding), never a narrow column. Product grids use the width: 5-6 cards per row at 1440+, 4 at 1280, 3 at 1024, 2 on phone.
- **Header (desktop), three layers like a real store:**
  1. **Top bar** (thin, darker): phone/WhatsApp, shop address (Smouha), working hours, social icons; on the end: language and theme.
  2. **Main header:** logo, a **large search field with a category select** and live suggestions (photo, name, price), then wishlist (favourites), account, and the cart (icon + count + total).
  3. **Nav bar:** a "كل الأقسام" button opening a **mega menu** (categories with icons, sub-categories, new/used links, a featured offer), then quick links: العروض, الباندلز, التجميعات الجاهزة, جمّع جهازك, المستعمل, بيع جهازك.
  Sticky on scroll as one compact bar (logo, search, cart).
- **Phone:** a normal mobile web store: header with menu button, logo, cart; search under it; the menu opens a side drawer with categories and links. A bottom tab bar is allowed but not required.
- **Product card** (the main element, used in grids and carousels): photo on a neutral tile with hover zoom or second photo, condition tag (جديد/مستعمل), offer tag with the discount, name (2 lines), short spec line, price (old price struck), add-to-cart button and wishlist icon; sold out greyed with "بلّغني". Hover: lift/shadow/outline in blue, tasteful, 200 ms or less.
- **Deals and bundles = tickets:** the ticket (diagonal cut corner, monitor-frame outline) with the bundle photo, its parts, total, and optional add-ons with their own price.
- **Home** (full and rich, like a real store home):
  1. **Hero:** a full-width **banner slider** (offers from the API, autoplay with arrows/dots, pauses on hover) with 2 side banners on desktop; under it a row of 4 promo banners.
  2. **Feature strip:** icons + short text (الشحن لكل المحافظات, الاستلام من المحل في سموحة, الدفع عند الاستلام, طرق الدفع), real facts only.
  3. **Shop by category:** category tiles with icon or photo and item count.
  4. **Deals / bundles:** tickets in a carousel, with the end date when the offer has one.
  5. **Product carousels by category** (كروت الشاشة, المعالجات, اللوحات الأم, الرامات, التخزين ...) with "عرض الكل".
  6. **New arrivals** grid.
  7. **Ready builds** carousel (photo, main specs, price) + a **"جمّع جهازك" banner**.
  8. **Shop by budget** bands.
  9. **Brands carousel** (logos from the API, names when no logo).
  10. **The shop** band (address, hours, map link, WhatsApp, Facebook).
- **Catalog:** full width with a **filter sidebar** on desktop (category tree, condition, price range, brand, availability, category specs; collapsible groups, counts, "مسح الكل"), and on top: title, result count, sort, active filter chips; product card grid; pagination or "اعرض المزيد". Phone: "تصفية" opens a filter drawer.
- **Product page:** breadcrumbs; gallery (thumbnails, zoom on hover, full-screen viewer); purchase box (name, brand, condition, stock, price with old price, sell-mode choices, quantity, add to cart, buy on WhatsApp, wishlist, share); feature icons (delivery, pickup, payment marks); tabs or sections for description / specs table / FAQ; related products carousel; recently viewed. Phone: sticky bottom bar with price + add to cart.
- **Search:** suggestions dropdown under the search field (products with photo and price, categories), full results page like the catalog.
- **Builder:** step-by-step slots with compatible options as product cards or rows, a sticky summary (total, power, compatibility). No drawing of the PC case: delete the old drawing completely (`CaseBlueprint.tsx`, `blueprint-geometry.ts`, `blueprint-shapes.ts`, `blueprint-state.ts`, their tests, `app/blueprint.css` and every reference). Saved/shared builds, the quote page and "add all to cart" stay.
- **Cart:** a side cart drawer on add (mini cart) **and** a full cart page; checkout one page with numbered sections and an order summary column.
- **Motion and effects:** used like a real store: banner slider, carousels with arrows, hover effects on cards and buttons, smooth dropdowns and drawers (150-250 ms), skeleton loading. All off under `prefers-reduced-motion`. No glow, no particles, nothing looping except the hero slider autoplay.
- **Account:** horizontal tabs at the top (scroll on phone), an overview first (latest order and its tracking, warranties ending soon, saved builds). **Orders** as a list of receipt rows (date, number, total, state square); **order detail** looks like a receipt (lines, totals, payment, delivery) with its tracking timeline beside it. **Warranties** as rows with the end date and days left in numbers.
- **Account settings and security** (profile, photo, addresses, sign-in methods, devices and sessions, new-device alerts, email change with the code step): the same functions, a new design — one settings page per topic as clear sections with a short line explaining each, devices as rows (device, place, last seen, "تسجيل الخروج"), sign-in methods as rows with their state; the code step as one inline field, not a dialog.
- **Warranty is hidden from customers for now** (`controls.warrantyEnabled` from `GET /api/v1/storefront/settings`, default false). It only affects the store side; **the admin keeps every warranty screen and action as normal**. While it is false, nothing about warranty appears on the customer side: no `/warranty` page (render not found), no warranties tab or overview block in the account, no warranty line on product, build, cart, checkout, invoice or tracking, no footer link. Build every warranty piece behind that one flag (one helper), so switching it on in the admin brings everything back without code changes. Keep the warranty components; do not delete them.
- **Tracking** `/t/[token]`: a large current state at the top (what happens next, when), then the vertical timeline, then the items as a receipt.
- **Builds** (`/builds`, `/builds/[code]`, `/customer-builds`, `/b/[token]`): list = spec-sheet columns or rows (never picture cards); build page = a ticket with every part as a price-tag row and one total, plus the comparison with similar builds.
- **Footer:** a full commercial footer: logo and one line about the shop, columns of links (الأقسام, خدمة العملاء, السياسات, حسابي), contact block (address, hours, phone/WhatsApp, map link, Facebook and Instagram from settings), payment marks, and a bottom bar with the copyright and the credit line **"Developed by 3bdalmlek"** linking to `https://www.facebook.com/3bdalmlekz` (new tab, `rel="noopener"`), in both languages as written.
- **Documents:** invoice and quote print well on A4 in black and white, with the logo.
- **States:** skeletons shaped like the real rows, empty and error states with one action.
- **Admin:** its own new layout — an **icon rail** on the start side with labels on hover, a top bar with the page title, search and the user; full-width tables with sticky headers; forms as full pages with a fixed save bar. Same workflows and permissions, new look and structure.
  - **Dashboard**: today first (new orders, waiting payment, to prepare, cash per account) as large numbers, then the period figures, then lists of what needs action.
  - **Orders**: a **board by status** (New → Confirmed → Preparing → Shipped → Delivered) on desktop with cards you open into a full order page; a status-tabbed list on phone. The order page is a receipt with the next action as the main button.
  - **Customers**: a searchable table; the customer page is a profile header (name, phone, totals, blacklist state) with tabs for orders, warranties, requests, builds and notes.
  - **Inventory and products**: the table with photo, name, condition, price, stock age; item page as a full form with photos at the top.
  - **POS**: a two-pane screen (search and price-tag rows on one side, the receipt on the other) built for a keyboard and a scanner.
  - **Cashier mode — its own route `/[locale]/cashier`** (new route, noindex, disallowed in `robots.ts`, needs `Sales.CreatePOS`): its own layout, not the admin shell. A built-in role `كاشير` exists (POS, pickup hand-over, orders, customer contact, stock without costs); a user with that role signing in, or opening `/admin`, is sent to `/cashier`. Owners and managers can open it too (a link in the admin). The screen is a **full-screen POS**: big search, the receipt, payment, and a small top bar (user, today's sales count and total, pickup orders waiting, sign out). Inside `/cashier` there are only three tabs: بيع · تسليم طلبات الاستلام · بحث عن طلب. Designed for a touch screen and a barcode scanner: big targets, the search always focused, keyboard shortcuts shown on the buttons.

## 4.1 Every element is new (not only pages)
The elements keep the identity below. Store structure follows sections 3-4 (a normal commercial store); where a row here conflicts with section 4, section 4 wins.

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
| Tabs | Text tabs with the diagonal marker under the active one (it may slide, 200 ms or less). |
| Product lists | Product card grids and carousels (section 4). Paging: numbered pages or "اعرض المزيد (24 من 310)". |
| Product gallery | Thumbnails + large photo with zoom on hover; phone swipe with a "3 / 7" counter; tap opens a full-screen viewer. |
| Breadcrumbs | Classic breadcrumbs (الرئيسية > القسم > القطعة), the last item truncated at its end. |
| Quantity | `[-] n [+]` with square buttons. |
| Empty / error / loading | Empty: one line + one action, no illustration. Error: one line + "إعادة المحاولة". Loading: skeletons shaped like the real rows. |
| Order tracking | Vertical timeline with squares on a line, dates in Montserrat. |
| Admin navigation | Icon rail (labels on hover) + top bar (page title, search that opens items, orders and customers, the user). No grouped foldable sidebar, no separate command-palette look. |
| Admin lists and tables | Full width, sticky header, no zebra, no density switch; filters use the store's filter bar; selecting rows shows a bulk-action bar at the bottom; each row has one "⋯" menu; opening a row goes to a full page, not a side drawer. |
| Admin forms | Full pages in sections with a fixed save bar at the bottom. |
| Admin charts | Horizontal bar lists with numbers, no donuts. |

**Copy and motion are new too.** Every customer-facing sentence in `messages/ar.json` and `en.json` is rewritten in new words (same meaning, formal Arabic, short): page titles, buttons, empty states, errors, emails shown in the UI. No sentence may stay as it was in `08e15c9`. Same for motion: no transition, hover or loading effect may be the old one.

## 5. What must not be copied from the old design (`08e15c9`)
Common store patterns (top bar, mega menu, banners, carousels, category tiles, card hover, filter sidebar, cart drawer) are **allowed**: every hardware store has them. What must not come back is the old **identity**: the light "workshop white" look with an orange accent, IBM Plex fonts, the old component shapes copied as they were, the circuit canvas and glow backgrounds, the PC case drawing, and the old sentences word for word. Same patterns, our own look.

## 6. Anti-patterns (reject your own work if you see these)
- Purple/indigo gradients, gradient text, glassmorphism, glow, blurred blobs, particles.
- A text-only hero (big headline + subline + two buttons) instead of real offer banners.
- Rows of identical feature cards with an icon in a circle.
- Emoji, sparkle icons, fake testimonials, fake counters.
- A narrow centred layout on desktop; an app-like screen on a wide monitor; empty, plain pages.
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
