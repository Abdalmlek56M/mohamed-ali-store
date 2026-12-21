# نتائج التحقق والاختبارات — Phase 03 Verification Results (Neon Extra)

- **المرحلة:** Phase 03 — المشتريات والموردون والاستلام واستيراد Excel وتكلفة المخزون ومرتجعات الموردين
- **البيئة المعزولة:** Docker Desktop `29.9.2` (`postgres:17-alpine` عبر Testcontainers)، المنفذ `127.0.0.1:5432` مغلق، قاعدة التطوير `127.0.0.1:5543` غير ممسوسة إطلاقًا، تشغيل xUnit v2 داخل العملية عبر أداة خارج المستودع لتجاوز خطأ `testhost` (`Win32Exception 5`) على Windows.
- **ملاحظة المنهجية:** هذه النتائج هي أدلة تنفيذ Neon Extra لكل دفعة؛ وتُترك جولة **Independent QA** لمراجعة منفصلة قبل أي ترقية إلى `VERIFIED`.

---

## 0. خط الأساس قبل التعديل (Baseline)
- `dotnet build HARDWARE_STORE.slnx`: **PASS** (`0 Warning(s)`, `0 Error(s)`).
- اختبارات خط الأساس على PG17 معزول: **`98 / 98 PASSED`** (`81/81` في الحزمة الأولى + `17/17` لفئات `ApiContractTests 4/4` و`ApiErrorCatalogTests 6/6` و`StockImportTests 7/7` بعد ضبط `APP_CONTEXT_BASE_DIRECTORY`).

---

## 1. الدفعة 1 — سلامة الاستلام وملكية الوحدة والمرتجع والتزامن و`P03-DEC-06`
- **البناء:** `dotnet build HARDWARE_STORE.slnx`: **PASS (`0 Warning(s)`, `0 Error(s)`)**.
- **التشغيل الأول (`task-265`):** `108 / 109 PASSED` — كشف `ApiErrorCatalogTests` عن اقتباس داخل نص متداخل `{string.Join(", ", missing)}` في `StockImportService.cs:90`.
- **بعد إصلاح المتغير المسبق `missingColumns` (`task-315`):** `ApiErrorCatalogTests 6/6` + `StockImportTests 8/8` = **`14 / 14 PASSED`** (إجمالي الدفعة 1 الكامل: **`109 / 109 PASSED`**, `0 Failed`, `0 Skipped`).
- **الفئات المغطاة في الدفعة 1:**
  - `PurchaseRulesTests`، `StockImportRulesTests`، `XlsxImportReaderTests`، `StockValueRuleTests`
  - `ApiContractTests` (`4/4` — لا تغيير في `openapi.v1.json` بالدفعة 1)
  - `ApiErrorCatalogTests` (`6/6`)
  - `PurchaseIntakePostgreSqlTests` (شاملةً سباق 5 استلامات متوازية وتعويض `BuildPartPurchaseService` وسباق المورد/الدفع)
  - `PurchaseIntakeMigrationTests`
  - `SupplierReturnPostgreSqlTests` (`4/4` جديدة على PG17)
  - `StockImportTests` (شاملةً تكرار السيريال والأقسام/الماركات غير النشطة)
  - `BusinessReconciliationPostgreSqlTests`
  - `DataResetTests` (شاملةً تصفير `supplier_returns` مع `stock`)

---

## 2. الدفعة 2 — `DEC-13` (فصل الصلاحيات، الحجب كـ `null`، `BankTransfer`، الترقيم وإجماليات المرتجعات)
- **البناء:** `dotnet build HARDWARE_STORE.slnx`: **PASS (`0 Warning(s)`, `0 Error(s)`)**.
- **الاختبارات على PG17 معزول (`task-463` + `task-515`):**
  - `PurchasingAuthorizationAndRedactionTests`: **`5 / 5 PASSED`** (بما في ذلك `PurchasingDbContext.Database.HasPendingModelChanges() == false` بعد `M58`).
  - `ExportEndpointTests`: **`4 / 4 PASSED`**.
  - `SupplierReturnPostgreSqlTests`: **`4 / 4 PASSED`**.
  - `DataResetTests`: **`4 / 4 PASSED`**.
  - `PurchaseRulesTests`: **`22 / 22 PASSED`**.
  - `PermissionLiteralsTests`: **`1 / 1 PASSED`**.
  - `ApiErrorCatalogTests`: **`6 / 6 PASSED`** (بعد إعادة بناء `XunitInProcRunner` لنسخ `HardwareStore.Api.dll` المحدَّث).
  - `ApiContractTests`: **`4 / 4 PASSED`** مع مزامنة `packages/api-client/openapi.v1.json` (`UPDATE_API_CONTRACT=1`).
- **العميل المولَّد (`@mas/api-client`):** `npm run generate` + `npm run typecheck` (`0` errors) + `npm test` (**`5 / 5 PASSED`**).

---

## 3. الدفعة 3 — `DEC-15` (ربط الشخص بالمورد) + `DEC-12` (الاستلام الجزئي على دفعات والترقية)
- **البناء:** `dotnet build HARDWARE_STORE.slnx`: **PASS (`0 Warning(s)`, `0 Error(s)`)**.
- **الاختبارات على PG17 معزول (`task-625` + `task-631`):**
  - `PurchasingPartialReceivingAndPersonLinkTests`: **`4 / 4 PASSED`** (شاملةً `HasPendingModelChanges() == false` لكل من `PurchasingDbContext` و`RetailDbContext`، وترقية فعلية لبيانات قديمة من `M58`/`M77` → `M59`/`M78`، ومثالي 100→60→40 و100→60→إلغاء 40، وسباق 60+60، وحالات `DEC-15`).
  - `PurchaseIntakePostgreSqlTests`: **`21 / 21 PASSED`** + `PurchaseIntakeMigrationTests`: **`1 / 1 PASSED`**.
  - `PurchasingAuthorizationAndRedactionTests`: **`5 / 5 PASSED`** (بعد تحديث فحص `RequiresDisbursementOnReceipt` قبل الاستلام وبعده).
  - `ApiErrorCatalogTests`: **`6 / 6 PASSED`**, `ApiContractTests`: **`4 / 4 PASSED`**, `PermissionLiteralsTests`: **`1 / 1 PASSED`**.
- **العميل المولَّد (`@mas/api-client`):** مزامنة `openapi.v1.json` + `generate` + `typecheck` + `test` (**`5 / 5 PASSED`**).

---

## 4. الدفعة 4 — `DEC-14` (الرصيد الدائن وتسوية الشريك) + `FUT-07` (أساس عمولة القطعة المباشرة)
- **البناء:** `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s)`, `0 Error(s)`, `18.54s`)**.
- **الاختبارات على PG17 معزول (`task-794` + `task-803`):**
  - `CommissionRulesTests`: **`10 / 10 PASSED`** (المثال الرقمي `8,000 / 10,500 / 500 / 300 → 160 / 170 / 100 / 75`، الربح الصفري والسالب، رفض الأسس غير المعتمدة، وقواعد `PartnerReturnSettlementRules`).
  - `SupplierCreditPartnerAndCommissionTests`: **`4 / 4 PASSED`** (`HasPendingModelChanges() == false` لـ `M60` و`M79`، مثال `DEC-14` والسباق المتزامن، حالات مرتجع الشريك الـ 5، وحالات `FUT-07` الكاملة مع الصرف والعكس قبل وبعد الصرف والإخفاء).
  - `ApiErrorCatalogTests`: **`6 / 6 PASSED`**، `PermissionLiteralsTests`: **`1 / 1 PASSED`**، `ApiContractTests`: **`4 / 4 PASSED`** (بعد مزامنة `openapi.v1.json`).
- **العميل المولَّد (`@mas/api-client` — `task-809`):** `npm run generate` (`435.9ms`) + `npm run typecheck` (`0` أخطاء) + `npm test` (**`5 / 5 PASSED`**).

---

## 5. جولة عدم الانحدار الشاملة لـ Phase 03 والموديولات المتقاطعة (بعد آخر تعديل — 2026-12-18)
- **البناء النظيف غير التزايدي:** `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s)`, `0 Error(s)`)**.
- **جناح الخلفية الشامل على Docker PG17 معزول (`task-814` — `21` فئة اختبار، بدون `UPDATE_API_CONTRACT`):**
  - **الإجمالي: `149 / 149 PASSED` (`0 Failed`, `0 Skipped`, `5m28s`)**:
    - وحدة وحراس وعقد: `PurchaseRulesTests`, `StockImportRulesTests`, `XlsxImportReaderTests`, `StockValueRuleTests`, `CommissionRulesTests`, `ApiContractTests` (مطابقة صارمة مع `openapi.v1.json`), `ApiErrorCatalogTests`, `PermissionLiteralsTests`.
    - تكامل Phase 03 على PG17: `PurchaseIntakePostgreSqlTests`, `PurchaseIntakeMigrationTests`, `SupplierReturnPostgreSqlTests`, `PurchasingAuthorizationAndRedactionTests`, `PurchasingPartialReceivingAndPersonLinkTests`, `SupplierCreditPartnerAndCommissionTests`, `StockImportTests`.
    - تكامل عابر للموديولات على PG17: `ExportEndpointTests`, `DataResetTests`, `BusinessReconciliationPostgreSqlTests`, `PartnerTests`, `RetailAuthorizationMatrixTests`, `AuditInterceptorTests`.
- **تعداد الاختبارات المكتشَفة في xUnit (`--list`):** **`1,476` حالة اختبار عبر `142` فئة** (زيادة **`+34` حالة** و**`+5` فئات جديدة** عن خط أساس Phase 02 البالغ `1,442` حالة؛ `0` اختبارات محذوفة أو مُضعَفة).
- **فحص القراءة فقط على `@mas/web` (`task-834` — `0` ملفات معدَّلة في `apps/web/`):**
  - `npm test -w @mas/web`: **`1079 / 1079 PASSED`** (`0 Failed`, `0 Skipped`).
  - `npm run typecheck -w @mas/web`: **PASS (`0` أخطاء)**.
  - `npm run lint -w @mas/web`: **PASS (`0` تحذيرات / `0` أخطاء)**.
- **نظافة Git:** `git diff --check -- src/ tests/ packages/`: **`exit 0`**؛ `0` تعديلات من Neon Extra في `apps/web/`؛ `0` Commit/Push/Deploy؛ `0` مساس بقاعدة البيانات الحية (`127.0.0.1:5543`).

---

## 6. ما لم يُختبر في هذه الجولة (مُوثَّق صراحةً للتحقق اللاحق)
1. **التحقق المستقل (`Independent QA`) لـ Phase 03:** متروك بالكامل لمراجعة مستقلة منفصلة قبل نقل Phase 03 من `FIXED` إلى `VERIFIED`.
2. **اختبارات المتصفح E2E (Playwright) وربط شاشات Codex الجديدة:** متروكة لـ Codex بعد ربط الاستلام الجزئي والرصيد الدائن والعمولات في `apps/web/`، مع مراجعة `360px`/`1440px` وLight/Dark.
3. **الترحيل على قاعدة بيانات حيّة أو بيانات المتجر الفعلية:** لم يُنفَّذ أي ترحيل حي التزامًا بالضوابط (تم اختبار الترقية فقط على حاويات PG17 معزولة في Testcontainers).
4. **أحداث البيع والربح لـ `FUT-07` وتقارير الربحية الشاملة (`PurchaseProfitPercent`, `SaleFixedAmount`, `SaleNetPercent`, مرتجع العميل على عمولة البيع، وتقارير الربحية دون ازدواج):** مؤجلة رسميًا لمراحل البيع والمالية والتقارير (Phases `07`, `09`, `11`).
5. **المراحل `04`–`12`:** لم تبدأ ولم تُختبر في هذه الجولة.
