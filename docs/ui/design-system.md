# Design system — Mohamed Ali Computer Store

**Version 1.1 · Dec 2026 · Approved & live.** Live reference: `/kit` (English) and `/ar/kit` (Arabic) on any running build. Code: `apps/web/src/components/ds/`, tokens: `apps/web/src/app/globals.css`.

Owner decision, 26 Nov 2026: the presentation layer is rebuilt from scratch on this system. Every page, bar and
component is built only from the tokens and components below. **This file wins over `brief.md §2` and `§4.1`** wherever
they disagree. The brief still gives the page list, the store structure (§3–§4) and the business rules.

The site is a normal, full-width commercial hardware store (the Egyptian market pattern: thin top bar, header with a big
search, dark nav bar with a categories mega menu, banner slider, promo tiles, product carousels, filter sidebar). What
makes it ours is the identity: navy + electric blue from the logo, clean type, careful spacing, and the same rules
applied on every screen.

## 1. Language
- **English first.** English is the default locale at `/`; Arabic lives at `/ar` and is always complete.
- The store name is **"Mohamed Ali Computer Store"** (short: "Mohamed Ali") and is **never translated**, in both locales.
- Copy: short, plain, specific, like a good shop assistant. No hype ("Unleash", "Elevate", "seamless", "next level"),
  no emoji, no exclamation marks in labels, no invented numbers or reviews. Payment methods are shown as marks, never
  listed in a sentence. Condition is only "New" / "Used" ("جديد" / "مستعمل").
- Latin text may use Title Case for buttons and nav ("Add to Cart", "All Categories"). Arabic never uses letter spacing.

## 2. Colour tokens
Store default theme is **light** (white product photos read best on light), with **navy bars** (top bar, nav bar,
footer). Dark theme is complete and selectable. Admin default is light.

Scales (raw values, both themes):

| Scale | 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `brand` (logo blue) | #EAF4FF | #D3E8FF | #A8D2FF | #6FB5FF | #3CA0FF | #1B8FFF | #0A74E0 | #075BB3 | #0A4A8C | #0C3B6E | #072447 |
| `navy` (logo ink) | #E9EEF5 | #CDD8E6 | #9DB0C8 | #6B84A3 | #46607F | #2D4462 | #1E3250 | #16263A | #10203A | #0A1422 | #03080F |
| `gray` (cool neutral) | #F4F6F9 | #E9EDF2 | #D8DFE8 | #BAC5D3 | #8D9BAE | #66768C | #4B5A6F | #354357 | #212D3D | #131C29 | #0B111A |

Accent `cyan` #86DCFF: dark surfaces only (logo highlight, active item on navy bars). Never text on white.

Semantic roles (components use **only these**, never raw scale values):

| Role | Light | Dark | Use |
|---|---|---|---|
| `--bg` | gray-50 | navy-950 | page background |
| `--surface` | #FFFFFF | navy-900 | cards, header, panels |
| `--surface-2` | gray-50 | #0F1D30 | inset areas, table head, photo tile |
| `--surface-3` | gray-100 | navy-700 | hover row, pressed |
| `--border` | gray-200 | navy-700 | default borders, dividers |
| `--border-strong` | gray-300 | #253E5C | inputs, hover outline |
| `--text` | gray-900 | #E8F1FB | body and headings |
| `--text-2` | gray-600 | #9DB0C8 | secondary text, labels |
| `--text-3` | #5A6A80 | #7B93B1 | hints, placeholders, meta |
| `--primary` | brand-600 | brand-600 | primary buttons, active states (white text, AA) |
| `--primary-hover` | brand-700 | brand-500 | |
| `--primary-soft` | brand-50 | rgba(27,143,255,.14) | selected rows, soft badges |
| `--link` | brand-700 | brand-400 | text links |
| `--bar` | navy-900 | navy-950 | top bar, nav bar, footer background |
| `--bar-2` | navy-950 | #000000 | top bar on top of nav, footer bottom row |
| `--on-bar` | #E8F1FB | #E8F1FB | text on bars |
| `--on-bar-2` | navy-300 | navy-300 | secondary text on bars |
| `--success` / `-soft` | #0F7A3D / #E7F7EE | #2BD98A / rgba(43,217,138,.14) | in stock, paid, done |
| `--warning` / `-soft` | #985A00 / #FFF4E0 | #F5B731 / rgba(245,183,49,.15) | low stock, pending |
| `--danger` / `-soft` | #C42331 / #FDECEE | #FF6B7A / rgba(255,107,122,.14) | errors, delete, cancelled |
| `--sale` | #C42331 | #FF6B7A | discount badge, sale price |
| `--price` | gray-900 | #FFFFFF | current price |
| `--focus` | brand-500 | brand-400 | focus ring |
| `--whatsapp` | #14803F | #14803F | WhatsApp actions only (darker than the WhatsApp logo green so white text passes AA) |
| `--photo` | #FFFFFF | #0F1D30 | product photo tiles (white in light mode, deep navy surface in dark mode with solid condition badges) |

Contrast: every text/background pair is AA (4.5:1 body, 3:1 large and icons). White on `--primary` (#0A74E0) is 4.6:1.

## 3. Typography
Families (via `next/font`, self-hosted, `display: swap`):
- `--font-sans`: **Inter** (Latin UI and body), then **Noto Kufi Arabic** (Arabic glyphs fall through to it), then system-ui.
- `--font-display`: **Montserrat** (the logo face) for h1–h3, banner titles and prices, then Noto Kufi Arabic.
- Numbers, prices, SKUs, quantities: `font-variant-numeric: tabular-nums`.

Type scale (size / line height / weight). Phone sizes in brackets where they change:

| Token | Size | Line | Weight | Family | Use |
|---|---|---|---|---|---|
| `display` | 40 (28) | 48 (36) | 800 | display | hero banner title |
| `h1` | 30 (24) | 38 (32) | 700 | display | page title |
| `h2` | 24 (20) | 32 (28) | 700 | display | section title ("Graphics Cards") |
| `h3` | 18 | 26 | 700 | display | card group, panel title |
| `h4` | 16 | 24 | 600 | sans | sub-panel title, dialog title |
| `body-lg` | 16 | 26 | 400 | sans | long text (descriptions, policies) |
| `body` | 14 | 22 | 400 | sans | **default UI text** |
| `small` | 13 | 20 | 400 | sans | meta, spec lines, table cells |
| `caption` | 12 | 16 | 500 | sans | badges, helper text, footer legal |
| `overline` | 11 | 16 | 600 | sans | uppercase + 0.06em tracking, Latin only |
| `price-xl` | 32 (26) | 36 | 800 | display | product page price |
| `price` | 18 | 24 | 700 | display | card price |
| `price-sm` | 14 | 20 | 600 | display | old price (struck), cart lines |

Weights used: 400, 500, 600, 700, 800 only. Headings never below 600. Max line length for text blocks 72ch.

## 4. Space, size, shape
- **Spacing:** 4 px grid (Tailwind default scale). Common steps: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
  Inside cards 12–16; between cards 16 (phone 12); between page sections 48 (phone 32).
- **Container:** max 1440 px, side padding 16 (phone) / 24 (tablet) / 32 (desktop). Bars span full width; their content
  sits in the container.
- **Breakpoints:** Tailwind defaults (sm 640, md 768, lg 1024, xl 1280, 2xl 1536). Product grid: 2 / 3 (md) / 4 (lg) /
  5 (xl) / 6 (2xl).
- **Radius:** `xs` 4 (badges, tags), `sm` 6 (buttons, inputs, chips), `md` 8 (cards, dropdowns), `lg` 12 (banners,
  dialogs, panels), `full` (pills, count bubbles, avatars). Nothing else.
- **Shadows** (navy-tinted, light theme; dark theme uses borders + `--shadow-lg` only for overlays):
  `xs` 0 1px 2px rgba(10,20,34,.06) · `sm` 0 1px 3px rgba(10,20,34,.08), 0 1px 2px rgba(10,20,34,.04) ·
  `md` 0 6px 16px -4px rgba(10,20,34,.12) · `lg` 0 16px 40px -8px rgba(10,20,34,.20).
  Cards rest on a border, not a shadow; shadow `md` appears on hover and on dropdowns.
- **Control heights:** `sm` 32, `md` 40 (default), `lg` 48 (main CTAs, phone purchase bar). Touch targets ≥ 44 on phone.
- **Borders:** 1 px. 2 px only for the focus ring and the selected state of choice tiles.
- **Z-index:** header 40, dropdown/mega menu 50, drawer 60, dialog 70, toast 80.
- **Brand signature (the logo's 45° corner):** `cut-corner` (16 px) and `cut-corner-lg` (32 px) cut the **top-end** corner
  (flips in Arabic). Use it only on promo banners, the banner slider and bundle photo tiles. Never on buttons, inputs,
  product cards or admin screens: it marks offers, and it stops meaning anything if it is everywhere.
- **Icons:** `lucide-react` only (one set, stroke 1.75). Sizes 16 (inline, badges), 20 (buttons, nav), 24 (feature
  strip, empty states). Icons inherit `currentColor`. Brand/payment marks are the only custom SVGs.

## 5. Motion
- Durations: `fast` 120 ms (colour, border, opacity), `base` 200 ms (dropdowns, drawers, card hover), `slow` 320 ms
  (banner slide). Easing `cubic-bezier(.2, 0, 0, 1)`; exit `cubic-bezier(.4, 0, 1, 1)`.
- Allowed: hover colour/outline/shadow, card photo scale 1.04, dropdown fade + 4 px move, drawer slide, banner slider,
  skeleton shimmer, toast slide-in. Nothing loops except the banner autoplay (pauses on hover/focus).
- Everything is off under `prefers-reduced-motion: reduce`.

## 6. Components
Code lives in `apps/web/src/components/ds/` (one component per file, typed props, variants through a small local
`variants` helper, no barrel file). Every component is shown on the showcase page `/[locale]/kit` with all variants
and states, in both themes and both directions. Old components in `components/ui`, `components/store`,
`components/layout` are replaced page by page and deleted when unused.

**Foundations:** colour swatches with role names, type scale, spacing, radius, shadows, icon sizes.

**Actions**
- `Button`: variants `primary` (filled blue), `secondary` (navy filled), `outline`, `ghost`, `danger`, `link`,
  `whatsapp`; sizes `sm`/`md`/`lg`; `iconStart`/`iconEnd`; `loading` (spinner, keeps width); `disabled`; `fullWidth`;
  renders `<a>` (via the i18n `Link`) when given `href`. Label: 14/600, Title Case in English.
- `IconButton`: square, same sizes, required `label` (aria-label + tooltip), optional count bubble (cart, wishlist).

**Forms** (label above, 13/500; helper or error under, 12; error border + icon + message; required mark)
- `TextField` (prefix/suffix icon or text, clear button), `Textarea`, `Select` (native, styled), `Checkbox`, `Radio`,
  `Switch`, `QuantityStepper` (− value +, min/max), `PriceRange` (two number inputs), `SearchField` (with category
  select on desktop, submit button, suggestions panel slot), `ChoiceTile` (radio card for delivery, payment, sell mode).

**Display**
- `Badge`: tones `neutral`, `brand`, `success`, `warning`, `danger`, `sale`; styles `soft` / `solid`; with optional
  icon. Store uses: `New`, `Used`, `-15%`, `In stock`, `Only 2 left`, `Sold out`, order statuses.
- `Price`: current + old (struck) + saving ("Save 1,200 EGP"); sizes `xl` / `md` / `sm`; currency "EGP" in English,
  "ج.م" in Arabic, thousands separators, never decimals for whole pounds.
- `StockLine`: dot + text (in stock / low / sold out / on request).
- `Tag` / `FilterChip` (removable), `Kbd`, `Divider`, `Avatar` (initials), `Tooltip`.

**Navigation**
- `Breadcrumbs` (Home › Category › Item, last item truncated), `Tabs` (underline style, 2 px brand indicator, count
  optional), `Pagination` (prev / numbers with ellipsis / next + "Showing 1–24 of 310"), `Accordion` (filters, FAQ,
  specs on phone), `Stepper` (checkout and builder steps).

**Feedback**
- `Alert` (info / success / warning / danger, title + text + action), `Toast` (bottom-end, auto-hide 4 s, action
  "View cart"), `Skeleton` (text, card, row), `EmptyState` (icon, title, one line, one action), `Spinner`, `Progress`.

**Overlays**
- `Dialog` (native `<dialog>`, title, body, footer buttons, Esc and backdrop close, focus trap), `Drawer` (start/end
  side, phone menu, filters, mini cart), `ConfirmDialog` (title, one sentence, Cancel and the verb), `Sheet` (a form panel: Dialog from md up, Drawer on phones), `Dropdown` / `Menu` (account menu, sort), `Popover`.

**Commerce**
- `ProductCard` — the most important element. Square photo on `--surface-2` with 12 px padding (photo scales 1.04 on
  hover); badges top-start (condition, discount); wishlist icon top-end; brand (overline), name (2 lines, 14/500),
  one spec line (small, `--text-3`), stock line, price block, full-width **Add to Cart** button (icon + label; on phone
  icon + short label). Hover: border `--border-strong` + shadow `md`. Sold out: photo 60 % opacity, button becomes
  "Notify me". Variants: `grid` (default), `list` (horizontal row for search results), `compact` (mini, for carousels
  in narrow places and "recently viewed").
- `CategoryTile` (icon or photo, name, item count), `BrandTile` (logo or name), `PromoBanner` (title + one line + button on the
  start side; the photo fills the end side and fades into the banner colour; corner cut; tones navy / brand / light;
  3 sizes), `BannerSlider` (autoplay 6 s, arrows, dots, pause on hover), `FeatureItem` (icon + title + line),
  `SectionHeader` (h2 + "View all" link + optional controls), `ProductRail` (owns its section header;
  scroll-snap list; arrows sit in the header beside "View all", never over the cards, and turn off at each end), `CartLine`, `OrderSummary` (lines, totals, CTA), `DealCard` (bundle: white photo tile with the corner cut,
  "Bundle" + saving badges, parts count, title, parts list, price, "View Deal").

**Bars (the site frame)**
- `TopBar` (`--bar-2`, 36 px): phone/WhatsApp, Smouha address, hours; end: social icons, language, theme.
- `MainHeader` (`--surface`, 76 px): logo, `SearchField` with category select (grows), account, wishlist (count),
  cart (count + total). Sticky compact version (56 px) on scroll.
- `NavBar` (`--bar`, 48 px): "All Categories" button opening the `MegaMenu` (category list with icons on the start,
  sub-categories + a featured promo on the right), then quick links (Offers, Bundles, Ready Builds, Build Your PC,
  Used, Sell Your Device). Active link: cyan underline.
- `MobileHeader` (menu, logo, search icon, cart) + search row + `Drawer` with categories and links.
- `Footer` (`--bar`): logo + one line, link columns (Shop, Customer Service, Policies, My Account), contact block
  (from settings), payment marks, social icons; bottom row (`--bar-2`): copyright + **"Developed by 3bdalmlek"**
  → `https://www.facebook.com/3bdalmlekz` (new tab, `rel="noopener"`), same text in both languages.

**Admin**
- `AdminShell` (side nav with icons + top bar), `StatCard`, `DataTable` (sticky head, row hover, sortable header,
  selection, row actions, empty and loading rows, pagination), `FilterBar`, `StatusBadge` (from `Badge`).

## 7. States every component shows on `/kit`
Default, hover, focus-visible, active/pressed, selected, disabled, loading, error, empty — where they apply.
Both themes, LTR and RTL, at 375 / 1024 / 1440.

## 8. Rules
- Use semantic tokens through Tailwind utilities defined in `@theme` (`bg-surface`, `text-text-2`, `border-border`,
  `rounded-md`, `shadow-md`, `text-h2` ...). No raw hex in components, no arbitrary values (`[13px]`) unless the token
  table lacks it — then add the token here first.
- Logical properties only (`ms-`, `pe-`, `start-`), icons that point (arrows, chevrons) flip in RTL.
- Server components by default; client components only for interaction (slider, menu, drawer, dialog, forms).
- Images through `next/image` with real `sizes`.
- No new dependency besides `lucide-react` without the lead's approval.

## 9. Voice and tone
- **Who is talking:** a knowledgeable shop assistant in Smouha. Plain, sure, short. Facts, not adjectives.
- **Buttons say what happens:** "Add to Cart", "Checkout", "Notify Me", "View Deal". Never "Click here", "Submit", "Explore".
- **Headings name the thing:** "Graphics Cards", "Ready Builds", "Order Summary". No slogans.
- **Numbers carry the message:** "Only 2 left", "Save 1,450 EGP", "4 parts". Never invented counts, ratings or reviews.
- **Errors say what to do:** "Enter your full name." "Notes are limited to 300 characters."
- **Never shown to customers:** warranty wording (hidden by the `controls.warrantyEnabled` switch), internal codes
  (MA-xxxx), condition grades, how a price was made, a sentence listing the payment methods (they appear as marks).
- **Arabic (`/ar`):** formal, short Arabic; the store name stays "Mohamed Ali Computer Store"; Latin model names stay Latin.

## 10. Using the system
1. **Build a screen only from `components/ds`.** If something is missing, add a component (one job, typed props,
   all states on `/kit`) instead of styling a one-off in a page.
2. **Colours, sizes, radius, shadows only through tokens.** A new value goes into this file first, then `globals.css`.
3. **Every figure uses `font-price`** (prices, counts, totals); currency labels use `font-sans`.
4. **Bars take data as props** (contacts, categories, counts from settings and the API); nothing is hard-coded.
5. **Before a screen is done:** English and Arabic, light and dark, 375 / 1024 / 1440, keyboard focus visible, no
   horizontal page scroll, `prefers-reduced-motion` respected, typecheck + lint + tests green.

## 11. Do and don't
| Do | Don't |
|---|---|
| One primary button per area; the rest outline or ghost | Two blue buttons side by side |
| Product photos on the white `photo` tile, `object-contain` | Photos stretched, cropped or on a coloured tile |
| Corner cut on banners and bundle tiles only | Corner cut on cards, buttons or admin |
| Section spacing 48 (phone 32), card gap 16 | Ad-hoc margins between blocks |
| Badges: condition, discount, stock, status | Badges for decoration ("Hot", "Best") without a real rule |
| Navy bars + white content in light theme | Navy page backgrounds in the light theme |
| Cyan only on navy (active nav, slider dot) | Cyan text on white |
| Motion 120-320 ms, one thing moving at a time | Looping, glowing or bouncing effects |



## Owner UX & Visual Direction Rules (Permanent)
- **Soft, silky, zero-jolt motion:** Always use `cubic-bezier(0.16, 1, 0.3, 1)` (`ease-standard`), soft borderless/hairline cards (`border-0 shadow-xs hover:shadow-md`), and smooth numeric price roll (`AnimatedPrice`) when totals change.
- **Original Mohamed Ali identity:** Never clone competitor buttons/patterns verbatim — use Mohamed Ali's soft-tinted pill Add button (`bg-primary-soft text-link hover:bg-primary hover:text-on-primary`), borderless squircle floating card actions (Wishlist + Quick View), and soft brand-tinted translucent banners.
- **Rich, informative cards & PC Builder:** Product cards and PC Builder options must never look empty — display crisp key spec tags (`Socket`, `Memory`, `Power`, etc.) and live spec quick-filter chips in `/builder`.
- **Real official hardware & brand assets only:** Use official manufacturer transparent PNGs (never AI-generated category cutouts or colored rectangle placeholders) and crisp official brand SVGs; prioritize brands with logos first and keep vertical baseline alignment uniform.
- **Visual self-verification:** Before reporting UI work complete, inspect the live deployed pages (Homepage, Product Page RTL/LTR, PC Builder) visually and verify proportions, alignment, and asset loading.
