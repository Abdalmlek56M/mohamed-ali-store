# 03 — أدلة التحقق النهائي وقرار الجاهزية — Phase 04 Independent QA Verification & Final Verdict

- **التاريخ:** 2026-12-19
- **المدقّق والمنفّذ للملحق:** Neon Extra
- **المرحلة:** Phase 04 — المخزون والوحدات والتجميعات الجاهزة وحد العرض والجرد وماسح الباركود + **مسار السيريال المشترك (`A10`)** + **ملحق قرارات المالك (`P04-DEC-01..03`)**
- **الحالة النهائية (الباك إند وعقد API و`@mas/api-client`):** **`VERIFIED (GO لربط Codex A10 — متوقف قبل Phase 05)`**

---

## 1. الفصل الكامل بين أدلة خط الأساس وأدلة ما بعد الإصلاح والملحق

### أ) خط الأساس (تسليم High كما هو — قبل أي تعديل من Neon Extra)
- **البناء غير التزايدي:** `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore` → **PASS (`0 Warning(s), 0 Error(s)`, `33.94s`)**.
- **الاختبارات على PG17 معزول:** **`436 / 437 PASSED`** (`Baseline Batch 1: 207/207` + `Baseline Batch 2: 229/230` مع الفشل القديم الوحيد الموثّق `WarrantyTests.cs:173` / `P08-TEST-01`).
- **نتيجة المراجعة:** اكتُشفت `5` عيوب مؤكدة في خط الأساس (`P04-QA-01..05`) موثّقة بالتفصيل في `01-baseline-qa.md`.

### ب) إعادة التحقق النهائية بعد إصلاح `P04-QA-01..05` وتنفيذ ملحق `P04-DEC-01..03`
- **البيئة المعزولة:** `PORT_5432_OPEN = False` · قاعدة المتجر المحلية (`127.0.0.1:5543`) **غير ممسوسة** · Docker Desktop `29.9.2` (`postgres:17-alpine` عبر Testcontainers) · مشغّل xUnit v2 داخل العملية (`QaXunitRunner` خارج المستودع).

| الفحص / الدفعة (بعد الإصلاح والملحق) | النتيجة | التفاصيل |
|---|---|---|
| **`dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`** | **PASS** (`42.52s`) | **`0 Warning(s)`, `0 Error(s)`** |
| **اكتشاف xUnit (`QaXunitRunner --list`)** | **1,505 حالة** | موزعة على `148` فئة اختبار (`+6` حالات PG17+HTTP جديدة + توسيع `StoreSettingsRulesTests`؛ `0` محذوفات) |
| **Post-Edit Batch 1 (`5` فئات — Phase 04 + QA + الملحق)** | **PASS (`22 / 22`)** (`105.37s`) | `Phase04IndependentQaAndOwnerAddendumTests (6/6)`, `Phase04SerialsAndInvoiceSnapshotTests (5/5)`, `Phase04InventoryStocktakeAndAssembliesTests (6/6)`, `ScannerBridgeTests (4/4)`, `ScannerBridgeHttpTests (1/1)` |
| **Post-Edit Batch 2 (`11` فئة — الوحدة والعقد والحراس)** | **PASS (`271 / 271`)** (`5.36s`) | `ApiContractTests (4/4 بدون UPDATE_API_CONTRACT)`, `ApiErrorCatalogTests (6/6)`, `PermissionLiteralsTests (1/1)`, `StockItemRulesTests`, `StockValueRuleTests`, `AssemblyRulesTests`, `InvoiceRulesTests`, `StoreChangesTests`, `StoreSettingsRulesTests (45/45)`, `PreviewInitializationTests`, `OrderRulesTests` |
| **Post-Edit Batch 3A (`6` فئات — انحدار PG17 مبيعات/فواتير/صلاحيات/إعدادات)** | **PASS (`86 / 86`)** (`311.87s`) | `SalesPostgreSqlTests (39/39)`, `InvoicePostgreSqlTests (20/20)`, `CashierRoleTests (2/2)`, `RetailAuthorizationMatrixTests (8/8)`, `StoreSettingsPostgreSqlTests (9/9)`, `BusinessReconciliationPostgreSqlTests (7/7)` *(إجمالي 86 حالة)* |
| **Post-Edit Batch 3B (`5` فئات — انحدار PG17 مخزون/تجميعات/أساسيات/أوديت)** | **PASS (`69 / 69`)** (`226.43s`) | `StockItemPostgreSqlTests (19/19)`, `StockItemSlugMigrationTests (1/1)`, `AssemblyPostgreSqlTests (13/13)`, `RetailCorePostgreSqlTests (21/21)`, `AuditLogTests (15/15)` |
| **إجمالي الخلفية بعد آخر تعديل** | **PASS (`448 / 448`)** | **`0 Failed`, `0 Skipped`** عبر `27` فئة اختبار |
| **عقد OpenAPI و`@mas/api-client`** | **PASS** | `packages/api-client/openapi.v1.json` متطابق (`ApiContractTests 4/4`) · `npm run typecheck -w @mas/api-client` (`openapi-typescript` → `schema.d.ts` + `tsc --noEmit`: `0` أخطاء) · `npm test -w @mas/api-client`: **`5 / 5 PASSED`** |
| **نظافة الفروقات والحدود** | **PASS** | `git diff --check -- src/ tests/ packages/ docs/backend-review/` (`exit 0`) · `0` تعديلات في `apps/web/` أو ملفات خطة Codex · `0` عمليات بناء للواجهة · `0` Commit / Push / Deploy |

---

## 2. مصفوفة التحقق من قرارات المالك والحدود الإلزامية

| البند | الحالة | دليل الإثبات المباشر |
|---|---|---|
| **`P04-DEC-01`** (`SalesSettings.requireSerialOrReasonOnDelivery` + `serialSummary.requireSerialOrReasonOnDelivery` + `409 SERIAL_REASON_REQUIRED`) | **`VERIFIED` (Backend + Contract)** | `P04_DEC_01_and_02_...` + `P04_DEC_01_strict_mode_covers_delivery_pos_duplicate_units_and_reserved_and_display_only_builds` + `StoreSettingsRulesTests` + `schema.d.ts` *(الافتراضي `false` موثّق كمقترح تقني للتوافق الخلفي وليس قرارًا إضافيًا من المالك)* |
| **`P04-DEC-02`** (حصر تعديل السيريال بـ `Inventory.StockAdjust`، بلا صلاحية إضافية للكاشير، بلا خلط `Redacted`/`Missing`) | **`VERIFIED` (Backend + Permissions)** | `CashierRoleTests (2/2)` + `P04_DEC_01_and_02_...` (`403` للكاشير على `PUT /units/{id}/serial` و`Delivery`، `200` لمسؤول المخزون، صفر تسريب سيريال/تكلفة) |
| **`P04-DEC-03`** (`PosPreview.hasMissingSerials` قراءة فقط وفق التخصيص المتوقع + التحقق النهائي على الوحدات الفعلية) | **`VERIFIED` (Backend + Contract)** | `P04_DEC_03_pos_preview_hasMissingSerials_covers_fifo_builds_split_privacy_and_allocation_drift` + `schema.d.ts` (FIFO، سطور مكررة، `Reserved` و`DisplayOnly`، تفكيك، صفر حجز/تسريب، وتغيّر الوحدة بين المعاينة والتسليم بالاتجاهين) |
| **`P04-QA-01..05`** (عيوب خط الأساس الخمسة) | **`VERIFIED`** | سباق `Task.WhenAll` (`P04-QA-01`)، مرتجع وإعادة بيع لطلب أقدم (`P04-QA-02`)، `DisplayOnly` في `QuoteService` (`P04-QA-03`)، FIFO `, id` وترتيب `units` (`P04-QA-04`)، و`[null]`/محارف التحكم وتصحيح `64` مقابل `128` (`P04-QA-05`) |
| **`M80 → M81` و`HasPendingModelChanges() == false`** | **`VERIFIED`** | مُثبت لكلٍّ من `RetailDbContext` و`StorefrontDbContext` + الحفاظ على الفواتير القديمة بلا أرقام وهمية |
| **التوافق مع حدود المالك** | **`VERIFIED`** | لم تُمس `apps/web/` أو ملفات خطة Codex أو قاعدة المتجر `5543` أو قرارات Phase 03 المعلّقة، ولم تُشغَّل عمليات بناء الواجهة، وتوقف العمل تمامًا قبل Phase 05 |

---

## 3. ما لم يُختبر هنا (بشفافية — مسؤولية Codex / المالك)
1. **بناء الواجهة الأمامية `apps/web/` واختبارات المتصفح Playwright E2E:** خارج نطاق هذه الجولة بالتوجيه الصريح (`Codex` يعمل بالتوازي على `apps/web/` وسيربط العقد المحدَّث في `frontend-handoff.md` و`schema.d.ts` ثم يشغّل بناء الواجهة وE2E).
2. **`WarrantyPostgreSqlTests.Public_lookup_returns_a_flat_newest_first_list_without_order_phone_or_serial` (`WarrantyTests.cs:173`):** فشل سابق معروف من Phase 03 (`P08-TEST-01`) ومؤجّل رسميًا لـ Phase 08 دون تعديله في Phase 04.
3. **الترحيل على قاعدة البيانات الحية `127.0.0.1:5543`:** لم يُجرَ التزامًا بحظر لمس قاعدة المتجر قبل إذن المالك.

---

## 4. قرار الجاهزية النهائي
- **حالة Phase 04 (الباك إند + OpenAPI + `@mas/api-client`):** **`VERIFIED (GO لربط Codex A10)`**.
- **العقد جاهز فورًا للربط مع Codex** وفق `docs/backend-review/phases/phase-04/frontend-handoff.md` و`packages/api-client/src/generated/schema.d.ts`.
- **توقف تام قبل Phase 05:** لا تبدأ Phase 05 إلا بعد مراجعة المالك واعتماده (مع بقاء قرارات Phase 03 الفرعية المعلّقة في `phases/phase-03/independent-qa/06-remaining-decisions.md` كما هي، وتأكيد المالك متى يفعّل `requireSerialOrReasonOnDelivery` من الإعدادات أو إن كان يرغب بتغيير الافتراضي التقني `false`).
