# UI rebuild — progress

One entry per phase of `docs/ui/brief.md`, newest last. Each entry: branch, done, left, needs owner, needs backend.

## Needs backend
- `availableCount` في `CategoryView`: عدد القطع المتاحة في القسم والأقسام اللي تحته.
- `mapUrl` في `StoreInfoSettings` (أو منصة `Map` في `contactLinks`): رابط موقع المحل على الخريطة لعرضه في الفوتر الجديد.

## Needs owner
(nothing yet)

## Known before phase 0
- `npm run lint` has 6 `react-hooks/refs` errors in the old case drawing (`CaseBlueprint.tsx`). Phase 2 deletes the drawing (see the brief), and lint must be green after that phase.
- The orange accent in `globals.css` is from the old design; phase 0 replaces all tokens.
- Legacy orange CSS variable / Tailwind token aliases (`--orange`, `--orange-soft`, `--orange-text`, `--orange-text-hover`, `--on-orange`, `--carbon`, `--chrome`, etc.) kept temporarily in `globals.css` during phases 0–4 so unmigrated storefront and admin screens still render cleanly MUST be removed completely in **Phase 5** once the admin reskin finishes.

## Phase 0 — Design system (`ui/phase-0-design-system`)
- **Branch:** `ui/phase-0-design-system`
- **Done:**
  - Replaced all colour tokens in `apps/web/src/app/globals.css` with the brand identity (`#03080F` dark base, `#0A1422` panels, `#16263A` borders, `#1B8FFF` primary blue, `#86DCFF` deal/price cyan, `#F5F8FC` light paper, `#E8F1FB` / `#0B1422` text, WCAG AA status tokens, and the `10 / 16 / 24` radius scale), plus the three 45° diagonal signature utilities (`.diagonal-badge`, `.diagonal-divider`, `.tab-marker-diagonal`) and zero looping/ambient glow animations.
  - Switched fonts in `app/[locale]/layout.tsx` to `Montserrat` (Latin + tabular figures for prices/models) and `Alexandria` (Arabic), updated `theme-script.ts` / `use-theme.ts` (+ unit tests) so the storefront defaults to `dark` and `/admin` defaults to `light`, and updated `app/opengraph-image.tsx` to the real monitor-M brand mark on `#03080F`.
  - Built/rebuilt all `components/ui` primitives (`Button`, `Field` + `TextField`/`TextAreaField`, `Select` + `SelectField`, `Chip` + `ChoiceTile`, `Badge` + `ConditionBadge`/`StatusBadge`/`CountBadge`/`StockDot`, `Price`, `Card`, `Sheet` + `ModalSheet`, `Tabs`, `Skeleton`, `EmptyState`, `ErrorBlock`, `Logo`, unified 2px `icons.tsx` without sparkles, and 5 real `PaymentMarks` with `payment-marks-rules.ts` + tests) and updated `kit-rules.test.ts`.
  - Rebuilt `Header` (mobile 360px: row 1 = Logo + NotificationBell only, row 2 = full-width SearchForm suggesting items/categories/builds + local recent searches; desktop: slim single row with two-column `CategoriesMenu`), added mobile `BottomTabBar` (`الرئيسية · الأقسام · البيلدر · السلة · حسابي` + full-height `CategoriesSheet`), rebuilt `Footer` (API-driven contact/hours/address only, active `PaymentMarks` from settings, `ThemeToggle` & `LocaleSwitch`), moved Theme & Language switches to `AccountShell` and `Footer`, and restricted `FloatingContact` to desktop without pulse.
  - Added dev-only, `noindex` `/[locale]/kit` showcase page with a simultaneous 2×2 Dark/Light × RTL/LTR matrix, verified at 360px and 1440px in both themes and both locales.
- **Left:**
  - Phase 1–4 storefront page redesigns; Phase 5 admin reskin + removal of temporary legacy orange CSS variable aliases; Phase 6 polish, Lighthouse, and Playwright pass (note: the 6 pre-existing `CaseBlueprint.tsx` ESLint errors remain until Phase 2 deletes the case drawing per brief).
- **Needs owner:** (nothing)
- **Needs backend:** (nothing)

## Phase 0b — Structure and elements (`ui/phase-0b-structure`)
- **Branch:** `ui/phase-0b-structure`
- **Done:**
  - Rebuilt the storefront shell around **"The Counter"** (`docs/ui/brief.md §4`): fixed desktop start-side `CategoryRail` (collapsible to icons, displays `availableCount` when present and hides cleanly when absent without extra API calls), single-line `Header` with `CartTotalLink` in EGP and phone scroll-shrink to search field alone, full-screen `CategoriesScreen` from `BottomTabBar`, `AddedToCartBar` bottom toast replacing the side cart drawer, `AccountTopTabs` horizontal top tabs, and the single-band compact `Footer` with store facts from settings, active `PaymentMarks`, policies/FAQ, and the `"Developed by 3bdalmlek"` credit link.
  - Wired customer-side warranty hiding behind `controls.warrantyEnabled` (`storefront.warrantyEnabled`, `warranty-visibility-rules.ts` + tests): hides `/warranty` (404), `/account/warranties` (404), the account warranties tab, and footer warranty links while keeping all admin warranty screens and components intact.
  - Rebuilt every `§4.1` primitive and element so nothing resembles `08e15c9`: `6 / 12 / 20 px` radius scale with zero `rounded-full` pills; `44px` rectangular `Button` (primary trailing icon after label, `2px` monitor-frame secondary outline, plain-text hover-underline `tertiary`, `40px` square `IconButton`); filled `--panel-raised` `Field` & `Select` (`2px` bottom line at rest, full `2px` `--blue` outline on focus, full-screen searchable mobile picker on long lists); full-width `ChoiceRow`s (`18×18px` square marker + 45° diagonal tick, leaving legacy `ChoiceTile` untouched until callers migrate); 45° diagonal cut `ConditionBadge` & `Badge` (`"جديد"` cyan fill + dark ink, `"مستعمل"` continuous outline only, zero icons inside); `StatusBadge` as `8px` coloured squares + plain text; `Price` with currency small after the figure; 3s single-line bottom `ToastBar`; full-height end-side `NotificationBell` panel grouped into `"اليوم"` / `"أمس"` / `"أقدم"` (`notification-groups-rules.ts` + tests) with unread `--blue` start stripe; single-line `InlineNotifyMe` (visitor phone-only, signed-in auto-name); `InlineConfirm` (`"متأكد؟ نعم / لا"`) + plain centred `ConfirmDialog`; `Sheet` with pinned bottom action bar; static diagonal-marker `Tabs`; square `QuantityStepper` (`[- n +]`); `BreadcrumbLine`; one-line icon-free `EmptyState` & `ErrorBlock`; row/tile `Skeleton`s; `PriceTagRow`, `FlatItemTile`, `Ticket`, `FilterBar`, `CategoryDirectory`, `LoadMoreBar`, `CounterGallery`, `OrderTimeline`, and `HorizontalBarList`.
  - Deleted dead legacy shell and atmosphere files after verifying zero imports: `components/atmosphere/*`, `TopBar.tsx`, `CategoriesMenu.tsx`, `CategoriesSheet.tsx`, `FloatingContact.tsx`, `CartDrawer.tsx`, `CartToast.tsx`, `CartButton.tsx`, `Tilt.tsx`, `EmptyIcon.tsx`, `use-tab-indicator.ts`, `mega-menu-rules.ts` (+ test), and `use-category-stock.ts`.
  - Rewrote shell/primitive strings in `messages/ar.json` and `messages/en.json` (including `paymentMarks.bankTransfer`), removed `"بطاقة منتج ترتفع 2px"`, rebuilt `/[locale]/kit` + `KitMatrix` to showcase every `§4.1` element, and verified `typecheck`, unit tests, `lint` (0 warnings, only the 6 pre-existing `CaseBlueprint.tsx` errors), `next build`, and live browser QA at `360px` and `1440px` in Dark & Light, AR & EN.
- **Left:**
  - Phase 0c owner design approval on `/[locale]/kit/pages` (home, catalog, product static full-page designs); Phases 1–4 storefront pages + deletion of remaining legacy view primitives (`ChoiceTile`, `ModalSheet`, `CaseBlueprint`, etc.) once their last callers migrate; Phase 5 admin & `/[locale]/cashier` + removal of legacy CSS aliases; Phase 6 Lighthouse & Playwright pass.
- **Needs owner:** (nothing — Phase 0c next)
- **Needs backend:**
  - `availableCount` في `CategoryView` و `mapUrl` في `StoreInfoSettings` (أو منصة `Map` في `contactLinks`) مسجّلان بالأعلى.

## Phase 0c — Owner approval designs (`ui/phase-0c-pages`)
- **Branch:** `ui/phase-0c-pages`
- **Done:**
  - Added `apps/web/public/kit-demo/` to `.gitignore` prior to committing so local demo photography is never tracked or pushed.
  - Built `/[locale]/kit/pages` (`noindex`, dev-only) inside the complete Counter storefront shell (`Header` with `CartTotalLink` in EGP, collapsible `CategoryRail` with counts, compact `Footer`, `BottomTabBar`, and `AddedToCartBar`) with a slim approval switcher across **Home**, **Catalog**, **Product (in-stock)**, and **Product (sold-out)**, using ONLY Phase 0b components and real `/kit-demo/*` hardware photos.
  - **Home (`HomeDesign.tsx`)**: All 7 distinct `§4` section formats — (1) Deals board with featured multi-photo bundle `Ticket` + end date + interactive add-ons + side column of smaller deal tickets, (2) Dated arrivals feed (`وصل النهاردة` / `الأسبوع ده`) as `PriceTagRow`s with sold-out items greyed & struck at the end, (3) Shop by budget bands showing available counts and the 3 cheapest items per band, (4) Ready builds as side-by-side spec-sheet comparison columns marking `الأقل سعرًا` and `الأقوى أداءً`, (5) Typographic brand wordmark strip (ready to display Admin API brand logos when present), (6) `CategoryDirectory` text columns with counts, and (7) Smouha shop band with `shop-cover.jpg`, address, hours, WhatsApp, phone, map link, and social icons.
  - **Catalog (`CatalogDesign.tsx`)**: `BreadcrumbLine`, subcategory `Chip`s, full `FilterBar` (Condition, Price range, Brand, VRAM, In-stock only, removable active pills, result count & sort; mobile `"تصفية"` full-screen `100dvh` filter page), `PriceTagRow` list on phone and 4-column boxless `FlatItemTile` grid on desktop (zero grid/list switch, sold-out items sorted last), and `LoadMoreBar`.
  - **Product (`ProductDesign.tsx`)**: Desktop 2-column `CounterGallery` (vertical thumbnails at start) + purchase `Ticket` (brand eyebrow, model name, `ConditionBadge`, `StockDot`, `ChoiceRadioRow` context prices, live `Price`, `QuantityStepper`, Add to cart & WhatsApp — or single-line `InlineNotifyMe` when sold out; zero `MA-xxxx` codes and zero warranty lines while `warrantyEnabled = false`), full-width 2-column technical spec ledger table, flat border-separated FAQs, related `PriceTagRow`s, and a phone fixed bottom purchase bar (`price + add to cart + WhatsApp`).
  - Verified `npm run typecheck`, `npm test` (`903/903`), `npm run lint` (0 warnings, only the 6 pre-existing `CaseBlueprint.tsx` errors), `npm run build`, and live browser QA across all screens at `360×800` and `1440×900` in Dark & Light, AR & EN with zero horizontal overflow.
- **Left:**
  - Owner review & approval of `/[locale]/kit/pages` before starting Phase 1 (wiring Home, Catalog, Product, and Search to the live API).
- **Needs owner:**
  - اعتماد تصميم الصفحات الثلاث على `/kit/pages` و `/en/kit/pages` قبل بدء Phase 1.
- **Needs backend:**
  - `availableCount` في `CategoryView` و `mapUrl` في `StoreInfoSettings` (أو منصة `Map` في `contactLinks`) مسجّلان بالأعلى.

## Phase 0c (revision) — full-width commercial store (`ui/phase-0c-pages`)
- **Branch:** `ui/phase-0c-pages`
- **Done:**
  - Owner decision 26 Nov 2026: the store is a normal, rich, full-width commercial hardware store (`docs/ui/brief.md §3-§4`). `SiteShell` is full width; the `shell` container is 1600 px with 16-32 px side padding; header, nav bar, banners and section backgrounds are full-bleed. `CategoryRail`, `CategoriesScreen` and `AddedToCartBar` were deleted.
  - Header in three layers (`TopBar` from settings, main header with the large search + category select + wishlist/account/cart, sticky nav bar with the "كل الأقسام" `MegaMenu` and the six quick links that also carries logo, compact search and cart once scrolled); phone: menu button, logo, cart, search, side `MobileMenu` drawer (also opened by the bottom tab bar). `MiniCart` side drawer opens on add-to-cart. Commercial `Footer` (link columns, contact block, payment marks, "Developed by 3bdalmlek").
  - New store components: `ProductCard`, `ProductCarousel` (+ `ScrollRail`), `BannerSlider`, `PromoBanner`, `CategoryTile`, `FeatureStrip`, `BrandCarousel`, `SectionHeader`, `FilterSection`, `PageNumbers`, `MiniCart`; `CounterGallery` got hover zoom. Product grids: 2 / 3 / 3 / 4 / 5 (1440) / 6 (1800) per row via the `wide` and `ultra` breakpoints.
  - `/[locale]/kit/pages` rebuilt: Home with the 10 sections, Catalog with filter sidebar + chips + numbered pages + phone filter drawer, Product page with tabs, related and recently viewed carousels (no item codes, no warranty).
  - `PriceTagRow` stays (live search suggestions); `FlatItemTile`, `CategoryDirectory`, `FilterBar`, `LoadMoreBar` stay only because `/kit` (elements page) still shows them.
- **Left:**
  - Owner review of the three pages; Phase 1 wires them to the live API.
  - The quick links "العروض" and "الباندلز" both scroll to the home deals section (`/#deals`, `/#bundles`) until there is an offers listing route.
- **Needs backend:** unchanged (`availableCount` in `CategoryView`, `mapUrl` in store settings; hero banners come from offers when the offers API exists).
