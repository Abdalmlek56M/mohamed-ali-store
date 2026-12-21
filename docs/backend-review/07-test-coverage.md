# جرد التغطية الاختبارية الحالية — Test Coverage Inventory

> **تنبيه منهجي مهم:** التزامًا بضوابط Phase 00، هذا الملف يوثق **الجرد الساكن لملفات وحالات الاختبار الموجودة فعليًا في المستودع فقط** دون تشغيل أي اختبارات على بيئة التشغيل. نتائج التشغيل السابقة المسجلة في `docs/delivery-checkpoint.md` (بتاريخ 18 ديسمبر 2026) تُشار إليها كمرجع تاريخي منفصل ولا تُحتسب دليلاً لـ `VERIFIED` في هذه المراجعة حتى يُعاد التحقق منها في كل مرحلة.

---

## 1. ملخص إجمالي الاختبارات الموجودة في المستودع

| الطبقة / الجناح | المسار | عدد الملفات | أسطر الكود | عدد الاختبارات (تعداد ساكن) | النوع |
|---|---|---:|---:|---:|---|
| **Backend (.NET xUnit)** | `tests/HardwareStore.Api.Tests` | 158 *(157 `.cs` + `.csproj`؛ بعد `+5` ملفات Phase 06 الأساسية + `+4` ملفات ملحق Phase 06 PG17+HTTP)* | ~40,400 | **1,152+** (`[Fact]`/`[Theory]`؛ **`1,609`** حالة xUnit مكتشَفة بعد `+19` حالة دائمة في ملحق Phase 06، `0` محذوف) | وحدة نقية + تكامل PostgreSQL 17 (Testcontainers) |
| **Frontend Unit (`node --test`)** | `apps/web/src/**/*.test.ts(x)` | 151 | 9,397 | **1,063** (`test`/`it`) | اختبارات قواعد نقية (`*-rules.ts`) |
| **Frontend E2E (Playwright)** | `apps/web/e2e/` | 19 (10 specs + 1 setup + 8 helpers) | 533 | **14** سيناريو | رحلات حرجة في Chromium على مكدس محلي |
| **API Client Unit** | `packages/api-client/src/client.test.ts` | 1 | 87 | ~6 | غلاف الطلبات وCSRF |
| **الإجمالي** | — | **296** | **34,082** | **~2,050** | — |

---

## 2. توزيع اختبارات الخلفية (`tests/HardwareStore.Api.Tests` — 125 ملفًا، 967 اختبارًا)

| المجال الوظيفي | ملفات اختبارات الوحدة (بدون DB) | ملفات اختبارات التكامل (PostgreSQL 17) | أبرز ملفات الاختبار (وعدد حالاتها) |
|---|---|---|---|
| **الهوية والأمن والصلاحيات والـ Step-Up** | `CsrfProtectionTests` (2), `PermissionAuthorizationTests` (12), `PermissionLiteralsTests` (1), `EmailLayoutTests` (14), `IdentityEmailProviderTests` (3), `StaffCustomerLinkRulesTests` (6) | `AuthenticationSessionTests` (9), `EmailCodeSignInTests` (6), `GoogleSignInTests` (10), `IdentityAdministrationTests` (8), `IdentityEmailOutboxTests` (4), `IdentityMigrationPreflightTests` (3), `IdentityPersistenceTests` (13), `IdentitySessionEndpointTests` (3), `NewDeviceSignInAlertTests` (5), `OwnerBootstrapTests` (3), `StepUpTests` (1), `CashierRoleTests` (2), `StaffProfileTests` (5), `CustomerAddressTests` (3), `RetailAuthorizationMatrixTests` (8), `SecurityHardeningTests` (11), `Phase8SecurityOperationsTests` (2) | تغطية قوية للمصادقة، RBAC، التزامن (`FOR UPDATE`)، و`SecurityHardeningTests` |
| **سجل النشاط والنظام والنسخ والتصفير والتصدير والسلة** | `AuditChangeSetTests` (13), `AuditDaysTests` (6), `AuditRulesTests` (11), `BackupRulesTests` (6), `ExportWritersTests` (10), `TrashRulesTests` (3), `ApiContractTests` (4), `ApiErrorCatalogTests` (6), `BusinessDayTests` (4), `LikePatternTests` (2), `HealthEndpointTests` (1), `StoreChangesTests` (5) | `AuditInterceptorTests` (4), `AuditLogTests` (11), `SecurityAuditQueryTests` (1), `BackupTests` (9), `DataResetTests` (5), `ExportEndpointTests` (4), `TrashTests` (6), `PostgreSqlReadinessTests` (1), `PreviewInitializationTests` (8) | تغطية شاملة للـ Interceptor والتصفير وتجربة الاستعادة وعقد OpenAPI |
| **الكتالوج والمواصفات والوسائط والتقييمات والمخازن** | `CatalogTests` (12), `BaseCategorySpecsTests` (4), `CategoryIconsTests` (2), `CategoryPriceRulesTests` (4), `CategorySpecSchemaTests` (7), `MediaRulesTests` (8), `YouTubeUrlTests` (2) | `BaseCatalogTests` (8), `CatalogPostgreSqlTests` (8), `CategorySpecTests` (5), `TaxonomyOrderTests` (6), `MediaTests` (8), `ContentMediaTests` (3), `ReviewsAndOffersTests` (2), `WarehouseDirectoryTests` (2) | تغطية للشجرة والمواصفات والعلامة المائية (+ اختباران لـ `Warehouses` القديم) |
| **المشتريات والاستيراد والمخزون والتجميعات** | `PurchaseRulesTests` (6), `StockImportRulesTests` (9), `StockItemRulesTests` (17), `StockValueRuleTests` (3), `XlsxImportReaderTests` (5), `AssemblyRulesTests` (12) | `PurchaseIntakeTests` (17), `PurchaseIntakeMigrationTests` (1), `StockImportTests` (7), `StockItemTests` (19), `StockItemSlugMigrationTests` (1), `AssemblyTests` (13), `RetailCoreTests` (21) | تغطية للاستلام، الإكسل، الوحدات، الـ Slugs، والتجميعات |
| **الأسعار والعروض والكوبونات وPC Builder** | `OfferPriceFloorTests` (2), `CouponRulesTests` (6), `BuilderRulesTests` (18), `BuildRulesTests` (5), `BuildViewRulesTests` (6), `BuilderTests.Community` (10), `BuilderTests.Views` (2) | `PriceOptionTests` (6), `CouponTests` (6), `BuilderTests` (14), `BuilderTests.Slots` (10), `ReviewsAndOffersTests` (2) | تغطية عالية لـ `BuilderRules`؛ ملفا العروض (`OfferPriceFloorTests` و`ReviewsAndOffersTests`) محدودة نسبيًا مقارنة بحجم `Offers.cs` (961 سطرًا) |
| **الطلبات والشحن والمدفوعات وPOS والمرتجعات والضمان والفواتير** | `OrderRulesTests` (26), `OrderWhatsAppRulesTests` (3), `TrackingRulesTests` (5), `WarrantyRulesTests` (17), `InvoiceRulesTests` (9), `CustomerRulesTests` (15) | `SalesTests` (39), `FreeShippingTests` (4), `WarrantyTests` (17), `InvoiceTests` (20), `CustomerAdminTests` (14), `CustomerHistoryTests` (2), `BusinessReconciliationTests` (7) | `SalesTests` (983 سطرًا / 39 اختبارًا) و`BusinessReconciliationTests` يغطيان دورة البيع والمطابقة |
| **الخزنة والمصروفات والرواتب والشركاء والداشبورد** | `MoneyRulesTests` (11), `PartnerRulesTests` (17), `BusinessReportRulesTests` (5) | `MoneyTests` (12), `ExpensesV2Tests` (9), `PartnerTests` (11), `PartnerMigrationTests` (1), `DashboardTests` (8), `BusinessReconciliationTests` (7) | تغطية جيدة؛ اختبارات الرواتب ومرتجع المورد والجرد مركزة داخل `BusinessReconciliationTests` وتحتاج فحص عمق التغطية في المراحل 03/04/09 |
| **المتجر والمحتوى والطلبات والمفضلة والإشعارات** | `StoreSettingsRulesTests` (32), `ContentRulesTests` (20), `CustomerRequestRulesTests` (36), `NotifyMeRulesTests` (14), `FavouriteRulesTests` (4) | `StoreSettingsTests` (9), `StorefrontCustomizerTests` (4), `ContentCmsTests` (2), `ContentV2Tests` (7), `RequestsTests` (13), `CustomerRequestMigrationTests` (1), `NotifyMeTests` (14), `FavouritesAndNotificationsTests` (8) | تغطية عالية لقواعد الإعدادات وصندوق الطلبات وبلغني |

*(ملاحظة: باقي الـ 125 ملفًا هي 7 ملفات دعم/مصانع اختبارات بـ 0 `[Fact]`: `AdminApiFactory`, `BackupTestSupport`, `IdentityLoginApiFactory`, `PurchaseReceiptTesting`, `RetailTestServices`, `StoreAdminDatabase`, `TestSignIn`, وملف `.csproj`.)*

---

## 3. توزيع اختبارات الواجهة الأمامية (`apps/web`)

### أ. اختبارات الوحدة (`151` ملفًا، `9,397` سطرًا، `1,063` حالة اختبار)
- **المتجر والعميل:** `builder` (11 ملفًا / 823 LOC)، `lib` (21 ملفًا / 830 LOC)، `components` (8 ملفات / 314 LOC)، `checkout` (6 ملفات)، `account` (5 ملفات)، `product` (5 ملفات)، `builds` (4 ملفات)، `cart` (4 ملفات)، `catalog` (4 ملفات)، `home` (3 ملفات)، وبقية ميزات المتجر (1–2 ملف لكل ميزة).
- **الإدارة والكاشير:** `admin/kit` (11 ملفًا)، `admin/stock` (5 ملفات)، `admin/orders` (4 ملفات)، `admin/settings` (4 ملفات)، `admin/articles` (3 ملفات)، `admin/builds` (2)، `admin/inventory` (2)، `admin/policies` (2)، `admin/pos` (2)، `admin/system` (2)، وملف واحد لكل من باقي شاشات الإدارة والكاشير.

### ب. اختبارات المتصفح Playwright (`apps/web/e2e/` — `10` ملفات spec، `14` سيناريو)
- `login.spec.ts` (1)، `storefront-order.spec.ts` (1)، `admin-order.spec.ts` (1)، `pos-sale.spec.ts` (1)، `purchase-intake.spec.ts` (1)، `warranty.spec.ts` (1)، `catalog-sold-out.spec.ts` (1)، `seo.spec.ts` (1)، `customizer.spec.ts` (1)، `builder-and-cashier.spec.ts` (4)، بالإضافة إلى `seed.setup.ts` و8 ملفات مساعدة (`support/`).

---

## 4. فجوات التغطية المبدئية المرصودة ساكنًا (للتحقق في المراحل القادمة)

1. **العروض والبانرات (`Offers.cs` 961 LOC، `Banners.cs` 461 LOC):** لا يوجد ملف اختبار تكامل مخصص لـ `Banners`، وتغطية `Offers` محدودة (`ReviewsAndOffersTests` حالتان + `OfferPriceFloorTests` حالتان) مقارنة بتعقيد الجدولة والتسعير.
2. **جسر الماسح الضوئي (`ScannerBridgeService` 232 LOC + `features/scanner` 96 LOC):** لا يوجد ملف اختبار خلفي أو أمامي مخصص لهما.
3. **الجرد الفعلي ومرتجعات الموردين والرواتب:** تفتقر إلى ملفات اختبار منفصلة ومفصّلة (مغطاة بحالات مركّزة داخل `BusinessReconciliationTests` فقط — تتطلب فحص حالات الحافة في المراحل 03 و04 و09).
4. **المزامنة والأداء والحمل:** لا توجد اختبارات آلية لاختبار انقطاع الشبكة الحقيقي لـ SSE، أو تعدد خوادم API، أو قياس حمل فوق `24,000` منتج (مسجّلة كمفتوحة في `docs/07-delivery-plan.md`).
5. **E2E لبعض الدورات الحرجة:** لا توجد سيناريوهات Playwright مخصصة للمرتجع + الفحص، الجرد الفعلي، المصروفات/الرواتب، النسخ الاحتياطي، أو دمج حسابات العملاء.

---

## 5. مرجع تاريخي منفصل (قبل Phase 00 — غير مُعتمد كـ `VERIFIED` هنا)
سجّل `docs/delivery-checkpoint.md` بتاريخ 18 ديسمبر 2026 تشغيلات محلية ناجحة على الفرع الحالي شملت: `dotnet build` (0 أخطاء/تحذيرات)، `1050/1050` اختبار وحدة للواجهة، `typecheck`/`lint`/`build (123/123)`، واختبارات متصفح معزولة لـ PC Builder والمحرر والكاشير، بالإضافة إلى `BusinessReconciliationTests (7)` و`Phase8SecurityOperationsTests (2)` و`StorefrontCustomizerTests (2)`. تُعاد مراجعة الأدلة المطلوبة لكل مرحلة عند تنفيذها.

---

## 6. نتائج تدقيق جودة اختبارات Phase 01 وأدلة التشغيل المرصودة (Neon Extra — 2026-12-18)

- **أدلة التشغيل المرصودة (دون تعديل كود أو قاعدة بيانات):**
  - بناء `tests/HardwareStore.Api.Tests/HardwareStore.Api.Tests.csproj` وكامل مشاريع `src/`: **نجح بـ `0` تحذيرات و`0` أخطاء** (`12.86s`).
  - تشغيل `dotnet test` و`dotnet vstest` على اختبار وحدة نقي (`BusinessDayTests`، دون قاعدة بيانات): **تعذّر داخل `testhost` قبل تنفيذ أي اختبار** بخطأ `System.ComponentModel.Win32Exception (5): Access is denied` في `ProcessManager.OpenProcess` (نفس القيد البيئي الموثق في `docs/delivery-checkpoint.md:10`).
  - **القرار:** تبقى Phase 01 في حالة `REVIEWED` ولا تُعتمد `VERIFIED` إلا بعد تنفيذ حزم الإصلاح `WP-1..WP-5` وتشغيل جناح اختبارات Phase 01 بالكامل (وحدة + PostgreSQL 17) وإرفاق نتائجه الفعلية.
- **نتائج فحص جودة الاختبارات القائمة في Phase 01 (التفاصيل الكاملة في `phases/phase-01/04-independent-review-and-fix-plan.md §6`):**
  1. **مناطق بـ `0` اختبارات backend مباشرة (`P01-GAP-01`):** `AccountRestrictionService`، `IdentityEmailChangeService`، `IdentityProfileService.UpdateAsync`، `IdentityRateLimiting` (`429`/`Retry-After`), واختبار migration مستقل لدور `Tester`.
  2. **تحققات ضعيفة أو اصطناعية تسببت في تمرير عيوب فعلية:**
     - `StaffProfileTests.cs:150` يفحص فقط `!string.IsNullOrWhiteSpace(author.Value.Name)` مما سمح بتمرير تسريب البريد الإلكتروني في `GetAuthorsAsync` (`P01-BUG-09`).
     - `SecurityAuditQueryTests.cs` (`1` اختبار فقط) يحقن JSON اصطناعيًا بدل اختبار الميتاداتا الحقيقية التي تكتبها خدمات `Identity` وبقية الموديولات (`P01-BUG-02`).
     - `GoogleSignInTests.cs` لا يختبر دخول Google بحساب معطّل أو مقيّد (`P01-BUG-01`) ولا تفويض `AdminUnlink`.
     - `StepUpTests.cs` يحوي اختبارًا واحدًا فقط (بلا اختبار للعد التنازلي/الاحتراق/الانتهاء/عزل `SignIn` عن `StepUp`).
     - `AuthenticationSessionTests.cs` لا يختبر `ListAsync` بعد رفع `RbacRevision` (`P01-BUG-11`).
     - `AuditInterceptorTests.cs` يعتمد على `InventoryDbContext`/`Warehouse` (اعتمادية اختبارية يجب نقلها لو أُزيل `Modules/Inventory` ضمن `DEC-01`).

---

## 7. نتائج التنفيذ الفعلي وإغلاق فجوات Phase 01 (2026-12-18 — `VERIFIED`)

- **آلية التشغيل الفعلية المعزولة:** مشغّل xUnit v2 داخل العملية (خارج المستودع لتجاوز `Win32Exception 5` في `testhost`) + Docker Desktop (`npipe://./pipe/dockerDesktopLinuxEngine`) مع حاويات `postgres:17-alpine` مؤقتة.
- **الفجوات المُغلقة (`P01-GAP-01` — 4 ملفات جديدة + توسيع 8 ملفات قائمة):**
  1. `AccountRestrictionTests.cs` *(جديد — `2` اختبارات تكامل PostgreSQL 17)*: `Apply`/`Reinstate`, `Ban + ExpiresAtUtc` (`400`), `Reason > 1000` (`400`), `RowVersion` (`409`), `Owner`/الذات/المدموج (`409`), تفويض (`403`) + أوديت `Identity.AdministrationRejected`، ومنع OTP وتأكيد تغيير الإيميل للمقيّد.
  2. `IdentityEmailChangeTests.cs` *(جديد — `2` اختبارات تكامل)*: رفض `broken@@example.test` (`400`), إلغاء الجلسات وأكواد `EmailCode` القديمة، منع إعادة الاستخدام والانتهاء، وتزامن `Confirm` إلى البريد نفسه (`409` لا `500`).
  3. `IdentityRateLimitingTests.cs` *(جديد — `1` اختبار تكامل)*: `429` + `Retry-After: 600` لـ `CustomerRequest` وتهدئة الأوديت عبر `TimeProvider`.
  4. `TesterRoleTests.cs` *(جديد — `1` اختبار migration)*: تثبيت صلاحيات `Tester` الثلاث ومنح `Storefront.PreviewMaintenance` لـ `Owner`.
  5. توسيع `GoogleSignInTests.cs` (+3 تكامل + `GoogleIdTokenValidatorTests`), `EmailCodeSignInTests.cs` (+1), `StepUpTests.cs` (+1 + `Identity.StepUp.Failed`), `StaffProfileTests.cs` (+3 تشمل `PATCH /profile` و`no-store` و`GetAuthorsAsync` PII و`ActiveSessions`), `IdentityAdministrationTests.cs` (+4), `AuthenticationSessionTests.cs` (+1 + `TRUNCATE 42501`), `SecurityAuditQueryTests.cs` (+1 ميتاداتا حقيقية + `TimeProvider` + `AuditException`), و`IdentityEmailOutboxTests.cs` (+1 `ProcessingTimeout`).
- **الأدلة التشغيلية الكاملة (`phases/phase-01/verification-results.md`):**
  - `dotnet build HARDWARE_STORE.slnx`: **نجح (`0` Errors, `0` Warnings)**.
  - **Batch A (Unit + Guards + Contract):** **`115/115 PASSED`** (بما فيها `ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`).
  - **Batch B (Phase 01 Core PostgreSQL 17):** **`64/64 PASSED`**.
  - **Batch C (Phase 01 Audit, Outbox, Hardening & Regression PostgreSQL 17):** **`95/95 PASSED`**.
  - **Cross-Module (`ReviewsAndOffersPostgreSqlTests`):** **`2/2 PASSED`**.
  - **إجمالي الخلفية:** **`276/276 PASSED` (`0 Failed`, `0 Skipped`)**.
  - **API Client & Frontend Guard:** `@mas/api-client` `5/5`, `@mas/web` `typecheck` (`0` أخطاء), `lint` (`0` تحذيرات), `unit tests` (`1050/1050`).

---

## 8. نتائج التحقق المستقل وضمان الجودة لـ Phase 01 (Independent QA — 2026-12-18)

- **آلية التشغيل المستقلة المعزولة:** مشغّل xUnit v2 مستقل داخل العملية (`QaXunitRunner` في مجلد `scratch` خارج المستودع؛ بعد تأكيد استمرار قيد Windows `Win32Exception (5)` في `dotnet test` / `testhost`) + Docker Desktop Engine `29.9.2` وحاويات `postgres:17-alpine` مؤقتة.
- **مراجعة الاختبارات المضافة والمعدّلة (`12` ملفًا عبر `git diff`):** `0` اختبارات محذوفة، `0` تحققات مُضعَفة، `22` حالة `[Fact]`/`[Theory]` مضافة (`967 → 989`، بإجمالي `1,410` حالة مكتشفة في xUnit).
- **الأدلة التشغيلية المستقلة (`phases/phase-01/independent-verification.md`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0` Errors, `0` Warnings)**.
  - **Batch A (Unit + Guards + Contract — 16 فئة):** **`115 / 115 PASSED`** (`ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`).
  - **Batch B (Phase 01 Core PG17 — 15 فئة):** **`64 / 64 PASSED`**.
  - **Batch C + Reviews Regression (PG17 — 15 فئة):** **`97 / 97 PASSED`**.
  - **Batch D (Extra Cross-Module Regression — `BackupTests`, `DataResetTests`, `ExportEndpointTests`, `TrashTests` على PG17):** **`24 / 24 PASSED`**.
  - **إجمالي اختبارات الخلفية المستقلة:** **`300 / 300 PASSED` (`0 Failed`, `0 Skipped`)**.
  - **التوافق والانحدار:** `@mas/api-client` `5/5` · `@mas/web` `typecheck` (`0`) · `eslint --max-warnings 0` (`0`) · `@mas/web` unit tests (`1050/1050`) · `git diff --check -- src/ tests/` (`exit 0`) · `openapi.v1.json` (`0` diff).
  - **فجوة ثانوية غير حاجزة مُسجَّلة:** `P01-BUG-15ج` (`DbContextAuditRestoreTarget.RestoreAsync`) مختبَر وظيفيًا ضمن `AuditLogTests` (`15/15`) لكن ينقصه اختبار سباق متوازٍ (`Task.WhenAll`) لفرع TOCTOU/Concurrency (`PARTIALLY VERIFIED`).

---

## 9. تدقيق التغطية الاختبارية الساكن لـ Phase 02 (`Mapping` — 2026-12-18)

- **الوضع الحالي (جرد ساكن لـ `13` ملف اختبار في نطاق Phase 02 دون تشغيل في خطوة Mapping):**
  - اختبارات الوحدة (`5` ملفات — `33` حالة): `CatalogTests.cs` (`12`), `MediaRulesTests.cs` (`8`), `CategorySpecSchemaTests.cs` (`7`), `BaseCategorySpecsTests.cs` (`4`), `CategoryPriceRulesTests.cs` (`4`), `CategoryIconsTests.cs` (`2`) *(الإجمالي الفعلي `6` ملفات وحدة — `37` حالة)*.
  - اختبارات التكامل على PostgreSQL 17 (`7` ملفات — `40` حالة): `BaseCatalogTests.cs` (`8`), `CatalogPostgreSqlTests.cs` (`8`), `MediaTests.cs` (`8`), `TaxonomyOrderTests.cs` (`6`), `CategorySpecTests.cs` (`5`), `ContentMediaTests.cs` (`3`), و`WarehouseDirectoryTests.cs` (`2` تحت `DEC-01`).
- **الفجوات الحرجة المرصودة ساكنًا (`P02-GAP-01` — راجع `phases/phase-02/02-rules-and-traceability.md`):**
  1. **`0` اختبارات تكامل لـ `CatalogMediaMaintenanceService` (`AuditAsync` + `CleanupOrphansAsync`)** ضد بيانات حقيقية في `Retail`/`Storefront`/`Identity` (مما أخفى `P02-BUG-01` الحرج!).
  2. **`0` اختبارات لـ `StockPhotoCopyService`** و**`0` اختبارات تكامل لـ `TaxonomyImageService`** (`/categories/{id}/image`, `/brands/{id}/logo`).
  3. **`0` اختبارات لـ `WatermarkReapplyJob`** (تحديث `StoreChanges.CatalogKey` — `P02-BUG-03`), وغياب اختبارات هروب `%`/`_` في `ProductSearchService`/`ContentMediaService` (`P02-BUG-04`)، واختبار `409 Conflict` والمفتاح الجديد في `ContentMediaService` (`P02-BUG-02`)، واختبار حد `Slug` `160` (`P02-BUG-05`)، واختبار سباق `ProductImageService.IsPrimary` (`P02-BUG-08`).

---

## 10. نتائج التنفيذ الفعلي وإغلاق فجوات Phase 02 شاملة `DEC-01` و`DEC-11` و`FUT-05` (2026-12-18 — `FIXED` بانتظار `Independent QA`)

- **آلية التشغيل المعزولة:** مشغّل xUnit v2 داخل العملية (خارج المستودع لتجاوز `Win32Exception 5` في `testhost`) + Docker Desktop (`npipe://./pipe/dockerDesktopLinuxEngine`) مع حاويات `postgres:17-alpine` مؤقتة + مجلدات وسائط مؤقتة تحت `Path.GetTempPath()` (دون لمس قاعدة البيانات الأصلية أو `App_Data/catalog-media`).
- **الفجوات المُغلقة (`P02-GAP-01` + `DEC-01` + `DEC-11` + `FUT-05` — `1` ملف تكامل جديد + توسيع `7` ملفات قائمة، بزيادة `+18` `[Fact]`/`[Theory]` و`+32` حالة xUnit مكتشفة عن Phase 01):**
  1. `CatalogMediaSafetyTests.cs` *(جديد — `9` اختبارات تكامل PostgreSQL 17)*: حماية `AuditAsync`/`CleanupOrphansAsync` (`P02-BUG-01`) + تقييد `DEC-11` (المالك `System.Purge` + `Step-Up` + `PreviewToken` + تعليق افتراضي `OrphanCleanupEnabled=false`) + تعطيل/تفعيل `DEC-01` (`/api/v1/admin/inventory/warehouses*` خلف `Features:LegacyWarehousesEnabled`) + وسم وإعادة وسم `CatalogProduct` وبحث/ترقيم `/products/paged` (`DEC-11`) + `StockPhotoCopyService` وحماية مصغرة الطلب (`P02-BUG-06`) + `WatermarkReapplyJob` (`P02-BUG-03`) + `CatalogAuditRestore` (`P02-BUG-07`) + `TaxonomyImageService` وحظر `private/`/`settings/` (`P02-BUG-08`).
  2. توسيع `CatalogTests.cs` (`11` حالة `CatalogMediaKeys.Classify` لـ `FUT-05` + تدوير EXIF `P02-BUG-09` + `+1 byte` + `Slug 160`)، و`CatalogPostgreSqlTests.cs`، و`ContentMediaTests.cs`، و`WarehouseDirectoryTests.cs` (هروب `%`)، و`CategorySpecTests.cs`، و`CategoryPriceRulesTests.cs`، و`StoreChangesTests.cs`.
- **الأدلة التشغيلية بعد آخر تعديل (`phases/phase-02/verification-results.md`):**
  - `dotnet build HARDWARE_STORE.slnx`: **PASS (`0` Errors, `0` Warnings)**.
  - **Batch 1 (Unit + Guards + Contract — 13 فئة):** **`104/104 PASSED`** (`ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`).
  - **Batch 2 (Phase 02 Core PG17 — 9 فئات):** **`53/53 PASSED`**.
  - **Batch 3 (Post-DEC Cross-Module Regression PG17 — 7 فئات):** **`51/51 PASSED`** (`AuditInterceptorTests 4`, `TrashTests 6`, `DataResetTests 5`, `SecurityAuditQueryPostgreSqlTests 2`, `StepUpTests 2`, `StockItemPostgreSqlTests 19`, `AssemblyPostgreSqlTests 13`).
  - **إجمالي الخلفية المنفَّذ بعد آخر تعديل:** **`208/208 PASSED` (`0 Failed`, `0 Skipped`)** *(+ `65` حالة عابرة إضافية نُفّذت بنجاح في الموجة الأولى لـ Phase 02)*.
  - **التوافق وعدم الانحدار:** `openapi.v1.json` متزامن (`ApiContractTests 4/4`) · `@mas/api-client` (`generate + typecheck 0 + 5/5`) · `@mas/web` (`typecheck 0`, `lint 0`, `1060/1060` unit) · `git diff --check` (`exit 0`).
  - **الحالة:** `FIXED` — تم إتمام التحقق المستقل أدناه (`§11`).

---

## 11. نتائج التحقق المستقل وضمان الجودة لـ Phase 02 (Independent QA — 2026-12-18)

- **آلية التشغيل المستقلة المعزولة:** مشغّل xUnit v2 مستقل داخل العملية (`QaXunitRunner` في مجلد `scratch` خارج المستودع بعد تأكيد استمرار `Win32Exception (5)` في `dotnet test` / `testhost`) + Docker Desktop `29.9.2` (`postgres:17-alpine`) + تأكيد توقف `127.0.0.1:5432` (`PORT_5432_OPEN=False`) + وسائط مؤقتة تحت `Path.GetTempPath()` فقط.
- **حسم اختلاف العدد (`258` في الجولة الأولى مقابل `208` في الجولة الثانية):**
  - تدقيق `git diff -- tests/` + اكتشاف `QaXunitRunner --list`: **`0` اختبارات محذوفة، `0` تحققات مُضعَفة**؛ إجمالي الحالات المكتشَفة في الجناح الخلفي **`1,442` حالة عبر `137` فئة اختبار**.
  - سبب انخفاض `258 -> 208` كان تشغيل مجموعة أصغر في الجولة الثانية (حيث لم يُعَد تشغيل `9` فئات تكامل عابرة من الجولة الأولى = `49` حالة، وبعض فئات وحدة Batch 1) بعد تعديلات `DEC-01`/`DEC-11`/`FUT-05`؛ وقد أعيد تشغيلها كلها بالكامل في هذه الجولة المستقلة.
- **الأدلة التشغيلية المستقلة (`phases/phase-02/independent-verification.md`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s)`, `0 Error(s)`, `38.31s`)**.
  - **QA Batch 1 (Unit + Guards + Contract — `17` فئة):** **`146 / 146 PASSED`** (`ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`, `CatalogMediaStorageTests 20/20`, `StoreChangesTests 27/27`, `MediaRulesTests 18/18`, ...).
  - **QA Batch 2 (Phase 02 Core PG17 — `9` فئات):** **`53 / 53 PASSED`** (`CatalogMediaSafetyPostgreSqlTests 9/9`, `CatalogPostgreSqlTests 11/11`, `ContentMediaPostgreSqlTests 4/4`, `MediaPostgreSqlTests 8/8`, `CategorySpecPostgreSqlTests 4/4`, `StoreSpecFilterPostgreSqlTests 1/1`, `TaxonomyOrderTests 6/6`, `BaseCatalogPostgreSqlTests 8/8`, `WarehouseDirectoryPostgreSqlTests 2/2`).
  - **QA Batch 3A (Cross-Module PG17 — دفعة الجولة الثانية، `7` فئات):** **`51 / 51 PASSED`** (`AssemblyPostgreSqlTests 13`, `AuditInterceptorTests 4`, `DataResetTests 5`, `SecurityAuditQueryPostgreSqlTests 2`, `StepUpTests 2`, `StockItemPostgreSqlTests 19`, `TrashTests 6`).
  - **QA Batch 3B (Cross-Module PG17 — الفئات الـ `9` غير المعاد تشغيلها في الجولة الثانية):** **`49 / 49 PASSED`** (`AuditLogTests 15`, `ContentCmsPostgreSqlTests 2`, `ContentV2PostgreSqlTests 7`, `PreviewInitializationPostgreSqlTests 2`, `PriceOptionPostgreSqlTests 2`, `ReviewsAndOffersPostgreSqlTests 2`, `StaffProfileTests 8`, `StoreSettingsPostgreSqlTests 9`, `StorefrontCustomizerPostgreSqlTests 2`).
  - **إجمالي اختبارات الخلفية المستقلة:** **`299 / 299 PASSED` (`0 Failed`, `0 Skipped`)** عبر `42` فئة اختبار.
  - **التوافق والانحدار:** `@mas/api-client` (`generate + tsc 0 + 5/5`) · `@mas/web` (`tsc 0`, `eslint --max-warnings 0` `0`, **`1060 / 1060`** unit, `next build` **`123 / 123`** مسارًا) · `git diff --check` (`exit 0`).
  - **فجوات اختبارية ثانوية غير حاجزة مُسجَّلة في `10-pre-delivery-followup.md`:** اختبار تكامل مباشر لفرع `ContentMediaTrashSource.BeforePurgeAsync` مع حارس مرجع (`P02-QA-OBS-04`)، واختبارات حقن تزامن لأفرع `DbUpdateConcurrencyException` الأربعة في خدمات الكتالوج (`P02-QA-OBS-06`).

---

## 12. تدقيق التغطية الاختبارية الساكن لـ Phase 03 (`Mapping` — 2026-12-18)

- **الوضع الحالي (جرد ساكن لملفات الاختبار في نطاق Phase 03 دون تشغيل في خطوة Mapping):**
  - **اختبارات الوحدة (`4` ملفات — `23` حالة):** `PurchaseRulesTests.cs` (`6`)، `StockImportRulesTests.cs` (`9`)، `XlsxImportReaderTests.cs` (`5`)، `StockValueRuleTests.cs` (`3`).
  - **اختبارات التكامل على PostgreSQL 17 (`4` ملفات — `28` حالة مباشرة):** `PurchaseIntakeTests.cs` (`17`)، `PurchaseIntakeMigrationTests.cs` (`1`)، `StockImportTests.cs` (`7`)، و`BusinessReconciliationTests.cs` (`3` حالات مباشرة: دورة الوحدة الكاملة + تزامن مرتجع المورد + استثناء قيمة المخزون).
  - **اختبارات الواجهة/E2E (`apps/web/` — مرجع فقط):** `purchase-rules.test.ts`، `supplier-rules.test.ts`، `stock-import-rules.test.ts`، و`e2e/purchase-intake.spec.ts` (`1`).
- **الفجوات الحرجة المرصودة ساكنًا (`P03-GAP-01` — راجع `phases/phase-03/02-rules-and-traceability.md`):**
  1. **`0` اختبارات تزامن متوازٍ (`Task.WhenAll`) لـ `PurchaseReceiptService.ReceiveAsync`** (ما أخفى السباق الحرج `P03-BUG-01`)، و`0` اختبارات لتعويض `CreateAssemblyAsync`/`PayPurchaseAsync`/`CopyPhotosAsync`/`BuildPartPurchaseService` (`P03-BUG-02`)/`CompensatePurchaseOutflowAsync`/`RequestPurchaseConversion`.
  2. **`0` ملف `SupplierReturnTests.cs` مخصص** (`1` حالة فقط داخل `BusinessReconciliationTests`، وتنقصها تغطية `CreditNote`، `DeductFromOwed = 0`، ملكية المورد عند `PurchaseId = null`، حالات الوحدة المرفوضة، `Reason > 500`، نقاط HTTP، والتصدير).
  3. **`0` اختبارات HTTP لمصفوفة صلاحيات وتقنيع `PurchasingEndpoints`** و`0` اختبارات لـ `SellerService.ListSummaryAsync`/`GetProfileAsync`/`UpdateAsync` وتزامن `23505`/`RowVersion` (`P03-BUG-07`).
  4. **`0` اختبارات لتكرار السيريال في `StockImport`** (داخل الملف وضد `db.Units` — `P03-BUG-06`) أو رفض الأقسام/الماركات غير النشطة (`P03-BUG-08`) أو `RetailDataReset` لقسم `orders` وحده مقابل `supplier_returns` (`P03-BUG-05`).

---

## 13. نتائج التنفيذ الفعلي وإغلاق فجوات Phase 03 شاملة `DEC-12`–`15` و`FUT-07` (2026-12-18 — `FIXED` بانتظار `Independent QA`)

- **آلية التشغيل المعزولة:** مشغّل xUnit v2 داخل العملية (خارج المستودع لتجاوز `Win32Exception 5` في `testhost`) + Docker Desktop `29.9.2` وحاويات `postgres:17-alpine` مؤقتة (المنفذ `5432` مغلق وقاعدة التطوير `5543` غير ممسوسة).
- **الفجوات المُغلقة (`P03-GAP-01` + `P03-BUG-01..09` + `P03-DEC-06` + `DEC-12..15` + `FUT-07` — `+5` ملفات اختبار جديدة + توسيع `5` ملفات قائمة، بزيادة `+34` حالة xUnit مكتشَفة → الإجمالي `1,476` حالة عبر `142` فئة، `0` اختبارات محذوفة أو مُضعَفة):**
  1. `SupplierReturnTests.cs` *(جديد — `4` اختبارات PG17)*: ملكية المورد مع `PurchaseId = null`، رفض وحدة غير مرتبطة بشراء، رفض `DeductFromOwed <= 0` و`Reason > 500`، وحالات الوحدة المرفوضة.
  2. `PurchasingAuthorizationAndRedactionTests.cs` *(جديد — `5` اختبارات HTTP + PG17)*: `HasPendingModelChanges() == false` بعد `M58`، مصفوفة `DEC-13` (فصل `ReceiveGoods`/`PostBill`/`Disburse`/`VerifyPayment` + سحب صلاحية ديناميكي + `BankTransfer`/حساب محدد/تاريخ الدفع الفعلي/`idempotencyKey`/`INSUFFICIENT_ACCOUNT_BALANCE`)، حجب التكلفة والسيريال كـ `null` وإغلاق التسريب الجانبي والتصدير، والترقيم الخادمي `/supplier-returns/paged` و`ReturnTotals`.
  3. `PurchasingPartialReceivingAndPersonLinkTests.cs` *(جديد — `4` اختبارات HTTP + PG17)*: `HasPendingModelChanges() == false` بعد `M59`/`M78` + ترقية فعلية من `M58`/`M77` ببيانات قديمة؛ مثال `DEC-12` (`100→60→إعادة→40` و`100→60→إلغاء 40` + حارس فائض العربون و`KeepAsBuild`)؛ سباق استلام جزئي متوازٍ (`60+60`)؛ وحالات `DEC-15` السبعة (بلا حساب، عميل قديم، هاتف مشترك، تغيّر الهاتف، إعادة الربط، فصل الأرصدة بلا مقاصة، والانفصال).
  4. `CommissionRulesTests.cs` *(جديد — `10` حالات وحدة نقية)*: المثال الرقمي للمالك (`8,000 / 10,500 / 500 / 300 → 160 / 170 / 100 / 75`)، الربح الصفري/السالب، رفض الأسس غير المعتمدة، وقواعد `PartnerReturnSettlementRules`.
  5. `SupplierCreditPartnerAndCommissionTests.cs` *(جديد — `4` اختبارات HTTP + PG17)*: `HasPendingModelChanges() == false` بعد `M60`/`M79`؛ مثال `DEC-14` (`10,000 → 30,000 → استخدام 6,000 → 4,000/24,000` بلا حركة خزنة + لا خصم تلقائي + عزل الموردين + سباق متزامن على آخر `4,000` + حجب `null`)؛ حالات مرتجع الشريك الـ 5 (قبل البيع، `CreditNote` لا نقد، خسارة بلا/مع اتفاق، وبعد بيع ومرتجع عميل دون ازدواج عكس الربح)؛ وحالات `FUT-07` الكاملة (بلا حساب/دور، 4 اتفاقات على سطر، معاينة `485`، استلام جزئي 2 ثم 3 بلا سداد للمورد، إعادة الإذن، عكس وحدة قبل وبعد الصرف دون مساس بالصرف والرواتب، عدم عكس عمولة الشراء بمرتجع العميل، صرف `Finance.Disburse`، وإخفاء التكلفة/الربح).
  6. توسيع `PurchaseIntakeTests.cs` (+4 سباق وتكرار وتعويض)، `StockImportTests.cs` (+1)، `XlsxImportReaderTests.cs` (+1)، `DataResetTests.cs` (+1)، و`BusinessReconciliationTests.cs`.
- **الأدلة التشغيلية النهائية بعد آخر تعديل (`phases/phase-03/verification-results.md`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s)`, `0 Error(s)`)**.
  - **جولة عدم الانحدار الشاملة على PG17 معزول (`21` فئة اختبار):** **`149 / 149 PASSED` (`0 Failed`, `0 Skipped`)** شاملةً `ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`, `ExportEndpointTests 4/4`, `DataResetTests`, `BusinessReconciliationPostgreSqlTests`, `PartnerTests`, `RetailAuthorizationMatrixTests`, و`AuditInterceptorTests`.
  - **العميل المولَّد والواجهة (قراءة فقط):** `@mas/api-client` (`generate + tsc 0 + 5/5`) · `@mas/web` (`1079 / 1079` unit, `tsc 0`, `eslint 0` — `0` ملفات معدّلة في `apps/web/`) · `git diff --check -- src/ tests/ packages/`: `exit 0`.
  - **الحالة:** `VERIFIED` (اعتمد المالك الانتقال إلى Phase 04 فقط بعد Independent QA `283/283`).

---

## 14. نتائج التنفيذ وإغلاق فجوات Phase 04 ومسار السيريال المشترك `A10` (2026-12-19 — `FIXED` بانتظار `Independent QA`)

- **آلية التشغيل المعزولة:** مشغّل xUnit v2 داخل العملية (`QaXunitRunner` خارج المستودع لتجاوز `Win32Exception 5` في `testhost`) + Docker Desktop `29.9.2` بحاويات `postgres:17-alpine` مؤقتة (المنفذ `5432` مغلق وقاعدة التطوير `5543` غير ممسوسة).
- **ملفات الاختبار الجديدة المُضافة (`+3` ملفات / `+16` اختبارًا):**
  1. `Phase04SerialsAndInvoiceSnapshotTests.cs` *(`5` اختبارات PG17 + HTTP)*: ترقية `M80 → M81` + `HasPendingModelChanges() == false` والفواتير القديمة بلا أرقام وهمية؛ رؤية الكاشير (`Redacted` مقابل `Missing` + `SerialSummary` + `AccessToken == ""` + صفر تسريب للتكلفة والسيريال)؛ تعديل السيريال قبل التسليم ومنعه بعد التسليم (`409`)؛ حفظ أسباب عدم السيريال لكل وحدة مع الموظف والتوقيت والتحقق (`400`/`409`) والتوافق الخلفي؛ ولقطة الفاتورة المجمّدة وإعادة الطباعة بعد المرتجع وتعديل السيريال وإعادة البيع شاملةً التجميعات والقطع المكررة وعدم كشف السبب الداخلي للعميل.
  2. `Phase04InventoryStocktakeAndAssembliesTests.cs` *(`6` اختبارات PG17 + HTTP)*: `MaxDisplayedCount` عبر المتجر والبطاقات و`PC Builder` والطلب الأونلاين وتجميعات `DisplayOnly` دون تقييد POS؛ نوافذ الجدولة الزمنية؛ دورة `DisplayOnly` و`MatchBuildAsync` والنسخ وثوابت `Published` وإخفاء السيريال بالتجميعات؛ مزامنة `StockUnit.Name` للوحدات غير المباعة + `RestockAsync`؛ جناح `Stocktake` الكامل مع حذف عمودَي `serial`/`cost` في التصدير؛ وتأكيد استقلالية Retail عند `Features:LegacyWarehousesEnabled = false` (`DEC-01`).
  3. `ScannerBridgeTests.cs` *(`4` اختبارات وحدة + `1` اختبار HTTP على PG17)*: إغلاق الجلسة المطرودة عند سقف 5 جلسات، التمديد المنزلق وسقف 30د، تزامن `PollEventsAsync` + `PushCode`، وأكواد HTTP `400` / `409` / `404` / `403`.
- **تحديث اختبارين قديمين في `StockItemTests.cs`:** توافق `Receiving_the_same_draft_twice_returns_the_same_items` (`IdempotencyKey`) و`An_old_slug_keeps_leading_to_the_renamed_item_and_is_never_given_to_another_item` (سيريال فريد للوحدة الثانية) مع قواعد Phase 03.
- **الأدلة التشغيلية النهائية (`phases/phase-04/verification-results.md`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s)`, `0 Error(s)`)**.
  - اختبارات الخلفية المُنفَّذة: **`384 / 385 PASS`** (`16/16` جديدة + `146/146` وحدة وعقد وأخطاء + `85/85` PG17 Batch 1 + `137/138` PG17 Batch 2؛ الفشل الوحيد في `WarrantyTests.cs:173` ناتج عن استلام وحدتين بنفس السيريال `SN-SHARED-9` مقابل قاعدة تفرد السيريال من Phase 03 وموثّق لمتابعة Phase 08 دون تعديله في Phase 04).
  - `@mas/api-client`: `generate + tsc 0 + 5/5` · `@mas/web` قراءة فقط (`0` تعديلات في `apps/web/`): `tsc 0`, `eslint --max-warnings 0` (`0`), **`1,092 / 1,092` PASS** · `git diff --check`: `exit 0`.
- **الحالة:** `FIXED` — تمت جولة **Independent QA** وملحق المالك (`§15` أدناه).

---

## 15. نتائج التحقق المستقل لـ Phase 04 وملحق قرارات المالك `P04-DEC-01..03` (Neon Extra — 2026-12-19 — `VERIFIED`)

- **آلية التشغيل المستقلة المعزولة:** مشغّل xUnit v2 داخل العملية (`QaXunitRunner` خارج المستودع لتجاوز `Win32Exception 5` في `testhost`) + Docker Desktop `29.9.2` وحاويات `postgres:17-alpine` مؤقتة (`PORT_5432_OPEN=False` وقاعدة المتجر `5543` غير ممسوسة).
- **أ) نتائج خط الأساس (قبل أي تعديل على تسليم High):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `33.94s`)**.
  - اكتشاف `1,499` حالة عبر `147` فئة (`0` محذوفات أو تحققات مُضعَفة)؛ تشغيل **`436 / 437 PASS`** (`Baseline Batch 1: 207/207` + `Baseline Batch 2: 229/230`؛ الفشل الوحيد السابق `WarrantyTests.cs:173` / `P08-TEST-01`).
  - اكتُشفت `5` عيوب مؤكدة في خط الأساس (`P04-QA-01..05`).
- **ب) ملف الاختبار الجديد المضاف في جولة Independent QA والملحق:**
  - `Phase04IndependentQaAndOwnerAddendumTests.cs` *(جديد — `6` اختبارات PG17+HTTP شاملة)* + توسيع `StoreSettingsRulesTests.cs` (`1,499 → 1,505` حالة عبر `148` فئة):
    1. `P04_DEC_01_and_02_setting_toggle_strict_enforcement_permissions_and_historical_immutability` (تبديل `requireSerialOrReasonOnDelivery` بين فتح الطلب والتسليم، `HasPendingModelChanges() == false` لـ `RetailDbContext` و`StorefrontDbContext`، `403` للكاشير على `PUT /units/{id}/serial` و`Delivery` و`/settings`، `409 SERIAL_REASON_REQUIRED` + `missingUnitIds` + ترجمة فصحى، `[null]` → `400` ومحارف التحكم → `400`، فصل `notes`، إعادة المحاولة، وثبات الفواتير التاريخية).
    2. `P04_DEC_01_strict_mode_covers_delivery_pos_duplicate_units_and_reserved_and_display_only_builds` (التغطية الصارمة عبر Pickup وDelivery وPOS والوحدات المكررة والتراجع الكامل عند سبب جزئي وتجميعات `Reserved` و`DisplayOnly`).
    3. `P04_DEC_03_pos_preview_hasMissingSerials_covers_fifo_builds_split_privacy_and_allocation_drift` (FIFO، سطور مكررة، `DisplayOnly` + سطر منفصل، `Reserved` وتفكيك `Split` دون الأجزاء الراجعة، صفر حجز/تعديل مخزون، صفر تسريب سيريال/تكلفة، وتغيّر الوحدة بين المعاينة والتسليم بالاتجاهين).
    4. `P04_QA_01_concurrent_delivery_and_serial_edit_are_linearizable_with_matching_invoice_and_warranty` (`5` جولات `Task.WhenAll` تثبت التطابق التام بين الوحدة ولقطة الفاتورة والضمان).
    5. `P04_QA_02_pre_delivery_serial_edit_works_after_return_and_resale_to_an_earlier_created_order` (مرتجع مفحوص ثم إعادة بيع لطلب أقدم إنشاءً مع الحفاظ على سيريال الفاتورة القديمة).
    6. `P04_QA_03_and_04_display_only_quote_lists_planned_parts_and_fifo_and_detail_unit_order_are_deterministic` (عرض سعر `DisplayOnly`، كاسر تعادل FIFO `(ReceivedAtUtc, Id)` بعد تحديث MVCC، وترتيب `AdminOrderDetailView.units`).
- **ج) الأدلة التشغيلية النهائية بعد آخر تعديل (`phases/phase-04/independent-qa/03-verification-and-verdict.md`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `42.52s`)**.
  - **`448 / 448 PASSED` (`0 Failed`, `0 Skipped`)** عبر `27` فئة اختبار (`Batch 1: 22/22` + `Batch 2: 271/271` شاملة `ApiContractTests 4/4` و`ApiErrorCatalogTests 6/6` و`PermissionLiteralsTests 1/1` + `Batch 3A: 86/86` + `Batch 3B: 69/69`).
  - `@mas/api-client`: `npm run typecheck` (`generate` + `tsc --noEmit`: `0`) + `5 / 5 PASS` · `git diff --check`: `exit 0` (`0` تعديلات في `apps/web/` ولم تُشغَّل عمليات بناء الواجهة).
- **الحالة:** **`VERIFIED` للباك إند وعقد API و`@mas/api-client` (جاهز للربط مع Codex `A10`؛ توقف تام قبل Phase 05)**.

---

## 16. نتائج تنفيذ وإغلاق فجوات Phase 05 — التسعير والعروض (`DEC-02`)، الكوبونات، السلة (`DEC-06`)، وPC Builder (Neon Extra — 2026-12-19 — `FIXED` بانتظار `Independent QA`)

- **آلية التشغيل المعزولة:** مشغّل xUnit v2 داخل العملية مؤقت خارج المستودع (لتجاوز `Win32Exception 5` في `testhost` على Windows، وحُذف بعد الانتهاء) + Docker Desktop `29.9.2` وحاويات `postgres:17-alpine` مؤقتة (`PORT_5432_OPEN=False` وقاعدة المتجر `5543` غير ممسوسة).
- **ملفات الاختبار الجديدة المُضافة (`+4` ملفات / `+16` اختبار PG17+HTTP → إجمالي الاكتشاف `1,505 → 1,521` حالة، `0` اختبارات محذوفة أو مُضعَفة):**
  1. `Phase05PricingAndOffersTests.cs` *(`4` اختبارات PG17+HTTP)*: ترقية `M81 → M82` + `HasPendingModelChanges() == false` وعدم اختراع تاريخ للطلبات القديمة؛ ثبات لقطة `DEC-02` عبر الكتالوج والتفاصيل وعرض السعر والدفع والفاتورة والمرتجعات والتحليلات (`P05-BUG-01..06`)؛ إخفاء الأهداف وحراس النشر والصلاحيات المخصصة؛ و`P05-BUG-12`.
  2. `Phase05CouponsTests.cs` *(`5` اختبارات PG17+HTTP)*: حدود التوقيت والتقريب والتداخل مع العروض وحراس السعة (`P05-BUG-10`)؛ منع السطر السالب (`P05-BUG-07`)؛ تزامن `Task.WhenAll` على PostgreSQL 17 لآخر استخدام وتكرار العميل بصيغ هاتف متعددة وسباقات الإنشاء والحذف (`P05-BUG-08`)؛ تراجع POS وإلغاء العميل وانتهاء الحجز التلقائي؛ والصلاحيات المخصصة وإخفاء المبالغ (`P05-BUG-09`).
  3. `Phase05CartAndDec06Tests.cs` *(`3` اختبارات PG17+HTTP)*: `DEC-06` فقد شرط الباقة وإعادة تسعير السطور الباقية وحذف `InBuild`-only وحظر `400 BUNDLE_CONDITION_LOST`؛ عدم تسريب المخفي وقص الكميات وحد العرض والعروض والكوبون القراءة-فقط والحد الأدنى للطلب؛ وحارس `expectedSubtotal -> 409 PRICE_CHANGED` دون استهلاك الكوبون ثم النجاح بعد إعادة التأكيد.
  4. `Phase05PcBuilderTests.cs` *(`4` اختبارات PG17+HTTP)*: اتساق العروض النشطة (`P05-BUG-14`) عبر `/options`/`/check`/`/saved`/`/quote`/`/cart`/`/orders` وكشف تغيّر السعر؛ التمييز بين التحذير والمنع والمواصفات الفارغة ومنع `InBuild`-only (`P05-BUG-15`, `P05-BUG-17`)؛ سقف `Available` في `/from-build` (`P05-BUG-18`)؛ والأقسام المزالة والقيم غير الصالحة وعزل التجميعات الخاصة وصلاحيات المراجعة المخصصة (`P05-BUG-19`).
- **الأدلة التشغيلية النهائية بعد آخر تعديل (`phases/phase-05/verification-results.md` — جولات محددة النطاق وليست تشغيلًا كاملًا لجميع الـ `1,521` حالة):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `49.16s`)**.
  - **Final Batch A (وحدة + عقد OpenAPI + ترجمة + صلاحيات — `12` فئة، بدون `UPDATE_API_CONTRACT`):** **`207 / 207 PASSED`** (`0 Failed`, `0 Skipped`, `8.29s`).
  - **Final Batch B (تكامل PG17 — `8` فئات شاملة كافة اختبارات Phase 05 و`Coupon`/`PriceOption`/`ReviewsAndOffers` وعدم الانحدار على `Phase04IndependentQaAndOwnerAddendumTests 6/6`):** **`32 / 32 PASSED`** (`0 Failed`, `0 Skipped`, `157.66s`).
  - **جولات انحدار إضافية على PG17 خلال الجلسة:** `BuilderTests + BuilderMigrationTests` (`36 / 36 PASSED`, `193.77s`) · `Sales + Invoice + Dashboard + Phase05Pricing` (`72 / 72 PASSED`, `261.05s`).
  - `@mas/api-client`: `npm run typecheck` (`openapi-typescript` `607.1ms` + `tsc --noEmit`: `0`) + `npm test` (`5 / 5 PASS`, `172.5ms`) · `git diff --check -- src/ tests/ packages/ docs/backend-review/`: `exit 0` (`0` تعديلات في `apps/web/` ولم تُشغَّل عمليات بناء الواجهة؛ البند السابق `P08-TEST-01` في `WarrantyTests.cs:173` مؤجّل لـ Phase 08).
- **الحالة:** **`FIXED` للباك إند وعقد API و`@mas/api-client` (بانتظار `Independent QA` قبل `VERIFIED`؛ Phase 04 تبقى `VERIFIED`؛ توقف تام قبل Phase 06)**.

---

## 17. نتائج تنفيذ واختبار ملحق القرارات التجارية للمرحلة الخامسة (`P05-DEC-01 .. P05-DEC-05` — Neon Extra — 2026-12-19 — `FIXED` بانتظار `Independent QA`)

- **آلية التشغيل المعزولة:** مشغّل xUnit v2 داخل العملية مؤقت خارج المستودع (`%TEMP%\mas-p05-xunit-runner`، أُزيل بالكامل بعد الانتهاء وتأكّد `Test-Path == False`) + Docker Desktop `29.9.2` وحاويات `postgres:17-alpine` مؤقتة (`PORT_5432_OPEN=False` وقاعدة المتجر `5543` غير ممسوسة).
- **ملفات الاختبار الجديدة المُضافة (`+2` ملفان / `+19` حالة → `1,521 → 1,540` حالة، ومواءمة `4` ملفات قائمة للقرارات المعتمدة فقط):**
  1. `Phase05AddendumUnitTests.cs` *(`13` اختبار وحدة نقي)*: `AllocationMath.AllocateEqual`، `OfferPriceFloor` (`allowBelowCost`), `OrderRules.TryPhone` (`+20 01...`/`0020 01...`), `PriceTierLabels` الهرمية، `CouponRules` (`AllowWithOffers`, `NotCombinableWithOffers`, `DiscountNotAllowed`), `PermissionCatalog.IsOwnerOnly("Sales.ApproveBelowCostOffer")`, و`OrderRules.EnsureWithBoardPrice` (1:1).
  2. `Phase05AddendumPostgreSqlTests.cs` *(`6` اختبارات PG17+HTTP شاملة التزامن والترحيلات)*: ترقية `M70→M71` (`Identity` مع دور `Owner` مسبق)، `M76→M77` (`Storefront`), `M82→M83` (`Retail`) + `HasPendingModelChanges() == false`؛ `P05-DEC-01` (عروض POS وإعفاء السقف وتجميد الفاتورة وحارس انتهاء العرض `409`)؛ `P05-DEC-03` (أفضل سعر + منع التداخل افتراضيًا + التفعيل + حد التكلفة + تقريب `3×100` + إخفاء التكلفة + مرتجع جزئي على طلب عرض+كوبون)؛ `P05-DEC-03` (عرض المالك بخسارة: `OwnerOnly`, `below-cost-preview`, Step-Up, `Offer.BelowCostApproved`, عزل الكوبون/الكاشير/Restock/تعديل العرض)؛ `P05-DEC-04` (ضيف بلا بريد، 4 صيغ هاتف، حساب مسجل، عزل الكاشير في POS، تغيّر الهاتف في Cart وPOS، تزامن 6 خيوط PG17، فشل `409`/إعادة محاولة/إلغاء)؛ و`P05-DEC-05` (`WithBoard` 1:1 تقسيم/منع + تسميات هرمية عربي/إنجليزي + فصل المنتج + رجوع صريح للموروث).
- **الأدلة التشغيلية النهائية بعد آخر تعديل (`phases/phase-05/verification-results.md §5` — جولات محددة النطاق وليست تشغيلًا كاملًا لجميع الـ `1,540` حالة):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `43.88s`)**.
  - **Batch A (وحدة + عقد OpenAPI + ترجمة + صلاحيات — `18` فئة، بدون `UPDATE_API_CONTRACT`):** **`344 / 344 PASSED`**.
  - **Batch B (كامل فئات Phase 05 الأساسية + الملحق على PG17 — `5` فئات):** **`22 / 22 PASSED`** (`132.44s`).
  - **Batch C (عدم الانحدار الأساسي على Retail/Storefront/Builder PG17 — `8` فئات):** **`100 / 100 PASSED`** (`324.51s`).
  - **Batch D (الصلاحيات والأمان والتدقيق والداشبورد والشركاء والعمولات وPhase 04 PG17 — `9` فئات):** **`58 / 58 PASSED`** (`240.46s`).
  - **الإجمالي المنفَّذ بعد آخر تعديل:** **`524 / 524 PASSED`** (`40` فئة xUnit، `0 Failed`, `0 Skipped`) + `@mas/api-client` (`openapi-typescript` + `tsc --noEmit 0` + **`5 / 5 PASS`**) + `git diff --check` (`0` أخطاء).
- **الحالة:** **`FIXED`** *(بانتظار `Independent QA` قبل `VERIFIED`؛ توقف تام قبل Phase 06)*.

---

## 18. نتائج التحقق المستقل وضمان الجودة لـ Phase 05 (الأساسية + ملحق `P05-DEC-01..05` — Neon Extra — 2026-12-19 — `FIXED` / `NOT VERIFIED`)

- **آلية التشغيل المستقلة المعزولة:** مشغّل xUnit v2 داخل العملية مؤقت خارج المستودع (`%TEMP%\qa-p05-xunit-runner`، أُزيل بالكامل بعد الانتهاء `TempRunnerExists=False`, `TempSchemaExists=False`) + Docker Desktop `29.9.2` وحاويات `postgres:17-alpine` مؤقتة (`PORT_5432_OPEN=False` وقاعدة المتجر `5543` غير ممسوسة، `0` حاويات متبقية).
- **تدقيق الاختبارات القديمة:** `0` اختبارات محذوفة أو مُضعَفة (`git diff` أكّد تقوية `PriceOptionTests.cs` و`SalesTests.cs` فقط لفرض `400` بلا لوحة وفق `P05-DEC-05`).
- **ملفات الاختبارات المستقلة الجديدة المُضافة (`+2` ملفان / `+12` اختبار تكامل PG17+HTTP مع مصانع `AddAuditedDbContextFactory` الحقيقية → اكتشاف `1,540 → 1,552` حالة عبر `156` فئة):**
  1. `Phase05IndependentCoreQaTests.cs` *(`7` حالات — `3 PASS`, `4 FAIL`)*: ترقية `M71/M77/M82/M83` على قاعدة جديدة وترقية بيانات قديمة (`PASS`)؛ باقة 1 تطابق الأسعار عبر جميع المسارات + POS `salePrice=null` مقابل `salePrice == shownPrice` + حدود `[Starts, Ends)` + ثبات اللقطة بعد تعديل/إلغاء العرض (`PASS`)؛ باقة 2 حظر منح `Sales.ApproveBelowCostOffer` لدور مخصص + بقاء العرض `Draft` بعد الاعتماد + ثبوت `security_audit_events` + `audit_entries` معًا + رصد `PartnerEarnings` (`PASS`)؛ و`4` اختبارات إعادة إنتاج عيوب حقيقية فاشلة: `Defect_P05_QA_01`, `Defect_P05_QA_01b`, `Defect_P05_QA_02`, `Defect_P05_QA_03`.
  2. `Phase05IndependentFlowAndDownstreamQaTests.cs` *(`5` حالات — `4 PASS`, `1 FAIL`)*: باقة 3 (`MinOrderTotal` على الصافي غير المشمول بالعرض + ضيف ببريد فارغ و`0` حسابات + `ReevaluatedForPhone` عند ثبات الإجمالي + `409 PRICE_CHANGED` بصفر أثر في DB — `PASS`)؛ باقة 4 (سباق 4 POS + سباق 4 تأكيد أونلاين + سباق 6 Online+POS `MaxUses=1` + إلغاء العميل وانتهاء الحجز التلقائي + ثبات `DbCounts` للمعاينات — `PASS`)؛ باقة 5 (تمييز `WithBoard` عن `InBuild` + تعطيل الصنف لخيار القسم + حدود طاقة `80%`/`81%`/`0W` و`---` وحد `3` SSD ومجتمع/خصوصية/مراجعة/تفاعل/مشاهدات/إزالة القسم — `PASS`)؛ باقة 6 (المرتجع الجزئي بحد الصافي `630` + تطابق `BusinessReport`/`Dashboard` قبل وبعد الانتهاء والمرتجع + `CommissionRules` بلا اختراع `P05-FIN-02/03` — `PASS`)؛ واختبار إعادة إنتاج العيب `Defect_P05_QA_04` (`FAIL`).
- **الأدلة التشغيلية المستقلة (`phases/phase-05/independent-qa.md` — جولات محددة النطاق وليست تشغيلًا كاملًا لـ `1,552` حالة):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `39.08s`)**؛ وإعادة البناء بعد الاختبارات الجديدة: **PASS (`0 Warning(s), 0 Error(s)`, `15.44s`)**.
  - **إعادة تشغيل خط الأساس الموثق (`41` فئة فريدة):** **`558 / 558 UNIQUE PASSED`** (`Batch A: 344/344` · `Batch B: 22/22` · `Batch C: 134/134` شاملة `BuilderTests 34/34` · `Batch D: 58/58`).
  - **الاختبارات المستقلة الجديدة (`2` فئتان / `12` حالة PG17):** **`7 PASS`** + **`5 FAIL`** (إثبات عملي لـ `P05-QA-01`, `P05-QA-01b`, `P05-QA-02`, `P05-QA-03`, `P05-QA-04`).
  - **`@mas/api-client` (نسخة مؤقتة فقط دون تعديل `packages/`):** `ApiContractTests 4/4` · تطابق `SHA-256` `100%` لـ `schema.d.ts` · `tsc --noEmit` (`0`) · `npm test` (`5 / 5 PASS`).
- **الحكم:** **`NOT VERIFIED` (تبقى Phase 05 بحالة `FIXED` — محجوزة بالمانعين `P05-QA-01` و`P05-QA-02` + `P05-QA-03`/`04`؛ توقف تام قبل Phase 06)**.

---

## 19. نتائج دفعة الإصلاح `repair-01` لـ Phase 05 (إغلاق `P05-QA-01..04` + `OBS-02` + تنفيذ `P05-FIN-01..03` — Neon Extra — 2026-12-19 — `FIXED` بانتظار إعادة التحقق المستقل)

- **آلية التشغيل المعزولة:** مشغّل xUnit v2 داخل العملية مؤقت خارج المستودع (`%TEMP%\p05-repair-xunit-runner`، أُزيل بالكامل بعد الانتهاء `TempRunnerExists=False`) + Docker Desktop وحاويات `postgres:17-alpine` مؤقتة معزولة (قاعدة المتجر `5543` غير ممسوسة، `0` تعديلات في `apps/web/`).
- **ملف الاختبار الجديد المضاف (`+1` ملف / `+7` اختبارات تكامل PG17+HTTP مع `AddAuditedDbContextFactory` → اكتشاف `1,552 → 1,559` حالة عبر `157` فئة، `0` اختبارات محذوفة):**
  - `Phase05RepairTests.cs` *(`7` حالات — `7 / 7 PASS`)*:
    1. `P05_QA_01_scopeHash_is_mandatory_and_rejects_cost_unit_and_partner_drift_at_same_rowVersion_on_approve_and_publish`
    2. `P05_QA_02_online_confirmation_handles_concurrent_restock_cost_rise_coupon_isolation_and_retry_cleanly`
    3. `P05_QA_03_builder_check_quote_and_cart_agree_across_valid_mixed_cost_and_partial_below_cost_multi_unit_offers`
    4. `P05_QA_04_and_OBS_02_cart_preserves_reasons_separately_and_together_and_does_not_flag_withBoard_on_pure_inBuild_loss`
    5. `P05_FIN_01_store_absorbs_below_cost_promotional_loss_for_partner_unit_while_preserving_regular_loss_sharing`
    6. `P05_FIN_02_partial_returns_breaking_MinOrderTotal_WithBoard_and_InBuild_refund_exact_net_without_repricing_clawback_or_double_refund`
    7. `P05_FIN_03_sale_fixed_commission_accrues_only_when_completed_and_fully_paid_even_on_below_cost_offer_and_reverses_on_return`
- **مواءمة توقّع سياسة ما قبل القرار فقط:** حُدّث توقّع واحد فقط في `Phase05IndependentCoreQaTests.cs` (`Independent_Pkg2`، الأسطر `723–731`) ليعكس قرار المالك المعتمد `P05-FIN-01` (المتجر يتحمّل 100% من الخسارة الترويجية بدل `-50` على الشريك)، وبقيت اختبارات العيوب الخمسة (`Defect_P05_QA_01`, `01b`, `02`, `03`, `04`) بلا أي تعديل.
- **الأدلة التشغيلية النهائية بعد آخر تعديل (`phases/phase-05/repair-01.md` — جولات محددة النطاق وليست تشغيلًا كاملًا لجميع الـ `1,559` حالة):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `38.20s`)**.
  - **إعادة تشغيل خط الأساس الموثّق (`41` فئة من `independent-qa.md §3.2`):** **`558 / 558 UNIQUE PASSED`** (`Batch A: 344/344` في `6.52s` · `Batch B: 22/22` في `128.91s` · `Batch C: 134/134` في `487.45s` · `Batch D: 58/58` في `214.16s`).
  - **مجموعة التحقق المستقل (`2` فئتان / `12` حالة PG17):** **`12 / 12 UNIQUE PASSED`** (`79.62s` — مقارنةً بـ `7 PASS, 5 FAIL` قبل الإصلاح؛ كل اختبارات العيوب الـ 5 تحوّلت `FAIL → PASS`).
  - **مجموعة الإصلاح الجديدة (`1` فئة / `7` حالات PG17):** **`7 / 7 UNIQUE PASSED`** (`51.46s`).
  - **الإجمالي الخلفي المُنفَّذ بعد آخر تعديل (`44` فئة):** **`577 / 577 UNIQUE PASSED`** (`0 Failed, 0 Skipped, 0 Errors`).
  - **`@mas/api-client` وعقد OpenAPI:** `ApiContractTests` (بلا `UPDATE_API_CONTRACT`): **`4 / 4 PASS`** · `npm run generate -w @mas/api-client` (`469.6ms`) · `tsc --noEmit` (`exit 0`) · `npm test -w @mas/api-client` (**`5 / 5 PASS`**, `165.49ms`) · `git diff --check -- src/ tests/ packages/ docs/backend-review/`: `exit 0`.
- **الحالة:** **`FIXED`** *(بانتظار إعادة التحقق المستقل قبل أي `VERIFIED`؛ توقف تام قبل Phase 06)*.

---

## 20. نتائج إعادة التحقق المستقل بعد `repair-01` لـ Phase 05 (Neon High — 2026-12-19 — `FIXED` / `NOT VERIFIED`)

- **آلية التشغيل المعزولة:** نسخة عمل مؤقتة كاملة (`%TEMP%\neon-p05-reverify\work` شاملة الملفات غير المتتبعة دون `.env`/`apps/web`/`.git`) + مشغّل xUnit v2 داخل العملية (`%TEMP%\neon-p05-reverify\runner`, تسلسلي `MaxParallelThreads=1`) + حاويات `postgres:17-alpine` معزولة جديدة لكل تشغيل عبر Testcontainers (`PORT_5432_OPEN=False`، قاعدة المتجر `5543` وحاويات Codex لم تُمس، وأُزيلت النسخة المؤقتة والمشغّل `TempDirExists=False`).
- **البناء النظيف واكتشاف xUnit (النسخة المعزولة):** `dotnet build HARDWARE_STORE.slnx --no-incremental` → **PASS (`0 Warning(s), 0 Error(s)`, `31.04s`)** · الاكتشاف: **`1,559` حالة فريدة (`157` فئة؛ `0` محذوف)**.
- **نتائج العقد والعميل (مفصولة عن الاختبارات الفريدة وبلا إعادة توليد داخل مجلد العمل):**
  - `ApiContractTests` (بلا `UPDATE_API_CONTRACT`): **`4 / 4 PASS`**.
  - `OfferBelowCostApprovalRequest.required`: `reason,rowVersion,scopeHash` · توليد مؤقت بـ `openapi-typescript 7.13.0` → **`SHA-256 100% MATCH`** (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) · `tsc --noEmit` (`exit 0`) · `@mas/api-client` unit (`node --test`): **`5 / 5 PASS`** (`211.23ms`).
- **إعادة تشغيل حزم المستودع (`44` فئة = `573` وظيفي + `4` عقد = `577` فريد — جولات محددة النطاق وليست تشغيلًا كاملًا لـ `1,559` حالة):**
  - خط الأساس (`40` فئة وظيفية + `1` عقد = `41` فئة): **`558 / 558 UNIQUE PASSED`** (`Batch A: 340` وظيفي + `4` عقد = `344` في `5.63s` · `Batch B: 22/22` في `139.04s` · `Batch C: 134/134` في `516.01s` · `Batch D: 58/58` في `216.26s`).
  - مجموعة التحقق المستقل (`2` فئتان PG17): **`12 / 12 UNIQUE PASSED`** (`103.84s` — جميع اختبارات العيوب الخمسة `PASS` بلا تخفيف، وتوقّع `Independent_Pkg2:723-731` مبرّر بـ `P05-FIN-01`).
  - مجموعة الإصلاح (`1` فئة PG17 `Phase05RepairTests`): **`7 / 7 UNIQUE PASSED`** (`55.19s`).
- **حالات التحقق الإضافية المستقلة (أُضيفت مؤقتًا داخل النسخة المعزولة فقط دون تعديل `tests/` في المستودع — `7` حالات PG17+HTTP في `53.37s`):** **`5 PASS, 2 FAIL`**:
  - **نجحت (`5`):** `Reverify_01` (البيانات القديمة `Guid[]`/v1 hash + صلاحيات الأدوار المخصصة + `scopeHash` فارغ)، `Reverify_02` (انتهاء نافذة العرض طبيعيًا مقابل `/unpublish`)، `Reverify_03` (`P05-FIN-01` خسارة مختلطة ترويجية `-100` + مصروف مباشر `150` → `-60` فقط على الشريك)، `Reverify_04` (`P05-FIN-02` مرتجع جزئي متكرر `[966.67, 966.67, 966.66] = 2900.00`)، و`Reverify_05` (`P05-FIN-03` اتفاق `PurchaseLineId` + عكس بعد صرف جزئي `30/75`).
  - **أخفقت وأثبتت خللَين ماليَّين حاجزَين في `P05-FIN-03` (`2`):** `Reverify_06a` (`P05-REVERIFY-01`: `Expected: 50`, `Actual: 100.00` — استحقاق دائم لوحدة أُرجعت وفُحصت على طلب `Delivered` قبل `CompleteOrderAsync`)، و`Reverify_06b` (`P05-REVERIFY-02`: `Expected: 0`, `Actual: 50.00` — تجديد تلقائي لنفس اتفاق `SaleFixedAmount` عند إعادة بيع الوحدة المرتجَعة بالمخالفة لـ `09-purchasing-commissions.md:63`).
- **الحكم:** **`FIXED` (`NOT VERIFIED`)** — إيقاف الاعتماد وتسليم الدليل إلى Neon Extra لإصلاح `repair-02`؛ توقف تام قبل Phase 06 (راجع [`phases/phase-05/independent-reverification.md`](phases/phase-05/independent-reverification.md)).

---

## 21. نتائج دفعة الإصلاح الثانية `repair-02` لـ Phase 05 (إغلاق `P05-REVERIFY-01` و`P05-REVERIFY-02` في `P05-FIN-03` — Neon Extra — 2026-12-19 — `FIXED` بانتظار إعادة تحقق مستقل جديدة من High)

- **آلية التشغيل المعزولة:** نسخة عمل مؤقتة كاملة (`%TEMP%\neon-p05-repair02\work` متطابقة بـ `SHA-256 100%` مع الملفات الـ `5` المنقولة للمستودع) + مشغّل xUnit v2 داخل العملية (تسلسلي `MaxParallelThreads=1`) + حاويات `postgres:17-alpine` معزولة عبر Testcontainers (`0` لمس لقاعدة المتجر `5543` أو `apps/web/` أو `packages/api-client/`؛ وأُزيلت النسخة المؤقتة والمشغّل بالكامل `TempDirExists=False`).
- **إثبات الفشل قبل أي تعديل إنتاجي (`4` اختبارات PG17+HTTP دائمة جديدة في `Phase05RepairTests.cs`):** **`0 / 4 PASS` (`4 FAIL` في `35.52s`)** — أثبتت عمليًا `P05-REVERIFY-01` (`Expected: 50 / 1 entry`, `Actual: 100.00 / 2 entries`), `P05-REVERIFY-02` (`Expected: Outstanding=0 / 2 entries`, `Actual: 50.00 / 3 entries`), سطر الشراء متعدد الوحدات (`Expected: 50 / 1`, `Actual: 100.00 / 2`), وقبول إنشاء اتفاق لوحدة `PendingInspection` (`Expected: 409`, `Actual: 201`).
- **الاختبارات الدائمة المضافة في `repair-02` (`+5` حالات جديدة → اكتشاف `1,559 → 1,564` عبر `157` فئة؛ `0` اختبارات محذوفة أو مُضعَفة):**
  1. `CommissionRulesTests.cs` *(`+1` اختبار وحدة نقي `10 → 11`)*: `Sale_fixed_eligibility_blocks_same_order_returns_prior_accruals_and_pre_return_agreements_while_allowing_new_explicit_and_other_units`.
  2. `Phase05RepairTests.cs` *(`+4` اختبارات تكامل PG17+HTTP `7 → 11`)*:
     - `P05_REVERIFY_01_return_inspected_before_order_completion_accrues_only_unreturned_units_and_preserves_rejected_returns` (مرتجع جزئي قبل الإكمال، مرتجع كلي يحوّل لـ `Refunded` + `409`، مرتجع كلي للوحدات بطلب توصيل يبقى `Paid` → `0`، ومرتجع مرفوض `Rejected` يحفظ الأهلية).
     - `P05_REVERIFY_02_resold_returned_unit_never_renews_prior_agreement_across_pre_payout_post_payout_and_pre_completion_returns_while_allowing_new_explicit_agreement` (إعادة البيع بعد عكس قبل الصرف، بعد صرف جزئي `ReversedAfterPayoutReview`، بعد مرتجع قبل الإكمال بلا قيود سابقة على ساعة مجمّدة، نجاح اتفاقين جديدين صريحين مستقلين على نفس الساعة المجمّدة وعدم تجديدهما بعد مرتجع ثانٍ، وبقاء الأهلية بعد إلغاء طلب قبل الإكمال).
     - `P05_REVERIFY_01_and_02_purchase_line_multi_unit_agreement_isolates_returned_unit_preserves_other_units_and_keeps_other_bases_untouched` (سطر شراء حقيقي بـ 3 وحدات `PurchaseLineId`: عزل الوحدة المرتجَعة في الطلب 1 والطلب 2، بقاء الوحدتين الأخريين مؤهلتين، قبول اتفاق وحدة جديد صريح `35` فقط دون `50+35`، وعدم المساس بـ `PurchaseNetPercent`/`SaleNetPercent`/`PurchaseProfitPercent`).
     - `P05_REVERIFY_interleaving_completion_inspection_rejection_collection_retries_and_atomicity` (رفض إنشاء اتفاق لوحدة `PendingInspection` بـ `409`، تأجيل الاستحقاق لـ `PendingInspection` وقت الإكمال ← `0` عكس عند الفحص أو استحقاق ذري عند الرفض `RejectReturnAsync`، تداخل التحصيل الجزئي مع المرتجع قبل الإكمال، إعادة المحاولة، وسباقات `Task.WhenAll` بين `Complete` و`Inspect` و`Complete ×2`).
- **نتائج التحقق النهائي بعد آخر تعديل (`phases/phase-05/repair-02.md` — جولات محددة النطاق `44` فئة وليست تشغيلًا كاملًا لجميع الـ `1,564` حالة، مع الفصل الصريح عن حالات High المؤقتة الـ `7`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `35.14s`)** · الاكتشاف: **`1,564` حالة فريدة (`157` فئة؛ `+5` جديد، `0` محذوف)**.
  - **العقد والعميل (مفصولان، قراءة فقط داخل المستودع):** `ApiContractTests` (بلا `UPDATE_API_CONTRACT`): **`4 / 4 PASS`** (`6.15s`) · `schema.d.ts` `SHA-256 100% MATCH` (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) · `tsc --noEmit` (`exit 0`) · `@mas/api-client` (`node --test`): **`5 / 5 PASS`** (`153.97ms`).
  - **الحزم الخلفية المحددة (`44` فئة = `577` سابقة + `5` جديدة = `582 / 582 UNIQUE PASS`, `0 Failed, 0 Skipped, 0 Errors`):**
    - `ApiContractTests (1)`: **`4 / 4 PASS`** (`6.15s`)
    - `Batch A (17)`: **`341 / 341 PASS`** (`1.21s` — `340` سابق + `1` جديد `CommissionRulesTests`)
    - `Batch B (5)`: **`22 / 22 PASS`** (`126.05s`)
    - `Batch C (9)`: **`134 / 134 PASS`** (`456.25s`)
    - `Batch D (9)`: **`58 / 58 PASS`** (`213.75s`)
    - `Independent QA (2)`: **`12 / 12 PASS`** (`79.46s`)
    - `Phase05RepairTests (1)`: **`11 / 11 PASS`** (`78.53s` — `7` `repair-01` + `4` `repair-02`)
  - **حالات التحقق المؤقتة السبع (`Phase05ReverificationTests` من `independent-reverification.md`):** غير موجودة في المستودع ومفصولة عن الـ `582`، وتم تضمين حالتَي الإخفاق (`Reverify_06a`/`06b`) وتوابعهما دائمًا ضمن الـ `+5` الجديدة أعلاه.
- **الحالة:** **`FIXED` (`NOT VERIFIED`)** — بانتظار **إعادة تحقق مستقل جديدة من Neon High** ثم موافقة المالك قبل Phase 06.

---

## 22. نتائج إعادة التحقق المستقل الثانية بعد `repair-02` لـ Phase 05 (Neon High — 2026-12-19 — `FIXED` / `NOT VERIFIED`)

- **آلية التشغيل المعزولة:** نسخة عمل مؤقتة مستقلة (`%TEMP%\neon-p05-reverify02\work`, مطابقة `SHA-256 100%` لملفات `repair-02` الـ `5`) + مشغّل xUnit v2 داخل العملية (تسلسلي `MaxParallelThreads=1`) + حاويات `postgres:17-alpine` مؤقتة عبر Testcontainers (`0` لمس لقاعدة المتجر `5543` أو حاوية Codex؛ `TempDirExists=False`, `GIT_DIFF_CHECK_EXIT=0`).
- **البناء والعقد واكتشاف xUnit (قراءة فقط ضد المستودع):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s), 0 Error(s)`, `44.19s`)** · الاكتشاف: **`1,564` حالة فريدة (`157` فئة؛ `0` محذوف)**.
  - `ApiContractTests` (بلا `UPDATE_API_CONTRACT`): **`4 / 4 PASS`** (`5.94s`) · `schema.d.ts` `SHA-256 100% MATCH` (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) · `tsc --noEmit` (`exit 0`) · `@mas/api-client` (`node --test`): **`5 / 5 PASS`** (`231.38ms`).
- **حزم المستودع المُعاد تشغيلها (`27` فئة ذات تأثير مباشر أو مشترك = `443 / 443 UNIQUE PASS`، مع الاستفادة من أدلة `independent-reverification.md` و`repair-02.md` للفئات غير المتأثرة):**
  - `ApiContractTests (1)`: **`4 / 4 PASS`** (`5.94s`)
  - `Batch A — وحدة وحراس (17)`: **`341 / 341 PASS`** (`1.42s`)
  - `Phase05RepairTests (11) + SupplierCreditPartnerAndCommissionTests (4)`: **`15 / 15 PASS`** (`101.26s`)
  - `Phase05IndependentCoreQaTests (7) + Phase05IndependentFlowAndDownstreamQaTests (5)`: **`12 / 12 PASS`** (`81.88s`)
  - `Shared Impact PG17 Regression (5)`: `SalesPostgreSqlTests (39)`, `PartnerPostgreSqlTests (11)`, `BusinessReconciliationPostgreSqlTests (7)`, `RetailAuthorizationMatrixTests (8)`, `Phase05AddendumPostgreSqlTests (6)` → **`71 / 71 PASS`** (`232.81s`).
- **حالات التحقق المستقل الجديدة (`Phase05IndependentReverification02Tests` — مؤقتة بالنسخة المعزولة فقط، `6` حالات PG17+HTTP في `59.46s`):** **`5 PASS, 1 FAIL`**:
  - **نجحت (`5` — `IndepRV02_01..05`):** أغلقت مستقلًا **`P05-REVERIFY-01`** و**`P05-REVERIFY-02`** عبر المحاور 1–7 و9–10 شاملةً المرتجع اليدوي بـ `refund = 0`، الطلب المختلط والمرفوض والمعفى، الصرف الكامل والجزئي، استلام DEC-12 على دفعتين مع اتفاقَي سطر شراء و3 اتفاقات وحدة صريحة مستقلة، تساوي التوقيتات وتقاطع إكمال الطلبات، الصفوف التاريخية السابقة لـ `repair-02`، المتطابقات المحاسبية، `Complete+Reject`، `Inspect+Reject`، و`P05-FIN-01`/`02` وبقية أسس العمولات.
  - **أخفقت وأثبتت مانع تزامن مالي واحد (`1` — `IndepRV02_06`):** تزامن `CommissionService.PayoutBeneficiaryAsync` مع `ReturnService.InspectReturnAsync` على نفس الحساب النقدي `Cash` أنتج **`Npgsql.PostgresException: 40P01: deadlock detected`** (`HTTP 500 InternalServerError`) في **`4 / 4`** جولات تشغيل (**`P05-REVERIFY-03`**).
- **الحكم:** **`FIXED` (`NOT VERIFIED`)** — تسليم الدليل الجراحي إلى Neon Extra لدفعة `repair-03` قصيرة، وتوقف تام قبل Phase 06 (راجع [`phases/phase-05/independent-reverification-02.md`](phases/phase-05/independent-reverification-02.md)).

---

## 23. نتائج إعادة التحقق المستقل الثالثة بعد `repair-03` لـ Phase 05 (Neon High — 2026-12-19 — **`VERIFIED`**)

- **آلية التشغيل المعزولة:** نسخة عمل مؤقتة من الشجرة الحالية شاملة التعديلات المحلية والملفات غير المتتبعة (`%TEMP%\neon-p05-reverify03\work`, مطابقة `SHA-256 100%` لـ `ReturnService.cs`, `CommissionService.cs`, `MoneyLedger.cs`, `Phase05RepairTests.cs`, `openapi.v1.json`) + `dotnet test` + حاويات `postgres:17-alpine` مؤقتة عبر Testcontainers (`0` لمس لقاعدة المتجر `5543`؛ أُزيلت النسخة المؤقتة بالكامل `TempDirExists=False`).
- **البناء والعقد واكتشاف xUnit:**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s), 0 Error(s)`, `13.77s`)** · الاكتشاف: **`1,567` حالة فريدة** (`1,564` سابقة + `3` حالات `Phase05RepairTests.P05_REVERIFY_03` من `repair-03`؛ `0` محذوف أو مُضعَف).
  - `ApiContractTests` (بلا `UPDATE_API_CONTRACT`): **`4 / 4 PASS`** (`7.51s`) · `@mas/api-client` (قراءة فقط): `schema.d.ts` `SHA-256 100% MATCH` (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) · `tsc --noEmit` (`exit 0`) · `node --test`: **`5 / 5 PASS`** (`166.62ms`).
- **اختبار Codex `P05_REVERIFY_03` (منفرد في النسخة المعزولة):** **`3 / 3 PASS`** (`30.05s` · `0` `40P01` / `0` `500`).
- **التحقق المستقل الجديد (`Phase05IndependentReverification03Tests` — مؤقت بالنسخة المعزولة فقط، حُذف قبل تشغيل حزم المستودع، `6` حالات PG17+HTTP في `50.10s`):** **`6 / 6 PASS`** (`0` `40P01`, `0` `deadlock detected`, `0` `HTTP 500`):
  - `IndepRV03_01` (إعادة إنتاج `IndepRV02_06` غير المقيّد × `8` جولات عبر جلستين مستقلتين مع ضمان + شريك + عمولة): `rounds=8, overlapped=8, payoutWon=8, inspectWon=0, deadlocks=0` + تحقق كامل بعد إعادة المحاولة.
  - `IndepRV03_02 (payoutFirst: False & True)` (فرض السبق في الاتجاهين مع إثبات طابور `pg_locks` على `money_accounts` و`commission_beneficiaries` وبوجود ضمان + شريك + مخزون + عمولة + إعادة المحاولة): **`2 / 2 PASS`**.
  - `IndepRV03_03` (فشل الرد لعدم كفاية الرصيد `409` في حالتَي بعد الصرف وقبل الصرف شاملةً تراجع `PartnerAdjustment(-80)` المفرَّغ داخل المعاملة والضمان والمخزون والطلب والعمولة والاتفاق، ثم إعادة المحاولة بعد تغذية الرصيد): **`PASS`**.
  - `IndepRV03_04` (حالة `refundAmount = 0` منفردة برصيد خزنة `0` + `5` جولات متزامنة مع صرف `50` بتداخل فعلي `5/5`): **`PASS`**.
  - `IndepRV03_05` (تحقق عابر لتزامن صرف الشريك `80` مع فحص المرتجع `1000` على نفس الخزنة × `4` جولات بتداخل `4/4`): **`PASS`**.
- **حزم المستودع المُعاد تشغيلها (`19` فئة على النسخة المعزولة النقية، مع الاستفادة الموثقة من أدلة `independent-reverification.md` و`independent-reverification-02.md` للنطاق غير المتغير):**
  - `Batch 1 — العقد والوحدة والحراس (8 فئات)`: **`182 / 182 PASS`** (`5s` — `ApiContractTests 4`, `ApiErrorCatalogTests 6`, `PermissionLiteralsTests 1`, `CommissionRulesTests 11`, `MoneyRulesTests 18`, `OrderRulesTests 80`, `PartnerRulesTests 23`, `WarrantyRulesTests 39`).
  - `Batch 2 — Phase 05 والعمولات والإصلاح (5 فئات PG17)`: **`36 / 36 PASS`** (`2m 13s` — `Phase05RepairTests 14`, `SupplierCreditPartnerAndCommissionTests 4`, `Phase05IndependentCoreQaTests 7`, `Phase05IndependentFlowAndDownstreamQaTests 5`, `Phase05AddendumPostgreSqlTests 6`).
  - `Batch 3 — ارتدادات التأثير المشترك (5 فئات PG17)`: **`77 / 77 PASS`** (`2m 14s` — `SalesPostgreSqlTests 39`, `MoneyPostgreSqlTests 12`, `PartnerPostgreSqlTests 11`, `BusinessReconciliationPostgreSqlTests 7`, `RetailAuthorizationMatrixTests 8`).
  - **إجمالي الـ `18` فئة:** **`295 / 295 UNIQUE PASS`** (`0 Failed, 0 Skipped`).
  - `Batch 4 — WarrantyPostgreSqlTests (1 فئة PG17)`: **`18 / 19 PASS`, `1 FAIL`** (`46s`) — الفشل الوحيد هو البند القديم **`P08-TEST-01`** (`WarrantyTests.cs:173`: `SN-SHARED-9` مكرر مقابل قاعدة Phase 03، مؤجّل لـ Phase 08).
- **الحكم:** **`VERIFIED`** لنطاق الباك إند وعقد API و`@mas/api-client` في Phase 05 — توقف تام قبل Phase 06 بانتظار إذن المالك (راجع [`phases/phase-05/independent-reverification-03.md`](phases/phase-05/independent-reverification-03.md)).

---

## 24. نتائج تنفيذ وإغلاق فجوات Phase 06 — الطلبات الأونلاين والحجز والشحن والعربون والتتبع وبريد الطلب (Neon Extra — 2026-12-19 — **`FIXED`** بانتظار تحقق مستقل من Neon High)

- **آلية التشغيل المعزولة:** مشغّل xUnit v2 داخل العملية مؤقت خارج المستودع (`scratch\XunitRunner`, تسلسلي `MaxParallelThreads=1`, أُزيل بالكامل بعد الانتهاء `RUNNER_DIR_EXISTS=False`) + حاويات `postgres:17-alpine` مؤقتة عبر Testcontainers (`0` لمس لقاعدة المتجر `mohamedalistore-postgres-1` على `5543` أو `apps/web/` أو SMTP حقيقي).
- **ملفات الاختبار الدائمة الجديدة المضافة (`+5` ملفات / `+23` اختبار PG17+HTTP ← اكتشاف `1,567 → 1,590` حالة، `0` محذوف أو مُضعَف؛ كل عيب أُثبت فشله قبل التعديل ثم نجاحه بعده):**
  1. `Phase06Package1OnlineCheckoutTests.cs` (`6` حالات): سباق وتكرار `/orders` بـ `idempotencyKey` (جسم + ترويسة + `IDEMPOTENCY_KEY_CONFLICT` + كوبون `OncePerCustomer` + عدم تكرار البريد)، تعطيل `Pickup` في `/store/cart/evaluate` و`/orders`، تشديد `OrderRules.Email`، تعليم `AddressKey` بالقائمة السوداء، تطابق المعاينة والإنشاء مع عقد Phase 05، وترقية `M83 → M84` على بيانات قديمة مع `HasPendingModelChanges() == false`.
  2. `Phase06Package2ReservationTests.cs` (`4` حالات): سباقات تأكيد متزامنة من جلستي HTTP (`[B1, B2]` vs `[B2, B1]` ×6، `[S1, S2]` vs `[S2, S1]` ×8، `DisplayOnly`، `Copies=2` — `0` `40P01` / `0` `500` / `0` false-`409`)، عدم سرقة وحدة أُعيد بيعها عند إلغاء طلب أقدم، وتزامن انتهاء مهلة الحجز مع التجهيز/الإلغاء/تمديد المهلة وتصفير `ReservationExpiredAtUtc` عند `Shipped` وإعادة تفعيل `AutoRelease`.
  3. `Phase06Package3StatusesAndPermissionsTests.cs` (`4` حالات): مسار الشحن مقابل الاستلام، سياسة السيريال (`P04-DEC-01..02`) والطلبات القديمة (`legacy`) و`RowVersion` وتكرار الأمر وإلغاء العميل، منع إلغاء طلب `Delivered` به مرتجع (`409`)، حد ملاحظات `/complete` (`2000` → `400`)، ومصفوفة 5 أدوار مخصصة شاملة `GET /transfer-receipt` لـ `Finance.VerifyPayment` و`Sales.ApproveOrder`.
  4. `Phase06Package4PaymentsAndUpfrontTests.cs` (`5` حالات): سباق وإعادة محاولة تحصيل الدفعة بـ `idempotencyKey` (جسم + ترويسة + `IDEMPOTENCY_KEY_CONFLICT`)، مطابقة طريقة الدفع ونوع الخزنة (`400` بلا أثر جزئي)، حدود الخزنة والداشبورد وتقرير الأعمال والعمولة مع `Step-Up` ومنع الإلغاء مع `netPaid > 0` وتزامن `CompleteOrder`، حراس `Completed`/`Refunded`/`Waived`/مراجعة الإيصال وطول السبب/الملاحظات، وترقية `M84 → M85` مع `HasPendingModelChanges() == false`.
  5. `Phase06Package5TrackingAndEmailsTests.cs` (`4` حالات): حدود التتبع العام وتقنيع الهاتف وإخفاء PII/التكلفة/السيريال/التوكن وانتهاء `90` يومًا (`TimeProvider`) ومنع التقييم بعد الانتهاء (`409`) و`Cache-Control: no-store` وصمود استبدال الإيصال عند فشل حذف الملف القديم، `CustomerTimeline` لـ `CustomerCancelled` و`ReservationExpired:Released`، عزل ملكية العميل و`ViewAs` ومصفوفة تعتيم `4` أدوار، و`OrderEmails.SummaryOf` وتوقيت وصمت كل رسائل الطلب ودورة فشل/تراجع أُسّي/استعادة/`DeadLetter` بعد `5` محاولات في صندوق اختبار معزول.
- **الأدلة التشغيلية النهائية بعد آخر تعديل (`phases/phase-06/verification-results.md`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental -v:m`: **PASS (`0 Warning(s), 0 Error(s)`, `46.25s`)**.
  - **Batch 1 — وحدة وحراس وعقد OpenAPI (`10` فئات بدون `UPDATE_API_CONTRACT`):** **`176 / 176 PASS`** (`8.40s` — `ApiContractTests 4`, `ApiErrorCatalogTests 6`, `PermissionLiteralsTests 1`, `OrderRulesTests 80`, `OrderWhatsAppRulesTests 3`, `TrackingRulesTests 8`, `EmailLayoutTests 18`, `MoneyRulesTests 18`, `CommissionRulesTests 11`, `StoreChangesTests 27`).
  - **Batch 2 — كامل نطاق Phase 06 (`5` فئات PG17+HTTP):** **`23 / 23 PASS`** (`130.64s`).
  - **Batch 3 — الارتدادات المتأثرة (`14` فئة PG17):** **`144 / 144 PASS`** (`541.43s` — `Sales 39`, `Invoice 21`, `CustomerAdmin 14`, `Phase05Repair 14`, `Money 12`, `FavouritesAndNotifications 8`, `RetailAuthMatrix 8`, `BusinessReconciliation 7`, `IdentityEmailOutbox 5`, `Phase04Serials 5`, `FreeShipping 4`, `Phase05CartAndDec06 3`, `CashierRole 2`, `PreviewInitialization 2`).
  - **إجمالي الخلفية الفريد بعد آخر تعديل:** **`343 / 343 UNIQUE PASS`** (`0 Failed`, `0 Skipped`) عبر `29` فئة اختبار.
  - **`@mas/api-client`:** `schema.d.ts` `SHA-256 100% MATCH` (`0C9A6B151106A28C687616983DD96877A867884AC7573CAFBEFF16A3F0E44E68`), `tsc --noEmit` (`exit 0`), **`5 / 5 PASS`** (`159.12ms`).
  - **فحص الفروقات:** `git diff --check -- src/ tests/ packages/ docs/backend-review/` → **`exit 0`**.
- **الحالة:** **`FIXED`** *(بانتظار التحقق المستقل من **Neon High** قبل أي حكم `VERIFIED`؛ توقف تام قبل Phase 07)*.

---

## 25. نتائج التحقق المستقل لـ Phase 06 (Neon High — 2026-12-19 — **`VERIFIED`**)

- **آلية التشغيل المعزولة:** نسخة عمل مؤقتة مستقلة (`%TEMP%\p06-verify-worktree`, مطابقة `SHA-256 100%` لـ `33/33` ملف Phase 06 قبل وبعد التحقق، `TEMP_DIR_EXISTS=False`, `HASH_FILE_EXISTS=False`) + مشغّل xUnit v2 داخل العملية داخل المساحة المؤقتة + حاويات `postgres:17-alpine` مؤقتة عبر Testcontainers (`npipe://./pipe/dockerDesktopLinuxEngine`) + صندوق بريد اختبار في الذاكرة فقط (`0` لمس لقاعدة المتجر `5543` أو `apps/web/` أو SMTP حقيقي).
- **البناء والعقد والعميل (قراءة فقط ضد المستودع):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental -v:m`: **PASS (`0 Warning(s), 0 Error(s)`, `44.77s`)** · الاكتشاف: **`1,590` حالة فريدة** (`+23` من Phase 06، `0` محذوف).
  - `ApiContractTests` (بلا `UPDATE_API_CONTRACT`): **`4 / 4 PASS`** · `@mas/api-client`: `schema.d.ts` **`SHA-256 100% MATCH`** (`0C9A6B151106A28C687616983DD96877A867884AC7573CAFBEFF16A3F0E44E68`) · `tsc --noEmit` (`exit 0`) · `node --test`: **`5 / 5 PASS`** (`785ms`).
- **التحقق المستقل الجديد (`6` حالات PG17+HTTP منفصلة عن اختبارات Extra — مؤقتة بالنسخة المعزولة فقط ثم حُذفت قبل حزم المستودع):** **`6 / 6 PASS`** (`0` `40P01`, `0` `deadlock detected`, `0` `HTTP 500`):
  - `Indep_01`: دورة ترحيلات `M83 → M84 → M85` + `Down (M85→M83)` + `Up (M83→M85)` مع تعدد صفوف `NULL` وفحص `pg_indexes` و`23505` و`HasPendingModelChanges() == false` (`1.22s`).
  - `Indep_02`: ضيف بلا حساب/بريد + عميل مسجّل + `409 PRICE_CHANGED` لا يحرق المفتاح ولا يدرج بريدًا + رفع سعر الكتالوج قبل إعادة محاولة ثلاثية بعد فقد الرد + إلغاء وإعادة استخدام كوبون `OncePerCustomer` (`14.02s`).
  - `Indep_03`: جلستان HTTP بحاجز `CountdownEvent` على آخر وحدة + طلب متعدد الوحدات ينقصه صنف (`409` بلا أثر جزئي) + `8` جولات `[P1,P2]` مقابل `[P2,P1]` وسباق `Cancel` مع `Confirm` (`6.94s`).
  - `Indep_04`: إعادة تأكيد وإلغاء مزدوج (`409` قديم و`200` خامل حالي) وحدود انتهاء الحجز (`-1ms` + `4` جولات سباق `ReservationExpiryJob` مع `Preparing`, `14.55s`).
  - `Indep_05`: تغيير الدور الحيّ عبر `PUT /api/v1/admin/identity/roles/{id}/permissions` (`Step-Up` → `401` فوري ثم `403` بعد إعادة الدخول) + وضعا السيريال التنبيه والإلزام (`409 SERIAL_REASON_REQUIRED` بلا فاتورة/ضمان/بريد) + `Sales.CompleteOrder` (`18.45s`).
  - `Indep_06`: التراجع الذري للدفعة دون حرق المفتاح + إعادة محاولة ثلاثية بعد فقد الرد وتقدم `RowVersion` + تطابق الخزنة والتقرير والشريك والعمولة + انقطاع SMTP الكامل حتى `DeadLetter` (`5` محاولات) بلا تكرار طلب أو حركة (`~22s`).
- **حزم المستودع المُعاد تشغيلها على النسخة المعزولة النقية (`28` فئة فريدة = `341 / 341 UNIQUE PASS`، مع اعتماد الأدلة السابقة الموثقة للنطاق غير المتأثر فقط):**
  - **Batch 1 — وحدة وحراس وعقد OpenAPI (`10` فئات):** **`176 / 176 PASS`** (`7.67s`).
  - **Batch 2 — حزمة Phase 06 الدائمة (`5` فئات PG17):** **`23 / 23 PASS`** (`143.17s`).
  - **Batch R1 + R2 — الارتدادات المتأثرة (`13` فئة فريدة PG17):** **`142 / 142 UNIQUE PASS`** (`R1: 98/99` في `319.80s` مع فشل توقيت عابر واحد في `TestSignIn.LatestCodeAsync` داخل `RetailAuthorizationMatrixTests`، ثم `R2: 51/51` في `264.61s` شاملة `RetailAuthorizationMatrixTests 8/8` + `CustomerAdmin 14` + `Invoice 21` + `FavouritesAndNotifications 8`).
- **الحكم:** **`VERIFIED`** لنطاق الباك إند وعقد API و`@mas/api-client` في Phase 06 (مع `P06-DEC-01..04` معلّقة للمالك و`P06-OBS-01..03` غير مانعة؛ توقف تام قبل Phase 07 — راجع [`phases/phase-06/independent-verification.md`](phases/phase-06/independent-verification.md)).
