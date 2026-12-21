# 04 — سجل اختبارات الانحدار والتحقق الفعلي — Phase 03 Regression Tests

جميع الاختبارات الخلفية نُفِّذت فعليًا ضد **PostgreSQL 17 معزول عبر Docker Testcontainers** (`Docker Desktop 29.9.2`، المنفذ المحلي `5432` مغلق، قاعدة بيانات المتجر `127.0.0.1:5543` لم تُلمس نهائيًا). لم يُحذف أي اختبار سابق ولم يُضعَّف أي شرط نجاح.

> **ملاحظة بيئية (`Windows Sandbox`):** كما هو موثّق سابقًا في `verification-results.md`، يتعذر على `vstest`/`testhost` المدمج تنفيذ `OpenProcess` داخل هذه البيئة (`Win32Exception: Access is denied`). تم تشغيل كافة اختبارات xUnit داخل العملية عبر مُشغّل xUnit (`xunit.runner.utility 2.9.3`) معزول خارج المستودع في مجلد المسودات (`scratch/XunitInProcRunner`) يطابق تمامًا دليل عمل `testhost` و`MvcTestingAppManifest.json` دون إضافة أي ملف للمستودع.

---

## 1. اختبارات الانحدار الجديدة المضافة (`Phase03IndependentQaTests.cs`)

أُنشئ ملف الاختبارات [`tests/HardwareStore.Api.Tests/Phase03IndependentQaTests.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/tests/HardwareStore.Api.Tests/Phase03IndependentQaTests.cs) بـ **7 اختبارات تكاملية وHTTP وتزامن شاملة** تثبت كل إصلاح من `P03-QA-01` إلى `P03-QA-10`:

| # | اسم الاختبار | يثبت الإصلاح | النتيجة |
|---|---|---|---|
| 1 | `Migration_upgrade_M60_to_M61_and_M79_to_M80_has_no_pending_model_changes_and_backfills_legacy_partial_reversals` | `HasPendingModelChanges()==false` لـ `M61`/`M80` + ترقية فعلية من `M79` إلى `M80` وإثبات تعبئة `reversed_paid_amount = 400.00` + وجود جميع الفهارس الـ 10 الجديدة في `pg_indexes` | **PASS** |
| 2 | `Draft_edit_preserves_line_id_protects_locked_commission_lines_and_auto_cancels_on_draft_or_remaining_cancel` | `P03-QA-01`: حفظ `PurchaseLine.Id` عند تعديل المسودة، استمرار استحقاق `200` عند الاستلام، رفض تعديل/حذف/إسقاط `Id` لسطر مقفل (`409 PURCHASE_LINE_LOCKED_BY_COMMISSION`)، رفض `Id` غريب (`400`)، إلغاء الاتفاقات تلقائيًا عند إلغاء المسودة، وإلغاء اتفاقات السطور ذات `ReceivedQuantity==0` فقط عند `cancel-remaining` مع إبقاء اتفاق السطر المستلم جزئيًا نشطًا | **PASS** |
| 3 | `Agreement_creation_enforces_cross_module_ownership_state_guards_and_atomic_draft_concurrency` | `P03-QA-01`: رفض تعارض `PurchaseId`/`PurchaseLineId`/`UnitId` (`400`/`404`)، ونسخة الشراء القديمة (`409`)، والشراء الملغى (`409`)، والسطر المستلم بالكامل (`409`)، و`PurchaseNetPercent` على وحدة مستلمة (`409`)، وعمولات البيع على وحدات `Sold`/`Returned` (`409`)، والملء التلقائي للمراجع المقروءة + سباق متزامن (`Task.WhenAll`) بين حذف سطر في مسودة وإنشاء اتفاق عمولة عليه (صفر اتفاقات يتيمة) | **PASS** |
| 4 | `Commission_statement_and_agreements_exceeding_1000_entries_compute_full_sql_totals_and_paginate_separately` | `P03-QA-04`, `P03-QA-09`: زرع **1,050 قيدًا** + **60 صرفًا** + **60 اتفاقًا**؛ التحقق من دقة جميع إجماليات SQL على كامل الـ 1,050 قيدًا (`95,000` استحقاق، `27,000` مدفوع، `60,000` متبقي و`PayableBalance`، `8,000` عكس غير مصروف، `2,000` مراجعة بعد الصرف، `10,000` إجمالي عكس، `27,000` إجمالي صرف)، الترقيم حتى الصفحة 21 دون تكرار، ثبات `PayableBalance` غير المفلتر عند التصفية، رفض `to < from` (`400`)، الترقيم المستقل على `/entries` و`/payouts` و`/agreements/paged`، إخفاء التكلفة بدون `Inventory.ViewCosts`، وترويسة `Cache-Control: no-store` | **PASS** |
| 5 | `All_six_phase03_operations_enforce_idempotency_conflict_detection_and_allow_intentional_second_agreement` | `P03-QA-02`, `P03-QA-03`, `P03-QA-06`: Idempotency + `409 IDEMPOTENCY_KEY_CONFLICT` على العمليات الست (المستفيد، الاتفاق، إلغاء الاتفاق بعد ارتفاع النسخة، صرف العمولة، الاستلام الجزئي مع سباق متزامن دون `Items: []`، استخدام الرصيد الدائن بمفتاح `128` حرفًا)، إنشاء اتفاق مباشر ثانٍ متعمد لنفس المستفيد والسطر بمفتاح مختلف واستحقاق كليهما، تزامن `POST /purchases/{id}/payments` (`Task.WhenAll` × 3) بخصم واحد فقط من الخزنة، وإعادة الاستلام بعد تعويض دفعة مقدمة أولى فاشلة بخصم حقيقي واحد | **PASS** |
| 6 | `Commission_reversal_after_supplier_return_covers_all_six_scenarios_and_payout_concurrency` | `P03-QA-05`: تغطية الحالات الست كاملة (غير مصروف `200`، مصروف بالكامل `500`، **مصروف جزئيًا `400` من `1,000` → `ReversedTotal=600` و`PendingAfterPayoutReviewTotal=400` و`TotalReversedAccrual=1,000`**، إرجاع 1 من عدة وحدات، 3 اتفاقات معًا على نفس الوحدة، مرتجع بعد استلام جزئي ثم استلام الدفعة الثانية)، بقاء الخزنة و`StaffPayrollPayments` بلا أي مساس، وتزامن `PayoutBeneficiaryAsync` مع `SupplierReturn` مع تحقق الهويتين المحاسبيتين | **PASS** |
| 7 | `Phase03_cross_cutting_hardening_seller_person_concurrency_filters_long_names_and_data_reset` | `P03-QA-07`, `P03-QA-08`, `P03-QA-09`, `P03-QA-10`: تزامن `link-person` (`CreateNewPerson=true` × 3 → شخص واحد فقط)، `/sellers/person-link-candidates` بـ `sellerId` وبالترقيم، عزل `/supplier-returns/units?sellerId=...`، صرف ومرتجع بأسماء `150` حرفًا بلا فيضان `varchar(128)`، رفض `to < from` في `/supplier-returns/paged`، ترقيم `/sellers/{id}/credits`، وتشغيل `DataReset` كامل مع امتلاء جداول Phase 03 بلا أي خطأ FK | **PASS** |

---

## 2. نتائج تشغيل مجموعات الاختبار الشاملة على PG17 المعزول

### أ) اختبارات الباك إند (`283 / 283 PASSED` — `0` فشل، `0` تخطي، عبر `31` فئة اختبار)

| الفئة | عدد الاختبارات | النتيجة |
|---|---:|---|
| `Phase03IndependentQaTests` *(جديد)* | 7 | **7/7 PASS** |
| `SupplierCreditPartnerAndCommissionTests` | 4 | **4/4 PASS** |
| `PurchasingAuthorizationAndRedactionTests` | 5 | **5/5 PASS** |
| `PurchasingPartialReceivingAndPersonLinkTests` | 4 | **4/4 PASS** |
| `PurchaseIntakePostgreSqlTests` | 21 | **21/21 PASS** |
| `PurchaseIntakeMigrationTests` | 1 | **1/1 PASS** |
| `PurchaseRulesTests` | 24 | **24/24 PASS** |
| `CommissionRulesTests` | 10 | **10/10 PASS** |
| `SupplierReturnPostgreSqlTests` | 4 | **4/4 PASS** |
| `PartnerPostgreSqlTests` | 11 | **11/11 PASS** |
| `PartnerRulesTests` | 23 | **23/23 PASS** |
| `PartnerMigrationTests` | 1 | **1/1 PASS** |
| `MoneyPostgreSqlTests` | 12 | **12/12 PASS** |
| `MoneyRulesTests` | 18 | **18/18 PASS** |
| `RetailCorePostgreSqlTests` | 21 | **21/21 PASS** |
| `RetailAuthorizationMatrixTests` | 8 | **8/8 PASS** |
| `BusinessReconciliationPostgreSqlTests` | 7 | **7/7 PASS** |
| `BusinessReportRulesTests` | 5 | **5/5 PASS** |
| `DashboardPostgreSqlTests` | 8 | **8/8 PASS** |
| `StockImportTests` + `StockImportRulesTests` + `StockValueRuleTests` + `XlsxImportReaderTests` | 36 | **36/36 PASS** |
| `RequestsTests` | 13 | **13/13 PASS** |
| `ExportEndpointTests` | 4 | **4/4 PASS** |
| `AuditInterceptorTests` + `AuditLogTests` | 19 | **19/19 PASS** |
| `DataResetTests` | 6 | **6/6 PASS** |
| `ApiContractTests` *(بعد مزامنة OpenAPI بدون `UPDATE_API_CONTRACT`)* | 4 | **4/4 PASS** |
| `ApiErrorCatalogTests` *(فحص كافة الترجمات العربية الفصحى)* | 6 | **6/6 PASS** |
| `PermissionLiteralsTests` | 1 | **1/1 PASS** |
| **الإجمالي الخلفي المُنفَّذ فعليًا** | **283** | **283 / 283 PASS (100%)** |

### ب) البناء وعقد API وفحص التوافق مع الواجهة (قراءة فقط — `0` تعديل في `apps/web/`)
- `dotnet build HARDWARE_STORE.slnx --no-incremental`: **نجح (`0 Warning(s), 0 Error(s)`)**.
- `packages/api-client/openapi.v1.json` + `npm run generate -w @mas/api-client`: **مُزامَن ومطابق 100%** (`ApiContractTests 4/4 PASS`).
- `npm run typecheck -w @mas/api-client` & `npm test -w @mas/api-client`: **نجح (`0` أخطاء، `5/5 PASS`)**.
- `npm run typecheck -w @mas/web`: **نجح (`0` أخطاء)**.
- `npm run lint -w @mas/web` (`eslint --max-warnings 0 .`): **نجح (`0` أخطاء، `0` تحذيرات)**.
- `npm test -w @mas/web`: **نجح (`1,089 / 1,089 PASS` عبر `391` مجموعة)**.
- `npm run build -w @mas/web` (`next build`): **نجح (`125 / 125` صفحة ثابتة، `0` أخطاء)**.
