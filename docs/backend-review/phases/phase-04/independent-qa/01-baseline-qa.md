# 01 — تقييم خط الأساس المستقل (قبل أي تعديل) — Phase 04 Baseline Independent QA

- **تاريخ التدقيق:** 2026-12-19
- **المدقّق المستقل:** Neon Extra
- **النطاق المُراجَع:** تسليم Neon High للمرحلة **Phase 04** كما هو (`FIXED`) **قبل** إدخال أي تعديلات لعيوب QA أو لملحق قرارات المالك (`P04-DEC-01..03`).
- **قاعدة الفصل المنهجي:** هذا التقرير يسجّل تقييم خط الأساس وأدلة التشغيل على تسليم High الأصلي بشكل مستقل تمامًا عن الإصلاحات والملحق الموثَّقين في `02-addendum-p04-dec-01-to-03.md` و`03-verification-and-verdict.md`.

---

## 1. ملخص مراجعة تسليم High مقابل قواعد الأعمال والتكامل

تمت قراءة ومراجعة جميع ملفات الإنتاج والاختبارات والترحيل في نطاق Phase 04 (المخزون والوحدات، الحجز الذري وفك الحجز وانتهاء المهلة، الجرد الفعلي `Stocktake`، `MaxDisplayedCount`، نوافذ الجدولة الزمنية `PublishAtUtc`/`UnpublishAtUtc`، التجميعات بوضعَي `Reserved` و`DisplayOnly`، جسر الماسح `ScannerBridge`، ترقية `M80 → M81`، حالة السيريال `UnitSerialState`، تجميد لقطة السيريال في الفاتورة، تشخيص `BLD-01`، واستقلالية Retail عن `Modules/Inventory` وفق `DEC-01`):

| المحور | تقييم خط الأساس (تسليم High) | ملاحظات وأدلة الفحص المستقل |
|---|---|---|
| **ترقية `M80 → M81` والفواتير القديمة** | **PASS (سليم)** | `20261219150001_M81_OrderComponentSerialSnapshots.cs` يضيف الأعمدة الـ 5 القابلة للـ `NULL` دون كسر صفوف قائمة؛ `HasPendingModelChanges() == false` مُثبت على PG17؛ والفواتير القديمة قبل `M81` ترجع لسيريال الضمان ثم الوحدة دون اختلاق أرقام. |
| **فصل `Present` / `Redacted` / `Missing` وخصوصية الكاشير** | **PASS (سليم)** | `OrderService.GetAdminOrderDetailAsync` و`InvoiceDocuments` يفصلان `Redacted` عن `Missing` بدقة؛ `AccessToken == ""` لمن لا يملك `Inventory.ViewSerials`؛ ولا تسريب للسيريال أو التكلفة أو السبب الداخلي للعميل. *(ملاحظة ترتيب الوحدات مسجّلة في `P04-QA-04`)* |
| **تعديل السيريال قبل التسليم ومنعه بعده (`PUT /units/{id}/serial`)** | **PARTIAL — عيبان مؤكدان (`P04-QA-01`, `P04-QA-02`)** | الحراسة الأساسية صحيحة ومقيدة بـ `Inventory.StockAdjust`، لكن رُصد سباق تزامن بين `Delivered` و`SetUnitSerialAsync` (`P04-QA-01`)، وخطأ في اختيار `latestOrder` بعد مرتجع وإعادة بيع لطلب أقدم إنشاءً (`P04-QA-02`). |
| **حفظ `MissingSerialReasons` وتجميد الفاتورة والضمان** | **PARTIAL — عيبان مؤكدان (`P04-QA-01`, `P04-QA-05`)** | `WarrantyRegistry.IssueForOrderAsync` كان يعيد قراءة `db.Units` بدل `SerialNumberSnapshot` وبدون قفل `FOR UPDATE` على `inventory_units` (`P04-QA-01`)؛ وإرسال عنصر `null` في JSON (`[null]`) يسبب `500 NullReferenceException` مع غياب رفض محارف التحكم في `Reason` (`P04-QA-05`). |
| **المخزون و`MaxDisplayedCount` والجدولة الزمنية (`P04-BUG-01`, `P04-BUG-07`)** | **PASS (سليم)** | نوافذ `PublishAtUtc`/`UnpublishAtUtc` و`MaxDisplayedCount` مطبّقة بدقة على المتجر والبطاقات و`PC Builder` والطلب الأونلاين وتجميعات `DisplayOnly` دون تقييد POS؛ ومزامنة `StockUnit.Name` و`RestockAsync` و`RetailAuditRestore` سليمة. |
| **الحجز الذري وفك الحجز والتجميعات (`Reserved` / `DisplayOnly`)** | **PARTIAL — عيبان مؤكدان (`P04-QA-03`, `P04-QA-04`)** | إصلاحات `P04-BUG-02..04` (دعم `DisplayOnly` في `MatchBuildAsync`، نسخ `StockMode`، ثوابت `Published`، إخفاء السيريال بالتجميعات) سليمة؛ لكن `QuoteService` يعيد `parts: []` لتجميعة `DisplayOnly` (`P04-QA-03`)، واستعلامات FIFO في `OrderStockAllocator` و`PosService` تفتقر لكاسر تعادل `id` بعد `received_at_utc` (`P04-QA-04`). |
| **الجرد الفعلي `Stocktake` (`P04-BUG-05`) وماسح الباركود (`P04-BUG-06`)** | **PASS (سليم)** | حد `128` حرفًا، معالجة تزامن المسح، حذف عمود `serial` بالتصدير دون `Inventory.ViewSerials`، و`SnapshotOrWait` الذري + إغلاق الجلسة المزاحة + أكواد `400`/`409`/`404` كلها مؤكدة ومختبرة. |
| **استقلالية `DEC-01` وتشخيص `BLD-01` (`P04-DATA-01`)** | **PASS (مؤكد 100%)** | `0` مراجع في `HardwareStore.Modules.Retail.csproj` و`src/Modules/Retail/**/*.cs` إلى `Modules.Inventory` أو `warehouses`؛ وتأكيد `100%` أن `PreviewDemoSeeder.Stock.cs` ينشئ `32` صنفًا بـ `0` صور و`board-b550m` (`qty = 4`) مستهلك بالكامل (`BLD-01`, `BLD-03`, `demo4`, `demo8`) — لم يُرخَ أي شرط توفر أو نشر. |
| **تدقيق تعديلات الاختبارات القائمة (`StockItemTests.cs`)** | **PASS (نظيف)** | التحقق عبر `git diff` أثبت أن التعديلين في `StockItemTests.cs` هما مواءمتان مشروعَتان مع قواعد Phase 03 (`IdempotencyKey` وتفرد السيريال) — **`0` اختبارات محذوفة و`0` تحققات مُضعَفة**. |

---

## 2. نتائج تشغيل خط الأساس المستقل (على تسليم High كما هو قبل أي تعديل)

- **البيئة المعزولة:** `PORT_5432_OPEN = False` · قاعدة المتجر المحلية (`127.0.0.1:5543`) **غير ممسوسة** · Docker Desktop `29.9.2` (`postgres:17-alpine` عبر Testcontainers) · مشغّل xUnit v2 داخل العملية (`QaXunitRunner` خارج المستودع).

| الفحص / الدفعة (خط الأساس قبل أي تعديل) | النتيجة | التفاصيل |
|---|---|---|
| **`dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`** | **PASS** (`33.94s`) | `0 Warning(s)`, `0 Error(s)` |
| **اكتشاف xUnit (`QaXunitRunner --list`)** | **1,499 حالة** | موزعة على `147` فئة اختبار |
| **Baseline Batch 1 (14 فئة: Phase 04 الجديدة + الوحدة + العقد + الحراس)** | **PASS (`207 / 207`)** (`54.42s`) | `Phase04SerialsAndInvoiceSnapshotTests (5/5)`, `Phase04InventoryStocktakeAndAssembliesTests (6/6)`, `ScannerBridgeTests (4/4)`, `ScannerBridgeHttpTests (1/1)`, `ApiContractTests (4/4)`, `ApiErrorCatalogTests (6/6)`, `PermissionLiteralsTests (1/1)`, `StockItemRulesTests`, `StockValueRuleTests`, `AssemblyRulesTests`, `InvoiceRulesTests`, `StoreChangesTests`, `StoreSettingsRulesTests`, `PreviewInitializationTests` |
| **Baseline Batch 2 (16 فئة انحدار PG17)** | **`229 / 230 PASS`** (`926.31s`) | `StockItemPostgreSqlTests`, `StockItemSlugMigrationTests`, `AssemblyPostgreSqlTests`, `RetailCorePostgreSqlTests`, `InvoicePostgreSqlTests`, `CashierRoleTests`, `RetailAuthorizationMatrixTests`, `SalesPostgreSqlTests`, `BusinessReconciliationPostgreSqlTests`, `BuilderTests`, `BuilderMigrationTests`, `NotifyMeTests`, `AuditLogTests`, `DataResetTests`, `StoreSettingsPostgreSqlTests` — كلها **PASS 100%**. الفشل الوحيد هو الاختبار القديم الموثّق `WarrantyPostgreSqlTests.Public_lookup_returns_a_flat_newest_first_list_without_order_phone_or_serial` (`WarrantyTests.cs:173`, تكرار `SN-SHARED-9` مقابل قاعدة Phase 03 — مسجّل تحت `P08-TEST-01` وخارج نطاق Phase 04) |
| **الإجمالي الخلفي لخط الأساس** | **`436 / 437 PASS`** | **`436 / 436` ضمن نطاق Phase 04 والانحدار** + `1` فشل سابق موثّق (`P08-TEST-01`) |
| **`@mas/api-client` (`typecheck` + `test`)** | **PASS** | `openapi-typescript` + `tsc --noEmit` (`0` أخطاء) + `5 / 5` اختبارات وحدة |
| **`git diff --check -- src/ tests/ packages/ docs/backend-review/`** | **PASS** | `exit 0` |

---

## 3. العيوب المؤكدة المكتشَفة في خط الأساس (تسليم High)

| المعرّف | الخطورة | الموقع | الوصف الجذري والأثر |
|---|---|---|---|
| **`P04-QA-01`** | **High** | `OrderStatusService.cs:68-113` · `WarrantyRegistry.cs:29` | **سباق تزامن بين التسليم (`Delivered`) وتعديل السيريال (`PUT /units/{id}/serial`):** `SnapshotSerialsAndExceptionsAsync` يقرأ `db.Units.AsNoTracking()` بدون قفل `FOR UPDATE` على `inventory_units`، كما أن `WarrantyRegistry.IssueForOrderAsync` يعيد قراءة `db.Units` بدل استخدام `component.SerialNumberSnapshot`. عند التزامن تحت PostgreSQL `READ COMMITTED` يمكن لـ `SetUnitSerialAsync` تعديل السيريال بين التقاط اللقطة وإصدار الضمان أو بعد التزام التسليم، مما يؤدي لاختلاف سيريال الفاتورة عن سيريال الضمان أو تعديل سيريال وحدة مُسلَّمة. |
| **`P04-QA-02`** | **High** | `StockItemAdminService.cs:130-140` | **اختيار خاطئ للطلب الأحدث (`latestOrder`) بعد المرتجع وإعادة البيع:** يرتب الاستعلام حسب `Order.CreatedAtUtc DESC` دون استبعاد الطلبات التي أُرجعت فيها الوحدة وفُحصت (`ReturnStatus.Inspected`). لو أُنشئ الطلب A (بحالة `New`) الساعة 10:00، ثم بيع الطلب B (POS) الساعة 10:05 وسُلّم ثم أُرجعت الوحدة للمخزون، ثم أُكّد الطلب A الساعة 10:15 وحجز الوحدة: يختار `SetUnitSerialAsync` الطلب B المُسلَّم/المفوتر ويرفض تعديل السيريال بـ `409` رغم أن `AdminOrderDetailView` يعرض `serialEditable: true` للطلب A! |
| **`P04-QA-03`** | **Medium** | `QuoteService.cs:20-22` | **قائمة أجزاء فارغة (`parts: []`) لتجميعات `DisplayOnly` في عرض السعر (`POST /api/v1/store/quote`):** يستعرض `QuoteService` مجموعة `builds[buildId].Units` فقط، وهي فارغة في `DisplayOnly`، فلا تظهر مكونات التجميعة في عرض السعر المطبوع/المُشارَك للعميل. |
| **`P04-QA-04`** | **Medium** | `OrderStockAllocator.cs:70,73,106,152` · `PosService.cs:185,196` · `OrderService.cs:135-136` | **ترتيب FIFO غير حتمي عند تساوي `received_at_utc` + عدم تطابق ترتيب `AdminOrderDetailView.units`:** وحدات الدفعة الواحدة تتشارك نفس `received_at_utc`؛ غياب `, id` في `ORDER BY` يجعل PostgreSQL MVCC يغيّر ترتيب الصفوف بعد أي `UPDATE` (مثل `SetUnitSerialAsync`) فيتضارب اختيار الوحدة بين `PosPreview` و`OrderStockAllocator`. كما أن `OrderService.GetAdminOrderDetailAsync` لم يرتب الوحدات حسب `(orderItemId, stockItemCode, componentId)` كما في `InvoiceService` و`frontend-handoff.md`. |
| **`P04-QA-05`** | **Low-Medium** | `OrderStatusService.cs:83-95` · `frontend-handoff.md:56-57` | **تحصين مدخلات `MissingSerialReasons` وتصحيح تناقض التوثيق:** إرسال `[null]` في مصفوفة JSON `missingSerialReasons` يرمي `NullReferenceException` (`500`) بدل `400`، ولا تُرفض محارف التحكم غير الصالحة في `Reason`. كما تضمّن `frontend-handoff.md:56` خطأً توثيقيًا يذكر أن الحد الأقصى للسيريال `120` حرفًا بينما الحد الحقيقي `StockItemRules.MaxSerialLength = 64` (والحد `128` خاص بمسحة الجرد `StocktakeService` فقط)، والسطر `57` ذكر "وحدة أخرى غير متلفة" بينما تفرد السيريال عام عبر كافة الوحدات. |

---

## 4. حكم خط الأساس (قبل إصلاحات Neon Extra والملحق)

- **حكم خط الأساس على تسليم High:** **أساس قوي ومُنظَّم (`436/436` نجاح في نطاق المرحلة، `0` انحدارات، `M81` و`DEC-01` و`P04-DATA-01` سليمة)**، لكنه **لا يُنقل إلى `VERIFIED` كما هو قبل إصلاح العيوب المؤكدة الخمسة (`P04-QA-01..05`)** وإضافة اختبارات الرجوع المثبِتة لها، متبوعًا بتنفيذ ملحق قرارات المالك المعتمدة (`P04-DEC-01..03`).
