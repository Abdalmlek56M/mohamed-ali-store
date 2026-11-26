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
