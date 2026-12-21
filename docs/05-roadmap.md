# Mohamed Ali Computer Store — Roadmap

2026-12-21 · [A12 local verification](ui/a12-session.md) passed all 1,741 backend tests in one Release run and 1,196 web tests. The deployed build predates the latest local fixes. Physical device checks and owner input on privacy are pending before handover.

2026-12-20 · [Public price comparison](delivery-checkpoint.md#price-engine) deployed as an isolated web patch. Anonymous live HTML tests passed for grid/list and detail in both languages. [Selector guide](price-engine.txt) ready for the external developer. Partner import remains unconfirmed.

2026-12-19 · [Independent review 03](backend-review/phases/phase-05/independent-reverification-03.md) verified Phase 05 backend and contract. The owner approved [Phase 06](neon-phase06.md). [Independent verification](neon-phase06-verify.md) follows its implementation. The [commissions visual pilot](delivery-checkpoint.md#commission-visual-01) is ready for local review.

2026-12-19 · [High's second report](backend-review/phases/phase-05/independent-reverification-02.md) closed both original blockers and identified an overlapping cash refund and commission payout. Codex took over [repair-03](backend-review/phases/phase-05/repair-03.md). [Independent verification](neon-phase05-verify-03.md) remains required before Phase 05 sign-off. [Remaining work by owner](remaining-codex-neon.md).

2026-12-19 · [Phase 05 local integration](delivery-checkpoint.md#p05-real-integration) covers the repaired API, offer review, custom staff access, order confirmation, builder totals and guest checkout. The [independent report](backend-review/phases/phase-05/independent-reverification.md) found two fixed-sale commission blockers. [Repair 02](neon-phase05-repair-02.md) and a new independent check are required before sign-off. See the [separate sharing and indexing checks](delivery-checkpoint.md#p05-share-qa). Phase 06 has not started.

2026-12-19 · [Local delivery checkpoint](delivery-checkpoint.md#resume-current) now covers Phase 04 serial policy, confirmation codes and real handover tests, the Phase 03 UI contract, A10 printing, A11 standalone checkout and stock recovery after a lost connection, category prefetch measurements, early A12 measurements, the [A13 copy checklist](11-store-copy-checklist.md) and open A14 acceptance checks.

The storefront, account, cashier and admin modules are implemented. The local delivery review on `codex/fix-store-delivery` has a separate verification record in [the delivery log](ui/delivery-review.md). Production acceptance and publication of this branch remain open.

See the [ten-stage delivery plan](07-delivery-plan.md) and [local performance checkpoint](performance-phase-1.md) before continuing.

## Phase 1 — New identity, UI rebuild & ERP completion
1. [x] **Base**: own repository (`Abdalmlek56M/mohamed-ali-store`), all names, domain, codes (`MA-` items), packages, deploy names and ports set for this store; logo files in `brand/`; UI design system (`docs/ui/design-system.md`).
2. [x] **UI phases 0–8 & redesign passes 1–18**: full storefront, account, dedicated `/cashier` workspace, admin ERP, A4 print invoice & price quote, Playwright E2E suite, and dead-code cleanup.
3. [x] **Master Upgrade Plan (Batch 1 + Batches 2.1–2.10)**:
   - Storefront upgrades (New link, drag-to-scroll rails, dark gallery lightbox, FAQ animations, Google Maps links, customizable homepage section order & visibility).
   - Cashier & Roles upgrades (pickup order preview modal, auto-refresh, segmented Lookup tabs, staff badges per role, language switcher, manual returns).
   - Suppliers directory & financial profile (`/admin/suppliers`), comprehensive returns (sales + manual + supplier returns with classifications), physical barcode stocktake (`/admin/stocktake`), executive PDF/Excel/XML export rebuild, admin banners (`/admin/banners`), upgraded offers & publish scheduling, maintenance mode & `Tester` role, pro audit log diffs, custom pricing tier labels, flexible ready builds (`Reserved` / `DisplayOnly`), backup deletion (Owner + step-up), 5-section granular data reset (with permanent audit-log protection), staff payroll (`/admin/payroll`), and grouped Quick Actions.
4. [x] **End-to-end human QA & bugfix sprint**: live visual and transactional verification across Storefront, Cashier POS, Admin ERP, Warranty, Returns, and Audit Log (details in `docs/ui/progress.md`).
5. [x] **Email Suite v2, Storefront Offers & Customer Self-Service, and Full AppSec Hardening**:
   - **Email Suite v2**: Bilingual AR/EN HTML + plain-text layouts, dark mode (`prefers-color-scheme: dark`), 4-step order progress stepper, pickup location + Google Maps box, invoice warranty box, Cairo local time + Manage Active Devices button on new-device alerts, `BankTransfer` instructions, dynamic store branding footer, and full lifecycle templates (`ReadyForPickup`, `Cancelled`, `ReturnUpdate`, `AdminOrderAlert`, plus reservation auto-expiry emails).
   - **Storefront Offers & Self-Service**: Server-authoritative active Offer discounts across Product Cards, PDP, Ready Builds, Cart refresh, and Online Checkout; dedicated `/offers` page + header navigation link; customer-initiated cancellation for `New` orders (`POST /api/v1/orders/mine/{id}/cancel`) with Account dialog UI; recursive category `availableCount` badges on `CategoryShelf`.
   - **White-Box Security Audit & Hardening**: Audited all 10 AppSec pillars (`docs/security-audit-report.md`), patched `SEC-01`–`SEC-09` (PostgreSQL `FOR UPDATE` row locks on payments/returns/ratings/email-change, single certificate-protected DataProtection config, whitespace-safe CSV formula neutralization, CSPRNG order references, builder/review/cancel rate limits, Kestrel/Next.js/Docker/Nginx hardening), and added permanent security + concurrency stress tests (`SecurityHardeningTests.cs`).
6. [x] **Overnight Master Release (Backend Hardening, Admin/Cashier UX Overhaul & Interactive PC Builder)**:
   - **Backend Hardening & Display Cap (`M74`, `M57`)**: Added `MaxDisplayedCount` online stock cap (`Min(Available, MaxDisplayedCount)` on Storefront/Builder/Checkout vs full stock in Admin/POS), `DeleteBehavior.Restrict` on financial FKs, `StocktakeSession.MissingSnapshot`, `OfferPriceFloor`, paid-order cancel/auto-release refund guard, `FOR UPDATE` locks on supplier returns/stocktakes/partner balances/warranties, `RowVersion` on warranty extend, and tracked EF mutations (`AUD-026`).
   - **Admin & Cashier Modern UI/UX Overhaul (`ADMIN-UI-01`, `BIZ-04`, `OPS-02`)**: Modernized Admin & Cashier screens, unified payment channel labels ("الحسابات المالية": نقدي (كاش)، InstaPay، محفظة إلكترونية، حساب بنكي), added `PARTNERS_ENABLED = false` UI pause toggle, and integrated the Phone-to-PC ephemeral 256-bit CSPRNG `ScannerBridgeService`.
   - **Interactive Visual PC Builder & Storefront Polish (`BuildVisualMap`, `UI-06`, `UI-04`)**: Built the interactive PC Builder architecture diagram, removed `BLD-` public title fallbacks, and cleaned up unused assets.

## Phase 2 — Production Launch (Owner Operations)
- [x] **Staging / Live VPS stack**: Docker Compose stack (`mas`) on shared VPS behind host nginx + Cloudflare TLS (`https://mohamedalistore.rigxhardware.com`), automated `migrate` gate, healthy `api` / `web` / `postgres`.
- [ ] **Final domain & accounts**: switch/add final apex domain (`mohamedalistore.com`) when ready, configure Google Sign-In (`GOOGLE_CLIENT_ID`), sending email (domain), Sentry, Search Console, GA4, Meta pixel.
- [ ] **Shop data**: real product/build photos, homepage banners, store settings, 6 owner-written policies (shipping, returns, exchange, warranty, terms, privacy), and real stock import.
- [ ] **Off-site backups**: configure encrypted Google Drive sync (`deploy/offsite-backup.sh`) and run monthly restore drills.
- [ ] **Soft launch** with real customers, then public launch.

## Purchasing and supplier accounts — 18 December 2026

[DEC-12 through DEC-15 and unit commissions](09-purchasing-commissions.md) are approved. Codex integrated paged supplier returns, partial receipt, bill posting, settlement by selected account, explicit supplier-to-person linking and manual credit on received invoices. [Neon's Phase 03 work](neon-review.md#neon-p03-owner) is marked FIXED pending independent verification. The commission interface now supports beneficiaries, per-line terms, server previews, statement filters, payout and post-return review. Edge QA covered two simultaneous confirmations, replay after a lost response, the purchasing-reader role and a guest invoice. Independent Phase 03 verification and server-side work on statement limits and preserving active agreements across draft revisions are still open. Sales and profit accrual and reporting belong to the later milestones. See the [current checkpoint](delivery-checkpoint.md#resume-current).

## Future Enhancements (Optional)
- Online card payments through a payment gateway (Paymob or Fawry, designed in `docs/06-operations.md`).
- Customer tiers, reviews, and marketing campaigns (switches exist in settings; activate when owner decides).

**2026-12-19** · [Phase 05 web checkpoint](delivery-checkpoint.md#resume-phase05-web). Local M82 integration tested. Recheck automatic POS pricing first when the owner addendum lands.

**2026-12-19** · [Partial M83 client integration](delivery-checkpoint.md#resume-phase05-m83) supersedes the M82 handoff. Integrated retest pending.

**2026-12-19** · [Phase 05 M83 integration complete locally](delivery-checkpoint.md#resume-phase05-web-final). Independent backend review and deployment checks remain open. Phase 06 has not started.
