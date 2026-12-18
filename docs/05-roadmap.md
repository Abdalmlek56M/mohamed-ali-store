# Mohamed Ali Computer Store — Roadmap

The backend (catalog, inventory, purchases, suppliers, flexible ready builds, PC builder, orders, POS, warranties, comprehensive sales/manual/supplier returns, physical barcode stocktake, invoices, coupons, scheduled offers & banners, partners, expenses, staff payroll, audit log, backups, granular reset, maintenance mode & Tester role) and the full Next.js 16 web app (Storefront, Account, Cashier POS, Admin ERP) are complete, verified, and deployed live.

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

## Future Enhancements (Optional)
- Online card payments through a payment gateway (Paymob or Fawry, designed in `docs/06-operations.md`).
- Customer tiers, reviews, and marketing campaigns (switches exist in settings; activate when owner decides).
