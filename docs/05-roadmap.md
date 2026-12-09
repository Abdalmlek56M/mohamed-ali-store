# Mohamed Ali Computer Store — Roadmap

The backend (catalog, inventory, purchases, builds, PC builder, orders, POS, warranty, invoices, coupons, offers, partners, expenses, audit log, backups) and a working web app exist and are tested.

## Phase 1 — New identity and UI
1. [x] **Base**: own repository, all names, domain, codes (`MA-` items), packages, deploy names and ports set for this store; logo files in `brand/`; UI rules for the UI agent (`GEMINI.md`, `docs/ui/brief.md`).
2. [x] **UI phases 0–6** from `docs/ui/brief.md`, then the redesign passes 1–7 (cashier, admin, after-sales, storefront hero, purchases summary). Progress and what each pass changed: `docs/ui/progress.md`. Still open: review of the remaining storefront pages at 360 / 1440 px, a customers summary (needs a cross-module aggregate in the API).

## Phase 2 — Launch
- [ ] Server: compose stack beside the existing one on the shared VPS (own names and ports), host nginx block, TLS, domain `mohamedalistore.com`.
- [ ] Accounts: Google sign-in client, sending email (domain), Search Console, analytics, Meta pixel — all new, nothing shared with any other site.
- [ ] Data: categories, brands, settings (store name, address, WhatsApp number, social links, payment methods), policies written by the owner (warranty included), stock import.
- [ ] Off-site backups, uptime check, error tracking.
- [ ] Soft launch with real customers, then public launch.

## Later
- Returns screen in the admin (API exists: `GET /admin/retail/returns`).
- Customer tiers, reviews, campaigns (decisions needed from the owner when the step arrives).
- Payments online: bank transfer as a checkout method (like InstaPay / wallet: settings switch + account details shown at checkout), then cards through a payment gateway (Paymob or another, the owner picks). The shop already takes every method in person (POS).
