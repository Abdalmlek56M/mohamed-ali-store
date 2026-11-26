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
