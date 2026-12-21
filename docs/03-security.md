# Mohamed Ali — Security

## Already in place (verified in code/tests)
- Cookie auth: HttpOnly, `__Host-` prefix, `Secure` outside Development, `SameSite=Lax`, server-side ticket store (`DatabaseTicketStore`), revocable sessions. With "remember this device" (default on): customers have a 6-hour idle timeout (up to 60 days absolute), while staff/admin/cashier have no short idle timeout (up to 14 days). Without "remember this device": 12 hours max. Sensitive actions still require a fresh email step-up code.
- CSRF middleware on all unsafe methods (`X-CSRF-TOKEN`).
- Exporting orders, returns, audit entries and customers requires email step-up in addition to the list permission. The orders toolbar uses the same confirmation flow as the System page, including for PDF preview. The OpenAPI descriptions record the affected operations.
- Permission checks per admin route (`RequirePermission`), covered by tests.
- Rate limits: email code request, email code verify (also Google sign-in), email change + confirm, customer requests (`customer-request`, 5 / 10 min per IP), search suggestions, PC builder compute (`builder-compute`, 120 / min per IP), review writes (`review-write`, 15 / 10 min per IP), customer order cancel, warranty lookup, and order tracking.
- Email sign-in code: 6 digits, 5 min, 5 attempts, single use, stored protected (encrypted), resend timer, attempts left returned. Code sign-in creates a customer on first use. No passwords, no SMS.
- Google sign-in (ID-token flow): server validates signature, issuer, audience (`Identity:Google:ClientId`) and lifetime; no client secret stored. First use links to the account with the same Google-verified email or creates a customer; one Google link per account. Without `ClientId` the Google endpoints return 404.
- New-device alert email: sent when the account has earlier sessions but none from the same user agent. First sign-in never alerts. On/off per account (default on).
- Step-up (fresh email code in header `X-Step-Up-Code`, `RequireStepUp` filter) on: create role, change role permissions, change user roles, restrictions, admin Google unlink, linking Google, email change, reset data, purge, customer data export, backup download, backup deletion, audit value restore.
- Data-protection key ring must be certificate-protected outside Development.
- Forwarded headers trusted only from configured proxies.
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).
- Double-sale, double-payment, double-refund, and coupon-race prevention: PostgreSQL `FOR UPDATE` / `FOR UPDATE SKIP LOCKED` row locks across order confirmation, order payments/waivers, customer cancellation, returns inspection/rejection, supplier returns (`AUD-010`), stocktakes (`AUD-013`), partner balances (`AUD-017`), warranty registration/cancellation (`AUD-018`), ratings, email-change confirmation, and coupon redemption (verified by `SecurityHardeningTests.cs` concurrency stress tests).
- Warranty extension concurrency: `RowVersion` optimistic concurrency token enforced on warranty extend (`409` on stale update).
- Financial & audit integrity (`AUD-003`, `AUD-012`, `AUD-026`, `AUD-027`): zero `ExecuteUpdate`/`ExecuteDelete` bypasses on audited business entities (`AUD-026`, all mutations go through tracked EF saves and `AuditSaveChangesInterceptor`), `DeleteBehavior.Restrict` on financial tables (`AUD-027`, `M74` + `M57`), `OfferPriceFloor` guard preventing offer prices below acquisition cost (`AUD-003`), and paid-order cancel/auto-release refund guard (`AUD-012`).
- Phone-to-PC ephemeral barcode bridge (`ScannerBridgeService`): 256-bit CSPRNG pairing token, push-only anonymous mobile endpoint, owner-bound staff long-poll, 15-min sliding TTL (30-min cap), zero store data exposure, `noindex`, and excluded from GA4/Meta Pixel analytics.
- Server & container hardening: Kestrel `AddServerHeader = false`, 15 MB global `MaxRequestBodySize`, Next.js `poweredByHeader: false`, Docker `no-new-privileges:true`, `cap_drop: [ALL]`, memory & PID limits, and Nginx `server_tokens off` + HSTS `includeSubDomains` + dotfile blocking. Full audit report in `docs/security-audit-report.md`.
- Public DTOs exclude cost/supplier/serial/partner/private data, except the invoice link (below).
- Public warranty lookup accepts item codes and serials only. The rate limit is 20 requests per 10 minutes per IP (`warranty-lookup`). Results omit phone digits, customer names, serials and prices. Invoice QR codes and email links open the search page without a customer identifier.
- Shared builds: `GET /api/v1/builder/saved/{token}` is open to anyone with the link, except a **private** build, which is a 404 to everyone but its signed-in owner (the web page forwards the visitor's cookie for that). Only a signed-in creator can save a build as private or public; a public build is listed (`GET /api/v1/builder/community`) only after an admin approves it (`/api/v1/admin/customer-builds`, `Catalog.ManageProducts`, every decision audited with who made it); a change to a public build's name, usage or parts sends it back to the queue. Hearts and likes `PUT|DELETE /api/v1/builder/saved/{token}/reactions/{Heart|Like}`: signed-in only, idempotent, rate-limited `builder-reaction` 60 / 10 min per IP, only on a build the account can open.
- Invoice link `GET /api/v1/invoices/{token}`: anonymous, 32-byte unguessable token (the only access control), rate-limited (order-tracking policy), `no-store`. Returns the full customer document by design (name, phone, address, lines, serials, prices).
- Quote `POST /api/v1/store/quote`: anonymous, rate-limited, no customer data, no invoice number.
- Shipping rates `GET /api/v1/storefront/shipping-rates`: anonymous, public shipping settings only (pickup address, governorate fees and delivery times), no customer data.
- Requests `POST /api/v1/requests`: anonymous (links the user when signed in), rate-limited `customer-request` 5 / 10 min per IP, honeypot field, duplicate within 10 min returns the same code. Returns 202 with the public `REQ` code only, no request data. Admin routes need `Requests.View` / `Requests.Manage`.
- Request photo upload `POST /api/v1/requests/photos`: anonymous, authorized only by the upload token (32 random bytes, only the SHA-256 hash stored, 30 min, max 5 photos); rate-limited `request-photo` 20 / 10 min per IP; bad or expired token returns 404. Files are re-encoded to WebP (EXIF/GPS stripped), stored under `private/`, never watermarked. Admin read `GET /api/v1/admin/requests/{id}/photos/{index}` needs `Requests.View`, `no-store`.
- Private media not served publicly: `GET /api/v1/catalog/media/...` returns 404 for `private/` keys; orphan cleanup skips `private/` and `settings/`. Expense receipts `GET /api/v1/admin/retail/expenses/{id}/receipt` need `Finance.ViewReports`, `no-store`.
- Dependency audit (12 Nov 2026): 0 known vulnerable NuGet packages.
- Trash purge: owner-only + step-up (`System.Purge`); restore needs `System.Trash`.
- Exports: audited (`System.Exported`), permission per dataset, cost and contact columns only with their permission, customers export needs step-up, CSV formula neutralization, 50,000-row cap.
- Backup download & deletion: owner-only (`System.BackupDownload`) + step-up, `no-store`. Backup, verify, download and deletion (`DELETE /api/v1/admin/system/backups/{id}`) are permanently audited (`System.BackupDeleted` in `security_audit_events`).
- Data reset: owner-only (`System.ResetData`) + step-up; a successful BeforeReset backup first, else nothing is deleted. Supports 5 granular sections (`orders`, `stock`, `finance`, `content`, `customers`) with dependency validation (`stock` and `customers` require `orders`). Audit logs (`audit_entries`, `audit_days`, `security_audit_events`) are permanently excluded and never resettable. Audited, also on failure.
- Maintenance mode & `Tester` role: `Storefront.PreviewMaintenance` allows staff and the built-in read-only `Tester` role to preview the storefront and scheduled items/builds while maintenance mode is active, without write permissions.
- Owner-only permissions (`System.Purge`, `System.BackupDownload`, `System.ResetData`) cannot be granted to custom roles.
- Business audit log is append-only: a database trigger rejects UPDATE, DELETE and TRUNCATE on `audit_entries` (M47), and the app role lost those grants. Viewing needs `System.ViewAuditLogs`.
- Audit log masks secrets as `"***"`: seller national ID, order tracking token, invoice access token, request photo token hash, and every byte[] field.
- Restore of previous values: owner-only (`Audit.Restore`) + step-up; allowlisted fields only; 409 if the record changed since.

## Rules every change must keep
1. **Never trust the client**: prices, totals, discounts, stock, permissions and tier perks are computed on the server.
2. **Least privilege**: every admin endpoint declares a permission; cost/profit fields only for roles with `Inventory.ViewCosts`/`Finance.ViewReports`.
3. **No secrets in the repo**: `.env*` ignored; production secrets only from the host's secret store.
4. **Every write is audited** (actor, time, before/after); the audit log is append-only.
5. **No hard deletes** of business data — soft delete to trash; purge is owner-only and audited.
6. **Validate every input** (length, range, enum, file type/size); uploads re-encoded server-side (also strips EXIF/GPS).
7. **Customer lookups** use the public warranty response without contact details. OTP and login replies are generic.
8. **Rate-limit anything public that sends email/WhatsApp or searches by phone** (notify-me, warranty lookup, tracking).
9. Destructive admin actions and the step-up list above require a fresh email code (`X-Step-Up-Code`).

## Gaps to close (tracked in roadmap)
| Gap | Severity | Phase |
|---|---|---|
| ~~Password login still exists~~ | Closed: removed in 2.1 | 2 |
| ~~Google sign-in missing~~ | Closed in 2.1 | 2 |
| ~~Owner/admin step-up for destructive actions~~ | Closed in 2.1 | 2 |
| ~~Full audit log (before/after for all entities)~~ | Closed in 2.11 (business audit log) + `AUD-026` (replaced `ExecuteUpdate`/`ExecuteDelete` on audited business entities with tracked saves) | 2 |
| ~~Content-Security-Policy~~ | Closed in 4.8: static allowlist CSP on the web (no nonce, decision 45) and `default-src 'none'` on the API | 4 |
| ~~Off-host encrypted backups + restore drill~~ | Closed in 4.8: daily rclone **crypt** copy to Google Drive (`deploy/offsite-backup.sh`, 30 days); restore drill from 2.10 | 2/5 |
| ~~Migration runner outside dev-only "preview" mode~~ | Closed: `--migrate` (1.2) runs as the one-shot `migrate` service before the API in production (4.8) | 0/1 |
| ~~White-box AppSec audit + concurrency stress suite + container hardening~~ | Closed (14 Dec 2026): all 9 findings (`SEC-01`–`SEC-09`) remediated and covered by `SecurityHardeningTests.cs` (`docs/security-audit-report.md`) | 5 |
| External third-party penetration test before public launch (optional) | Normal | 5 |
| ~~Rate limits for notify-me submissions~~ | Closed in 2.12: notify-me goes through the rate-limited requests endpoint | 2 |
| ~~Rate limits for public & compute endpoints (warranty lookup, tracking, builder compute, reviews, order cancel)~~ | Closed (14 Dec 2026) | 2/5 |

| ~~OWASP 2026 Deep Audit Round 2 (Cashier standalone return bypass, Admin invoice `AccessToken` PII/serial bypass, duplicate checkout line `MaxDisplayedCount`/stock bypass, fail-closed `OrderMapping.ToView` BOPLA, online checkout `PublishAtUtc`/`UnpublishAtUtc` enforcement, `"order-receipts"` storage area + approved receipt overwrite lock, secondary BOPLA across Units/Returns/SupplierReturns/Warranties/Stocktakes/Exports + `LikePattern` escaping, `AccountRestrictionService` delegation checks, avatar upload rate-limit, self Google unlink Step-Up + pre-link active/restriction check)~~ | Closed (18 Dec 2026) | Deep Audit |
| ~~Permission-by-Permission 49×386 RBAC Audit Round 3 (`H1`–`H8`, `M1`–`M10`, `L3`: `CustomerProfileComposer` view-as tracking/invoice token redaction; `OrderMapping` `TrackingToken` redaction without `Sales.ViewCustomerContact`; Step-Up enforced on payment/deposit waivers, payroll payout, vault delete/transfer, partner capital/month-close/payout, payment/store-control/sales/backup settings, user profile `PATCH`, and orders/returns/audit exports; `BackupSettings` gated by `System.ManageBackups`; `System.ViewAuditLogs` Owner-only; Payroll active non-Customer staff guard; Expense partner settlement gated by `Finance.PostPartnerSettlements`; Purchase/Assembly partner financing gated by `Finance.ManagePartnerAgreements` and unpurchased assembly part gated by `Inventory.StockAdjust`; Stocktake exact matching + `ScannedCode` redaction without `Inventory.ViewSerials`; Purchase receipt idempotency rollback `CreatedNow` guard + cost/serial redaction; `GoogleSignInService.UnlinkAsync` delegation check under auth lock; `Offers` cost-floor leakage removed; `PosService.SearchCustomersAsync` contact redaction; `ReturnService` & `SupplierReturnService` mutation response BOPLA + serial filter guard; `DashboardComposer` vault/cost/request gating; `StaffProfileComposer` sales gating; `StockItemAdminService.SetUnitSerialAsync` sold/returned/scrapped lock; `MoneyLedger.PostOutAsync` fresh `IsActive` reload inside `FOR UPDATE`, `MoneyAccountService` last-active-account guard, and `Purchase.ApplyReturnDeduction` strict overflow `409`)~~ | Closed (18 Dec 2026) | Deep Audit |
