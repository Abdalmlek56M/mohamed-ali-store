# UI rebuild — progress

**22 ديسمبر 2026 · A14**. فصلنا رسائل الإدارة والكاشير وكتالوج المكونات عن رسائل المتجر التي تصل للمتصفح. تحصل مسارات الموظفين على القاموس الكامل. نجحت اختبارات الويب 1198/1198 والبناء وفحص الأنواع والتدقيق. اختبرنا المنتجات والإدارة ونقطة البيع والكاشير والسلة والتجميعة بحساب اختبار على عرض 360 باللغتين، ثم التصفح العام على الخادم الأصلي. [دليل الأداء وPrice Engine](../a14-acceptance.md).

**21 ديسمبر 2026 · A12 بعد النشر، محليًا**. نجح التشغيل النظيف للخلفية 1741/1741 والويب 1196/1196. نجحت جولات المتصفح المتداخلة للتركيز والماسح والأدوار والكتالوج. [الدليل والقيود](a12-session.md) و[قبول الأجهزة](a12-device-check.md). الإصدار المنشور bde6f49 يسبق هذه التحسينات. ننتظر تجربة الأجهزة وتحديد محمد علي لمسؤول الخصوصية ووسيلة التواصل قبل نشرها. يلي القبول A14، وتبقى A13 مؤجلة.

**21 ديسمبر 2026 · A12 منشورة على [النطاق الأصلي](https://mohamedalistore.com/ar)**. كود التشغيل bde6f49 على فرع codex/fix-store-delivery. نجح الترحيل وفحص الموقع بعد التبديل. [نتيجة النشر](a12-session.md) و[تجربة الأجهزة](a12-device-check.md). التالي قبول الكاميرا والطابعة والربط وقارئ الشاشة، واستكمال مراجعة الأدوار والنوافذ ونص الخصوصية ونتيجة مجموعة الخلفية الشاملة. لم تتغير مفاتيح تفعيل الشركاء أو التقييمات. النشر للتجربة ولا يغلق A14.

**21 ديسمبر 2026 · A12 بعد اختبار ربط الماسح**. نجح بناء الويب و1196 وحدة و19 حالة متصفح محددة. الختم يدعم 64 خانة. [سجل العمل](a12-session.md) و[تجربة المالك](a12-device-check.md). متبقٍ قبول الأجهزة والشبكة وقارئ الشاشة والأدوار المتبقية واعتماد الخصوصية. لا نشر.

**21 ديسمبر 2026 · A12 بعد سجل النشاط والماسح والختم والمشتريات**. [نتائج الفحص ونقطة الاستئناف](a12-session.md). اكتمل الربط محليًا، 63 اختبار خادم محددًا و1194 وحدة ويب و15 حالة متصفح مختلفة. الشركاء مغلقون لمتجر محمد علي. [الخصوصية مسودة](../privacy-draft.md) والوجهة العامة 404. التالي تجربة كاميرا وطابعة فعليتين، قارئ الشاشة والاتصال المتقطع والأدوار والنوافذ المتبقية واعتماد النص. تظل A13 مؤجلة وA14 بعد قبول A12. لم يُنشر شيء.

**سابقًا في A12**. نجح 2/2 للموظفين و14/14 للمجموعة التفاعلية السابقة. أُجري 3096 قياسًا ثم 108 للصفحات الثلاث الأخيرة.

Phase 12 · Explicit reset selection with dependency checks and server-driven confirmation cooldown. [Local checks](../backend-review/phases/phase-12/00-progress.md).

## 2026-12-20 · [Phase 11](../backend-review/phases/phase-11/00-progress.md)

The customizer now includes banner management, a row editor and mobile preview controls. Staff can select a separate copy of library artwork, crop and cancel without saving, and reverse the reading order per mobile row. Dashboard values follow permissions. The business report uses the selected period for export and print. Chromium covered Arabic mobile at 360 px, the embedded preview at 375, 768 and 1440 px, and English dark desktop at 1440 px. See the [editor guide](../backend-review/phases/phase-11/editor-guide.md).

## 2026-12-20 · [Phase 10](../backend-review/phases/phase-10/00-progress.md)

The customer profile now separates the retained and duplicate accounts, resets consent on selection changes and requires step-up before submission. The feedback entry remains accessible after dismissal. Support, complaint and suggestion receipts carry a searchable reference. Review controls are deferred until after delivery. Chromium passed the isolated account merge (English 1440 and Arabic 360) and five feedback flows. The complete theme and device matrix remains part of visual acceptance. Web typecheck, 1173 tests, lint and production build passed.

## 2026-12-20 · [Phase 09](../backend-review/phases/phase-09/00-progress.md)

Payroll uses the saved base salary and an adjustment reason, explicit vault and step-up. Recurring salary schedules point to payroll for changes. Beneficiary statements distinguish collected cash from outstanding recovery and allow installments. A transfer retry retains its operation ID while the same dialog and values are kept. Mobile payroll used an isolated API. Recovery browser checks used simulated responses. The API and database checks ran separately.

## 2026-12-20 · [Phase 08](../backend-review/phases/phase-08/00-progress.md) verified locally

Invoices retain issued contact details and identify void coverage per unit. The warranty search preserves numeric serials. Quote screen, print and PNG share Cairo pricing time. Four browser scenarios passed on isolated preview data.

## 2026-12-20 · Phase 07 browser verification

Chromium completed the fixed commission and serial resale flows against the isolated API and PostgreSQL 17. Each invoice retained its own serial in screen and print media for A4, 80 mm and 58 mm. A separate live check at 360 px confirmed Arabic decimal price entry, a hidden used listing with one unit, and English supplier selection and removal in POS. No physical printer was used. See the [verification record](../backend-review/phases/phase-07/00-progress.md).

## 2026-12-20 · Cashier and inspected returns

Supplier selection and retry after a lost sale response passed in a local Chromium session with an isolated API and PostgreSQL. Six browser cases with simulated API replies covered permission changes, the disbursement code, and stock review in Arabic and English. The [review log](../backend-review/phases/phase-07/00-progress.md) distinguishes those cases from server checks and open account ownership coverage.

## 2026-12-20 · Return and refund permissions

The returns table requires explicit server approval before showing Reject. Inspection remains available for cancelled shipments pending inspection. Unknown statuses disable both actions. The refund dialog explains the requirement for both vault access and disbursement. The browser regression uses simulated permissions and responses at 360px and 1440px. The server checks run separately on isolated PostgreSQL. See [verification record](../delivery-checkpoint.md#p06-repair-01).

## 2026-12-20 · Public price comparison

Catalog cards and the main product section carry a versioned standalone unit quote for HTML readers, separate from tier selections, previous amounts and quantity totals. A conditional-only part has no independent JSON-LD offer. Existing display hooks remain available. See the [public selector guide](../price-engine.txt) and [verification scope](../delivery-checkpoint.md#price-engine).

## 2026-12-20 · Phase 06 order workflows

Order actions now distinguish a cash disbursement from cancellation and use the recorded amount net of prior refunds. Reconciliation after a lost reply reuses the request key. Pickup handover excludes refunded orders. Waivers require the Owner role and forward the confirmation header. Pickup collection uses a cash-only account list without balances for the delegated workflow. The customer tab edits order contact details with both required permissions, preserving the original version, governorate and charges. See [test scope and remaining checks](../delivery-checkpoint.md#p06-refund).

## 2026-12-20 · Inventory detail and batch entry

The model name leads the page. Section links jump to units, item data and photos. Serial lookup filters the units the API already returned. Only ten rows render at once, preserving the original unit position for labels. Print all still covers the entire item. A fixed quantity stays fixed when an extra serial arrives. Review the count or remove the extra serial before saving. An invalid paste blocks submission until a successful correction or explicit dismissal. Stock adjustments remain separate from supplier purchases. See the [batch checkpoint](../delivery-checkpoint.md#p06-stock-batches).

## 2026-12-20 · Pickup, orders, inventory and product cards

Cashier pickup and order detail share the server's recorded amounts. An isolated test records a partial payment and compares both views at 360px. Contact and copy actions have accessible names. Phone rows distinguish selection from the product title and avoid duplicating the order opener.

Inventory places lookup and receiving first, folds assemblies by default and groups secondary phone tools. Sticker controls use locale copy. Store cards keep controls off the photo, reserve space for names and prices, and load the first two grid images eagerly. See the [checkpoint](../delivery-checkpoint.md#p06-approved) for scope and exclusions. The four approved backend decisions still need integration and independent verification.

## 2026-12-19 · Cashier navigation and sale

The sale, pickup and lookup tabs now have compact mobile labels and keyboard navigation in both directions. Sales sections have icon headings, wider search fields, distinct price labels and amounts, and a prominent mobile total. Checkout and payment rules are unchanged. The mobile test switches away from a draft and back, checks search and quantities, then exercises the existing repricing workflow. See [cashier observations and coverage](../delivery-checkpoint.md#cashier-ux-06).

## 2026-12-19 · Phase 06 checkout and collection

Checkout now validates optional email, distinguishes a conflicting submission from a stock change and replays an unchanged order after a lost response. The payment review resumes an uncertain attempt on reopening within the same order version. Closing an inner native dialog leaves the outer drawer open. Payment and transfer review actions respect closed states. The receipt card uses translated labels in both locales.

The isolated Edge run covered mobile guest checkout and staff collection with both replies dropped after commit. It also covered reopening payment review with Escape. Fifteen additional scenarios passed across order tracking, admin pickup, purchases and commissions, including the separately enabled fixed-commission test. See [scope and remaining checks](../delivery-checkpoint.md#codex-p06-ui). This covers selected workflows. The screen-by-screen visual review remains open.

## 2026-12-19 · Commissions pilot

The commissions directory now highlights the page title, people, broker and employee roles, and current selection. The statement separates the person's name from the toolbar, groups the payable amount and eligible payout action, and separates review amounts from history. Filtered or incomplete statements use a distinct balance label. The back action returns focus to the selected person. These changes are local to commissions. Shared rollout awaits visual review.

The local production build passed the 16 layout combinations and the filter/reset check in Arabic and English using simulated responses. Type checking, lint and 1,136 web tests passed. The two updated Playwright cases passed in Edge. See the [handoff](../delivery-checkpoint.md#commission-visual-01) for scope and remaining verification.

## 2026-12-19 · Power guidance and next visual review

Ambiguous GPU requirements suppress numeric recommendations. A selected PSU with missing output now has its own warning. Review the [owner's visual direction and commissions pilot](screen-hierarchy.md) before changing shared admin, POS or store layouts. This is a design brief and source review. The visual redesign remains pending.

## 2026-12-19 · Returned units and commission agreements

The inspected returns screen now offers an explicit fixed sale agreement for an available returned unit. The dialog checks the exact unit on demand and refreshes the unit version and preview before first submission. A short unit reference distinguishes pieces of the same model. Fixed sale eligibility, receipt-based purchase commission and recorded percentage terms have separate wording. Closing the nested mobile search sheet no longer dismisses the parent form.

The isolated standalone build passed nine commission browser cases and one invited purchasing reader case. The new real-API journey covers two units, payout, return, resale, a new agreement and a sale between preview and confirmation. Other cases include simulated responses. Preview width was checked for Arabic dark at 360px and English light at 1440px. See the [delivery record](../delivery-checkpoint.md#codex-repair-03) for the scope, known warranty test failure and pending independent review.

One entry per phase of `docs/ui/brief.md`, newest last. Each entry: branch, done, left, needs owner, needs backend.

## Needs backend (Optional future enhancements)
- ترقيم صفحات `/orders/mine` (اختياري).

*(Completed from previous list: `availableCount` in `CategoryView`, active offer discounts across Product Cards/PDP/Builds/Cart/Checkout + `/offers` page, customer-initiated order cancellation for `New` orders, `mapUrl` / Google Maps links, Admin Banners with images, Custom pricing tier labels, Flexible Ready Builds, Suppliers, Comprehensive Returns, Stocktake, Payroll, Maintenance & Tester role, Pro Audit diffs, and Homepage Section Ordering & Visibility.)*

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

## Phase 4a — PC builder, quote and shared build (`ui/phase-4-builder-builds`)
- **Done:**
  - `/builder` is rebuilt from `components/ds`: breadcrumbs, title, quick-start buttons, then two columns. Start column: one row per slot in the API's order (icon, name, problem badge, Choose / Change / Add), each chosen part as a row (photo on the white tile, name, New / Used, quantity stepper for memory and fans, remove, line price). The open slot has a blue frame and holds its options as cards (search, All / New / Used chips, "Show More"; a part that clashes, is out of stock or does not fit shows the reason in words, in warning tone for a clash). Desktop opens the first empty slot and moves on after each pick; storage stays open for the next drive. On a phone the options open in a ds `Drawer`. End column (sticky): `Build Summary` (slots chosen bar, `Price` xl total, compatibility badge with each problem as an `Alert`, power estimate with `Progress` and the advice, New / Used counts) and the actions: Add All to Cart, Get a Quote, Save & Share (dialog: name, who can see it, copy link, the link shown, inline sign-in note for private and public), Send on WhatsApp. On a phone: a bottom bar with the total (opens the summary in a `Drawer`) and Add All; it steps aside when the footer is on screen.
  - `/builder/quote` is a clean light sheet (store mark, build name, compatibility, parts table with photos and prices, total, date) with Print / Save as PDF and a way back to the builder. `/b/[token]` has the parts list with photos, the same facts block, reactions and views, the owner's visibility control, and Add All, Save to My Builds, Edit in the Builder, WhatsApp, Copy Link.
  - The case drawing is gone: `CaseBlueprint`, `blueprint-geometry/shapes/state`, `pc-layout`, `tilt`, `use-tilt` (with their tests), `app/blueprint.css` and its import, the `--pc-*` tokens and the blueprint strings. Lint is now fully clean (0 errors, 0 warnings).
  - New: `builder-view-rules.ts` (+ test: next empty slot, quantity ceiling, problem per slot, compatibility status, power colour, piece count), `SlotIcon`, `use-wide-screen`, `use-add-all`. Rebuilt in place (still used by later phases): `BuildReactions` (also on `/customer-builds`) and `BuildVisibilityControl` / `VisibilityPicker` (also in the account builds list) now use ds components. Deleted: `OptionPanel`, `OptionRow`, `SummaryPanel`, `ShareBox`, `SignInDialog`, `FactLabel`, `ui/HelpLink`. Copy rewritten in both languages (`builder`, `sharedBuild`).
- **Decisions:** no item codes anywhere (the "missing parts" notice is one line with a "Remove Them" button instead of a button per code); the warranty label shows only while `warrantyEnabled`. The quote page drops "Copy as image": that picture is drawn through an SVG, which cannot load the part photos now in the table (`lib/document-image` is locked); the invoice keeps it. The quote prints on A4 (`@page quote`) instead of the old 1080 x 1350 sheet. The builder has no price or "Show incompatible" filter today, so none was added: incompatible choices stay in the list, marked with the reason. The old "slot is being chosen" text is replaced by the open frame.
- **Needs backend:** nothing new.
- **Left:** visual review by the lead; the ds Drawer's close-button tooltip still shows at the top edge when a drawer opens.

## Phase 4b — Ready builds list and build page (`ui/phase-4-builder-builds`)
- **Scope:** `/builds` and `/builds/[code]` only. By the owner's decision `/customer-builds`, build sharing (`/b/[token]`, reactions, `CommunityBuildCard`, `features/community`, `BuildVisibilityControl`) were not touched: a settings switch will turn them off later.
- **Built:**
  - `/builds`: breadcrumbs, title and intro, ds `FilterBar` (use, budget, condition selects; sort select; removable active filters with Clear All), phone/tablet "Filters" in a ds `Drawer` like the catalog, grid of build cards (1 / 2 / 3 / 4 columns), count line, ds `Pagination` (12 per page), `EmptyState`, error `Alert`, and the "No suitable build?" block (WhatsApp button, hidden without a number). Everything is in the URL; the grid dims while the next results load (same tracker as the catalog).
  - `BuildCard` (ds `Badge`, `Price`, `StockLine`, `Button`, heart): photo on the white tile, New / Used, use, name, part count, four key parts, price, View Build and Add to Cart (sold out: disabled). Also used by the account favourites list (`FavouritesList` now gets `warrantyVisible` from its page).
  - `/builds/[code]`: breadcrumbs, `ProductGallery`, name, heart and share, New / Used, stock line, `BuildPurchaseBox` (price, copies stepper, Add to Cart, Order on WhatsApp, Customize in the Builder, phone sticky bar that steps aside at `#site-footer`, now the shared `use-sticky-bar` hook also used by `PurchaseBox`), delivery facts, parts list (`BuildUnitRow`: slot icon tile, slot name, model, New / Used, warranty and part price only when allowed), "Build Facts" (parts, New / Used counts, good for, warranty), related builds in a ds `ProductRail`. Metadata, canonical, hreflang and JSON-LD unchanged.
  - New rules with tests: `builds-list-rules.ts` (build condition, condition filter, sort, paging, slot of a part, condition counts), `build-query.ts` extended (condition, sort, page), `buildCartLine` takes `warrantyVisible`.
- **Deleted:** old `BuildCard`, `BuildsFilters`, `BudgetSelect`, `BuildPartsTable`, `BuildPurchasePanel`, `RelatedBuilds`, old `AskUsBanner`; the old `builds` and `build` strings were rewritten in both languages (unused keys gone).
- **Decisions:** a build is "New" when all parts are new and "Used" when any part is used (the API has no build condition). Sorting, condition filter and paging run on the loaded list (the API only filters by use and price). Sort option "Default" keeps the shop's order. The "Assembly included" line was dropped (price explanations are not shown). Build photos are demo 16:9 pictures, shown contained on the white tile.
- **Needs backend:** a build condition and a sort/paging query on `/store/assemblies`; part photos and spec lines in `PublicUnitView` (rows show a slot icon instead of a photo); a compatibility and power evaluation for a ready build (the page shows no compatibility facts); a title for every build (a build without any title still falls back to its code in `buildTitle`).
- **Links to gate behind the sharing switch:** none left on these two pages. `/builds` no longer links to `/customer-builds`. The shared heart on build cards is the favourites heart, not a shared-build feature. Elsewhere still linking: nav and footer, and the account favourites list (`CommunityBuildCard`).
- **Checked:** typecheck, lint (0/0) and 929 tests pass. Playwright (msedge) on `/builds` (plain, use + sort, condition) and `/builds/BLD-01`, `/builds/BLD-02`, English and `/ar`, at 1440 and 375: no horizontal scroll, no page errors (only 401s from the signed-out session calls), no item codes in the text. Screenshots reviewed: `/builds` 1440 EN, 375 AR; build page 1440 EN.
- **Not checked:** dark theme, the filter drawer open, the sticky bar scroll behaviour, a sold-out build and a used build (demo data has none), pagination with more than 12 builds, the empty state in the browser.

## Build sharing switch (`ui/phase-4-builder-builds`)
- **Done:** customer builds and sharing are behind `controls.buildSharingEnabled` (default off), read once in `lib/storefront.ts` and passed down from server components, like `servicesEnabled`.
  - Off: `/b/[token]` and `/customer-builds` answer 404 (metadata empty); `/account/builds` answers 404 and the "My Builds" tab is gone (`filterBuildSharingNav`, tested); the builder hides Save & Share and never opens a `saved` link (WhatsApp keeps the plain `?parts=` link); the quote page ignores `saved` (explicit parts still print); favourites keep products and ready builds but no shared builds; the sitemap and `llms.txt` drop `/customer-builds`.
  - Admin store controls: new switch "Customer builds and sharing" with a hint; the form sends the current value of every switch (test extended). `/admin/customer-builds` is unchanged.
- **Not gated:** `/api/v1/account/favourites` still returns shared builds (the list just does not show them); the feature code stays in place for later.

## Phase 5a — Sign-in, account frame, orders, tracking (`ui/phase-5-account-auth`)
- **Built:**
  - `/login`: centered card on the store background with the logo; email step (Google button when configured, "Or with your email" divider, `TextField`, one primary button), code step (6-digit field, remember checkbox, resend countdown, "Change email" link), errors as `Alert`. Logic (`auth-rules`, session store, `?next=`) untouched; the checkout sign-in drawer uses the same steps.
  - Account frame: breadcrumbs, greeting with `Avatar`, sign out, side navigation with icons from `lg`, scrollable `Tabs` on phones. Warranty and My Builds stay hidden by their switches; signed-out visitors still go to sign-in. Theme and language switches are gone from it (they live in the site header).
  - `/account`: three `StatCard`s (orders, in progress, delivered), orders as `DataTable` (md and up) or cards (phone), `Pagination` (8 per page), `EmptyState` with Shop Now, coupons used rebuilt on ds.
  - `/account/orders/[id]`: header with number, date and status `Badge`, `Stepper` progress (cancelled shows an `Alert`), read-only `CartLine` items with photos, delivery or pickup block, payment mark with paid / refunded / due, `OrderSummary` with WhatsApp, invoice link (matched from the invoices list when one exists) and Track Order.
  - `/t/[token]`: breadcrumbs, status heading, progress, items, details and total, WhatsApp, star rating form after delivery, expired state as `Alert`. Still noindex.
  - New: `order-view-rules.ts` (+ test), `OrderProgress`, `OrderSection`/`OrderFacts`, `OrderInvoiceLink`; ds `CartLine` got `readOnly` and an optional `href` (shown on `/kit`).
- **Deleted:** `AccountTopTabs`, `LocaleSwitch`, `ThemeToggle`, `TrackingTimeline`, old `OrderProgress`, `OrderItemsAccordion`, `itemsPreview`, `STRIP_BUTTON`/`HEADER_ICON_BUTTON`, unused account, tracking and auth message keys.
- **Decisions:** the first nav item is "Orders" at `/account` (the separate Overview tab was a duplicate link). Item codes are no longer shown on order or tracking pages. Stats are counted on the loaded orders (the API has no summary).
- **Needs backend:** cancel order (no endpoint); item photos, unit prices, subtotal, shipping and discount in `TrackingView` (the guest page lists names and quantities and cannot use `OrderSummary`); an invoice id on the order (the link is matched by order reference); paging on `/orders/mine`.
- **Checked:** typecheck, lint (0/0), 935 tests. Playwright (msedge) at 1440 and 375, English and `/ar`: `/login` (email and code step), `/account`, order pages (in progress, delivered, cancelled), tracking (shipped, delivered, cancelled, expired), `/account/profile` inside the frame: no horizontal scroll, no page errors. Signed-in pages used mocked API responses and tracking a temporary fixture page (removed), because the preview email-code endpoint needs a bootstrap key that was not available.
- **Not checked:** a real sign-in with a code, a real order and tracking token, dark theme, photos on real order lines, the 5b pages beyond rendering in the frame.

## Phase 5b — Account pages (`ui/phase-5-account-auth`)
- **Built:** all inside the 5a account frame, with a shared `PageHeader` (title and the page's one main action) and `ListEmpty` (ds `EmptyState` in a bordered block).
  - `/account/favourites`: ds `ProductCard` (through `StoreProductCard`, as in the catalog; the page builds the card context from the storefront) and phase-4b `BuildCard`; shared builds still hidden by `sharedBuildsVisible`; empty state with Browse Products.
  - `/account/invoices`: `DataTable` (md and up) or cards (phone) with number, date, order reference, type, total `Price` and View to `/i/[token]`; void invoices get a badge; empty state.
  - `/account/requests`: cards with type, reference, date, status `Badge`, subject or item name, message, offer, the store's reply; no way to create sell, trade-in or service requests; the Complaint or suggestion link stays.
  - `/account/addresses`: address cards (label, default badge, recipient, mobile, line), add / edit in the new ds `Sheet` (Dialog on desktop, Drawer on phones), delete through the new ds `ConfirmDialog`, set default. `address-form.ts` rules kept; `addressLine` now takes the locale so English no longer shows the Arabic comma.
  - `/account/profile` (Settings & security): four section cards (profile with avatar, email change, sign-in methods with the new-device `Switch`, active devices); the step-up code is a `Dialog`; unlinking Google and signing devices out use `ConfirmDialog`. No passwords, no SMS.
  - `/account/warranties` and `/account/builds`: restyled on ds (`Progress` for the warranty bar), still hidden by `warrantyEnabled` and `buildSharingEnabled`.
  - New ds: `ConfirmDialog` and `Sheet` (both on `/kit`); `Avatar` got an optional photo (also used in the account header).
  - New rules (tested): `requestBadgeTone`, `warrantyBadgeTone`, `batteryProgressTone`, `requestItemName` (hides an item code), `addressLine` with locale.
- **Moved:** `warranty-visibility-rules` (from `components/store`) and `payment-marks-rules` (from `components/ui`) to `lib/`, so the account area imports nothing from `components/store`, `components/ui` or `components/layout`.
- **Deleted:** `ConfirmButton`, `RowAction`, the old catalog `ItemCard`, `QuickView`, `ItemAction`, `quick-view-data`, `item-layout`, `category-tree-context` (and its provider in `SiteFrame`), `InlineConfirm`, `SpecIcon` and its rules, `WarrantyTag`, the old request and invoice tones, and the unused `quickView`, `item.*` and `account.state` message keys.
- **Decisions:** the warranty card no longer shows the item code or build code (item codes are never shown to customers). Google's sign-in method row uses a globe icon (lucide has no brand icon). `FavouriteButton` (still used by the product gallery) and `CommunityBuildCard` (customer builds page; shared builds hidden on favourites) keep their old look: other areas own them.
- **Needs backend:** `MyRequestView.item` falls back to the internal item code when there is no model name (the page hides a code, but the API should send a name).
- **Checked:** typecheck, lint (0/0), 935 tests. Playwright (msedge), real sign-in as demo3: all seven pages at 1440 and 375, English and `/ar`, no horizontal scroll, no page errors. Real favourites add and remove, address add / edit / delete (undone), step-up dialog open and Esc. Requests with data and a reply on mocked responses.
- **Not checked:** dark theme, warranties and builds with data (hidden by their switches), step-up code send and confirm (it emails), Google link and unlink, avatar upload, real requests with replies.

## Phase 6 — Content pages and storefront leftovers (`ui/phase-6-content-pages`)
- **Branch:** `ui/phase-6-content-pages`
- **Built:**
  - `/faq`: rebuilt on `components/ds` (`Breadcrumbs`, topic cards with `lucide-react` icons, `Accordion`, `EmptyState`, WhatsApp `Button`), preserving `faqJsonLd`. Added `isWarrantyFaq` + `warrantyVisible` parameter in `features/faq/faq-groups.ts` (+ 2 unit tests) so warranty/warranty-lookup questions are hidden while `warrantyEnabled` is off (per owner decision).
  - `/policies/[kind]` & `PolicyBody`: rebuilt on `components/ds` (`Breadcrumbs`, sticky desktop table of contents, policy navigation hiding `"warranty"` while `warrantyEnabled` is off, 72ch readable article surface, WhatsApp help block).
  - `/feedback` & `FeedbackForm`: rebuilt on `components/ds` (`Breadcrumbs`, `ChoiceTile`, `TextField`, `Textarea`, `Alert`, `Badge`, `Button`) with success state and account/sign-in link.
  - `not-found.tsx`: rebuilt on `components/ds` with 404 heading, `NotFoundSearch` quick catalog search, popular categories (`CategoryTile`), Home and Browse Products buttons, with new `notFound` copy in both `en.json` and `ar.json`.
  - Gated pages restyled on `components/ds` while keeping their `notFound()` gates: `/warranty` (`WarrantySearchForm`, `WarrantyResults` using `Progress` and `Badge` without item codes), `/services` (`ServiceCard`, `SellTradeForm`, `SellPartFields`), `/customer-builds` and `CommunityBuildCard` (using ds `Pagination`, `Badge`, `Price`, `Button`).
  - Remaining storefront leftovers migrated to `components/ds` and `lib/`: `NotifyMeSheet` (ds `Sheet`, `ChoiceTile`, `TextField`, `Alert`, `Button`), `NotificationBell` (ds `IconButton`, `Drawer`, `EmptyState`, `Alert`, `Skeleton`), `components/site/BackToTop.tsx`; moved `theme-script.ts`, `use-theme.ts`, `category-icon-rules.ts` to `lib/` (with thin re-exports in old paths for admin until Phase 7/8) and `FaqEntry` type to `lib/faqs.ts`; updated `app/[locale]/layout.tsx`, `app/sitemap.ts`, `p/[slug]/page.tsx`, `HomeFaq.tsx`, `CategoryShelf.tsx`, `SiteFrame.tsx`, `SiteBarControls.tsx`, `SiteSearch.tsx`, `KitBars.tsx`, `KitControls.tsx`.
  - Left `/i/[token]` (formal print invoice) and `components/document/` untouched as specified.
- **Deleted (verified zero callers):** `AddToCartButton.tsx`, `FavouriteButton.tsx`, `product/Gallery.tsx`, `product/GalleryViewer.tsx`, `home/Rail.tsx`, `NotifyMeButton.tsx`, `RequestSheet.tsx`, `catalog/Pagination.tsx`, `WarrantyBattery.tsx`, `DaysCountUp.tsx`, `components/layout/BackToTop.tsx`, `components/layout/nav-links.ts`, `components/store/CategoryDirectory.tsx`.
- **Owner decisions recorded:**
  - Articles/CMS feature is not wanted on the customer storefront (stays hidden/unlinked).
  - `/faq` stays visible; warranty/warranty-lookup questions inside it follow `warrantyEnabled`.
  - Guest checkout to be enabled in settings, while order tracking (`/t/[token]`) should require signing in with the same customer details (tracked for backend + tracking update).
- **Checked:** `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (939/939 passed), `npm run build` (Next.js 16 production build succeeded), and non-admin legacy import scan shows 0 remaining storefront imports from `components/store`, `components/ui`, or `components/layout` (only the print invoice `/i/[token]`). Browser QA verified on `http://localhost:3190` in English and `/ar` at `1440px` and `375px` (`/faq`, `/policies/shipping`, `/feedback`, `/does-not-exist`, and 404 verification on `/warranty`, `/services`, `/customer-builds`): zero horizontal overflow, zero console errors; caught and fixed Arabic FAQ topic headings on English `/faq` (`displayFaqTopic` + tests) and tightened `/policies/[kind]` container width to `max-w-5xl`.
- **Needs backend:** `FaqView.topicEn` so custom FAQ topics can be localized from the API instead of mapping known Arabic topic names in the UI.

## Phase 7a — Admin shell, dashboard, settings and cashier (`ui/phase-7a-admin-shell-cashier`)
- **Branch:** `ui/phase-7a-admin-shell-cashier`
- **Built:**
  - `components/ds/AdminShell.tsx`: added optional `badge?: number` count pill on `AdminNavItem` (renders cleanly in both expanded and collapsed rail modes).
  - `features/admin/AdminShell.tsx` & `AdminUserMenu.tsx`: migrated the entire admin frame to `components/ds/AdminShell` (collapsible side rail + mobile drawer, top bar with CommandPalette search trigger, Cashier shortcut for POS staff, storefront link, and compact `Avatar` user menu with theme, density, profile, and ds `ConfirmDialog` sign-out). Added `CASHIER_HOME = "/cashier"` and `isCashierOnly` in `admin-nav.ts` (+ 2 unit tests) so the built-in `كاشير` role automatically redirects from `/admin` to `/cashier`.
  - Admin Dashboard (`Dashboard.tsx`, `KpiCards.tsx`, `Panel.tsx`, `PeriodSwitch.tsx`): migrated headline KPIs to ds `StatCard`, header actions to ds `Button` (pointing new sale to `/cashier`), and period switcher + panels to ds semantic tokens.
  - Admin Settings (`SettingsScreen.tsx`, `SectionForm.tsx`, `CheckField.tsx`, `ControlsForm.tsx`): migrated section nav, mobile `Select`, `Switch` toggles (`CheckField`), `Textarea`, `TextField`, and risk `ConfirmDialog` to `components/ds` while keeping all store-control switches (`warrantyEnabled`, `servicesEnabled`, `buildSharingEnabled`, `guestCheckoutEnabled`, etc.) sent on every save.
  - Dedicated `/[locale]/cashier` route (`app/[locale]/cashier/layout.tsx`, `page.tsx`, `features/admin/cashier/CashierScreen.tsx`, `cashier-rules.ts` + 3 unit tests, `cashier` strings in `en.json` & `ar.json`, and `Disallow: /cashier` in `robots.ts`): standalone full-screen cashier workspace with navy top bar (logo, cashier badge, today's POS count/total, waiting pickup counter, admin link for managers, theme toggle, sign out) and 3 tabs (POS Sale, Pickup Hand-over with one-click Delivered confirmation, and Order Lookup).
- **Deleted:** `features/admin/use-collapsed-groups.ts` (0 callers).
- **Checked:** `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (944/944 passed), `npm run build` (Next.js 16 production build succeeded), `/robots.txt` verified, signed-out redirects verified, and Playwright visual QA across EN & AR at `1440px` and `375px` caught and fixed 3 visual polish items (mobile top-bar POS button hiding, cashier top-bar icon contrast on navy, and localized Arabic order/payment status badges on `/ar/cashier`).
- **Left:** Phase 7b (Orders, POS internals, Customers), Phase 7c (Inventory, Purchases, Builds), Phase 7d (Users, Partners, Expenses, Accounts, Requests, Content, Audit, System), and Phase 8 (final cleanup of `components/store/`, `components/ui/`, `components/layout/`).

## Phase 7b — Admin shared kit, orders, customers and POS (`ui/phase-7b-admin-sales-customers`)
- **Branch:** `ui/phase-7b-admin-sales-customers`
- **Built:**
  - Upgraded the shared `features/admin/kit/` primitives onto `components/ds` semantic tokens and components (lifting all 31 admin screens onto the new system consistently): `PageHeader.tsx`, `LoadState.tsx` (`LoadingCard`, `ErrorPanel`, `EmptyPanel`), `StickySaveBar.tsx`, `FilterBar.tsx` (`SearchBox`, `FilterSelect`, `FilterBar`), `SectionCard.tsx`, `DataTable.tsx`, `Pager.tsx`, and `Button.tsx` (brand blue primary, `border-border-strong` secondary, `focus` ring, `lucide-react` icons, zero legacy orange/carbon tokens).
  - Orders (`OrderBadges.tsx`, `Orders.tsx`): migrated `OrderStatusBadge` and `PaymentStatusBadge` to ds `Badge`, `OrderTabs` to ds brand primary tabs, `ModalSheet` to ds `Drawer`, and table cells to `font-price` and ds semantic tokens.
  - Customers (`Customers.tsx`): migrated status badges to ds `Badge`, typography and numbers to `font-price` and ds semantic tokens.
  - POS (`pos-parts.tsx`): migrated `FormSection`, `MoneyInput`, and `ChipRadio` (rectangular ds radio chips replacing old black rounded-full pills) to ds semantic tokens.
- **Checked:** `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (944/944 passed), `npm run build` (Next.js 16 production build succeeded), and Playwright visual QA on `/admin/orders`, `/ar/admin/orders`, `/admin/customers`, `/ar/admin/customers`, and `/ar/admin/pos` at `1440px` and `375px` (0 errors, 0 horizontal overflow, screenshots visually verified).

## Phase 7c — Admin overlays, inventory, purchases and builds (`ui/phase-7c-admin-stock-builds`)
- **Branch:** `ui/phase-7c-admin-stock-builds`
- **Built:**
  - Upgraded the remaining shared `features/admin/kit/` overlays and row actions onto `components/ds`: `Dialog.tsx` (`rounded-lg border-border bg-surface shadow-lg backdrop:bg-scrim`), `EditSheet.tsx` (now wraps ds `Drawer`), `ConfirmDialog.tsx` (ds `Button` + `lucide-react` `Check`/`Trash2`), and `RowAction.tsx` (ds `Button` + `lucide-react` `Eye`/`Pencil`).
  - Inventory (`Inventory.tsx`), Purchases (`Purchases.tsx`, `PurchaseStatusBadge.tsx`), and Builds (`Builds.tsx`, `BuildStatusBadge.tsx`): migrated all primary/secondary actions to ds `Button`, status badges to ds `Badge`, and numeric/code columns to `font-price` and ds semantic tokens.
- **Checked:** `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (944/944 passed), `npm run build` (Next.js 16 production build succeeded), and Playwright visual QA on `/ar/admin/purchases` (1440px & 375px), `/admin/builds` (1440px), and `/ar/admin/inventory` (1440px) with 0 errors, 0 horizontal overflow, and all 4 screenshots visually inspected.

## Phase 7d — Admin users, finance, ops, system and full legacy token sweep (`ui/phase-7d-admin-ops-system`)
- **Branch:** `ui/phase-7d-admin-ops-system`
- **Built:**
  - Upgraded the remaining shared `features/admin/kit/` components onto `components/ds`: `Toast.tsx` (ds semantic tones, `lucide-react` icons, ds `Button`/`IconButton`) and `NameCell.tsx` (`font-price` + `text-text`/`text-text-3`).
  - Migrated `Partners.tsx` (4 ds `StatCard`s, ds `Badge`, ds `Button`), `UsersView.tsx` (ds `Button`, `font-price`), `ExpensePeriodSwitch.tsx` (ds brand active segment + ds `Button`), and `RequestBadges.tsx` (ds `Badge` + ds `RequestTabs`).
  - Swept all remaining legacy `orange` and `carbon` utility classes (`text-orange-text`, `bg-orange`, `border-orange`, `outline-orange`, `accent-orange`, `bg-carbon`, `text-on-carbon`) across 67 admin `.tsx` files to design system semantic tokens (`text-link`, `bg-primary`, `border-primary`, `outline-focus`, `accent-primary`, `bg-bar`, `text-on-bar`).
- **Deleted:** `features/admin/AdminSidebar.tsx` (0 callers after Phase 7a).
- **Checked:** `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (944/944 passed), `npm run build` (Next.js 16 production build succeeded), and Playwright visual QA on `/ar/admin/partners` (1440px & 375px) and `/admin/users` (1440px) with 0 horizontal overflow and screenshots visually inspected.

## Phase 8 — Cleanup and full audit (`ui/phase-8-cleanup`)
- **Branch:** `ui/phase-8-cleanup`
- **Deleted (14 verified zero-caller legacy components):**
  - `components/store/`: `CounterGallery.tsx`, `FlatItemTile.tsx`, `HorizontalBarList.tsx`, `InlineNotifyMe.tsx`, `LoadMoreBar.tsx`, `OrderTimeline.tsx`, `Ticket.tsx`.
  - `components/ui/`: `Chip.tsx`, `condition-icon.ts`, `CountBadge.tsx`, `ErrorBlock.tsx`, `FaqList.tsx`, `PaymentMarks.tsx`, `WhatsAppButton.tsx`.
- **Audit results:**
  - **i18n parity (`en.json` vs `ar.json`):** 0 missing keys in either locale (100% parity).
  - **Hard-coded hex colors:** 0 in storefront/admin screens (only the official 4-color Google G icon SVG paths and brand/print assets).
  - **Storefront legacy imports:** 0 outside the formal print invoice `/i/[token]` (`components/document/`).
  - **Admin legacy orange/carbon tokens:** 0 remaining in `features/admin/`.
- **Checked:** `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (944/944 passed), `npm run build` (Next.js 16 production build succeeded in 2.4s).

## Owner live review #2 (staging feedback & guiding principle)
- **Guiding principle:** Keep the entire system simple, intuitive for all users (customers and staff), and professional.
- **UI / Frontend quick wins:**
  - Group `AdminShell` sidebar navigation under clear section headings (`Sales & Orders`, `Stock & Catalog`, `Finance`, `Storefront & Content`, `System & Settings`) instead of one flat list.
  - Upgrade `AddedToCartToast` to show the added product model name with a cleaner, more polished visual style.
  - Add visual feedback (pop animation + toast) when adding/removing an item in Favourites.
  - In PC Builder (`option-groups.ts`), sort compatible items first and hide unavailable/sold-out items.
  - Clean up the Purchase line "Repeat line" button/label.
  - Polish Admin notification badges (refresh/visibility for new orders & requests).
  - Investigate and clarify/fix "Customize in the builder" (`?from=CODE`) and WhatsApp build share behavior.
  - Simplify Order confirmation actions, polish Audit log presentation, and review Print invoice (`/i/[token]`) layout for real-world printing.
- **Staging data / media:** Upload real product & category photos on the staging host for realistic homepage and catalog visual review.
- **Cashier isolation & UX:** Confirmed built-in Cashier role (`كاشير`/`cashier`) is fully isolated from `/admin` (redirects to `/cashier`, hides admin link). Future Cashier UX ideas: quick barcode focus, keyboard shortcuts, shift summary/closeout, receipt reprint, and customer quick-search.
- **Needs backend (future API work):**
  - Optional broker/referrer commission (person + optional %) on purchase items, separate from the supplier/seller.
  - Customizable per-category label for price tiers (e.g., "With bundle" instead of hardcoded "With Mohamed Ali motherboard").

## Batch 6 — Official Price Quote, Order Confirmation & Admin Top-Bar Alerts (`ui/batch-6-quote-orders-badges`)
- **Official Invoice-Grade Price Quote (`QuoteSheet.tsx`, `quote-png.ts`):** Upgraded both the live/printable `/builder/quote` sheet and its 2x PNG export to an official quotation layout: navy letterhead header with brand mark & domain, structured metadata bar, numbered item table (`#`, Item, Qty, Price) with alternating row shading, end-aligned Total summary card, and validity/domain footer.
- **Admin Order Confirmation (`OrderDetail.tsx`, `OrderStatusActions.tsx`):** Replaced legacy `border-carbon`/`bg-paper`/`text-ink-muted` tokens in `OrderDetail.tsx` with ds semantic tokens, and separated invoice/cancel controls from the primary next-step confirmation button so confirmation is prominent and clear.
- **Admin Top-Bar Unseen Badges (`features/admin/AdminShell.tsx`):** Added compact clickable Orders and Requests counter pills in `topEnd` whenever `badges.orders > 0` or `badges.requests > 0`.
- **Remaining:** Optional 2 custom hero promo banners (`HomeHero.tsx`), backend items above, and official launch prep (store email, optional OAuth/Sentry, backups, removing `noindex`).

## Batch 7 — Hero Promo Banners & Branded Email Templates (`ui/batch-7-banners-and-emails`)
- **Hero Promo Banners (`HomeHero.tsx`):** the two purple RGB photos (`hero-builder.jpg`, `hero-builds.jpg`) were removed; the banners use the brand Navy / Blue / Light cards with a large icon (`PromoBanner` without `imageSrc`). Real photos can be added later from the shop's own pictures.
- **Branded Email Templates (`src/Modules/Identity/EmailLayout.cs`, `EmailLayoutTests.cs`):** Replaced the legacy graphite/paper/orange email palette (`#121317`, `#F4F4F1`, `#FF6A2B`, `#f97316`) with the official Navy + Brand Blue theme (`#0A1422` header with `MOHAMED ALI / COMPUTER STORE` wordmark, `#0A74E0` 4px accent strip & CTA buttons, `#EAF4FF` code/total highlights, styled `OrderSummary` table and `PaymentInstructions` info box).

## Batch 8 — Live Browser Audit Fixes (`ui/batch-8-audit-fixes`)
- **Mobile Price Quote (`QuoteSheet.tsx`):** Made header alignment `text-start sm:text-end`, hid `#` column & `PartPhoto` on `<sm` phones, and added `whitespace-nowrap` to Qty/Price cells so 360px mobile never clips prices.
- **Builder Tooltip Alignment (`Tooltip.tsx`, `IconButton.tsx`, `SlotRow.tsx`):** Added `align="end"` on trailing-edge Remove `IconButton` tooltips so they don't overhang or cover prices.
- **Select Arrow & Admin Loading (`Select.tsx`, `AdminShell.tsx`):** Added `bg-none` to `Select` and replaced `AdminShell` blank loading screen with a centered `Spinner`.

## Batch 9 — Cashier POS, Admin Orders/Purchases/Expenses & Invoice Polish (`ui/batch-9-cashier-admin-polish`)
- **Cashier POS & Toasts (`Toast.tsx`, `Pos.tsx`, `CashierScreen.tsx`, `PosCart.tsx`):** Moved admin/cashier `ToastRegion` to `bottom-4` so notifications never cover top header counters; wired `onSold` callback to refresh `Today's POS` & `Pickup waiting` immediately after a sale; made `PosSummary` sticky (`lg:sticky lg:top-20`) at `1024px+`; widened `Price type` select (`min-w-28`); added centered `Spinner` while loading `CashierScreen`.
- **Admin Orders, Purchases, Expenses (`OrderDetail.tsx`, `PurchaseLineCard.tsx`, `en.json`/`ar.json`):** Removed duplicate `Order` title & `Close` button inside the `OrderDetail` drawer body, balanced `Trail` into `grid-cols-2 sm:grid-cols-3` so `Completed` never sits alone, deferred `PurchaseLineCard` missing red border until `submitted`, and stripped duplicate `+ ` from `newType` button labels.
- **Invoice & Select (`InvoiceBlock.tsx`, `Select.tsx`):** Prevented mid-reference line wrapping on `ltr` invoice values (`whitespace-nowrap`) and added vendor-prefixed `appearance: none` on `Select`.

## Batch 10 — Standardized A4 Invoice Sheet (`ui/batch-10-invoice-a4-layout`)
- **Invoice A4 Proportions & Column Breathing Room (`InvoiceSheet.tsx`, `InvoiceLines.tsx`):** Standardized `InvoiceSheet` to full A4 proportions (`794 × 1123`) on screen with bottom-pinned totals/signature/terms (`mt-auto`) while preserving natural multi-page A4 print flow (`print:min-h-0`, `@page invoice { size: A4 }`), and widened the `Condition` column (`62px` → `78px`).

## Batch 11 — Final Pre-Launch Fix Batch (`ui/batch-11-prelaunch-fixes`)
- **Step-Up OTP Modal (`StepUpDialog.tsx`):** Removed the redundant outer `<Dialog>` wrapper around `StepUpCode` so 403 step-up prompts render cleanly without nested overlays.
- **Toast & Mobile Tabs (`Toast.tsx`, `Tabs.tsx`):** Added `inset-auto` on `ToastRegion` `[popover]` so bottom toasts stay anchored at `bottom-4` instead of overlapping the header, and hid native scrollbars on `Tabs`.
- **Partners, Seller Search & Inventory (`Partners.tsx`, `SellerPicker.tsx`, `InventoryShortcuts.tsx`, `StockItemActions.tsx`):** Auto-closed `NewPartnerDialog` after creation, raised `MIN_QUERY` to `4` in `SellerPicker` to prevent 400s on short queries, and pointed inventory `Sell` links to `/cashier`.
- **Arabic Invoice & Order Money (`InvoiceBlock.tsx`, `OrderCustomer.tsx`):** Allowed long emails in `InvoiceBlock` to wrap (`[overflow-wrap:anywhere]`) without clipping in RTL, and normalized `OrderMoney` pre-discount `Subtotal` display.

## Redesign 1 — Cashier & POS (`ui/redesign-1-cashier`)
- **POS layout (`Pos.tsx`, `PosSummary.tsx`, `PosPayments.tsx`):** one sticky checkout panel (big navy total, server-priced rows, coupon, payment rows with lucide method icons, paid/remaining, Confirm with `Ctrl+Enter` hint) beside the sale; a fixed bottom bar with the total and Confirm below `lg`.
- **Cart (`PosCart.tsx`):** the 820px table became responsive line cards (price type, quantity stepper, shown and sale price, below-cost highlight, build part-by-part box) that work at 360px.
- **Picker, customer, delivery, sold, shortcuts dialog:** moved to the ds tokens (no more `ink/line/paper` classes).
- **Cashier shell (`CashierScreen.tsx`):** `Alt+1/2/3` switch POS / pickup / lookup, key hints on the tabs, content width up to 1600px.
- Still on the admin `kit` Button/icons: `PosCustomer`, `PosSold` (unified in the admin batch).

## Redesign 2 — Admin ERP layer (`ui/redesign-2-admin`)
- **Orders board (`OrdersBoard.tsx`, `boardColumns` in `order-rules.ts`):** a pipeline view next to the list (`?view=board`): one column per status with count and value, cards open the order drawer.
- **Quick create (`QuickCreate.tsx`):** a "+" menu in the top bar (new sale, receive goods, quick expense), permission-aware.
- **Dashboard:** KPI cards are links to the screen behind each number (`StatCard href`); "needs attention" comes first on phones.
- **Tables:** `DataTable onRowClick` makes the whole row open its detail (orders use it).
- **Fix:** nested `<li>` in the admin nav (hydration warning).
- Tested locally against the seeded demo store (API on 8181, Development preview) with the owner account.

## Redesign 3 — After-sales (`ui/redesign-3-inventory`)
- **Warranties (`/admin/warranties`, `aftersales/Warranties.tsx`):** every warranty with item, serial, customer, order, period and status; search by phone, serial, item code or invoice; extend 1–36 months and void from the row (`Sales.ProcessReturn`); "days left" flag at 30 days.
- **Returns (`/admin/returns`, `aftersales/Returns.tsx`):** the returns queue (waiting for inspection first); inspect (New / Used / Open box / Scrap, refund account) or reject.
- Both are in the sales group of the sidebar and the command palette. Pure rules and tests in `aftersales-rules.ts`.
- **Open a return from the order:** a "Return" button on each sold unit of a delivered or completed order (`OpenReturnDialog.tsx`); the admin order detail API now sends `orderItemId`, `maxRefund` and `hasReturn` per unit (`AdminOrderUnitView`, contract updated). Checked end to end on the demo store: open → inspect → refunded.
- Note: `dotnet test` cannot start its test host on this PC (access denied opening the parent process), so the C# test added in `RetailCoreTests` was not run here; the contract was checked against the live `/openapi/v1.json` instead.

## Redesign 4 — Admin lists
- **Whole-row open** (`DataTable onRowClick`) on customers, purchases, partners (opens the side panel) and accounts (opens the statement), like orders. Links and buttons inside a row keep their own action.
- **Storefront (redesign 5):** purple hero photos removed (see above); home and PC builder checked on the demo store.

## Redesign 6 — Cashier lookup
- **Invoice from the lookup tab:** delivered/completed orders get an "Invoice" button that loads the invoice link and the WhatsApp send (`OrderInvoiceLinks`), so a receipt can be reprinted without leaving the cashier screen.
- **Fix:** the lookup "Open" link used `?search=`, which the orders screen ignores; it now opens the order by id.
- Shift summary (today count and total) and order search by number, name or phone were already in the cashier screen.

## Redesign 7 — Purchases summary
- **Owed to sellers:** `GET /api/v1/admin/purchasing/purchases/owed-summary` (`PurchaseOwedSummary`: open count and total still owed on received purchases) and an `owed` filter on the purchases list; two cards above the list and a "Still owed to the seller" filter. Real totals from the database, not the visible page.
- Not run here: `dotnet test` (test host blocked on this PC). The API builds; the empty demo store shows zeros, so a non-zero total was not seen on screen.

## Redesign 8 — Storefront review
- **Fix (SEO and links):** `lib/seo/urls.ts` treated Arabic as the unprefixed language, but the routing is English-first (`/` English, `/ar` Arabic). Canonical, hreflang, `x-default`, the sitemap and the old `/products/MA-xxxx` redirect were wrong: an Arabic page declared the English page as canonical, and an Arabic cart link to a product landed on the English page. Now English is the default and Arabic is under `/ar`; tests updated.
- Checked at 375 px on the demo store: product list, product page and cart have no horizontal scroll. Dark mode and the checkout were not re-checked in this pass.

## Redesign 9 — No placeholder pictures
- The Development demo seed (`PreviewDemoSeeder`, `PreviewInitializationService`) no longer generates the coloured placeholder pictures for products, builds, categories and brands. Demo items therefore stay unpublished in the storefront (an item needs photos to be published) until real photos are added.
- The preview initialization test now expects an empty storefront list; it was updated and compiles, but was not run (`dotnet test` is blocked on this PC).
- The existing demo photos were cleared from the local and the staging database.

## Redesign 10 — Restock
- New `POST /admin/retail/stock-items/{id}/restock` (permission `Inventory.StockAdjust`): adds 1–1000 pieces with a unit cost to an existing **New** item; Used items answer 409. It records stock and cost only — no money movement (use a purchase for that).
- Stock item page: "Restock" button + `RestockDialog`; `restockInput` rule with tests.
- Photo upload now buffers the form in memory (up to the upload limit) so it no longer depends on temp files.
- Not run: the C# test `Restock_adds_pieces_to_a_new_item_and_refuses_a_used_one` (`dotnet test` testhost is blocked on the dev PC); the endpoint was exercised by hand (8 → 13 pieces; used item → 409).

## Redesign 11 — Product page: key specs
- New `KeySpecs` strip under the product title: up to four headline specs (socket, VRAM, power…) as large readings in the price face, reusing `cardSpecs`.
- Spec table: names as small caps, values in the tabular price face.
- Next in this redesign: cart and checkout.

## Redesign 12 — Checkout rail
- Checkout sections sit on a numbered rail (01, 02, …) with a line running to the next one on wide screens; on a phone the number leads the section header. No logic changed.

## Redesign 13 — Order receipt
- Confirmation page: dark ticket with a dashed tear line around the order number; "What happens next" steps on a numbered rail (01–03) like the checkout. No logic changed.
- Dark-mode fix: the rail numbers use the primary colour (they vanished on the dark surface). Known gap: spec names on product pages come from the category in Arabic only, so the English page shows Arabic labels in the key-specs strip and spec table.

## Redesign 14 — English spec names
- `SpecDefinition` has an optional `NameEn` (stored inside the existing JSON, no migration). Stores seeded earlier get the starter English names filled in by `BaseCategorySpecs.WithEnglishName` when the category tree is read, so the English product page and filters stop showing Arabic labels.
- Admin → category specs: a new "English name (optional)" field per spec.
- Storefront: `effectiveSpecs(tree, id, locale)` returns the localized name; used by the product page, the filters and the filter chips.
- Not run: no C# test added for `NameEn` (`dotnet test` is blocked on the dev PC); checked by hand against the local API and the rendered pages.
- Fix: the English name for `cooler_type` was missing from the starter names. Product photos: 8 items now carry photos of the exact model or its family (Commons, CC licences; attribution list kept outside the repo). Note: the storefront caches an item for up to 5 minutes (`REVALIDATE_SECONDS`), so photos changed through the API alone show up after that.

## Redesign 15 — Connections card
- Google sign-in itself was already built end to end (button, API token check, linking by verified email, "login methods" on the account page); it only needs `GOOGLE_CLIENT_ID` (runbook step 6). New read-only card at the top of Admin → System (`GET /api/v1/admin/system/connections`, `System.ManageBackups`): shows Google sign-in, email codes and backup copies, each connected / not, with what to do. For Google it tells apart "server has the id but the web build does not" (button hidden, rebuild web) from the reverse.
- Backups: one folder is flagged "one copy only" until a second, off-server folder exists (runbook step 10; `deploy/offsite-backup.sh`).
- Not run: no C# test for the endpoint (`dotnet test` blocked on the dev PC); checked by hand on the local admin.

## Redesign 16 — Storefront hero, footer, PC Builder & Cashier POS polish (`ui/upgrade-storefront-builder-cashier`)
- **Branch:** `ui/upgrade-storefront-builder-cashier`
- **Done:**
  - **Home & Footer (`HomeHero.tsx`, `app/[locale]/(store)/page.tsx`, `SiteFrame.tsx`, `messages/en.json`, `messages/ar.json`):** Added a second side promo tile for Used Hardware (`/products?condition=Used`) when no offers are running and made both side shortcuts visible on mobile (`grid-cols-2 lg:grid-cols-1`), wired `<BudgetBands />` into the home page after New Arrivals, passed active `<SitePaymentMarks />` to `<Footer />`, and updated the footer credit line to `Powered by Regix Development | Developed by Abdelmalek`.
  - **PC Builder (`PowerMeter.tsx`, `OptionPicker.tsx`, `builder-view-rules.ts` + test):** Upgraded `PowerMeter` into a state-tinted status card displaying the live load percentage badge beside wattage (`W`), and added a pure `sortOptionGroups` helper (with unit tests) plus a ds `Select` price sort (`Recommended` / `Price: low to high` / `Price: high to low`) in `OptionPicker`.
  - **Cashier POS (`Pos.tsx`, `PosCustomer.tsx`, `PosSold.tsx`):** Migrated `PosCustomer` and `PosSold` off legacy `kit/Button` and `components/ui/icons` onto `components/ds` (`Button`, `Badge`, `lucide-react`), and added automatic focus on `[data-focus="pos-items"]` on load and after starting a new sale for continuous barcode scanning.
- **Checked:** `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (958/958 passed), `npm run build` (Next.js 16 production build succeeded).
- **Visual audit fixes applied & verified:**
  - Updated footer credit line to `Powered by Rigx Development | Developed by Abdelmalek` (`en.json`, `ar.json`).
  - Removed `<BudgetBands />` from `app/[locale]/(store)/page.tsx` per owner feedback, and hid the redundant `ReadyBuilds` builder promo banner when `HomeHero` already displays the builder hero (`showPromo={running.length > 0}`).
  - Fixed 375px mobile hero side-card CTA clipping in `HomeHero.tsx` (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-1`).
  - Fixed double dropdown arrow in `components/ds/Select.tsx` via explicit inline `appearance: none` + `backgroundImage: none`.
  - Fixed mobile `BackToTop.tsx` overlap with the footer credit bar (`bottom-16 sm:bottom-5`).
  - Fixed Arabic RTL copyright symbol flip (`dir="ltr"`) and dynamic empty-column removal in `components/ds/Footer.tsx`.
  - Pinned footer to viewport bottom on short pages in `SiteFrame.tsx` (`flex min-h-dvh flex-col` + `main flex-1`).
  - Verified zero legacy `@/components/ui/` imports remain in `catalog/`, `product/`, `checkout/`, `cart/`.
  - Re-ran `npm run typecheck`, `npm run lint`, `npm test` (958/958), and `npm run build` — all green.
- **Next:** Configure Google Sign-In (`Identity__Google__ClientId` + `NEXT_PUBLIC_GOOGLE_CLIENT_ID`), seed/upload demo products with real photos, and audit key Admin screens (Dashboard, Orders, Inventory, Purchases, Partners/Accounts) if desired.

## Redesign 17 — Full E2E suite restoration, Admin a11y & visual audit (`ui/qa-e2e-and-admin-polish`)
- **Branch:** `ui/qa-e2e-and-admin-polish`
- **Done:**
  - **Admin accessibility & visual polish (`components/ds/AdminShell.tsx`, `features/admin/AdminUserMenu.tsx`, `features/admin/dashboard/SalesChart.tsx`):** Fixed duplicate `<h1>` heading across all 30+ admin pages by rendering the top-bar title in `AdminShell` as `<p>` so each page's `<PageHeader>` owns the single `<h1>`; added `dir="auto"` and widened `max-w-44` on `AdminUserMenu` so English names never clip their opening letters in RTL; aligned `SalesChart` daily/weekly active toggle to `bg-primary text-on-primary` to match `PeriodSwitch`.
  - **Playwright E2E suite restored & expanded (`apps/web/e2e/`):** Updated selectors across `login.spec.ts`, `admin-order.spec.ts`, `catalog-sold-out.spec.ts`, `storefront-order.spec.ts`, `warranty.spec.ts`, `support/pos.ts`, and `support/purchase.ts` to match the redesigned formal-Arabic UI, searchable comboboxes, 2-step `RecordPaymentDialog`, and responsive `PosCart`; added `builder-and-cashier.spec.ts` covering PC Builder slot picking, price sorting, ready-build quick-start, printable price quote, and standalone `/cashier` tab switching (POS / Pickup / Lookup). All **11/11 Playwright E2E tests** pass against the local PostgreSQL + API stack.
  - **Automated multi-viewport & dark-mode audit:** Audited 29 storefront/cashier/admin routes at `1440px` and `375px` in light mode (58 checks) plus 14 storefront/account/admin/content routes in dark mode (28 checks) = **86 browser checks** with 0 HTTP errors, 0 console/page errors, 0 horizontal overflow, 0 broken images, and 0 duplicate `<h1>` elements. Verified EN/AR i18n parity (4,841/4,841 keys, 0 missing).
- **Deployed:** Merged to `main`, pushed to GitHub (`Abdalmlek56M/mohamed-ali-store`), and deployed to the VPS (`mohamedalistore.rigxhardware.com`) with verified `/health` (`200 Healthy`) and 62 published items / 6 ready builds live.

## Redesign 18 — Print PDF fix, Audit Log rebuild, Mobile Drawer, Cart ×1 badge, Admin Table customization & Warranty UI
- **Branches:** `fix/invoice-print-and-security-audit`, `ui/audit-mobile-cart-upgrade`, `ui/datatable-columns-and-warranty-upgrade`
- **Done:**
  - **Blank Invoice PDF Print Fix (`globals.css`):** Fixed `@media print` selector (`body:has([data-print-invoice]) > :not(main)`) that hid `SiteFrame`'s wrapper `<div>` when printing `/i/[token]` and `/builder/quote`.
  - **Audit Log Complete Rebuild (`features/admin/audit/`):** Replaced the dropdown view switch with segmented `History` / `ShieldAlert` tabs; migrated `MonthSection`, `DaySheet`, `AuditEntryRow`, `AuditActionBadge`, and `AuditEntryDetail` 100% onto `components/ds` (`Drawer`, `Badge`, `Button`, `Alert`, `lucide-react` icons); rebuilt `AuditEntryDetail` with an actor/time/device/IP metadata card and colour-coded red (`-` before) → green (`+` after) visual field diff cards.
  - **Mobile Drawer Upgrade (`MobileHeader.tsx`, `Accordion.tsx`, `bar-types.ts`, `SiteHeader.tsx`):** Added a featured navy/blue CTA card for **Build Your PC** at the top of the mobile menu drawer, 2-column icon tiles for quick links (Ready Builds, Used Parts), and real hardware category icons inside the category accordion.
  - **Cart Quantity Badge (`CartLine.tsx`):** Replaced plain `"One piece"` / `"قطعة واحدة"` text with a sharp tabular `×1` / `×{quantity}` badge.
  - **Admin DataTable Column Picker & View Switcher (`DataTable.tsx`, `table-prefs.ts` + 4 unit tests, `en.json`, `ar.json`):** Added a per-user `localStorage`-persisted column visibility menu (with "Show all" reset and guaranteed ≥1 visible column) plus a desktop Table / Cards view switcher across all Admin tables (Inventory, Orders, Purchases, Builds, Customers, Partners, etc.).
  - **Customer Warranty Lookup Visual Upgrade (`WarrantyResults.tsx`):** Upgraded warranty cards with a status-tinted hero remaining-days banner, percentage readout, progress bar, and calendar metadata grid (ready whenever `controls.warrantyEnabled` is turned on in Admin Settings).

## Batch 1 — Visual Fixes, Storefront Upgrades, Cashier & Roles (`ui/batch-1-visual-cashier-storefront`)
- **Branch:** `ui/batch-1-visual-cashier-storefront`
- **Done:**
  - **Admin Visual Fixes (`WatermarkForm.tsx`, `Orders.tsx`, `DataTable.tsx`, `PhotoGallery.tsx`, `DaySheet.tsx`):** Widened Watermark dropdown and prevented mid-word wrapping on medium viewports; balanced Orders table columns and upgraded `+more` item pill; polished `DataTable` Cards view with structured headers and cleaner spacing; redesigned Admin `PhotoGallery` with sleek hover overlays, primary badge, and smooth drag reordering; upgraded Audit Log `DaySheet` into a wider centered modal.
  - **Storefront Upgrades (`SiteHeader.tsx`, `ProductRail.tsx`, `ProductGalleryViewer.tsx`, `BuildPurchaseBox.tsx`, `StockLine.tsx`, `Accordion.tsx`, `SiteFrame.tsx`, `TopBar.tsx`, `Footer.tsx`):** Added **"New"** (`/products?condition=New`) link next to **"Used"** in header nav; added mouse drag-to-scroll on `ProductRail` (applies to Shop by Category & product shelves); switched `ProductGalleryViewer` lightbox background to theme-aware dark `bg-bg`; added visual divider/spacing in `BuildPurchaseBox`; hid exact low-stock counts (`"Only N left"` → `"In stock"`) in `StockLine`; polished FAQ `Accordion` open/close animations; linked shop address in header & footer directly to Google Maps.
  - **Cashier & Roles (`CashierScreen.tsx`, `CashierOrderPreview.tsx`, `cashier-rules.ts` + tests, `RolesView.tsx`, `en.json`, `ar.json`):** Added full order preview modal (`CashierOrderPreview`) before pickup hand-over (items, codes, quantities, customer, totals, unpaid warning), silent 15s auto-refresh while visible, segmented Lookup filter tabs (**Current** [default] · **Completed** · **Cancelled** · **All**) with live counts and newest-first sorting, and clickable staff member name chips per role in `RolesView`.
- **Checked:** `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (964/964 passed), `npm run build` (Next.js 16 production build).

## Batch 2.1 — Full Suppliers Directory & Profile (`feat/batch-2-suppliers`)
- **Branch:** `feat/batch-2-suppliers`
- **Backend (`SellerContracts.cs`, `SellerService.cs`, `PurchasingEndpoints.cs`, `openapi.v1.json`):** Added `GET /api/v1/admin/purchasing/sellers/summary` (paginated supplier directory with per-seller received-purchase count, total purchased, total paid, remaining owed, last purchase date, and global owed KPIs) and `GET /api/v1/admin/purchasing/sellers/{id}/profile` (full supplier profile with financial totals and complete purchase history). Regenerated `@mas/api-client` TypeScript types.
- **Frontend (`app/[locale]/admin/suppliers/`, `features/admin/suppliers/`, `admin-nav.ts`, `AdminShell.tsx`, `en.json`, `ar.json`):** Built `/admin/suppliers` (global KPI `StatCard`s, search/kind/owed-only filters, financial summary `DataTable`, create supplier modal) and `/admin/suppliers/[id]` (supplier profile KPIs, contact/location/notes details, edit supplier modal, and clickable purchase history table). Added `Suppliers` to the Admin sidebar under Stock & Catalog (`Purchasing.View`).
- **Checked:** `dotnet build` (0 warnings, 0 errors), `npm run typecheck` (0 errors), `npm run lint` (0 errors / 0 warnings), `npm test` (966/966 passed), `npm run build` (111/111 routes).


## Batch 2.2 — Comprehensive Returns System (`feat/batch-2-returns`)
- **Backend (`Retail`, `Purchasing`, `Host`):**
  - Added return classifications (`Warranty`, `Damaged`, `NotReceived`) to `OrderReturn` and `SupplierReturn` (`M68_ComprehensiveReturns` migration).
  - Made `OrderReturn` support manual returns (nullable `OrderId`/`OrderItemId`/`UnitId`, plus `IsManual`, `ItemCode`, `ItemName`, `CustomerName`, `CustomerPhone`), with `GET /api/v1/admin/retail/returns/lookup` and `POST /api/v1/admin/retail/returns/manual` accessible to both `Sales.ProcessReturn` and `Sales.CreatePOS` (Cashier).
  - Added `SupplierReturn` entity, `SupplierReturnService`, `Purchase.ApplyReturnDeduction`, and Host `SupplierReturnCoordinator` (`GET/POST /api/v1/admin/retail/supplier-returns`, `GET /api/v1/admin/retail/supplier-returns/units`) supporting `RefundToAccount` (posts `MoneySource.SupplierRefund` IN), `DeductFromOwed` (reduces received purchase remaining balance), and `CreditNote`.
- **Frontend (`apps/web`):**
  - Upgraded `/admin/returns` with Sales Returns & Supplier Returns tabs, classification filter chips & badges, `ManualReturnDialog`, and `SupplierReturnDialog`.
  - Added `ManualReturnDialog` trigger directly to `/cashier` header and `SupplierReturnDialog` trigger to `/admin/suppliers/[id]`.
  - Updated `OpenReturnDialog` with classification selection, added unit tests in `aftersales-rules.test.ts`, and added EN/AR copy.
- **Verification:** `dotnet build` (0 warnings/errors), `typecheck` (0), `lint` (0/0), `npm test` (968/968), `next build` (111/111).


## Batch 2.3 — Physical Inventory Stocktake & Pro PDF/Excel Reports (`feat/batch-2-stocktake-reports`)
- **Backend (`Retail`, `Host`):**
  - Added `StocktakeSession` & `StocktakeScan` entities (`M69_Stocktake` migration) and `StocktakeService` with live barcode/serial matching, duplicate/overage/unknown detection, missing units list, session completion/cancellation, and Excel/CSV variance export (`GET /api/v1/admin/retail/stocktakes/{id}/export?format=xlsx|csv`).
  - Added `returns` and `supplier-returns` datasets to `ExportDatasets` / `RetailExportService`.
- **Frontend (`apps/web`):**
  - Added `/admin/stocktake` and `/admin/stocktake/[id]` with USB barcode scanner input, live KPIs & progress bar, Missing / Scanned / Discrepancies tabs, 1-click "Mark found", Excel/CSV download, and executive print/PDF letterhead layout.
  - Added reusable `ReportPrintBar` (`Print / PDF`, `Excel`, `CSV`) to `/admin/orders`, `/admin/inventory`, and `/admin/stocktake/[id]`.
- **Verification:** `dotnet build` (0 warnings/errors), `typecheck` (0), `lint` (0/0), `npm test` (971/971), `next build` (113/113).


## Mega Sprint — Executive PDF/Excel/XML Rebuild + Batches 2.4, 2.5, 2.6, 2.7 (`feat/mega-sprint-2.4-2.7-reports`)
- **Executive PDF, Excel (`.xlsx`) & XML Export Rebuild:**
  - Rebuilt `XlsxExportWriter.cs` with OpenXML `xl/styles.xml`, branded Navy `#0A1422` title & Cairo metadata banner, Brand Blue `#0A74E0` frozen header with AutoFilter, auto-fitted column widths, zebra row fills, number formatting `#,##0.##`, RTL Arabic layout, and automatic numeric totals footer.
  - Rebuilt `XmlExportWriter.cs` with structured `<export schemaVersion="2.0">`, `<metadata>` (store identity, Cairo/UTC timestamps, column schema & types), automatic `<summary>` numeric metrics (count/sum/min/max), and indexed typed `<row>`/`<col>` records.
  - Rebuilt `ExportPrintSheet.tsx` & `ReportPrintBar.tsx` into a live A4 Executive PDF Preview & Print Engine (Landscape/Portrait toggle, branded Navy letterhead with Logo, auto-computed Executive KPI strip, repeating table headers, status badges, numeric totals footer, signature lines, zero admin chrome leakage) wired into `/admin/system`, `/admin/orders`, `/admin/inventory`, and `/admin/stocktake/[id]`.
- **Batch 2.4 — Admin Banners & Ads Management:**
  - Backend: `StoreBanner` (`store_banners`, `M70_BannersAndOfferUpgrades`), `BannerService`, `BannerEndpoints` (public `/api/v1/content/banners`, admin CRUD, reorder, WebP image upload/delete via `CatalogMediaStorage`).
  - Frontend: `/admin/banners` (`BannersScreen.tsx`, `banner-rules.ts` + tests) with live preview card, reorder, image upload, link targeting (product/category/build/URL), hero/strip placement, tone, and Cairo datetime scheduling; wired into `HomeHero` & homepage promo strip.
- **Batch 2.5 — Upgraded Offers & General Scheduling:**
  - Backend: Extended `OfferItem` (`ItemKind`: Product/StockItem/Assembly, `DiscountType`: FixedPrice/FixedAmount/Percent, `DiscountValue`), cross-module StockItem & Assembly resolution in `StorefrontDbContext`/`OfferService`, plus `PublishAtUtc`/`UnpublishAtUtc` on `StockItem` & `Assembly` (`M70_PublishScheduling`) with `Storefront.PreviewMaintenance` bypass.
  - Frontend: Upgraded `OfferItems.tsx` (3-tab Stock Items / Ready Builds / Catalog picker, per-item % / EGP / Fixed Price mode, Bulk Discount bar), `OfferForm.tsx` (Cairo hour/minute inputs + flash duration presets `6h/12h/24h/48h/72h/7d`), and publish scheduling inputs on `StockItemForm` & `BuildCardForm`.
- **Batch 2.6 — Maintenance Mode & `Tester` Role:**
  - Backend: Added `Storefront.PreviewMaintenance` to `PermissionCatalog`, seeded built-in `Tester` role (`M70_TesterRole`) with read-only preview permissions, and extended `StoreControlSettings` JSONB with AR/EN maintenance title/message & `MaintenanceEndsAtUtc`.
  - Frontend: Built architectural `MaintenanceScreen` + `MaintenanceGate` in `SiteFrame.tsx` (live countdown timer, WhatsApp/Phone/Maps contact buttons, `/login` passthrough, Staff/Tester bypass with top preview banner), updated `ControlsForm.tsx` and `user-rules.ts`.
- **Batch 2.7 — Pro Audit Log Content Diffs:**
  - Upgraded `audit-rules.ts` (+ unit tests), `AuditEntryDetail.tsx`, and `AuditEntryRow.tsx` with plain-language AR/EN narrative summaries, in-place word-level prose diff highlights, structured JSON/object/array sub-key diffs (Added/Removed/Changed), and currency delta badges (`+/- EGP`).
- **Verification:** `dotnet build` (0 warnings/errors), `typecheck` (0), `lint` (0/0), `npm test` (980/980), `next build` (115/115).

## Batch 2.8 – 2.10 — ERP Completion (`feat/batch-2-erp-completion`)
- **Branch:** `feat/batch-2-erp-completion`
- **Done:**
  - **Batch 2.8 — Custom Pricing Tier Labels + Flexible Ready Builds:**
    - Added store-wide AR/EN pricing tier label fields to `SalesSettings` (JSONB) and exposed them in `StoreSettingsPublicView` + `loadStorefront()`, plus Admin Settings → Sales (`SalesForm.tsx`).
    - Added per-category optional AR/EN pricing tier label overrides (`price_labels` JSONB via `M71_CategoryPriceLabels` in Catalog) with tree inheritance (`effectivePriceLabels`), Admin Category form inputs (`CategoryForm.tsx`), and `resolvePriceLabels()` resolution on Storefront PDP (`PurchaseBox.tsx`) and Cart (`CartLines.tsx`) with unit tests.
    - Added `StockMode` (`Reserved` vs `DisplayOnly`) on `Assembly` (via `M71_FlexibleBuildsAndPayroll` in Retail): switching `Reserved → DisplayOnly` safely converts locked units into stock-linked `PlannedParts` and releases physical units back to `Available`; storefront queries compute live stock availability for `DisplayOnly` builds; `OrderStockAllocator` claims oldest available units via `FOR UPDATE SKIP LOCKED` on confirmation without locking the build; POS preview estimates costs from available units; Admin Builds UI (`BuildCardForm.tsx`, `BuildEditor.tsx`, `Builds.tsx`) adds mode toggle and badges.
  - **Batch 2.9 — Backup Deletion + Granular Selective Data Reset:**
    - Added `DELETE /api/v1/admin/system/backups/{id}` (Owner-only `System.BackupDownload` + Step-Up OTP) removing archive files from all destinations (`BackupDestinations.DeleteFromAll`), removing the `backup_runs` row, and recording `System.BackupDeleted` permanently in `security_audit_events`. Wired delete button + confirm dialog in `BackupsSection.tsx`.
    - Upgraded `DataResetRules` and all module `IDataResetSource` implementations to 5 granular reset sections (`orders`, `stock`, `finance`, `content`, `customers`) with dependency enforcement (`stock` & `customers` require `orders`, backward-compatible `business` alias) and strict permanent protection for Audit Logs (`audit_entries`, `audit_days`, `security_audit_events`) plus protected-audit notice in `ResetSection.tsx`.
  - **Batch 2.10 — Staff HR & Salaries + Grouped Quick Actions:**
    - Added `staff_salaries` and `staff_payroll_payments` tables (`M71_FlexibleBuildsAndPayroll`), `StaffPayrollService` (with automatic `RecurringExpense` sync when `AutoPostMonthly` is enabled, and one-click monthly payroll disbursement posting directly to `RetailExpense` + `MoneyMovement`), and `/api/v1/admin/retail/payroll` endpoints.
    - Built `/admin/payroll` (`PayrollScreen.tsx`, `payroll-api.ts`, `payroll-rules.ts` + tests), wired into `AdminShell` & sidebar under Finance.
    - Upgraded `DropdownMenu.tsx` (grouped headings) and `QuickCreate.tsx` into a 4-group permission-aware Quick Actions menu (Sales, Stock, Finance & Payroll, Marketing & Storefront).
- **Left:** (All planned Master Upgrade Plan batches 1 and 2.1–2.10 complete!)
- **Needs owner:** (nothing)
- **Needs backend:** (nothing)

## Human QA Audit & Critical Bugfix Sprint (`fix/human-qa-findings`)
- **Full Live End-to-End Visual & Transactional Human Test:** Audited all Storefront routes (EN/AR, Light/Dark, 1440px/360px), all 16 Admin & Cashier ERP screens, and executed a full live transactional lifecycle (Warranty toggle → Purchase receive `MA-0064` → PhotoManager upload → Restock → Offer create/publish → Storefront cart & authenticated Checkout stepper → Admin order accept → Cashier pickup hand-over → Cashier POS sale & A4 Invoice → Warranty lookup → Manual Return + Inspection/Refund → Audit Log verification → Cleanup).
- **Critical Functional Fixes:**
  - **Cashier Pickup Hand-over 409 Fix (`CashierScreen.tsx`):** `confirmHandOver` now transitions `Confirmed → Preparing → Delivered` cleanly instead of calling `Delivered` directly on `Confirmed` pickup orders.
  - **Cashier Today's POS Counter Fix (`cashier-rules.ts` + tests):** Matched backend `"Store"` channel alongside `"POS"` and converted `createdAtUtc` to `Africa/Cairo` calendar date so midnight-boundary sales count accurately.
  - **Offer Standalone Pricing & Instant Flash Presets (`StorefrontDbContext.cs`, `Offers.cs`, `offer-rules.ts`, `OfferForm.tsx`, `OfferItems.tsx`):** Stock-item offers now discount off full standalone price (`price + alone_extra`), quick duration presets start from current Cairo time when creating a new offer, and new offers include a 1-click **"Save & publish"** button alongside "Save as draft".
  - **Stock Item 3-Photo Publishing Notice (`PhotoGallery.tsx`, `StockItemPage.tsx`):** Displays an inline warning banner showing upload progress whenever fewer than 3 photos are uploaded.
- **Visual, Dark Mode & i18n Fixes:**
  - Enforced single-chevron styling on DS `<Select>` (`data-ds-select` + `appearance: none !important` + `::picker-icon { display: none !important }`).
  - Replaced dark-mode `--photo` white surface with `#0f1d30` and upgraded `ProductCard` condition badges to high-contrast `appearance="solid"`.
  - Made `DropdownMenu` (Quick Actions) immediately opaque (`bg-surface border-border-strong shadow-lg`), eliminated Admin top-bar clipping at `721px`–`1024px`, raised `BackToTop` above footer credit, fixed `PhotoGallery` primary badge clipping, fixed `PosSold` RTL value alignment, fixed `InvoiceBlock` short-email wrapping, fixed `Orders` reservation column clipping & `"القائمة السوداء"` typo, aligned `PurchaseLineCard` top grid (`items-start`), localized `PayrollScreen` role badges, localized cooling spec values (`Air`/`Liquid` ↔ `هواء`/`مائي`), and completed Arabic/English Audit Log field/enum/percent formatting (`use-audit-labels.ts`, `AuditEntryDetail.tsx`, `ar.json`, `en.json`).
- **Checked:** `dotnet build` (0 warnings, 0 errors), `typecheck` (0 errors), `lint` (0 errors/0 warnings), `npm test` (986/986 passed), `next build`.

## Homepage Layout Control, Dead-Code Cleanup & Full Docs Sync (`feat/home-layout-cleanup-docs-sync`)
- **Homepage Section Ordering & Visibility (`StoreControlSettings.cs`, `StoreSettingsService.cs`, `controls-rules.ts`, `ControlsForm.tsx`, `ListEditor.tsx`, `storefront.ts`, `(store)/page.tsx`, `en.json`/`ar.json`):** Upgraded `HomepageSectionKey.All` to all 10 live storefront sections (`hero`, `features`, `categories`, `stripBanners`, `offers`, `categoryRails`, `latest`, `readyBuilds`, `brands`, `faq`) with automatic backward-compatible reconciliation (`HomepageSectionKey.Resolve`), added numbered section badges + explicit Up/Down touch buttons + 1-click "Reset default order" in Admin Settings → Store Controls, and wired `HomePage` to render sections dynamically in the owner's configured order and visibility.
- **Dead-Code Cleanup:** Removed 17 verified zero-caller legacy files (`components/store/FilterBar.tsx` + empty `components/store/` dir, 10 unused `components/ui/*` primitives, `components/layout/theme-script*` & `use-theme.ts` re-exports, `features/home/BudgetBands.tsx`, `features/admin/nav-collapse.ts`, `features/auth/AccountLink.tsx`).
- **Full Documentation Sync:** Synchronized `README.md`, `apps/web/README.md`, `docs/01-business.md`, `docs/02-architecture.md`, `docs/03-security.md`, `docs/05-roadmap.md`, `docs/06-operations.md`, `docs/11-launch-runbook.md`, `docs/ui/design-system.md`, `docs/ui/handover.md`, and `docs/ui/progress.md` to eliminate all contradictions and retired items.

## Email Suite v2, Storefront Offers & Self-Service, and Full AppSec Hardening (`feat/email-suite-v2`)
- **Email Suite v2 (`IdentityEmails.cs`, `EmailLayout.cs`, `SmtpEmailProvider.cs`, `IdentityEmailOutbox.cs`, `StoreEmailBrandingProvider.cs`, `OrderEmails.cs`, `RetailEndpoints.Sales.cs`, `ReservationExpiryJob.cs`):** Rebuilt all transactional emails in bilingual AR/EN HTML + plain-text with dark-mode CSS (`prefers-color-scheme: dark`), 4-step order progress stepper, status pills, pickup location + Google Maps box, invoice warranty box, Cairo local time + Manage Active Devices button on new-device alerts, fixed `BankTransfer` instructions, dynamic store branding footer (`Mohamed Ali Computer Store`), and added `ReadyForPickup`, `Cancelled` (including auto-expiry), `ReturnUpdate`, and `AdminOrderAlert` emails.
- **Storefront Offers, `/offers`, Customer Cancellation & Category Counts:**
  - Server-authoritative active Offer discounts applied across `StoreItemCard`, `StoreItemDetail`, `AssemblyPublicView`, Cart refresh (`cart-rules.ts`, `refresh-lines.ts`), and Online Checkout (`OrderDrafting.cs`); added dedicated `/[locale]/offers` page + `Offers` nav link (`SiteHeader.tsx`, `ItemRails.tsx`).
  - Added customer-initiated order cancellation (`POST /api/v1/orders/mine/{id}/cancel`, `New` orders only) with DS `Dialog` + reason input in `OrderDetail.tsx`.
  - Rolled up recursive category `availableCount` in `CatalogEndpoints.Public.cs` and wired counts into `CategoryShelf.tsx`.
- **Comprehensive AppSec Audit & Hardening (`docs/security-audit-report.md`):** Remediated all 9 findings (`SEC-01`–`SEC-09`): PostgreSQL `FOR UPDATE` row locks on payments/waivers, returns, email-change confirmation, and order ratings; removed duplicate DataProtection registration; whitespace-safe CSV formula neutralization; CSPRNG order references; added rate limits on builder compute, review writes, and customer cancel; hardened Kestrel, Next.js (`poweredByHeader: false`), Docker (`no-new-privileges`, `cap_drop: [ALL]`, memory/PID limits), and Nginx config; added `SecurityHardeningTests.cs` (unit + RBAC/IDOR + 4 PostgreSQL concurrency stress tests).

## Multi-Page Print & Executive PDF Polish (`fix/print-pdf-pagination`)
- **Quote & Invoice Multi-Page Pagination (`QuoteSheet.tsx`, `InvoiceSheet.tsx`, `globals.css`):** Fixed Chromium row/image splitting across A4 page boundaries by adding `print:block print:overflow-visible` on document containers, `display: table-header-group` on `<thead>`, `break-inside: avoid` / `page-break-inside: avoid` on every `<tr>` and on the Totals + Footer block, and compact print row spacing.
- **Executive PDF Report Column Spacing & Polish (`ExportPrintSheet.tsx`, `export-sheet.ts` + tests):** Added smart spacious default column selection (`defaultVisibleColumnIndices` — 9 key executive columns instead of cramming 15–21 columns onto one A4 Landscape sheet) plus an interactive Column Picker (`Key` / `All` / per-column checkboxes) in the preview bar, classified columns (`printColumnKind`) so codes/dates/phones/amounts/badges never wrap awkwardly while names/notes get generous `min-w-[140px]` width, fixed leading-zero phone numbers (`isNumeric`) so Egyptian mobile numbers are never formatted with commas, fixed dark-bar button contrast in the preview modal, and localized `PartiallyPaid` / `BankTransfer` labels.
- **Visual Verification:** Rendered real multi-page A4 PDFs via headless Chrome (`quote-2page.pdf` with 12 parts, `orders-report-ar.pdf` with 20 rows / 21 columns) and verified zero split rows, crisp repeating headers, spacious columns, and clean totals/signatures; verified `typecheck` (0), `lint` (0/0), `npm test` (980/980), and `next build` (119/119).


## Storefront Polish, Checkout Error Clarity & Full Brand Coverage (`feat/storefront-polish-and-checkout-fixes`)
- **Branch:** `feat/storefront-polish-and-checkout-fixes`
- **Done:**
  - Fixed Checkout transfer receipt visibility (shows strictly for transfer payment methods — never on Cash on Delivery) and removed "(optional now)" from the upload title.
  - Fixed Checkout error handling (`checkout-errors.ts` + `submit-order.ts` + `CheckoutForm.tsx`) to surface and translate real `ProblemDetails.detail` messages (duplicate cart parts, full-build requirements, stock quantity limits, payment/pickup availability, rate limits) instead of hiding them behind generic `"failed"`.
  - Upgraded Cart (`CartPage`, `CartLine`) and Checkout (`OrderSummary`, `CheckoutSummary`, `CheckoutSection`) with clean item dividers, rounded thumbnail frames, quantity pills, scrollable item list, and modern soft-UI elevation.
  - Added explicit session-wide locale persistence (`mas_locale` cookie + `proxy.ts` + `SiteBarControls` + `AdminShell`) so switching to Arabic or English persists across Store, Admin, Cashier, and menus while keeping English as the default at `/` for first-time visitors.
  - Unified layout container (`HERO_CONTAINER` & `BAR_CONTAINER` at `max-w-[1640px]`), fixed hero banner vertical cropping (`object-center`, `max-h-[560px]`), removed the Pause button from `ProductRail`, upgraded `Accordion` to smooth CSS grid-row animation (FAQ + Filters), replaced Product Page auto-hover zoom with explicit `ZoomIn`/`ZoomOut` toggle, replaced `"أضف"`/`"Add"` & overlapping Sold Out buttons on `ProductCard` with sleek circular icon buttons + refined Sold Out frosted pill + warm gold `"used"` badge tone, redesigned `ProductCard` List View for AR/EN parity, added hardware icons to `CatalogFilters`, polished `CatalogHeader` count badge & `ActiveFilters` Clear All pill, upgraded `TopBar` typography, added 100% SVG brand coverage (all 49 live catalog brands), and created transparent Corsair peripherals combo `accessories-v2.png`.
  - Verified `npm run typecheck -w @mas/web`, `npm run lint -w @mas/web` (0 warnings), `npm test -w @mas/web` (`998/998` passing), and `npm run build -w @mas/web`.


## Multi-Step Checkout Wizard, Verified Real Brand Logos, Wheel Scroll, Double-Price Fix & Rich Spec Filters (`feat/checkout-wizard-real-brands-and-fixes`)
- **Branch:** `feat/checkout-wizard-real-brands-and-fixes`
- **Done:**
  - Fixed the final double-price form bug in `build-rules.ts` (`AddNewPartPanel` now uses `finalPriceToExtra` / `finalPriceOk` just like Inventory & Purchases) and repaired all 5 legacy doubled-price rows (`MA-0034`, `MA-0065`, `MA-0066`, `MA-0067`, `MA-0068`) in live PostgreSQL.
  - Replaced all placeholder text brand SVGs with **58 verified real official brand logos** (visually inspected via contact sheet), added 9 popular PC hardware brands (`Cougar`, `Elgato`, `FSP`, `GALAX`, `Montech`, `Patriot`, `Phanteks`, `SanDisk`, `Xigmatek`), and unified `BrandTile` typography with `CategoryTile`.
  - Built `useHorizontalWheel` hook for `ProductRail` and `BrandsScroller` so hovering and scrolling the mouse wheel moves horizontally WITHOUT scrolling the page vertically at the same time.
  - Fixed remaining red wishlist heart on `BuildCard` (now brand blue + warm gold `"used"` badge), added crisp visible borders to `ProductIconActions`, added rounded photo frames on `ProductCard` & `ProductGallery`, tuned cursor-tracking zoom when Zoom toggle is active, paired Add to Cart & WhatsApp on `PurchaseBox`, polished `OptionCard` PC Builder spec tags & spacing, and rebuilt `ProductQuickViewModal` for mobile (`360px` bottom-sheet layout + structured 2-col spec tiles).
  - Upgraded Checkout (`CheckoutForm`, `FulfillmentSection`, `PaymentSection`, `checkout-request.ts`, `checkout-draft.ts`) to a **3-step wizard** (Your Info → Delivery & Full Egyptian Address with Building/Floor/Apartment/Landmark → Payment & Dashed Receipt Dropzone) with persistent sticky Order Summary and a rich **Order Confirmation** page (`OrderSuccess`).
  - Expanded live `categories.spec_definitions` with full Arabic + English filterable hardware specs (Case `ARGB/RGB/Fixed Rainbow/No RGB`, CPU `Socket`/`Cores`, Cooling `AIO Radiator 120–420mm`/`Sockets`, Storage `NVMe PCIe 3.0/4.0/5.0` & `SATA 2.5"` & `3.5" HDD` + capacities, GPU `VRAM`, RAM `Capacity/Kit` & `Frequency MHz`, PSU `Wattage`/`Efficiency`/`Modular`) and enabled public `/warranty` lookup (no login required).
  - Verified `npm run typecheck -w @mas/web`, `npm run lint -w @mas/web` (0 warnings), `npm test -w @mas/web` (`999/999` passing), and `npm run build -w @mas/web`.

## Storefront UX Polish Round 2: Real Wordmarks, Storage Combo, Smooth Wheel, Zero-Jitter Cards, Warranty Nav & Brand Counts (`feat/storefront-ux-polish-round2`)
- **Branch:** `feat/storefront-ux-polish-round2`
- **Done:**
  - Fixed UTF-8 Arabic encoding in live PostgreSQL `categories.spec_definitions` (all 8 core categories + English `monitors` specs) and updated `store_settings.payment` with realistic store InstaPay/Wallet/CIB Bank Transfer details and formatted Arabic payment instructions.
  - Added backend `BrandView.AvailableCount` (`StoreItemService.GetAvailableCountsByBrandAsync` + `CatalogEndpoints.Public.cs` + `openapi.v1.json`) and surfaced product counts under `BrandTile` (`"12 products"` / `"12 منتج"`) and in the `CatalogFilters` brand sidebar, plus locked `BrandTile` names to `font-price` (`Plus Jakarta Sans`) in both locales.
  - Upgraded 20 brand logos from boxed/square favicons to visually verified official full-wordmark vector SVGs/PNGs (`adata`, `antec`, `aoc`, `asrock`, `be-quiet`, `elgato`, `fractal-design`, `fsp`, `gigabyte`, `lexar`, `lian-li`, `noctua`, `patriot`, `phanteks`, `sandisk`, `sapphire`, `seasonic`, `thermaltake`, `viewsonic`, `xfx`) and composed official transparent 3-in-1 storage visual `storage-v3.png` (WD Blue 3.5" HDD + Samsung 870 EVO 2.5" SATA SSD + Samsung 990 PRO M.2 NVMe SSD).
  - Eliminated harsh 90° photo corners across `ProductCard`, `ProductGallery`, `CartLine`, and `CheckoutSummary` via intrinsic flexbox-centered `<img>` with real `rounded-xl`/`rounded-2xl` clipping (no cropping); removed outer hover shift on `ProductCard`, `CategoryTile`, and `BrandTile` to eliminate bottom-edge hover jitter; replaced UpToDate-style rotating circle arrow on `CategoryTile` with Mohamed Ali's sliding chevron pill; upgraded `useHorizontalWheel` to rAF eased momentum across the full rail viewport with 380ms edge cooldown.
  - Formatted unitless specs cleanly (`8 Cores` / `8 أنوية`, `500 GB`, etc.) in `spec-rows.ts` + tests; brightened Sold Out badges (`StockLine`, `ProductCard`); added category item counts + animated subcategory expand chevrons in `CatalogFilters`; promoted public `/warranty` lookup into the main `SiteHeader` NavBar (`SiteFrame` + `SiteHeader`); added general payment instructions notice box above payment methods in `PaymentSection`; fixed Cart/Checkout spacing, Arabic Terms spacing, `OrderSuccess` RTL alignment & localized Floor/Apt, bottom breathing room (`pb-24`) for downward Governorates dropdown, `ProductIconActions` tooltip placement, grounded `SpecTable`/`ProductDetails` cards, `OptionCard` PC Builder spacing, and compact single-page A4 print layout on `QuoteSheet`.
  - Verified `dotnet build` (0 warnings/0 errors), `npm run typecheck -w @mas/web`, `npm run lint -w @mas/web` (0 warnings), `npm test -w @mas/web` (`1000/1000` passing), and `npm run build -w @mas/web`.

## Bulk Serial Intake, Universal Cross-Browser Barcode Scanner & Online GPU Sticker Printer (`feat/bulk-serials-scanner-and-stickers`)
- **Branch:** `feat/bulk-serials-scanner-and-stickers`
- **Done:**
  - **Backend Bulk Serials & Lot Grouping (`StockItemAdminService.cs`, `StockItemFactory.cs`, `StockItemRules.cs`, `InventoryUnitService.cs`, `PurchaseReceiptService.cs`, `StockItemSearch.cs`, `RetailEndpoints.cs`, `openapi.v1.json`):** Added optional per-unit `SerialNumbers` to `RestockRequest` (with duplicate-in-batch and duplicate-in-DB guards), added `PUT /api/v1/admin/retail/units/{id}/serial` to assign/edit/clear unit serials, made serial search case-insensitive, and merged identical-lot `New` purchase lines during `ReceiveAsync` so 10 individually-serialized new CPUs share 1 storefront listing of quantity 10 while keeping per-unit box/warranty variants distinct and every `Used` piece individual.
  - **Universal Dual-Engine Barcode Scanner (`BarcodeScanButton.tsx`, `@zxing/browser` + `@zxing/library`):** Upgraded `BarcodeScanButton` with automatic `@zxing/browser` multi-format fallback (Code 128, Code 39, EAN-13/8, UPC, ITF, Codabar, QR, DataMatrix, PDF417) so camera scanning works on Windows Chrome/Edge, iPhone Safari, Android Chrome, and Firefox, plus continuous multi-scan batch mode, Web Audio beep feedback, mobile torch/flashlight toggle, and USB/Bluetooth HID scanner Arabic-keyboard layout auto-recovery.
  - **Bulk Serial Intake (`BulkSerialBatchDialog.tsx`, `PurchaseLines.tsx`, `PurchaseLineCard.tsx`, `RestockDialog.tsx`, `UnitSerialDialog.tsx`, `StockUnits.tsx`):** Added rapid-fire Bulk Serial Batch modal on Purchases (enter shared part details once, scan 10+ serials continuously, toggle Box and override Warranty per unit in 1 tap), enabled serial scanning on `New` purchase lines when quantity is 1, added rapid-fire multi-serial scanner to `RestockDialog` (auto-syncs quantity), and added per-unit scan/edit/auto-generate serial modal on `StockUnits`.
  - **Online Serial Sticker Generator & Printer (`barcode-code128.ts` + tests, `serial-sticker-rules.ts` + tests, `SerialStickerDialog.tsx`):** Built pure TypeScript ISO/IEC 15417 Code 128B vector SVG barcode encoder + auto-generated store serial codes (`MA-xxxx-01` / `MAS-YYMMDD-XXXX`), two precision adhesive sticker sizes (`25×15 mm` small GPU backplate/screw seal and `40×20 mm` standard part/box label), two print modes (Thermal Roll & A4 Adhesive Sheet with cut guides), pure B&W hidden-iframe printing (zero popup blockers), wired into `Inventory` header and `StockUnits` (all units or single unit).
  - **Everywhere Serial Scan Search:** Wired `BarcodeScanButton` into Admin Warranties (`Warranties.tsx`), Public Customer Warranty Lookup (`WarrantySearchForm.tsx`), Manual Returns (`ManualReturnDialog.tsx`, auto-selecting sole match), and Supplier Returns (`SupplierReturnDialog.tsx`, auto-selecting sole match) alongside existing Inventory & POS search.
  - Verified `dotnet build` (0 warnings/0 errors), `npm run typecheck -w @mas/web`, `npm run lint -w @mas/web` (0 warnings), `npm test -w @mas/web`, and `npm run build -w @mas/web`.

## Universal Hardware Scanner v2: ZXing-C++ WASM, Self-Hosted OCR, Multi-Barcode Picker & Laser Simulator (`feat/universal-hardware-scanner-ocr`)
- **Branch:** `feat/universal-hardware-scanner-ocr`
- **Done:**
  - Upgraded `BarcodeScanButton.tsx` + `scanner-engines.ts` to use self-hosted **ZXing-C++ WASM** (`/scanner/zxing_reader.wasm`) with angle-swept horizontal banding (`0°`, `±7°`, `±12°`) for tilted/stacked PC hardware box barcodes, PLUS self-hosted **Tesseract.js OCR** (`/scanner/tesseract/*`) to read plain printed text serials (tray CPUs, GPU backplates, worn labels) with zero external CDN requests.
  - Added `extractHardwareSerials`, `classifyBarcodeValue`, and `rankDetectedCodes` in `serial-scanner-rules.ts` (+ tests verified against real ASUS & ASRock hardware box labels) so multi-barcode labels display 1-tap candidate chips prioritizing `Serial No` over `Part No` and `EAN/UPC`.
  - Added clear 2-step camera-blocked notification with automatic `navigator.permissions` recovery listener, native photo capture fallback (`capture="environment"`), built-in Laser Gun Simulator (`Test Laser` including Arabic-keyboard-layout recovery), and updated `csp.ts` (`'wasm-unsafe-eval'`, `media-src 'self' blob:`, `connect-src 'self' data: blob:`).
  - Verified `npm run typecheck -w @mas/web`, `npm run lint -w @mas/web` (0 warnings), `npm test -w @mas/web` (`1010/1010` passing), and `npm run build -w @mas/web`.

## Full-Screen 18ms Laser-Slit Scanner & Secure Phone-to-PC Live Bridge (`feat/fullscreen-scanner-and-phone-bridge`)
- **Branch:** `feat/fullscreen-scanner-and-phone-bridge`
- **Done:**
  - **18ms Laser-Slit WASM Live Decoder (`scanner-engines.ts`, `FullScreenScannerView.tsx`):** Rebuilt the camera scanner into a true edge-to-edge full-screen (`fixed inset-0 z-50`) 1080p viewfinder with exact `object-cover` pixel alignment (`captureVisibleBand`), dedicated horizontal laser-slit WASM decoding (`decodeLaserSlitWithWasm` — 18ms per frame, eliminating zoom freeze via `zoomingRef` pause), emerald lock flash, haptic vibrate, Web Audio beep, and global USB/Bluetooth HID keyboard burst capture (works even when the text box isn't focused).
  - **Secure Ephemeral Phone-to-PC Live Bridge (`ScannerBridgeService.cs`, `ScannerBridgeEndpoints.cs`, `Program.cs`, `scanner-bridge-api.ts`, `RemoteScannerPage.tsx`, `app/[locale]/scan/[token]/page.tsx`, `analytics-rules.ts`):** Added a 256-bit CSPRNG pairing session (15-min sliding TTL / 30-min cap, push-only anonymous mobile endpoint, owner-bound staff HTTP long-poll with <50ms wakeup, zero store data exposure, `noindex`, excluded from GA4/Meta Pixel analytics). Staff working on a PC click **Phone QR** (`بالموبايل (QR)`), scan the QR code with any phone (no admin login needed on the phone), and every barcode scanned on the phone streams instantaneously onto the PC input/batch list.
  - Verified `dotnet build` (0 warnings/0 errors), `npm run typecheck -w @mas/web`, `npm run lint -w @mas/web` (0 warnings), `npm test -w @mas/web` (`1011/1011` passing), and `npm run build -w @mas/web`.

## Partner UI Pause Flag, High-Integrity Scanner + QR/Code128 Auto Stickers & Live Watermark Rollout (`feat/pause-partners-scanner-accuracy-and-watermark`)
- **Branch:** `feat/pause-partners-scanner-accuracy-and-watermark`
- **Done:**
  - **Partner System Pause Switch (`partner-feature.ts`, `admin-nav.ts`, `admin/partners/page.tsx`, `use-partners.ts`, `use-inventory-columns.tsx`, `StockUnits.tsx`, `KpiCards.tsx`, `Dashboard.tsx`, `Expenses.tsx`, `PosSummary.tsx`):** Added single master switch `PARTNERS_ENABLED = false` that cleanly hides all partner UI surfaces (sidebar, route redirect, dashboard KPI/panel, inventory/purchase/build/expense/POS partner fields) while keeping 100% of backend APIs, DB schema, and frontend partner code intact for instant 1-line re-enablement.
  - **Sticker Barcode Fix + QR Mode (`barcode-code128.ts`, `serial-sticker-rules.ts`, `SerialStickerDialog.tsx`):** Replaced `shape-rendering="crispEdges"` (which fused narrow white spaces in printed PDFs/small previews) with `geometricPrecision` + explicit white background, added `encodeCode128Auto` (ISO Code 128 B+C digit-pair compression for wider bars), and added synchronous vector QR Code mode (`default` for tiny `25×15 mm` GPU screw seals, `Code 128 Auto` default for `40×20 mm` labels, with 1-click toggle).
  - **Zero-Hallucination High-Integrity Scanner (`serial-scanner-rules.ts`, `scanner-engines.ts`, `FullScreenScannerView.tsx`):** Removed checksum-less noisy formats (`ITF`, `Codabar`, `DataBar`, `EAN2/5`, `Telepen`) from both native `BarcodeDetector` and `zxing-wasm`, enforced `isValid !== false` + `minLineCount: 2` + 2-frame consensus for 1D reads, prioritized GPU-accelerated native `BarcodeDetector` on every live tick, aligned laser-slit capture directly to `laserBoxRef.getBoundingClientRect()`, and added fast in-place contrast stretching for LCD screens & glossy labels.
  - **Live Store Logo Watermark Rollout (`WatermarkReapply.cs`, `Program.cs`):** Added `--reapply-watermark` CLI command to normalize non-`.webp` logo keys (fixing 404 on Store Settings preview/logo) and apply the official transparent Mohamed Ali logo watermark across all live catalog & build photos.
  - Verified `dotnet build` (0 warnings/0 errors), `npm run typecheck -w @mas/web`, `npm run lint -w @mas/web` (0 warnings), `npm test -w @mas/web`, and `npm run build -w @mas/web`.

## Overnight Master Release — Backend Hardening, Admin/Cashier UX Overhaul & Interactive PC Builder (`feat/overnight-master-release`)
- **Branch:** `feat/overnight-master-release`
- **Done:**
  - **Backend Hardening & `MaxDisplayedCount` (`M74` + `M57`):** Added `MaxDisplayedCount` online stock display cap (`Min(Available, MaxDisplayedCount)` for Storefront, PC Builder, and online Checkout while Admin/POS sees full stock); enforced `DeleteBehavior.Restrict` on financial FKs (`M74` + `M57`); added `StocktakeSession.MissingSnapshot`, `OfferPriceFloor`, paid-order cancel/auto-release refund guard (`AUD-012`), `FOR UPDATE` row locks on supplier returns/stocktakes/partner balances/warranties (`AUD-010/013/017/018`), `RowVersion` on warranty extend, and tracked EF mutations (`AUD-026`).
  - **Admin & Cashier Modern UI/UX Overhaul (`ADMIN-UI-01`, `BIZ-04`, `OPS-02`):** Upgraded Admin & Cashier screens, standardized payment channel labels ("الحسابات المالية": نقدي (كاش)، InstaPay، محفظة إلكترونية، حساب بنكي), wired `MaxDisplayedCount` inputs in Inventory, and polished B&W print invoices.
  - **Interactive Visual PC Builder & Storefront Polish (`BuildVisualMap`, `UI-06`, `UI-04`):** Built the `BuildVisualMap` interactive PC Builder architecture diagram, completed `UI-06`/`UI-04` polish, and removed `BLD-` internal code fallbacks from public build titles.
  - **Cleanup:** Removed unused legacy assets.

## Hillclimb Visual QA Round 2 (`fix/visual-hillclimb-round2`)
- **Branch:** `fix/visual-hillclimb-round2`
- **Done:**
  - **PC Builder Visual Map & Picker BiDi/Mobile Polish (`BuildVisualMap.tsx`, `FilterChip.tsx`, `OptionPicker.tsx`):** Made unselected/warning/conflict node cards solid opaque so SVG bus lines tuck cleanly behind cards instead of bleeding through labels; isolated LTR counter (`3 / 8`) and spec filter pills (`8 GB (2)`, `115 W (1)`) against RTL BiDi reversal; converted compact `< sm` mobile nodes to a clean stacked card layout eliminating `360px` text truncation (`"م.."` / `"ك.."`).
  - **Catalog Header Centering, Mobile Prices & Select Alignment (`CatalogHeader.tsx`, `Price.tsx`, `ProductCard.tsx`, `Select.tsx`):** Switched `CatalogHeader` desktop grid to `lg:grid-cols-[1fr_auto_1fr]` so `All | New | Used` sits dead-center with title at start and count pill at end; added `whitespace-nowrap` and mobile price scaling so prices never wrap onto two lines at `360px`; balanced vertical padding/line-height on native `<select>` so Arabic text sits centered.
  - **Brand Logo Balance & Zero CSP Console Errors (`BrandTile.tsx`, `BrandsScroller.tsx`, `csp.ts`, `csp.test.ts`):** Standardized brand logo container proportions (`h-8 w-28 sm:h-9 sm:w-32`) with outer rail padding; added Cloudflare Web Analytics (`static.cloudflareinsights.com` / `cloudflareinsights.com`) to CSP so live storefront console errors drop to `0`.
  - **Verified:** `typecheck` (0 errors), `lint --max-warnings 0` (0 warnings), `npm test -w @mas/web` (`1017/1017 PASS`), `next build` (`119/119 routes`).
- **Left:** (nothing)
- **Needs owner:** Optional edit of live test banner `link_target` (`/bulider` → `/builder`) from Admin → Banners.
- **Needs backend:** (nothing)

## Mobile Admin Cards, Cart Alignment, Interactive PCB Builder & OWASP Deep Audit (`feat/ux-security-overhaul-2026`)
- **Branch:** `feat/ux-security-overhaul-2026`
- **Done:**
  - **2026 Structured Mobile Admin Cards (`DataTable.tsx`, `Warranties.tsx`, `CashierScreen.tsx`):** Replaced raw mobile CSS grid table hacks with structured entity cards across all 15+ admin tables & Cashier lookup — tinted header strip (primary anchor + status badge + tap chevron), zero-collision 2-column `<dl>` grid with full-width long content/date spans (`overflow-wrap: anywhere`), tinted action footer, and distinct soft-danger bordered Void action instead of bare ghost text.
  - **Consistent Cart Drawer Alignment (`CartLine.tsx`):** Anchored Delete button cleanly in top-end corner and kept Price + Stepper on a single aligned bottom row so narrow and wide prices never wrap unevenly on `360px` phones.
  - **Unmistakable Serial Box Segmented Toggle (`BulkSerialBatchDialog.tsx`):** Replaced ambiguous `"بعلبة"` click text with an explicit `[ 📦 بعلبة | بدون ]` segmented radio toggle per unit and on the batch default bar.
  - **Interactive PCB PC Builder (Desktop + Mobile `360px`) & Discoverable Mobile Summary (`BuildVisualMap.tsx`, `MobileBuildBar.tsx`, `BuilderApp.tsx`, `globals.css`):** Added chamfered PCB traces with animated bidirectional `<animateMotion>` energy/data packets and hover bus highlighting on Desktop, PLUS a live central SVG PCB spine & horizontal branch traces with pulsing packets on Mobile (`< sm`); upgraded `MobileBuildBar` to a 2-tier dock with direct WhatsApp CTA, highlighted `"ملخص التجميعة الكامل · عرض سعر"` trigger strip, and inline mobile `<BuildSummary>`.
  - **Simplified Admin Workflows (`OrderDetail.tsx`, `PurchaseForm.tsx`):** Converted the 11-card vertical Order Drawer stack into a pinned header + 4 segmented tabs (`الإجراءات` / `القطع` / `العميل` / `السجل`) with pending-receipt indicator; added a 4-stage live progress & quick-jump bar to `PurchaseForm`.
  - **OWASP 2026 Deep Security & Business Logic Audit (10 Confirmed Findings Closed):** Closed Cashier standalone return guard bypass (`ReturnService`), Admin invoice `AccessToken` PII/serial bypass (`InvoiceService`/`InvoiceDocuments`), duplicate checkout line `MaxDisplayedCount`/stock bypass + online scheduling window enforcement (`OrderDrafting`), fail-closed `OrderMapping.ToView` + BOPLA redaction across 10 order mutation endpoints + Units/Returns/SupplierReturns/Warranties/Stocktakes/Exports, `"order-receipts"` storage area fix + approved receipt overwrite lock (`CatalogMediaStorage`/`OrderTrackingService`), `AccountRestrictionService` delegation checks, avatar upload rate-limiting, and self Google unlink Step-Up + pre-link account checks.
  - **Verified:** `dotnet build` (`0` warnings/errors), `typecheck` (`0` errors), `lint --max-warnings 0` (`0` warnings), `npm test -w @mas/web` (`1017/1017 PASS`), `next build` (`119/119 routes`).
- **Left:** (nothing)
- **Needs owner:** (nothing)
- **Needs backend:** (nothing)

## Full 34-Folder Admin UI Unification & 49×386 Permission-by-Permission RBAC Closure (`feat/full-admin-unification-and-rbac-audit`)
- **Branch:** `feat/full-admin-unification-and-rbac-audit`
- **Done:**
  - **100% Admin UI Unification across all 34 folders (122 `.tsx` files + shared primitives):** Upgraded `components/ui/Card.tsx` (`rounded-2xl bg-surface shadow-xs ring-1 ring-border/60` + tinted icon badge), `components/ui/field-class.ts` (`rounded-xl border-border-strong/80 shadow-2xs`), `features/admin/kit/Dialog.tsx` (explicit `X` close button + `max-h-[calc(100dvh-24px)]` mobile scroll safety), and `features/admin/kit/Button.tsx` (`dangerGhost` upgraded to soft-danger bordered pill); swept all 459 remaining legacy CSS tokens (`bg-paper`, `bg-line`, `border-line`, `text-ink`, `text-ink-muted`, `rounded-card`, `rounded-control`, `bg-error`, `border-error`) across every admin folder.
  - **Admin Sub-Screen Mobile Overhauls & Storefront Polish:** Replaced `min-w-[600px]` inner order drawer tables (`OrderBody.tsx`) with zero-scroll mobile-friendly item/unit cards + modern timeline; added mobile expandable cards for `InventoryBuilds.tsx`; upgraded `Returns.tsx` Reject action to soft-danger bordered pill; lifted `BackToTop.tsx` FAB on `/builder` (`bottom-32 lg:bottom-14`) above the 2-tier mobile builder dock; added `compactModelLabel` in `BuildVisualMap.tsx` so GPU/CPU names stay crisp on `360px` screens.
  - **Permission-by-Permission RBAC & Business Logic Closure (All 49 permissions × 386 endpoints — H1–H8, M1–M10, L3):** Redacted `TrackingToken` & `InvoiceSummaryView.AccessToken` in view-as and non-contact order responses; enforced `RequireStepUp()` on financial waivers, payroll payouts, vault delete/transfers, partner capital/month-close/payouts, payment/store-control/sales/backup settings, user profile `PATCH`, and orders/returns/audit exports; gated `BackupSettings` by `System.ManageBackups`, `System.ViewAuditLogs` Owner-only, expense partner settlements by `Finance.PostPartnerSettlements`, and purchase/assembly partner financing by `Finance.ManagePartnerAgreements`; enforced exact stocktake matching + `ScannedCode` redaction, `ReceiptResult.CreatedNow` rollback guard + cost/serial redaction on receipt, `GoogleSignInService.UnlinkAsync` delegation check under auth lock, `PosService.SearchCustomersAsync` contact redaction, `ReturnService` & `SupplierReturnService` mutation BOPLA + serial filter guard, `DashboardComposer` vault/cost/request gating, `StaffProfileComposer` sales gating, `StockItemAdminService.SetUnitSerialAsync` sold/returned/scrapped lock, `MoneyLedger.PostOutAsync` fresh `IsActive` reload inside `FOR UPDATE`, `MoneyAccountService` last-active-account guard, and `Purchase.ApplyReturnDeduction` strict overflow `409`.
  - **Verified:** `dotnet build` (`0` warnings/errors), `typecheck` (`0` errors), `lint --max-warnings 0` (`0` warnings), `npm test -w @mas/web` (`1017/1017 PASS`), `next build` (`119/119 routes`).
- **Left:** Live authenticated visual Hillclimb QA pass across Admin & Cashier (`/ar/admin/*`, `/ar/cashier`) after owner one-time login.
- **Needs owner:** One-time OTP sign-in on `/ar/login` in the browser to visually inspect & score all live Admin/Cashier screens.
- **Needs backend:** (nothing)

## 2026-12-18 — Local delivery review

- Branch `codex/fix-store-delivery`. [Scope, scores, verification and remaining work](delivery-review.md).
- Reviewed the invoice, builder, homepage promotions, POS drafts, orders, stock intake, responsive tables and settings. Added retry states and removed repeated quick links and sold-out labels.
- Local development fixtures only. Live sign-off, production images and actual print devices remain open.

## 2026-12-18 — Delivery Plan Phase 1: Performance, Cache & Live Sync

- Branch `codex/fix-store-delivery`. [Full benchmark, EXPLAIN analysis, and sign-off items](../performance-phase-1.md).
- **Done:** Split `StoreItemService.GetAsync` index lookups (p50 30.9ms → 6.7ms, p95 39.6ms → 12.0ms), eliminated `OFFSET` unit-count `SubPlan` explosion in `ToCardsAsync`, added `M75_SearchAndScaleIndexes` (`pg_trgm` GIN on `model_key` + `EF.Functions.Like`, `jsonb_path_ops` GIN on `specs`, partial indexes for published slugs, publish/unpublish schedules, and available units), added revision-aware 3s `StoreReadCache` (active offers, price options, unfiltered condition counts — bypassed by checkout/POS), split `OutputCache` into `public-catalog` / `public-content` / `public-settings`, added `ScheduledChangesJob` for zero-save scheduled transitions (verified with 25 concurrent SSE clients, 2ms fan-out), hardened `use-store-changes.ts` for `EventSource.CLOSED` backoff + `online` + `hidden → visible` recovery, added `router.refresh()` burst coalescing (`1500ms` min gap + jitter), and wired live/return sync to Admin Dashboard, Money Accounts, Requests, and Customer Orders.
- **Verified:** `dotnet build` (0 warnings/errors), `120/120` targeted PostgreSQL xUnit tests (incl. `M75`, `ApiContractTests` & `SecurityHardeningPostgreSqlTests`), `typecheck`, `eslint --max-warnings 0`, `1026/1026` web tests, `5/5` api-client tests, `next build` (119/119 routes in 891ms).
- **Needs owner:** Sign-off to start Phase 2 (Design System).

## 2026-12-18 — Delivery Plan Phase 2: Design System Unification & Legacy Cleanup

- Branch `codex/fix-store-delivery`. [Full inventory, migrations, and verification](design-system-phase-2.md).
- **Done:** Unified all 127 icon consumers and `CategoryIcon` on `lucide-react` (`strokeWidth = ICON_STROKE = 1.6`, deleting the 707-line hand-drawn `ui/icons.tsx`); migrated `BrandLogo` (added `mono` print mode), `ConditionBadge`, `StatusBadge` (+ `status-badge-rules` + tests), `Card`, `Drawer`, `Button`, and admin controlled form fields (`TextField`, `TextAreaField`, `SelectField`) onto pure DS semantic tokens; **deleted the entire legacy `apps/web/src/components/ui/` directory (25 files)**; swept all 103 remaining legacy CSS token usages across 51 files; pruned ~500 lines of dead legacy CSS aliases and Counter classes from `globals.css`; upgraded `components/ds/kit-rules.test.ts` to permanently ban `@/components/ui/` imports and retired CSS tokens.
- **Verified:** 100% `en.json` / `ar.json` parity (`5391/5391` keys), `typecheck` (`0` errors), `eslint --max-warnings 0` (`0` warnings), `npm test -w @mas/web` (`1024/1024` PASS), `next build` (`119/119` pages in 626ms).
- **Needs owner:** Sign-off to start Phase 3 (Single-place Storefront Customizer).

## 2026-12-18 — Delivery Plan Phases 3 & 4: Storefront Customizer, Banner Studio & Product Photo Pipeline

- Branch `codex/fix-store-delivery`. [Full report, verification & architecture](customizer-banners-phase-3-4.md).
- **Done (Phase 3 — Unified Storefront Customizer):** Added `StorefrontLayoutConfig`, `StorefrontLayoutState`, append-only `StorefrontLayoutRevision`, `StorefrontCustomizerService` (`M76_StorefrontCustomizerAndBanners`), isolated draft preview endpoint (`GET /api/v1/storefront/layout/preview`), conscious publish with revision history & one-click rollback, security audit logging, `StoreChanges` draft-safe invalidation, and `GET /api/v1/store/items/cards` batch card lookup; built Shopify-style `/admin/customizer` with 5 tabs (Homepage & repeatable custom product sections with auto/category/manual picker + desktop/mobile visibility/columns/layout, Header & nav order + announcement bar, Cards & Catalog layout, Footer, and Store Hub shortcuts), `DragSort` + keyboard ordering, and live `Mobile / Tablet / Desktop` × `AR / EN` preview iframe; wired live storefront (`SiteFrame`, `SiteHeader`, `HomeHero`, `page.tsx`, `products/page.tsx`, `StoreProductCard`).
- **Done (Phase 4 — Banner Studio & Product Photo Pipeline):** Extended `StoreBanner` with `mobile_image_storage_key`, desktop/mobile focal points (`focal_x/y`, `mobile_focal_x/y`), `display_mode` (`cover`/`contain`), `overlay_strength` (`none`/`auto`/`strong`), and `side`/`section` placements; built `BannerCropModal` (canvas crop, zoom, click-to-set focal point, recommended dimension guide + aspect/size warnings), upgraded `BannersScreen` with multi-viewport live preview before activation, desktop+mobile artwork upload/paste, placement filter & drag ordering, and responsive `PromoBanner` rendering; upgraded `StockItemPhoto` + `SkiaCatalogImageProcessor` with `SHA-256` content hashes, dimensions, `altText`, and `isRealConditionPhoto` (preserved on watermark reapply); upgraded `PhotoGallery` for high-speed mobile multi-upload (parallel queue, progress bar, one-tap retry, SHA-256 duplicate warning, low-res warning, per-photo alt/real-photo editor, zoom lightbox) and customer `ProductGallery` with real-condition badge.
- **Verified:** `dotnet build` (`0` warnings/errors), `49/49` backend & PostgreSQL 17 tests (incl. `M76`, `ApiContractTests`, `SecurityHardeningPostgreSqlTests`), `@mas/api-client` regenerated (`5/5` PASS), 100% `en.json`/`ar.json` parity (`5606/5606` keys), `typecheck` (`0` errors), `eslint --max-warnings 0` (`0` warnings), `npm test -w @mas/web` (`1033/1033` PASS), `next build` (`121/121` pages in 475ms).
- **Needs owner:** Sign-off to proceed to Phase 5 (Buyer Journey & PC Builder).

## 2026-12-18 — Delivery Plan Phase 5: Buyer Journey & PC Builder

- Branch `codex/fix-store-delivery`. [Full report and verification](buyer-journey-phase-5.md).
- **Done (PC Builder):** Upgraded `BuilderRules.ParseLeadingNumber` to parse unit-suffixed hardware specs (`650W`, `320 mm`, `165.5mm`) cleanly for power draw and physical clearance checks; added `compatibleOnly` default filter + hidden incompatible counter (`option-groups.ts`, `OptionPicker.tsx`); wired one-tap fix/swap actions directly inside `IssueList`, `PowerMeter` (`Choose PSU`), and unavailable `SlotRow` items (closing mobile summary drawer and opening target slot drawer seamlessly); added direct Printable/PNG Quote CTA on `SharedBuildSummary` (`/b/[token]`) and preserved parts/saved token on `QuoteSheet` unavailable recovery.
- **Done (Buyer Journey):** Eliminated duplicate `xl` price block inside `PurchaseBox` pricing tier fieldset; extended `cart-rules.reconcile()` to track `priceChanged` & `quantityAdjusted` and surface clear live update notices in `CartPage` and `CheckoutForm`; gated premature `Confirm Order` button & terms checkbox in `CheckoutSummary` to final Step 3 (eliminating competing CTAs on `360px` mobile) and added a compact previous-step recap bar with quick `Edit` links on Steps 2 & 3.
- **Verified:** `dotnet build` (`0` warnings/errors), `26/26` Builder & API contract tests PASS, 100% `en.json`/`ar.json` parity (`5617/5617` keys), `typecheck` (`0` errors), `eslint --max-warnings 0` (`0` warnings), `npm test -w @mas/web` (`1035/1035` PASS), `next build` (`121/121` pages in 502ms).
- **Needs owner:** Sign-off to proceed to Phase 6 (Admin & Cashier reorganization).

## 2026-12-18 — Delivery Plan Phase 6: Admin & Cashier Reorganization

- Branch `codex/fix-store-delivery`. [Full report and verification](admin-cashier-phase-6.md).
- **Done (Admin Shell & Navigation):** Consolidated sidebar navigation into 5 clear operational groups (`sales`, `stock`, `money`, `content`, `system`) by merging `requests` into `sales` and placing `returns` right beside `orders`; added inline locale switch + optional `showDensity` / `extraLinks` / `onBar` modes to `AdminUserMenu` and removed redundant theme/language/store buttons from `AdminShell`'s top bar.
- **Done (Order Detail Actions):** Added pure `primaryOrderAction()` rule (+ tests) so only one next action (`advance`, `complete`, or `recordPayment`) receives `primary` emphasis per order state & permissions; downgraded header `WhatsApp` button to secondary; created accessible `OrderMoreMenu` dropdown for secondary/risk actions (Open Tracking, Mark Unreachable, Add to Blacklist, Cancel Order), removed superseded wrapper files and hardcoded tab labels, and collapsed exceptional payment waivers inside a `<details>` disclosure.
- **Done (Cashier Header & POS Speed):** Replaced 6 cluttered Cashier header buttons with `AdminUserMenu` (`onBar`, `showDensity={false}`, Admin & Store links); added `Alt+4` shortcut for Manual Return and camera `BarcodeScanButton` on Cashier order lookup; added `F8` (`fillCash`) POS shortcut (+ `<Kbd>F8</Kbd>` touch button & shortcut legend) for zero-mouse checkout (`scan → F8 → Ctrl+Enter`); auto-cleared & refocused POS item search after successful camera/USB barcode adds for rapid sequential scanning.
- **Verified:** 100% `en.json`/`ar.json` parity (`5625/5625` keys), `typecheck` (`0` errors), `eslint --max-warnings 0` (`0` warnings), `npm test -w @mas/web` (`1036/1036` PASS), `next build` (`121/121` routes in 527ms).
- **Needs owner:** Sign-off to proceed to Phase 7 (Business rules, financial & inventory reconciliation).

## 2026-12-18 — Delivery Plan Phase 7: Business Rules, Financial & Inventory Reconciliation

- Branch `codex/fix-store-delivery`. [Full audit, fixes, migration & reconciliation tests](../business-reconciliation-phase-7.md).
- **Done:** Excluded `Reversed` partner earnings from `BusinessReportRules.Summarize` and `DashboardShopState.PartnerProfitsThisMonthAsync`; aligned `DashboardBreakdowns` (`CompletedOrderTimesAsync`, `ByComponentAsync`) and `DashboardService.DailySeriesAsync` to immutable `OrderBusinessTimeUtc` instead of mutable `UpdatedAtUtc`; added migration `M77_OrderReturnsPartialUniqueIndex` (`WHERE order_item_id IS NOT NULL AND unit_id IS NOT NULL AND status <> 'Rejected'`) so reopening a return after rejection no longer fails with PostgreSQL `23505`, and fixed `HasReturn` matching by `(OrderItemId, UnitId)` excluding `Rejected` in `OrderService` and `ReturnService`; synchronized `StaffPayrollService.PaySalaryAsync` with linked `RecurringExpense` (`FOR UPDATE` locking + advancing `LastPostedMonth` / blocking duplicate payout) to eliminate double salary charges; enforced strict `ExpectedCount == MatchedCount + MissingCount` invariant in `StocktakeService` when scanned units sell mid-session; added `FOR UPDATE` row locking in `PurchaseService.ApplyReturnDeductionAsync` for concurrent supplier return deductions; added `BusinessReconciliationPostgreSqlTests` (7 full end-to-end PostgreSQL 17 lifecycle, reconciliation & concurrency tests).
- **Verified:** `dotnet build` (`0` warnings/errors), `PostgreSqlReadinessTests` PASS (incl. `M77`), `179/179` PostgreSQL 17 integration & contract tests PASS across 13 suites (`BusinessReconciliation`, `BusinessReportRules`, `Dashboard`, `Sales`, `Money`, `Partner`, `ExpensesV2`, `PurchaseIntake`, `RetailCore`, `Coupon`, `Warranty`, `Invoice`, `ApiContract`).
- **Needs owner:** Sign-off to proceed to Phase 8 (Data safety, permissions & operational resilience).

## 2026-12-18 — Delivery Plan Phase 8: Data Safety, Permissions & Operational Resilience

- Branch `codex/fix-store-delivery`. [Full defensive audit, restore drill, and rollback/monitoring runbook](../security-operations-phase-8.md).
- **Done:** Fixed foreign-key deletion order in `RetailDataReset` (`partner_settlements` before `retail_expenses` so finance reset no longer fails with PostgreSQL `23503` when partner-paid expenses exist) and cleared dangling `staff_salaries.recurring_expense_id` references while preserving `audit_entries`, `security_audit_events`, and `storefront_layout_revisions`; added explicit `.RequireAuthorization()` to `/api/v1/admin/badges` and synced `packages/api-client/openapi.v1.json` + `schema.d.ts`; handled host-shutdown `ObjectDisposedException` cleanly in `BuildViewFlushJob`; added `Phase8SecurityOperationsTests` proving FK-safe DataReset + independent PostgreSQL 17 `RestoreDrill` + role boundaries across anonymous/customer/Tester/Cashier/Owner; documented rollback & failure-monitoring runbook with clear separation from independent penetration testing.
- **Verified:** `dotnet build` (`0` warnings/errors), `83/83` existing security/auth/CSRF/StepUp/Audit/Backup/DataReset/Trash PostgreSQL 17 tests PASS, `27/27` Phase 8 + Backup + DataReset + Security + `ApiContractTests` PASS, `@mas/api-client` (`5/5` PASS), `@mas/web` `typecheck` (`0` errors) + auth security tests (`10/10` PASS).
- **Needs owner:** Sign-off to proceed to Phase 9 (Clean cloning & multi-store customization playbook under RiGX Development).

## 2026-12-18 — مراجعة قبول Neon

على فرع codex/fix-store-delivery راجع [سجل الاختبارات](../delivery-checkpoint.md) و[ملاحظات Neon](../neon-review.md). أُعيدت معاينة المسودة بثلاثة مقاسات ولغتين، وطُوبقت نسب البانرات بمصدر متجاوب. يبدّل مجمّع الجهاز بين الخريطة والقائمة، ويتتبع الميزانية محليًا ويوضح فرق سعر الوحدة والقدرة المرجعية. تشمل الإدارة تثبيت الصفحات وزيارات الموظف الأخيرة، وطي المجموعات، واختصار أسعار الكاشير ومفاتيح الطلبات. التحقق المحلي مستقل عن التشغيل الفعلي.

### 2026-12-18 | PC Builder mobile guidance
The toolbar prioritizes unavailable parts, conflicts and power headroom. The picker highlights one eligible offer among loaded results with a projected total and local budget balance. Specification filters collapse on phones. See ../delivery-checkpoint.md for test coverage, limitations and remaining interactive checks.


## مراجعة التسليم A01–A14 — 18 ديسمبر 2026

الفرع المحلي codex/fix-store-delivery. التفاصيل والأدلة وموانع القبول في [سجل الاستئناف](../delivery-checkpoint.md) و[متابعة Neon](../neon-review.md). هذه دفعة واجهة محلية، والقبول النهائي مرتبط باختبارات الخادم والتشغيل.

- A01–A05 تحقّق الأدوار، أساس أزرار موحد، توافق طاقة التجميعة، مخطط هاتف بأيقونات، كاشير ثلاث خطوات تحت 1024، وإعادة تنظيم قوائم الإدارة مع إخفاء الخلايا الخالية.
- A06–A08 معاينة وقص قبل الحفظ، صفوف إعلانات متجاورة وشريط أخير كامل، فصل بحث المنتجات عن جلب التجميعات، معالجة صور مفقودة، وتصفّح معرض الصور في الاتجاهين.
- A09–A11 توضيح الإزالة عند نفاد آخر قطعة، منع تكرار إرسال النموذج قيد المعالجة والتنبيه عند تعذّر إرفاق الإيصال، ووضوح بيانات الدفع في فاتورة A4، وعودة البث بعد الاتصال.
- A12–A14 قياس 396 حالة عرض، ومراجعة عينات بصرية، وتوحيد ثوابت الاسم والشعار النصي والتصدير والملصقات. [دليل التخصيص](../store-setup.md). بقي اعتماد كل مسار حسب الدور والأجهزة الفعلية وتنسيق الإصدار مع Neon.

### 18 ديسمبر 2026 — ربط Phase 02 ومتابعة A05 وA08
- بحث مرقّم للعروض، تحديث الصورة والنسخة دون فقد المسودة، مكتبة وسائط المحرر وصلاحياتها، معاينة تغييرات أدوار الموظف، بلاغ موقع برقم متابعة وبحث المورد في المرتجع. [التفاصيل والاختبارات وحدود التحقق](../delivery-checkpoint.md#p02-ui).
- نجح بناء الويب وtypecheck وlint و1070 اختبار وحدة و12 تجربة Edge. ما زالت المطابقة المالية وقبول التشغيل مع Neon قيد المتابعة.

## 18 December 2026 — Supplier history and purchasing permissions

- Branch `codex/fix-store-delivery`. Supplier returns load on opening their tab. The current service caps results at 300. Show the limit, filter by recorded settlement, page locally and leave full-period balances to the server. Unknown methods have their own label. Shipping rates wait until creation or editing.
- Hide money and serials independently on restricted views. Skip the owed summary without cost access. A saved invoice with restricted fields opens as a summary so the user cannot replace masked values with blanks. A receipt that spends store funds needs disbursement permission. Subsequent payment updates the invoice while retaining links to received items.
- Checked with simulated responses in Edge, including a 360px Arabic layout and desktop inspection. See [verification and next steps](../delivery-checkpoint.md#resume-current). No live transactions.
- Needs backend and independent QA. Confirm field omission and server permissions, replace the 300-row cap with server pagination, then integrate receipts, balances and [unit commissions](../09-purchasing-commissions.md). The current payment endpoint still requires receipt permission. Agreement on DEC-12 through DEC-15 is recorded.

## Mobile builder, POS and orders — codex/fix-store-delivery

- Recover option pages without skipping results, explain budget shortfalls and keep stale search results inert. POS preserves newer input when a barcode lookup finishes. Split payments sum in piastres. Orders use mobile status and channel menus.
- Integrated part of the DEC-13 contract for masked values and posted bills. [Results and remaining integration](../delivery-checkpoint.md#resume-current) include the distinction between mocked UI checks and live ledger verification. No new owner decision required for this batch.

## 19 December 2026 — Builder guidance, cashier stock and Phase 03 purchasing

- The builder highlights the next action, warns about invalid budgets and avoids replacing a healthy selection with a costlier equivalent. Cashier results show the quantity in the basket and disable adding at the current stock limit.
- Supplier stats occupy less vertical space on phones. Buyers can review a proposed person link, receive selected quantities, close a remainder, post separately, choose a payment account, and inspect payment history. Edited lines must be saved before partial receipt to preserve server IDs.
- Supplier returns now request server pages and settlement totals. The credit dialog loads only when opened. Posted payments, credit applied and the balance due are separate. The credit flow includes a preview and an explicit confirmation. No partner UI was exposed.
- 17 Edge checks passed across the selected flows. These include mocked permission and pagination tests alongside actual local API and PostgreSQL transactions for cash, bank retry, partial receipts, supplier linking and credit settlement. 1,079 unit tests, lint and type checking passed. [Checkpoint and outstanding work](../delivery-checkpoint.md#resume-current).

## 19 December 2026 — Commissions, protected staff actions and cashier recovery

- Admin → Finance → Commissions supports employee and broker records, statement activity, agreement terms and payouts. Purchasing and reporting can read. Bill posting or expense management enables editing. Payouts require Finance.Disburse. Hidden cost terms stay masked and partial statement totals cannot initiate payment. Large results need server pagination.
- A saved draft or partly received purchase accepts explicit agreements on the outstanding line quantity. The editor checks the purchase version and the server preview before confirmation. Only purchase-cost percentages accrue at receipt. The other three terms explicitly explain their future activation. Statement references expand on demand. Mobile switches between list and detail.
- Staff invitations, edits and access toggling now pass the normal owner confirmation headers. An opt-in disposable-preview test creates a custom reader role and verifies the invitation and a separate session. The test respects the real resend interval and uses the in-memory preview inbox.
- The cashier rejects incomplete pricing, keeps the basket for retry and can continue a failed handover from Preparing. A guest invoice check covered screen and print media. Physical printing and cross-browser signoff are still open. See the [checkpoint](../delivery-checkpoint.md#resume-current) and the [Neon follow-up](../neon-review.md).

## 2026-12-19 · Phase 03 integration and A10–14 local review

On codex/fix-store-delivery the UI uses persistent purchase line IDs, versioned agreements, server pages and complete payable balances. A10 adds thermal print layouts, per-unit serial positions and a handover check in POS and orders. A missing serial reason is stored in the internal status event for staff with visible serials. The server still needs explicit missing vs redacted state, pre-sale serial capture for cash sales, structured per-unit persistence and historical snapshots. Owner confirmed a reason per unnumbered unit. 1092 unit tests, typecheck, lint, 125-page build, five production-mode browser flows and 324 viewport checks passed locally. See [acceptance limits and next tasks](../delivery-checkpoint.md#resume-current).

## 2026-12-19 · Phase 04 handover and invoice serials

On codex/fix-store-delivery, POS, pickup and order actions share per-unit serial review. Invoice lines distinguish hidden and missing values. Stocktake respects serial visibility, scanner feedback is localized and assembly cards explain blocked stock-mode changes. The new settings and preview fields are conditional pending Neon Extra. See [verification and next steps](../delivery-checkpoint.md#resume-current).

## 2026-12-19 · A11 · Recovery after a missed stock revision

The tab now rechecks data if its initial SSE stream ends before the baseline. Valid heartbeats reset a 45-second silence timer without reloading. A silent stream is replaced and hidden tabs stop listening. The offline checkout, first connection failure and ordinary last-unit sale ran against isolated M81. The time and visibility test uses simulated events. See [measurements and remaining checks](../delivery-checkpoint.md#resume-current).

## 2026-12-19 · Phase 04 integration, protected settings and category navigation

On codex/fix-store-delivery, Sales settings offer warning or mandatory documentation for missing serials. The server policy applies at delivery. The POS, cashier and order screens keep draft reasons on SERIAL_REASON_REQUIRED and identify affected units. Sales, payment, controls and backup saves now forward step-up headers on confirmation. Category tree links fetch their results on demand. See [browser checks, local setup and limitations](../delivery-checkpoint.md#resume-current).

A11 · [100k local catalog measurements](../delivery-checkpoint.md#a11-scale). The sitemap now splits large catalogs and preserves /sitemap.xml. All 200,000 localized product URLs were checked on standalone. The listing and in-stock query still exceed the latency target.

## 2026-12-19 · Phase 05 storefront and operations

Checkout now re-evaluates coupons for changed guest details and cart lines. Builder pricing, order totals, print views and batch serial entry were checked against an isolated M82 API. 1113 unit tests and 9 selected browser tests passed. [Evidence and outstanding owner addendum](../delivery-checkpoint.md#resume-phase05-web).

**Phase 05 addendum** · POS automatic and manual price separation, expected amounts, coupon stacking control, board eligibility notices and guest review. 1116 tests passed. [Two mocked mobile flows and remaining integration checks](../delivery-checkpoint.md#resume-phase05-m83).

### 2026-12-19 · Phase 05 addendum integrated locally

Added bounded loss review with owner verification, scope checks, explicit publishing and partner warnings. Keep the approved draft open. Stock labels inherit per language independently of selling options. Verified product, builder, cart, checkout and cashier behavior. All 1119 web tests, lint, typecheck, production build and 17 selected browser tests passed. [Evidence, limits and follow-up](../delivery-checkpoint.md#p05-m83-web-qa).

### 2026-12-19 · Phase 05 builder and cart follow-up

On `codex/fix-store-delivery`, the builder waits for current prices before offering a share link. A printable quote now requires matching checked parts, quantities and amounts. The cart drawer, cart page and checkout show the quantity adjustment alongside a motherboard price change. Phone controls have larger tap targets. Adding from the mobile summary closes it when the cart opens.

Run `e2e/phase05-builder-cart.spec.ts` with a guest browser and isolated store settings, RAM enabled in the builder and pickup or shipping rates available. It uses the project RAM category image and intercepts price, media, guest identity and revision events. The [checkpoint](../delivery-checkpoint.md#p05-repair-ui) separates these simulations from the outstanding server checks. No policy decision is needed for these UI changes.

The builder and cart checks passed for six scenarios at 360, 375, 768 and 1440 pixels in both languages and themes. After that run, the admin offer editor was updated for the first repair handoff. It reloads the draft and refreshes the cost preview when approval or publication encounters a changed scope. The owner must review the updated impact and confirm again. Both simulated conflict cases in `e2e/phase05-offer-recheck.spec.ts` passed on the local production build. Real API verification remains open.

## 2026-12-19 · Phase 05 repair-01 integration · codex/fix-store-delivery

Online confirmation conflicts now reload order details, preserve the current status note while the operator checks affected items and wait for a deliberate retry. A dedicated status-note label distinguishes it from payment notes. The offer editor explains that the store absorbs the full promotional loss in the current system. There is no field for a special partner agreement.

The opt-in `apps/web/e2e/phase05-repair-integration.spec.ts` covered five cases against an isolated local API and PostgreSQL. These included a custom staff role, mobile checkout through the tracking link, and a real change in eligible stock. English desktop confirmation was also checked on the dark theme at 1440px. See [the evidence and prerequisites](../delivery-checkpoint.md#p05-real-integration). The independent backend review subsequently found two fixed-sale commission blockers. No new owner decision was taken. Physical device testing remains open.

## 2026-12-19 · Sharing and language checks · codex/fix-store-delivery

Preserved the public PNG URL and moved the renderer behind an explicit static route. The language setting now governs sitemap and HTML alternates without refreshing the product list. The crawler directives include both languages. [Local evidence](../delivery-checkpoint.md#p05-share-qa) includes the first stale sitemap result, the fix, both language modes and the standalone repeat. A public domain check remains open. No backend changes.
