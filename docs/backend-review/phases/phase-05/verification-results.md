# سجل نتائج التحقق والاختبار — Phase 05 Verification Results

- **المرحلة:** Phase 05 — التسعير والعروض (`DEC-02`)، الكوبونات، عقد السلة (`DEC-06`)، وPC Builder
- **المنفّذ:** Neon Extra · **التاريخ:** 2026-12-19
- **الحكم النهائي لهذه الجولة:** **`FIXED`** *(بانتظار جولة **Independent QA** مستقلة قبل رفع Phase 05 إلى `VERIFIED` — Phase 04 تبقى **`VERIFIED`** دون إعادة فتح أو تغيير سياسة؛ قرارات Phase 03 الفرعية المعلّقة بلا تعديل؛ **توقف تام قبل Phase 06**)*.

---

## 1. بيئة التحقق والعزل التام

| البند | النتيجة الفعلية المرصودة |
|---|---|
| **الفرع وخط الأساس** | `codex/fix-store-delivery` (`HEAD = a0b2fe1` — `0` Commit، `0` Push، `0` Deploy) |
| **قاعدة الاختبار المعزولة** | Docker Desktop `29.9.2` بحاويات `postgres:17-alpine` مؤقتة (Testcontainers) تُنشأ وتُحذَف تلقائيًا لكل فئة اختبار |
| **المنفذ `127.0.0.1:5432`** | `PORT_5432_OPEN=False` |
| **قاعدة المتجر الحية (`127.0.0.1:5543`)** | `mohamedalistore-postgres-1` (`Up 2 days (healthy)`) — **غير ممسوسة إطلاقًا (`0` ترحيلات مطبّقة على المتجر)** |
| **حدود الملفات المسموحة** | `src/`، `tests/`، `packages/api-client/`، `docs/backend-review/` فقط — **`0` تعديلات في `apps/web/` أو ملفات خطة Codex (`docs/08-codex-neon-delivery-plan.md`, `docs/delivery-checkpoint.md`, `docs/02-architecture.md`)**، ولم تُشغَّل أي عملية بناء واجهة أو اختبار حمل |
| **ملاحظة مشغّل xUnit على Windows** | لا يزال `dotnet test` يفشل على بيئة Windows الحالية بخطأ `testhost` (`Win32Exception (5): Access is denied` في `OpenProcess`) كما وُثّق في Phases 01–04؛ لذا شُغّلت الاختبارات عبر مشغّل xUnit v2 داخل العملية مؤقت خارج المستودع (`%TEMP%\mas-p05-xunit-runner` بدون `<ProjectReference>` ومع ضبط `APP_CONTEXT_BASE_DIRECTORY` على مجلد `bin\Debug\net10.0` للاختبارات)، وأُزيل المشغّل المؤقت بالكامل بعد انتهاء التحقق (`Test-Path == False`). |

---

## 2. نتائج إعادة التحقق النهائية (بعد آخر تعديل على الكود والعقد — دون `UPDATE_API_CONTRACT`)

> **تصريح دقة إلزامي:** الجولات المسجّلة أدناه هي **جولات محددة النطاق (Scoped Verification Runs)** تغطي البناء النظيف الكامل، واكتشاف كامل حالات xUnit، وعقود OpenAPI والترجمة والصلاحيات والعميل المولَّد، وكامل قواعد واختبارات التكامل على PostgreSQL 17 المرتبطة بنطاق Phase 05 وعدم الانحدار على Phase 04. **لا تُعدّ هذه الجولات تشغيلًا كاملًا لجميع الـ `1,521` حالة اختبار في المستودع.**

### أ) البناء النظيف واكتشاف الاختبارات
1. **الأمر:** `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`
   - **النتيجة:** **PASS** — **`0 Warning(s)`**، **`0 Error(s)`**، المدة `49.16s`.
2. **اكتشاف xUnit الكلي (`--list` على `HardwareStore.Api.Tests.dll`):**
   - **الإجمالي المكتشَف:** **`1,521` حالة اختبار** (`+16` حالة جديدة في Phase 05 فوق خط أساس Phase 04 البالغ `1,505`؛ `0` اختبارات محذوفة أو مُضعَفة).

### ب) الدفعة النهائية A — اختبارات الوحدة والعقود والأخطاء والصلاحيات (`12` فئة، بدون `UPDATE_API_CONTRACT`)
- **الأمر:** تشغيل الفئات `ApiContractTests`, `ApiErrorCatalogTests`, `PermissionLiteralsTests`, `OfferPriceFloorTests`, `PriceOptionRuleTests`, `CouponRulesTests`, `OrderRulesTests`, `InvoiceRulesTests`, `BusinessReportRulesTests`, `BuilderRulesTests`, `BuildRulesTests`, `BuildViewRulesTests`.
- **النتيجة:** **`207 / 207 PASSED`** (`0 Failed`, `0 Skipped`, `0 Errors`, المدة `8.29s`).
- **التوزيع حسب الفئة:**
  - `ApiContractTests`: `4 / 4` *(تأكيد تطابق `packages/api-client/openapi.v1.json` الفعلي دون إعادة كتابة)*
  - `ApiErrorCatalogTests`: `6 / 6` *(تأكيد الترجمة العربية الفصحى لجميع رسائل الخطأ الجديدة بما فيها `PRICE_CHANGED` و`BUNDLE_CONDITION_LOST`)*
  - `PermissionLiteralsTests`: `1 / 1`
  - `OfferPriceFloorTests`: `12 / 12`
  - `PriceOptionRuleTests`: `4 / 4`
  - `CouponRulesTests`: `17 / 17`
  - `OrderRulesTests`: `80 / 80`
  - `InvoiceRulesTests`: `25 / 25`
  - `BusinessReportRulesTests`: `5 / 5`
  - `BuilderRulesTests`: `22 / 22`
  - `BuildRulesTests`: `17 / 17`
  - `BuildViewRulesTests`: `14 / 14`

### ج) الدفعة النهائية B — اختبارات التكامل على PostgreSQL 17 معزول (`8` فئات — بعد آخر تعديل)
- **الأمر:** تشغيل الفئات `Phase05PricingAndOffersTests`, `Phase05CouponsTests`, `Phase05CartAndDec06Tests`, `Phase05PcBuilderTests`, `ReviewsAndOffersPostgreSqlTests`, `PriceOptionPostgreSqlTests`, `CouponPostgreSqlTests`, `Phase04IndependentQaAndOwnerAddendumTests`.
- **النتيجة:** **`32 / 32 PASSED`** (`0 Failed`, `0 Skipped`, `0 Errors`, المدة `157.66s`).
- **التوزيع حسب الفئة:**
  - `Phase05PricingAndOffersTests`: **`4 / 4`** (`M81 → M82` + `HasPendingModelChanges() == false` + عدم اختراع تاريخ للطلبات القديمة؛ `DEC-02` من الكتالوج حتى Checkout/Invoice/Returns/Analytics + `P05-BUG-01..06`؛ إخفاء الأهداف وحراس النشر والصلاحيات المخصصة؛ و`P05-BUG-12`).
  - `Phase05CouponsTests`: **`5 / 5`** (حدود التوقيت والتقريب والتداخل مع العروض وحراس السعة `P05-BUG-10`؛ منع السطر السالب `P05-BUG-07`؛ تزامن PG17 بـ `Task.WhenAll` لآخر استخدام وتكرار العميل وسباق الحذف `P05-BUG-08`؛ تراجع POS وإلغاء العميل وانتهاء الحجز التلقائي؛ والصلاحيات المخصصة وإخفاء المبالغ `P05-BUG-09`).
  - `Phase05CartAndDec06Tests`: **`3 / 3`** (`DEC-06` فقد شرط الباقة وإعادة التسعير/الحذف وحظر `InBuild` القديم بـ `400 BUNDLE_CONDITION_LOST`؛ عدم تسريب المخفي وقص الكميات وحد العرض والعروض والكوبون القراءة-فقط والحد الأدنى للطلب؛ وحارس `expectedSubtotal -> 409 PRICE_CHANGED` دون استهلاك الكوبون ثم النجاح بعد إعادة التأكيد).
  - `Phase05PcBuilderTests`: **`4 / 4`** (`P05-BUG-14` اتساق العروض النشطة عبر `options`/`check`/`saved`/`quote`/`cart`/`checkout` وكشف تغيّر السعر؛ `P05-BUG-15` و`P05-BUG-17` التمييز بين التحذير والمنع والمواصفات الفارغة ومنع `InBuild`-only؛ `P05-BUG-18` سقف `Available` في `from-build`؛ و`P05-BUG-19` الأقسام المزالة والقيم غير الصالحة وعزل التجميعات الخاصة وصلاحيات المراجعة المخصصة).
  - `ReviewsAndOffersPostgreSqlTests`: **`2 / 2`**
  - `PriceOptionPostgreSqlTests`: **`2 / 2`**
  - `CouponPostgreSqlTests`: **`6 / 6`**
  - `Phase04IndependentQaAndOwnerAddendumTests`: **`6 / 6`** *(تأكيد عدم الانحدار على Phase 04 `VERIFIED`)*

### د) جولات عدم الانحدار الإضافية على PG17 المنفَّذة خلال هذه الجلسة (قبل انتهاء الدفعة النهائية)
- **انحدار الباقة 1 (`SalesPostgreSqlTests` + `InvoicePostgreSqlTests` + `DashboardPostgreSqlTests` + `Phase05PricingAndOffersTests`):** **`72 / 72 PASSED`** (`0 Failed`, `0 Skipped`, `261.05s`).
- **انحدار الباقة 2 (`CouponRulesTests` + `ApiErrorCatalogTests` + `CouponPostgreSqlTests` + `Phase05CouponsTests`):** **`34 / 34 PASSED`** (`0 Failed`, `0 Skipped`, `48.59s`).
- **انحدار الباقة 4 (`BuilderTests` + `BuilderMigrationTests` على PG17 بعد آخر تعديل للباقة 4):** **`36 / 36 PASSED`** (`0 Failed`, `0 Skipped`, `193.77s`).

### هـ) العميل المولَّد `@mas/api-client` وفحص الفروقات
1. `npm run typecheck -w @mas/api-client`: **PASS** (`openapi-typescript 7.13.0`: `openapi.v1.json → src/generated/schema.d.ts` في `607.1ms` + `tsc --noEmit` `0` أخطاء).
2. `npm test -w @mas/api-client`: **`5 / 5 PASSED`** (`0 Failed`, `172.5ms`).
3. `git diff --check -- src/ tests/ packages/ docs/backend-review/`: **PASS (`exit 0`)**.

---

## 3. حالات الفشل والمؤجَّل والقيود الصريحة

- **إخفاقات في نطاق Phase 05:** **`0`**.
- **بند سابق مؤجَّل (خارج نطاق Phase 05):** لا يزال الاختبار القديم `WarrantyPostgreSqlTests` (`tests/HardwareStore.Api.Tests/WarrantyTests.cs:173` — `P08-TEST-01`) مؤجّلًا لـ **Phase 08** كما هو موثّق في `10-pre-delivery-followup.md` ولم يُمس في Phase 05.
- **الواجهة الأمامية (`apps/web/`):** لم تُعدَّل ولم يُشغَّل بناؤها أو اختباراتها بالتوازي مع Codex؛ تسليم العقود كامل في `phases/phase-05/frontend-handoff.md`.
- **قرارات المالك المفتوحة:** `P05-DEC-01..05` موثّقة في `phases/phase-05/02-decisions-p05.md`؛ وقرارات Phase 03 الفرعية المعلّقة بقيت كما هي دون مساس.

---

## 4. سجل الملفات المعدَّلة والمُنشأة في Phase 05 (لجولة `Independent QA`)

- **إنتاج `src/` (`41` ملفًا):**
  - `Host/HardwareStore.Api` (`13`): `ApiErrors/ApiErrorMessages.cs`, `Builder/BuilderCatalog.cs`, `Builder/BuilderContracts.cs`, `Builder/BuilderService.cs`, `Builder/CommunityBuildEndpoints.cs`, `Builder/CommunityBuildService.cs`, `Builder/SavedBuildService.cs`, `OfferEndpoints.cs`, `Retail/RetailEndpoints.Coupons.cs`, `Retail/RetailEndpoints.cs`, `Retail/RetailEndpoints.Invoicing.cs`, `Retail/RetailEndpoints.Sales.cs`, `Retail/RetailEndpoints.StockItems.cs`.
  - `Modules/PcBuilder` (`6`): `Domain/BuilderRules.cs`, `Domain/BuildModeration.cs`, `Domain/BuildVisibility.cs`, `Features/BuildReactionStore.cs`, `Features/CommunityBuildStore.cs`, `Features/SavedBuildStore.cs`.
  - `Modules/Retail` (`21`): `Contracts/CartContracts.cs` *(جديد)*, `Contracts/InvoiceContracts.cs`, `Contracts/SalesContracts.cs`, `Contracts/StockItemContracts.cs`, `Domain/CouponRules.cs`, `Domain/OrderRules.cs`, `Domain/SalesEntities.cs`, `Features/Coupons/CouponService.cs`, `Features/Dashboard/DashboardBreakdowns.cs`, `Features/Invoicing/InvoiceService.cs`, `Features/Invoicing/QuoteService.cs`, `Features/Sales/CartEvaluationService.cs` *(جديد)*, `Features/Sales/OrderDrafting.cs`, `Features/Sales/OrderMapping.cs`, `Features/Sales/OrderService.cs`, `Features/StockItems/BuilderItemService.cs`, `Persistence/Migrations/20261219180001_M82_OrderItemOfferSnapshots.{cs,Designer.cs}` *(جديدان)*, `Persistence/Migrations/RetailDbContextModelSnapshot.cs`, `Persistence/RetailDbContext.cs`, `RetailModule.cs`.
  - `Modules/Storefront` (`1`): `Offers.cs`.
- **العقد والعميل (`2` ملفان):** `packages/api-client/openapi.v1.json`, `packages/api-client/src/generated/schema.d.ts`.
- **الاختبارات (`4` ملفات جديدة / `+16` حالة PG17+HTTP):** `tests/HardwareStore.Api.Tests/Phase05PricingAndOffersTests.cs`, `Phase05CouponsTests.cs`, `Phase05CartAndDec06Tests.cs`, `Phase05PcBuilderTests.cs`.
- **التوثيق (`docs/backend-review/`):** `phases/phase-05/{01-rules-and-traceability,02-decisions-p05,03-package-reports,frontend-handoff,verification-results}.md` + تحديث `05-review-progress.md`, `06-decisions-required.md`, `07-test-coverage.md`, `08-change-log.md`, `09-resume-point.md`, `10-pre-delivery-followup.md`.

---

## 5. نتائج إعادة التحقق النهائية بعد ملحق القرارات التجارية (`P05-DEC-01 .. P05-DEC-05`)

> **تصريح دقة إلزامي:** الجولات التالية شُغّلت **بعد آخر تعديل على الكود والاختبارات والعقد والعميل** ودون `UPDATE_API_CONTRACT`. هي **جولات محددة النطاق (Scoped Verification Runs)** تغطي `40` فئة اختبار (`524` حالة فعلية) مع بناء نظيف كامل وعقد OpenAPI وعميل `@mas/api-client`، **ولا تُعدّ تشغيلًا كاملًا لجميع حالات المستودع البالغ عددها `1,540` حالة** (`1,521` بعد Phase 05 الأساسية + `19` حالة جديدة في ملحق القرارات).

### أ) البناء النظيف (`--no-incremental`)
- **الأمر:** `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`
- **النتيجة:** **PASS** — **`0 Warning(s)`**، **`0 Error(s)`**، المدة `43.88s`.

### ب) الدفعة النهائية A — اختبارات الوحدة والعقود والأخطاء والصلاحيات (`18` فئة، دون `UPDATE_API_CONTRACT`)
- **الفئات:** `Phase05AddendumUnitTests` (`13`), `ApiContractTests` (`4`), `ApiErrorCatalogTests` (`6`), `PermissionLiteralsTests` (`1`), `OfferPriceFloorTests`, `PriceOptionRuleTests`, `CategoryPriceRulesTests`, `CouponRulesTests`, `OrderRulesTests`, `InvoiceRulesTests`, `BusinessReportRulesTests`, `BuilderRulesTests`, `BuildRulesTests`, `BuildViewRulesTests`, `StockItemRulesTests`, `StoreSettingsRulesTests`, `PartnerRulesTests`, `CommissionRulesTests`.
- **النتيجة:** **`344 / 344 PASSED`** (`0 Failed`, `0 Skipped`).

### ج) الدفعة النهائية B — كامل فئات Phase 05 الأساسية والملحق على PostgreSQL 17 معزول (`5` فئات)
- **الفئات:** `Phase05AddendumPostgreSqlTests` (`6/6`), `Phase05PricingAndOffersTests` (`4/4`), `Phase05CouponsTests` (`5/5`), `Phase05CartAndDec06Tests` (`3/3`), `Phase05PcBuilderTests` (`4/4`).
- **النتيجة:** **`22 / 22 PASSED`** (`0 Failed`, `0 Skipped`, المدة `132.44s`).
- **تفصيل حالات `Phase05AddendumPostgreSqlTests` (`6 / 6`):**
  1. `Migrations_M71_M77_M83_upgrade_cleanly_with_no_pending_model_changes_and_safe_legacy_defaults` (ترقية `M70→M71` Identity بوجود دور `Owner` مسبق، و`M76→M77` Storefront، و`M82→M83` Retail مع `HasPendingModelChanges() == false` والبيانات القديمة آمنة ومنح `Sales.ApproveBelowCostOffer` لـ `Owner` فقط).
  2. `P05_DEC_01_POS_auto_applies_offers_exempt_from_staff_cap_freezes_invoice_and_guards_expiry`.
  3. `P05_DEC_03_best_price_no_raise_coupon_stacking_default_false_and_per_unit_cost_floor_no_leak` *(بما فيه المرتجع الجزئي على طلب POS بعرض + كوبون متداخل وتقييد الاسترداد بصافي الوحدة المدفوع `810` لا `900`)*.
  4. `P05_DEC_03_owner_below_cost_offer_requires_OwnerOnly_StepUp_audit_and_strictly_isolates_scope`.
  5. `P05_DEC_04_guest_without_email_signed_in_account_phone_POS_isolation_phone_change_concurrency_and_retry`.
  6. `P05_DEC_05_WithBoard_1_to_1_splits_uncovered_qty_blocks_checkout_and_hierarchical_labels_never_alter_rules`.

### د) الدفعة النهائية C — عدم الانحدار الأساسي على Retail/Storefront/Builder PG17 (`8` فئات)
- **الفئات:** `ReviewsAndOffersPostgreSqlTests`, `PriceOptionPostgreSqlTests`, `CouponPostgreSqlTests`, `SalesPostgreSqlTests`, `InvoicePostgreSqlTests`, `StockItemPostgreSqlTests`, `StoreSettingsPostgreSqlTests`, `BuilderMigrationTests`.
- **النتيجة:** **`100 / 100 PASSED`** (`0 Failed`, `0 Skipped`, المدة `324.51s`).

### هـ) الدفعة النهائية D — عدم الانحدار على الصلاحيات والأمان والتدقيق والشركاء وPhase 04 PG17 (`9` فئات)
- **الفئات:** `RetailAuthorizationMatrixTests`, `IdentityAdministrationPostgreSqlTests`, `StepUpTests`, `SecurityAuditQueryPostgreSqlTests`, `DashboardPostgreSqlTests`, `PartnerPostgreSqlTests`, `SupplierCreditPartnerAndCommissionTests`, `Phase04IndependentQaAndOwnerAddendumTests`, `Phase04SerialsAndInvoiceSnapshotTests`.
- **النتيجة:** **`58 / 58 PASSED`** (`0 Failed`, `0 Skipped`, المدة `240.46s`).

### و) العميل المولَّد `@mas/api-client` والنظافة
- `npm run typecheck -w @mas/api-client`: **PASS** (`openapi-typescript 7.13.0`: `openapi.v1.json → src/generated/schema.d.ts` في `490.9ms` + `tsc --noEmit` `0` أخطاء).
- `npm test -w @mas/api-client`: **`5 / 5 PASSED`** (`0 Failed`, `157.8ms`).
- `git diff --check -- src/ tests/ packages/ docs/backend-review/`: **PASS (`WhitespaceIssuesCount=0`)**.
- إزالة المشغّل المؤقت `%TEMP%\mas-p05-xunit-runner`: **`TempRunnerExists=False`**.
- **إجمالي الجولات المحددة النطاق بعد آخر تعديل:** **`524 / 524 PASSED`** (`40` فئة xUnit) + **`5 / 5`** (`@mas/api-client`) — **`0` إخفاقات**.

### ز) الملفات المضافة والمعدّلة في ملحق القرارات (لجولة `Independent QA`)
- **`src/Common/Common.Domain/`:** `OfferPriceFloor.cs`, `PriceTierLabels.cs` *(جديد)*.
- **`src/Modules/Identity/`:** `PermissionCatalog.cs`, `Persistence/Migrations/20261219200000_M71_ApproveBelowCostOfferPermission.{cs,Designer.cs}` *(جديدان)*, `Persistence/Migrations/IdentityDbContextModelSnapshot.cs`.
- **`src/Modules/Auditing/`:** `SecurityAuditQueryService.cs`.
- **`src/Modules/Storefront/`:** `Domain/StorefrontException.cs`, `Offers.cs`, `Persistence/Migrations/20261219200001_M77_OfferBelowCostApprovals.{cs,Designer.cs}` *(جديدان)*, `Persistence/Migrations/StorefrontDbContextModelSnapshot.cs`.
- **`src/Modules/Retail/`:** `Contracts/{CartContracts,CouponContracts,PosContracts,PriceOptionContracts,SalesContracts,StockItemContracts}.cs`, `Domain/{AllocationMath,CouponRules,OrderRules,StockEntities,StockItemRules}.cs`, `Features/Coupons/{CouponRedemption,CouponService}.cs`, `Features/Sales/{CartEvaluationService,OrderDrafting,OrderService,OrderStockAllocator,PosService}.cs`, `Features/StockItems/{BuilderItemService,StockItemAdminService,StockItemMapping,StoreItemService}.cs`, `Persistence/{CouponConfiguration,StockItemConfiguration}.cs`, `RetailAuditRestore.cs`, `Persistence/Migrations/20261219200002_M83_CouponOfferStackingAndStockItemPriceLabels.{cs,Designer.cs}` *(جديدان)*, `Persistence/Migrations/RetailDbContextModelSnapshot.cs`.
- **`src/Host/HardwareStore.Api/`:** `Program.cs`, `OfferEndpoints.cs`, `ApiErrors/ApiErrorMessages.cs`, `Builder/{BuilderCatalog,BuilderService}.cs`, `Retail/{CatalogPriceOptionSource,StoreReadCache,RetailEndpoints.Coupons,RetailEndpoints.Invoicing,RetailEndpoints.Sales,RetailEndpoints.StockItems}.cs`.
- **`packages/api-client/`:** `openapi.v1.json`, `src/generated/schema.d.ts`.
- **`tests/HardwareStore.Api.Tests/`:** `Phase05AddendumUnitTests.cs` *(جديد — `13` حالة)*, `Phase05AddendumPostgreSqlTests.cs` *(جديد — `6` حالات)* + مواءمة اختبارات قديمة متأثرة بالقرارات (`SalesTests.cs`, `PriceOptionTests.cs`, `Phase05CouponsTests.cs`, `Phase05CartAndDec06Tests.cs`).
- **`docs/backend-review/`:** تحديث `phases/phase-05/{01-rules-and-traceability,02-decisions-p05,03-package-reports,frontend-handoff,verification-results}.md` والملفات المركزية (`05` → `10`).
