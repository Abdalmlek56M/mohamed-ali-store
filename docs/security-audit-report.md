# Mohamed Ali Computer Store — Comprehensive White-Box Security Audit Report

**Audit Date:** 14 December 2026  
**Scope:** Full-stack white-box AppSec review of the `.NET 10` modular monolith API (`src/`), `Next.js 16` web storefront & ERP (`apps/web/`), PostgreSQL 17 transactional locking & schema constraints, Docker production deployment (`deploy/compose.prod.yaml`), Nginx reverse proxy (`deploy/nginx/mohamedalistore.com.conf`), and live VPS configuration.

---

## Executive Summary

A full 10-pillar AppSec code and infrastructure audit was performed across authentication, authorization/RBAC/IDOR, business logic & pricing, database concurrency & race conditions, injection/XXE/XSS/CSV formula safety, file upload handling, CSRF & session management, rate limiting & DoS defenses, cryptographic/DataProtection posture, and Docker/Nginx/VPS hardening.

- **9 findings identified** (2 High, 4 Medium, 3 Low) — **all 9 remediated in code and infrastructure**.
- **0 Critical remote-code-execution, SQL injection, or authentication bypass vulnerabilities found.**
- **Automated regression suite added** in `tests/HardwareStore.Api.Tests/SecurityHardeningTests.cs` covering CSV formula injection, SVG/HTML upload polyglots, XXE/Zip-Bomb guards, HTTP security headers & CSRF enforcement, customer IDOR & cancellation rules, server-authoritative Offer pricing, and 4 high-contention PostgreSQL concurrency stress tests (`Task.WhenAll`).

---

## Verified Existing Controls (Confirmed Directly in Source)

| Pillar | Control Verified in Code |
|---|---|
| **Auth & Sessions** | Email 6-digit OTP (5 min TTL, 5 max attempts, single-use, encrypted at rest, atomic attempt counter) + Google ID-token verification via HTTPS JWKS (`ValidIssuers`, `ValidAudience`, `email_verified`). No passwords or SMS. `__Host-HardwareStore.Session` cookie (`HttpOnly`, `SecurePolicy.Always`, `SameSite=Lax`, DB-backed revocable `DatabaseTicketStore`). |
| **Step-Up MFA** | `RequireStepUp()` filter (`X-Step-Up-Code`) enforced on role/permission mutations, user role changes, restrictions, Google link/unlink, email change, backup download & deletion, granular data reset, trash purge, customer export, and audit value restore. |
| **CSRF Defense** | `CsrfProtectionMiddleware` enforces `X-CSRF-TOKEN` validation against `__Host-HardwareStore.CSRF` on all non-`GET`/`HEAD`/`OPTIONS` requests. |
| **RBAC & Data Masking** | Every admin endpoint declares explicit `RequirePermission(...)`; owner-only permissions (`System.Purge`, `System.BackupDownload`, `System.ResetData`) cannot be granted to custom roles; cost/supplier/serial/partner fields masked unless caller holds `Inventory.ViewCosts` / `Finance.ViewReports`; customer endpoints enforce `UserAccountId == callerId`. |
| **Audit Immutability** | PostgreSQL trigger blocks `UPDATE`, `DELETE`, and `TRUNCATE` on `audit_entries`; app DB role lacks delete/update grants; `DataResetService` permanently excludes `audit_entries`, `audit_days`, and `security_audit_events`; sensitive fields (`NationalId`, `TrackingToken`, `InvoiceToken`, `byte[]`) are masked as `"***"`. |
| **Stock & Money Integrity** | `OrderStockAllocator`, `CouponRedemption`, and `MoneyLedger` use PostgreSQL `FOR UPDATE` / `FOR UPDATE SKIP LOCKED` / advisory locks inside explicit transactions. Online checkout ignores client prices and computes totals, active Offer discounts, coupons, shipping, and upfront amounts strictly server-side. |
| **File Upload & Parsing** | `SkiaCatalogImageProcessor` decodes real raster bitmaps (rejects SVG/HTML/polyglots), enforces 12 MB / 8192 px / 40M pixel bounds, and re-encodes to WebP (stripping EXIF/GPS). `XlsxImportReader` sets `DtdProcessing.Prohibit` and `XmlResolver = null` (XXE-proof) with strict entry (50), size (20 MB), row (2000), and column (100) caps. |
| **Backup & Command Safety** | `PostgresProcessBackupTool` uses `UseShellExecute = false` with `ProcessStartInfo.ArgumentList` (immune to shell injection). Private media under `private/` is blocked on public `/api/v1/catalog/media/...` (404). |
| **Web Security Headers** | Production CSP (`frame-ancestors 'none'`, `object-src 'none'`, `upgrade-insecure-requests`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `ProblemDetailsExceptionHandler` suppressing stack traces on 500 errors. |

---

## Findings & Remediations

| ID | Severity | Component | Finding | Remediation Applied | Status |
|---|---|---|---|---|---|
| **SEC-01** | **High** | `OrderPaymentService.cs` | `AddPaymentAsync`, `UpdatePaymentAsync`, `WaiveDepositAsync`, and `WaivePaymentAsync` relied on optimistic `RowVersion` without an explicit DB transaction + row lock on `orders`, risking duplicate concurrent payment/money-movement writes under simultaneous requests. | Wrapped all four payment/waiver mutations in explicit PostgreSQL transactions with `await db.LockOrderAsync(id)` (`SELECT 1 FROM orders WHERE id = ... FOR UPDATE`). | **Fixed & Tested** |
| **SEC-02** | **High** | `ReturnService.cs` | `CreateReturnAsync`, `CreateManualReturnAsync`, `InspectReturnAsync`, and `RejectReturnAsync` lacked `FOR UPDATE` locks on `order_returns` / `orders`, risking double-refund race conditions if two admins inspected the same pending return simultaneously. | Added `SELECT 1 FROM order_returns WHERE id = ... FOR UPDATE` in `InspectReturnAsync` / `RejectReturnAsync` and `db.LockOrderAsync(...)` in all four return mutation paths. | **Fixed & Tested** |
| **SEC-03** | **Medium** | `IdentityEmailChangeService.cs` | `ConfirmAsync` checked `ConsumedAtUtc == null` without locking the `identity_email_change_requests` row, creating a narrow concurrent replay window. | Added `SELECT 1 FROM identity_email_change_requests WHERE id = ... FOR UPDATE` inside the confirmation transaction before checking `ConsumedAtUtc`. | **Fixed** |
| **SEC-04** | **Medium** | `Program.cs` | Duplicate `builder.Services.AddDataProtection().PersistKeysToFileSystem(...)` call in `Program.cs` risked overriding or diverging from the certificate-encrypted Production DataProtection configuration in `IdentityAuthenticationRegistration.cs`. | Removed the duplicate `Program.cs` DataProtection block so `IdentityAuthenticationRegistration.cs` (with mandatory `ProtectKeysWithCertificate` in Production) is the single authoritative configuration. | **Fixed** |
| **SEC-05** | **Medium** | `CsvExportWriter.cs` | CSV Formula Injection guard only checked `value[0]`, allowing leading-space payloads (e.g. `"  =CMD|..."`) to pass unescaped into Excel. | Extended `Neutralize()` to inspect both `value[0]` (`= + - @ \t \r \n`) and `value.TrimStart()[0]` (`= + - @`), prepending `'`. | **Fixed & Tested** |
| **SEC-06** | **Low** | `OrderDrafting.cs` | Order reference suffix used non-cryptographic `Random.Shared.Next(...)`. | Switched to `RandomNumberGenerator.GetInt32(0, 10_000)`. | **Fixed** |
| **SEC-07** | **Medium** | `IdentityRateLimiting.cs`, `BuilderEndpoints.cs`, `ReviewEndpoints.cs`, `RetailEndpoints.cs` | High-computation PC Builder endpoints (`/api/v1/builder/{options,check,quote}`), review writes, and customer order cancellation lacked dedicated rate-limit policies. | Added `BuilderCompute` (120/min per IP) and `ReviewWrite` (15/10min per IP) policies and applied rate limits to all builder compute routes, review mutations, and `/api/v1/orders/mine/{id}/cancel`. | **Fixed** |
| **SEC-08** | **Low** | `Program.cs`, `apps/web/next.config.ts`, `deploy/compose.prod.yaml`, `deploy/nginx/mohamedalistore.com.conf` | Minor information disclosure & container hardening gaps: Kestrel `Server` header & Next.js `X-Powered-By` enabled; containers lacked `no-new-privileges`, `cap_drop: [ALL]`, memory/PID limits; Nginx template lacked `server_tokens off`, `includeSubDomains` on HSTS, request timeouts, and dotfile blocking. | Disabled Kestrel `AddServerHeader` + set 15 MB global `MaxRequestBodySize`; set `poweredByHeader: false` in `next.config.ts`; added `no-new-privileges:true`, `cap_drop: [ALL]`, `mem_limit: 1g`, `pids_limit: 256` to `compose.prod.yaml`; hardened `nginx` config template (`server_tokens off`, HSTS `includeSubDomains`, `proxy_hide_header X-Powered-By`, body/header timeouts, dotfile block). | **Fixed & Verified** |
| **SEC-09** | **Low** | `OrderTrackingService.cs` | `RateAsync` did not lock the `orders` row during submission, allowing concurrent rating submissions to race before `SatisfactionScore != null` committed. | Wrapped `RateAsync` in an explicit transaction with `await db.LockOrderAsync(existing.Id)`. | **Fixed** |

---

## Automated Security & Concurrency Verification

All defenses are locked in permanently by `tests/HardwareStore.Api.Tests/SecurityHardeningTests.cs`:

- **Unit security guards:** CSV formula injection (including leading whitespace/control chars), Skia image processor rejecting SVG XSS / HTML polyglots / empty / oversized files, XLSX reader blocking XXE `<!DOCTYPE>` & Zip-Bomb entry limits, strict `OrderRules` numeric/payment/phone bounds.
- **HTTP & RBAC/IDOR integration:** `X-Content-Type-Options`, `X-Frame-Options`, suppressed `Server` header, CSRF rejection (`400`) without `X-CSRF-TOKEN`, customer blocked from admin ERP routes (`403`), customer A blocked from reading/cancelling customer B's order (`404`), customer cancellation allowed only on own `New` order (`200`) and blocked on `Confirmed`/`Cancelled` (`409`), and checkout tampering test verifying server-authoritative Offer pricing (`10,000 − 1,500 = 8,500 EGP`) while ignoring tampered client `unitPrice`/`status`/`total` fields.
- **PostgreSQL Concurrency Stress Tests (`Task.WhenAll`):**
  1. 10 concurrent order confirmations against 1 stock unit → exactly **1** wins (`200`), **9** rejected (`409`).
  2. 10 concurrent checkouts on a `MaxUses = 1` coupon → exactly **1** wins (`200`), **9** rejected (`400`).
  3. 5 concurrent full-balance payments (`AddPaymentAsync`) → exactly **1** wins (`200`), **4** rejected (`409`), `PaidAmount == Total` with 1 payment row.
  4. 5 concurrent return inspections (`InspectReturnAsync`) → exactly **1** wins (`200`), **4** rejected (`409`), `RefundedAmount` credited once.
