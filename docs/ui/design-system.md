# Design system — Mohamed Ali Computer Store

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
| `--text-3` | gray-500 | #6B84A3 | hints, placeholders, meta |
| `--primary` | brand-600 | brand-600 | primary buttons, active states (white text, AA) |
| `--primary-hover` | brand-700 | brand-500 | |
| `--primary-soft` | brand-50 | rgba(27,143,255,.14) | selected rows, soft badges |
| `--link` | brand-700 | brand-400 | text links |
| `--bar` | navy-900 | navy-950 | top bar, nav bar, footer background |
| `--bar-2` | navy-950 | #000000 | top bar on top of nav, footer bottom row |
| `--on-bar` | #E8F1FB | #E8F1FB | text on bars |
| `--on-bar-2` | navy-300 | navy-300 | secondary text on bars |
| `--success` / `-soft` | #12A150 / #E7F7EE | #2BD98A / rgba(43,217,138,.14) | in stock, paid, done |
| `--warning` / `-soft` | #B86E00 / #FFF4E0 | #F5B731 / rgba(245,183,49,.15) | low stock, pending |
| `--danger` / `-soft` | #D92D3A / #FDECEE | #FF6B7A / rgba(255,107,122,.14) | errors, delete, cancelled |
| `--sale` | #D92D3A | #FF6B7A | discount badge, sale price |
| `--price` | gray-900 | #FFFFFF | current price |
| `--focus` | brand-500 | brand-400 | focus ring |
| `--whatsapp` | #1FA855 | #1FA855 | WhatsApp actions only |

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
  side, phone menu, filters, mini cart), `Dropdown` / `Menu` (account menu, sort), `Popover`.

**Commerce**
- `ProductCard` — the most important element. Square photo on `--surface-2` with 12 px padding (photo scales 1.04 on
  hover); badges top-start (condition, discount); wishlist icon top-end; brand (overline), name (2 lines, 14/500),
  one spec line (small, `--text-3`), stock line, price block, full-width **Add to Cart** button (icon + label; on phone
  icon + short label). Hover: border `--border-strong` + shadow `md`. Sold out: photo 60 % opacity, button becomes
  "Notify me". Variants: `grid` (default), `list` (horizontal row for search results), `compact` (mini, for carousels
  in narrow places and "recently viewed").
- `CategoryTile` (icon or photo, name, item count), `BrandTile` (logo or name), `PromoBanner` (image + title +
  button, 3 sizes), `BannerSlider` (autoplay 6 s, arrows, dots, pause on hover), `FeatureItem` (icon + title + line),
  `SectionHeader` (h2 + "View all" link + optional carousel arrows), `ProductRail` (horizontal scroll with arrows and
  snap), `CartLine`, `OrderSummary` (lines, totals, CTA), `DealCard` (bundle: photo, parts list, total, saving).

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
