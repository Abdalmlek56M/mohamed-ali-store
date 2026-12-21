# نتائج التحقق والاختبار المعزول — Phase 04 Verification Results

- **المرحلة:** Phase 04 — المخزون والوحدات والتجميعات الجاهزة وحد العرض والجرد وماسح الباركود + **مسار السيريال المشترك (A10)**
- **تاريخ التحقق:** 2026-12-19
- **البيئة المعزولة:**
  - المنفذ `127.0.0.1:5432`: مغلق (`0` مستمعين).
  - قاعدة المتجر المحلية (`127.0.0.1:5543`): **لم تُمسّ نهائيًا**.
  - Docker Desktop `29.9.2` بحاويات `postgres:17-alpine` مؤقتة ومعزولة عبر `Testcontainers`.
  - مشغّل xUnit v2 داخل العملية (`QaXunitRunner` في مجلد `scratch` خارج المستودع لتجاوز قيد Windows `Win32Exception 5` في `dotnet test` / `testhost`).
  - `0` تعديلات في `apps/web/`، `0` تعديلات على ملفات Codex، `0` Commit / Push / Deploy.

---

## 1. نتائج البناء والعقد والواجهة (قراءة فقط)

| الفحص | الأمر / النطاق | النتيجة |
|---|---|---|
| **بناء كامل غير تزايدي** | `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore` | **PASS** — `0 Warning(s)`, `0 Error(s)` |
| **مزامنة OpenAPI** | `ApiContractTests` (بدون `UPDATE_API_CONTRACT`) | **PASS** — `4 / 4` (`packages/api-client/openapi.v1.json` مطابق 100%) |
| **كتالوج أخطاء العربية** | `ApiErrorCatalogTests` | **PASS** — `6 / 6` (جميع الرسائل الـ 9 الجديدة مترجمة للفصحى) |
| **مصفوفة الصلاحيات** | `PermissionLiteralsTests` | **PASS** — `1 / 1` |
| **عميل TypeScript (`@mas/api-client`)** | `npm run generate` + `tsc --noEmit` + `npm test` | **PASS** — `0` أخطاء + `5 / 5` اختبارات وحدة |
| **الواجهة الأمامية قراءة فقط (`@mas/web`)** | `tsc --noEmit` + `eslint --max-warnings 0` + `node --test` | **PASS** — `0` أخطاء، `0` تحذيرات، **`1,092 / 1,092` PASS** (`0` ملفات معدّلة في `apps/web/`) |
| **نظافة الفروقات** | `git diff --check -- src/ packages/ docs/backend-review/` | **PASS** (`exit 0`) |

---

## 2. نتائج اختبارات الخلفية (الوحدة + PostgreSQL 17 المعزول)

| الدفعة / الملف | النوع | النتيجة | ما تم التحقق منه |
|---|---|---|---|
| **`Phase04SerialsAndInvoiceSnapshotTests`** *(جديد)* | PG17 + HTTP | **PASS (`5 / 5`)** | ترقية `M80 → M81` مع بيانات فواتير قديمة + `HasPendingModelChanges() == false`؛ رؤية الكاشير (`Redacted` مقابل `Missing` + `SerialSummary` + `AccessToken == ""` + صفر تسريب للتكلفة أو السيريال)؛ تعديل السيريال قبل التسليم (`Confirmed`/`Preparing`/`Shipped`) ومنعه بعد التسليم (`409`)؛ حفظ أسباب عدم السيريال لكل وحدة مع الموظف والتوقيت والتحقق الكامل (`400`/`409`) والتوافق الخلفي؛ لقطة الفاتورة المجمّدة وإعادة الطباعة بعد المرتجع وتعديل السيريال وإعادة البيع + التجميعات والقطع المكررة وعدم كشف السبب الداخلي للعميل |
| **`Phase04InventoryStocktakeAndAssembliesTests`** *(جديد)* | PG17 + HTTP | **PASS (`6 / 6`)** | `MaxDisplayedCount` على المتجر والبطاقات و`PC Builder` والطلب الأونلاين وتجميعات `DisplayOnly` دون تقييد POS؛ نوافذ الجدولة الزمنية (`PublishAtUtc`/`UnpublishAtUtc`) على `GetCards`/`Builder`/`NotifyMe`؛ دورة `DisplayOnly` كاملة + `MatchBuildAsync` + حفظ `StockMode` بالنسخ + ثوابت `Published` + إخفاء السيريال بالتجميعات؛ مزامنة `StockUnit.Name` للوحدات غير المباعة فقط + `RestockAsync`؛ جناح `Stocktake` الكامل مع حذف عمود `serial`/`cost` في التصدير؛ واستقلالية Retail عند `Features:LegacyWarehousesEnabled = false` (`DEC-01`) |
| **`ScannerBridgeTests` + `ScannerBridgeHttpTests`** *(جديد)* | Unit + PG17 HTTP | **PASS (`5 / 5`)** | سقف 5 جلسات وإغلاق الجلسة المطرودة؛ التمديد المنزلق 15د وسقف 30د؛ التزامن الذري بين `PollEventsAsync` و`PushCode` عبر 20 جولة بلا فقدان إشعار؛ التمييز الدقيق بين `400 BadRequest` (`InvalidCode`) و`409 Conflict` (`CapacityReached`) و`404 NotFound` (مغلقة/منتهية) و`403 Forbid` |
| **دفعة الوحدة والعقد (`9` فئات)** | Unit + Host | **PASS (`146 / 146`)** | `StockItemRulesTests`, `StockValueRuleTests`, `AssemblyRulesTests`, `InvoiceRulesTests`, `StoreChangesTests`, `PreviewInitializationTests`, `ApiContractTests (4/4)`, `ApiErrorCatalogTests (6/6)`, `PermissionLiteralsTests (1/1)` |
| **دفعة انحدار PG17 #1 (`7` فئات)** | PG17 | **PASS (`85 / 85`)** | `StockItemPostgreSqlTests (19/19)` *(بعد تحديث اختبارين قديمين في `StockItemTests.cs` للتوافق مع قواعد Phase 03 للـ `IdempotencyKey` وتفرد السيريال)*، `StockItemSlugMigrationTests`, `AssemblyPostgreSqlTests (13/13)`, `RetailCorePostgreSqlTests (21/21)`, `InvoicePostgreSqlTests (20/20)`, `CashierRoleTests (2/2)`, `RetailAuthorizationMatrixTests (8/8)` |
| **دفعة انحدار PG17 #2 (`9` فئات)** | PG17 | **`137 / 138`** *(1 فشل سابق من Phase 03 خارج نطاق Phase 04)* | `SalesPostgreSqlTests (39/39)`, `BusinessReconciliationPostgreSqlTests (7/7)`, `BuilderTests`, `BuilderMigrationTests`, `NotifyMeTests (14/14)`, `PreviewInitializationPostgreSqlTests`, `AuditLogTests`, `DataResetTests` — كلها **PASS 100%**. حالة واحدة في `WarrantyPostgreSqlTests` (`Public_lookup_returns_a_flat_newest_first_list_without_order_phone_or_serial`, `WarrantyTests.cs:173`) فشلت بسبب محاولتها استلام وحدتين منفصلتين بنفس السيريال `SN-SHARED-9` وهو ما أصبحت قاعدة Phase 03 (`P03-BUG-03`) ترفضه؛ سُجّلت بشفافية لمتابعة Phase 08 دون تعديلها هنا |

- **إجمالي اختبارات الخلفية المُنفَّذة:** **`384 / 385 PASS`** (`16/16` جديدة لـ Phase 04 + `368/368` في نطاق Phase 04 والانحدار + `1` اختبار سابق في `WarrantyTests.cs` متأثر بقاعدة تفرد السيريال من Phase 03).

---

## 3. ما لم يُختبر في هذه الجولة (بشفافية كاملة)
1. **اختبارات المتصفح Playwright E2E (`apps/web/e2e/`):** لم تُشغَّل لأن شاشات `apps/web/` لم تُعدَّل بعد في هذه الجولة (سيُربط عقد السيريال الجديد في `SerialReview.tsx` و`serial-review-rules.ts` و`invoice-lines.ts` بواسطة Codex ثم تُشغَّل E2E).
2. **`next build` للواجهة الأمامية:** لم يُشغَّل لعدم وجود أي تعديل في `apps/web/` (تم التحقق الكامل بـ `tsc --noEmit` و`eslint --max-warnings 0` و`1,092/1,092` اختبار وحدة).
3. **تشغيل `dotnet test` / `testhost` القياسي:** ما زال مقيّدًا على بيئة Windows الحالية بـ `Win32Exception (5)` في `OpenProcess`، وتم التنفيذ الفعلي الكامل عبر مشغّل xUnit v2 داخل العملية على Docker PG17 معزول.
4. **الترحيل على قاعدة البيانات الحية `127.0.0.1:5543`:** ممنوع بلا إذن صريح من المالك؛ تم إثبات ترقية `M80 → M81` على قاعدة PostgreSQL 17 معزولة فقط.

---

## 4. الحالة النهائية للمرحلة الرابعة (تحديث بعد Independent QA والملحق `P04-DEC-01..03` — Neon Extra)

- **تقييم خط الأساس المستقل (قبل أي تعديل على تسليم High):**
  - `dotnet build --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `33.94s`)**.
  - اختبارات الخلفية على PG17 معزول: **`436 / 437 PASS`** (`Baseline Batch 1: 207/207` + `Baseline Batch 2: 229/230`؛ الفشل الوحيد السابق `WarrantyTests.cs:173` / `P08-TEST-01`).
  - اكتشاف `5` عيوب مؤكدة في خط الأساس (`P04-QA-01..05`) موثّقة في `independent-qa/01-baseline-qa.md`.
- **إعادة التحقق النهائية بعد إصلاح `P04-QA-01..05` وتنفيذ ملحق قرارات المالك (`P04-DEC-01..03`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `42.52s`)**.
  - اختبارات الخلفية بعد آخر تعديل (`27` فئة اختبار، اكتشاف `1,505` حالة عبر `148` فئة): **`448 / 448 PASSED` (`0 Failed`, `0 Skipped`)**:
    - `Post-Edit Batch 1` (Phase 04 + QA + الملحق — `5` فئات): **`22 / 22 PASS`** (`105.37s`)
    - `Post-Edit Batch 2` (الوحدة والعقد والحراس — `11` فئة، شاملة `ApiContractTests 4/4` بدون `UPDATE_API_CONTRACT`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`, `StoreSettingsRulesTests 45/45`): **`271 / 271 PASS`** (`5.36s`)
    - `Post-Edit Batch 3A` (PG17 `Sales`, `Invoice`, `CashierRole`, `RetailAuthorizationMatrix`, `StoreSettings`, `BusinessReconciliation`): **`86 / 86 PASS`** (`311.87s`)
    - `Post-Edit Batch 3B` (PG17 `StockItem`, `StockItemSlugMigration`, `Assembly`, `RetailCore`, `AuditLog`): **`69 / 69 PASS`** (`226.43s`)
  - `@mas/api-client`: `npm run typecheck` (`openapi-typescript` → `schema.d.ts` + `tsc --noEmit`: `0` أخطاء) + `npm test` (`5 / 5 PASS`).
  - `git diff --check -- src/ tests/ packages/ docs/backend-review/`: **PASS (`exit 0`)**؛ `0` تعديلات في `apps/web/` أو ملفات خطة Codex ولم تُشغَّل عمليات بناء الواجهة التزامًا بتوجيه المالك.
- **الحالة النهائية:** **`VERIFIED` للباك إند وعقد API و`@mas/api-client` (جاهز فورًا لربط Codex `A10`؛ توقف تام قبل Phase 05)**. راجع التفاصيل الكاملة في `phases/phase-04/independent-qa/{01-baseline-qa,02-addendum-p04-dec-01-to-03,03-verification-and-verdict}.md`.
