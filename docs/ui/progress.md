# UI rebuild — progress

One entry per phase of `docs/ui/brief.md`, newest last. Each entry: branch, done, left, needs owner, needs backend.

## Needs backend
- `availableCount` في `CategoryView`: عدد القطع المتاحة في القسم والأقسام اللي تحته.
- `mapUrl` في `StoreInfoSettings` (أو منصة `Map` في `contactLinks`): رابط موقع المحل على الخريطة لعرضه في الفوتر الجديد.

- لافتات الرئيسية بصور تُدار من الإدارة (home banners with images managed in admin): الواجهة لا ترجع صور للافتات، فتظهر أيقونة كبيرة بدل الصورة.
- عدد القطع في كل قسم (category item counts): `CategoryTile` يدعم العدد لكن الـ API لا يرجعه، فلا يظهر عدد.
- عرض العرض: العرض يشير لمنتج في الكتالوج (`productSlug` لا يطابق رابط قطعة المخزن)، فالروابط تذهب للبحث في الكتالوج باسم المنتج. صفحة منتج لكل عرض تحتاج `itemSlug` أو رابط من الـ API.
- صفحة عروض (`/offers`) لزر "View All" في صف العروض: غير موجودة، فالزر غير ظاهر.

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

## Phase 1a — Site frame (`ui/phase-1-shell-home`)
- **Done:**
  - New frame in `components/site/` (`SiteFrame`, `SiteHeader`, `SiteSearch`, `SiteBarControls`, `SitePaymentMarks`, `AddedToCartToast`, `site-nav-rules.ts` + test), built from the `ds` bars and wired to `loadStorefront()`: top bar (phone, "WhatsApp", address cut at 48 characters, Facebook/Instagram, language only when `englishEnabled`, theme), sticky main header with live search suggestions (photo, name, price, matching categories, builds, recent searches), notification bell, wishlist count, cart count and total, nav bar with the mega menu (sub-categories from `categoryTree` plus "New {name}" / "Used {name}" links), phone header with a drawer, and the full footer. The store layout now renders `SiteFrame`.
  - Added optional slots to the `ds` bars so real data fits: `MainHeader.searchField` / `actions`, `MobileHeader.searchField` / `actions` / `menuExtra` / `menuFooter` (a function receives the close callback), `SearchField.inputProps`, a `whatsapp` kind in `Footer` contacts, and the footer contact column hides when empty.
  - "Added to cart" is now the `ds` toast with a "View Cart" action (same `addedModel` signal). Warranty links show only when `warrantyEnabled`.
  - Deleted `SiteShell`, `Header`, `CategoryRail`, `BottomTabBar`, layout `Footer`, `SearchForm`, `CartTotalLink`, `PlatformIcon`, `CategoriesScreen`, `AddedToCartBar`, `ToastBar`, `PriceTagRow`, the `.counter-field` CSS, and the `bottomNav` / `footer` messages plus the unused `header` and `cart` keys. All new copy is under `site` in both languages.
- **Routes used:** `/builds`, `/builder`, `/products` (with `category` and `condition`), `/services#sell`, `/faq`, `/feedback`, `/policies/{slug}` (published only), `/warranty` (only when on), `/account`, `/account/favourites`, `/cart`, `/login`.
- **Routes missing (links dropped):** Offers, Bundles (no route), order tracking (only `/t/{token}` exists; there is no lookup page).
- **Left:** the notification bell trigger still uses the old styling (`features/notifications`); the footer shows the same number twice when phone and WhatsApp are equal.
- **Needs backend:** social links for Telegram, TikTok and YouTube have no icon in `SocialIcon`, so only Facebook and Instagram show; an offers route and a bundles route if the owner wants those links.

## Phase 1b — Home (`ui/phase-1-shell-home`)
- **Done:**
  - The home page is rebuilt from `components/ds` and real data: hero (slider with one slide per running offer, or a large "Build Your PC" banner; two side banners on desktop), feature strip (only facts that are on in settings), category tiles, offers rail, rails for the first four menu categories (empty ones skipped), new arrivals with All / New / Used tabs, ready builds rail with the builder banner, four budget bands, brands rail, FAQ accordion with WhatsApp, and the navy shop band. JSON-LD and metadata are unchanged. Data loads in one `Promise.all`.
  - `features/home/item-card-rules.ts` (+ tests) maps `StoreItemCard` to a `ProductCard` (brand, spec line, condition, stock, default-option price, no code, warranty label kept in the cart line only while `warrantyEnabled`). `HomeProductCard` keeps the catalog card's cart / notify-me / builder / favourite behaviour. `home-rules.ts` (+ tests): offers, feature facts, budget bands, ready-build cards.
  - ds changes: `PromoBanner` no-photo layout with a large icon (shown on `/kit`), `ProductCard` optional photo / stock and a link button, `DealCard` optional photo, saving, badge and button label, `FeatureItem` extra slot, new `RangeTile`.
  - Deleted the old home components (`Hero`, `CategoryGrid`, `GpuRail`, `LatestItems`, `LatestTabs`, `RecommendWidget`, `ServiceCards`, `FaqSection`, `recommend-steps`) and their `home` strings. `Rail` and `home.recommend.budgets` stay (related items, related builds, builds budget select).
- **Decisions:** "Only N left" shows at 2 units or fewer (`LOW_STOCK_MAX`, a display default; the owner can change it). Offer lines link to the catalog search for the product name. Demo data has no offers, so the slider path was checked by unit tests only.
- **Left:** visual review by the lead; the notify-me sheet and the builder pages still use the old styling.

## Phase 2a — Catalog (`ui/phase-2-catalog-product`)
- **Done:**
  - `/products` is rebuilt from `components/ds`: breadcrumbs, title with the result count, filter sidebar (ds `Accordion`: category tree, condition, price range with Apply, brand with "Show more" after 8, in-stock, the category's spec filters as chips), toolbar (sort `Select`, grid / list switch, "Filters" button opening a ds `Drawer` on phone and tablet), removable filter chips with "Clear All", the grid (2 / 3 / 4 / 5 columns, `list` variant for list view), ds `Pagination` ("Showing 1–24 of 32"), ds `EmptyState` (search-specific title, "Clear Filters"), a request-a-part `Alert`, and a skeleton `loading.tsx`. URL params, their meaning, metadata, canonical and the noindex rule for search are unchanged.
  - The grid reuses the phase-1 card and adapter: `HomeProductCard` is now `features/catalog/StoreProductCard.tsx` (new `variant` prop) and `item-card-rules.ts` moved with its test; the home page imports them from there. The card's button text moved from `home.card` to `catalog.card`.
  - New: `catalog-filter-rules.ts` (+ test: brand preview, price bounds) and `use-catalog-navigate.ts` (navigation from selects, checkboxes and chips that also dims the grid while loading). Filters and chips are URL-driven.
  - Deleted: old `CatalogHeader`, `CatalogToolbar`, `FilterPanel`, `FilterGroup`, `FiltersDrawer`, `SortSelect`, `ViewToggle`, `RequestPartBanner`. The `catalog` strings were rewritten in both languages.
- **Kept (still used outside the catalog page):** `ItemCard`, `ItemAction`, `QuickView` (favourites, related items, sold-out alternatives), the old `Pagination` (customer builds), `BrandMark` (product page and the brand filter), `CatalogClickTracker`, `category-tree-context`. The new catalog cards do not use the quick view; it goes with `ItemCard` when favourites and the product page migrate.
- **Decisions:** the brand filter keeps the owner's rule (logo in the filter, never on cards; `brand-mark.test.ts` now points at `CatalogFilters`). Chip labels are plain strings, so the price chip figure is not in `font-price`. Sort options read "Newest / Price, low to high / Price, high to low".
- **Left:** visual review by the lead. The ds list-variant card is used as is.
- **Needs backend:** category item counts for the category filter (the API does not return them).

## Phase 2b — Product page (`ui/phase-2-catalog-product`)
- **Done:**
  - `/p/{slug}` is rebuilt from `components/ds`: breadcrumbs, gallery (white `photo` tile, hover zoom for the mouse, thumbnails, arrows on desktop, swipe and "3 / 7" counter on the phone, full-screen viewer with arrows, arrow keys, swipe and zoom), purchase box (brand, name, condition badge, stock line, `Price` xl with the standalone price struck and the saving, price options as `ChoiceTile`s with the unchanged option rules and cart line, quantity stepper, Add to Cart, Buy on WhatsApp, "Build Your PC" link, wishlist and share icon buttons), delivery / pickup / cash-on-delivery `FeatureItem`s under the box (no warranty), tabs on desktop and accordion on phone (Description, Specifications as a two-column table, Questions from the item FAQs; empty ones are left out), sold-out alternatives rail, related `ProductRail`, and a phone bottom bar (price + main action) that appears once the main button has scrolled out above the screen.
  - SEO is unchanged: metadata, canonical, Product and breadcrumb JSON-LD, the redirect from old MA links.
  - New: `product-rules.ts` (+ test: stock line, main action, quantity rule, struck price, features, photo index, bottom bar rule), `pb-safe` utility in `globals.css`, `FeatureItem` `size="sm"` (shown on `/kit`).
  - Deleted: `PurchasePanel`, `ProductInfoBoxes`, `DescriptionCard`, `SpecsTable`, `RelatedItems`, `SoldOutAlternatives`, and the unused `ITEM_RAIL_ITEM_CLASS`. Product strings rewritten in both languages (the old `info`, `buyNow`, availability and `relatedMore` strings are gone).
- **Kept (still used elsewhere):** old `Gallery` and `GalleryViewer` (ready-build page), `ItemCard`, `QuickView`, `ItemAction` (favourites), `BrandMark` (brand logo stays on the product page and the filter, per the owner's rule), `SpecIcon` (used by `ItemCard`).
- **Decisions:** tabs and accordion are both in the HTML (one hidden by CSS). No "Buy now" button (the brief lists Add to Cart and WhatsApp only). "Recently viewed" is not built: no hook or store exists. No reviews: the API returns none. The brand logo chip keeps its old styling until the filter is rebuilt. Spec values are plain text, not `font-price`.
- **Needs backend:** nothing new.

## Phase 3 — Cart, mini cart, checkout, success (`ui/phase-3-cart-checkout`)
- **Done:**
  - Mini cart (ds `Drawer`, end side): lines, subtotal, free-shipping progress, View Cart and Checkout. The header cart button opens it from `lg` up (except on `/cart` and `/checkout`); the toast's "View Cart" opens it on wide screens and goes to `/cart` on phones. The phone header cart icon keeps going to `/cart`: the page is already one column, a full-width drawer would only repeat it.
  - `/cart`: breadcrumbs, ds `CartLine` rows, sticky ds `OrderSummary` with Checkout, "Order on WhatsApp" and Continue Shopping, free-shipping progress, price-change `Alert`, `EmptyState`.
  - `/checkout`: breadcrumbs, ds `Stepper` (Cart, Checkout, Confirmation), four numbered sections (details, delivery with pickup/delivery tiles and the fee from the quote, payment tiles with marks plus deposit rules and transfer instructions, extras with chips), sticky summary (items, coupon, shipping, discount, due now, total, terms, Place Order with loading). Field errors inline plus a top `Alert`. Guest checkout off: sign-in gate whose button opens `SignInSheet` (ds `Drawer` around `LoginFlow`).
  - `/checkout/success`: confirmation, order reference, track button, WhatsApp, transfer instructions with the amount due, next steps, summary without item codes, account offer.
  - New: `cart-view-rules.ts`, `checkout-view-rules.ts` (+ tests), ds `Amount`; ds `CartLine` (no photo, one piece), `OrderSummary` (`children`, `dueNow`), `Checkbox` (node label), `MainHeader` (`cart.onOpen`).
  - Deleted: `CartLineRow`, `CheckoutSteps`, old checkout `OrderSummary`, `cartPage` strings and unused cart/checkout strings. `FormSection`/`ChipRadio` moved to `admin/pos/pos-parts.tsx` (only the POS used them).
  - Warranty text and the warranty-policy link show only while `warrantyEnabled`. No item codes are shown.
- **Needs backend / logic (not done):** the cart page has no coupon box (the coupon lives in `use-checkout-form`, which is locked; it stays in the checkout summary). Cart lines carry no product slug, so names link through `/products/{code}` (the proxy redirects to `/p/{slug}`); a slug in `CartLine` would link directly. No "added from a build" grouping: lines carry no such marker.
- **Left:** browser checks of `/ar` pages at 375 and 1440, the sign-in sheet and a placed order were not done (dev server went down); guest checkout is off on the demo API. The ds Drawer's close-button tooltip shows clipped at the top edge when the drawer opens.
