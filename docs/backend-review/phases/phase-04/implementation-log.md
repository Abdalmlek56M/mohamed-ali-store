# سجل تنفيذ إصلاحات المرحلة الرابعة — Phase 04 Implementation Log

- **المرحلة:** Phase 04 — المخزون والوحدات والتجميعات الجاهزة وحد العرض والجرد وماسح الباركود + **مسار السيريال المشترك (A10)**
- **المنفّذ:** Neon High
- **التاريخ:** 2026-12-19
- **الفرع:** `codex/fix-store-delivery` *(بلا Commit / Push / Deploy؛ 0 تعديلات في `apps/web/` أو ملفات Codex؛ 0 ترحيل على قاعدة البيانات الحية `127.0.0.1:5543`)*

---

## 1. مسار السيريال المشترك مع Codex (`A10` — `P04-SERIAL-01..04`)

| المعرّف | الوصف | الملفات المعدّلة / المضافة |
|---|---|---|
| **`P04-SERIAL-01`** | فصل حالة السيريال (`UnitSerialState`: `Present` / `Redacted` / `Missing`) + ملخص جاهزية السيريال (`OrderSerialSummaryView`) وحقل `SerialEditable` المقيّد بـ `Inventory.StockAdjust` وحالة الطلب قبل التسليم، بدون كشف السيريال أو التكلفة للكاشير | `src/Modules/Retail/Domain/RetailStatuses.cs` · `src/Modules/Retail/Contracts/SalesContracts.cs` · `src/Modules/Retail/Contracts/InvoiceContracts.cs` · `src/Modules/Retail/Features/Sales/OrderService.cs` · `src/Host/HardwareStore.Api/Retail/RetailEndpoints.Sales.cs` · `src/Host/HardwareStore.Api/Retail/InvoiceDocuments.cs` |
| **`P04-SERIAL-02`** | السماح بتعديل السيريال عبر `PUT /api/v1/admin/retail/units/{id}/serial` للوحدات المحجوزة قبل التسليم (`Confirmed`/`Preparing`/`Shipped` بدون فاتورة وبدون لقطة مجمّدة)، مع إبقاء المنع الصارم (`409`) بعد التسليم/الفاتورة/المرتجع/الإتلاف، ورفض أحرف التحكم (`400`) وتأمين القفل الاستشاري `74829107` داخل معاملة | `src/Modules/Retail/Features/StockItems/StockItemAdminService.cs` |
| **`P04-SERIAL-03`** | إضافة `MissingSerialReasons` اختياريًا في `OrderStatusRequest` وحفظ السبب الداخلي + الموظف + التوقيت UTC على كل `OrderItemComponent` عند `Delivered` مع التحقق الكامل (`400`/`409`) والتوافق الخلفي الكامل عند الإغفال، مع منع ظهور السبب الداخلي للعميل مطلقًا في الفاتورة أو التتبع أو طلبات العميل | `src/Modules/Retail/Domain/SalesEntities.cs` · `src/Modules/Retail/Persistence/RetailDbContext.cs` · `src/Modules/Retail/Persistence/Migrations/20261219150001_M81_OrderComponentSerialSnapshots.{cs,Designer.cs}` · `RetailDbContextModelSnapshot.cs` · `src/Modules/Retail/Features/Sales/OrderStatusService.cs` |
| **`P04-SERIAL-04`** | تجميد لقطة السيريال وقت إصدار الفاتورة (`SerialNumberSnapshot`, `SerialSnapshotCapturedAtUtc`) ذريًا عند `Delivered` لضمان ثبات إعادة الطباعة حتى بعد المرتجع أو تعديل السيريال أو إعادة البيع؛ مع معالجة الفواتير القديمة قبل `M81` (`WarrantyRecord.SerialNumber` ثم `StockUnit.SerialNumber` دون توليد رقم وهمي) وترتيب حتمي للتجميعات والقطع المكررة | `src/Modules/Retail/Features/Invoicing/InvoiceService.cs` · `src/Modules/Retail/Features/Sales/OrderService.cs` · `src/Modules/Retail/Features/Sales/OrderStatusService.cs` |

---

## 2. إصلاحات عيوب Phase 04 المؤكدة (`P04-BUG-01..07`) والتحقق من `P04-DATA-01` و`DEC-01`

| المعرّف | العيب المؤكّد | الإصلاح المنفّذ | الملفات |
|---|---|---|---|
| **`P04-BUG-01`** | تسرب عناصر مجدولة (`PublishAtUtc` مستقبلي أو `UnpublishAtUtc` منتهٍ) في بطاقات المتجر و`PC Builder` و`NotifyMe` | تطبيق نافذة الجدولة الزمنية الموحدة مع حقن `TimeProvider` في `StoreItemService.GetCardsAsync` و`BuilderItemService` (`ListOptionsAsync`, `GetByCodesAsync`, `MatchBuildAsync`) و`StockModelLookupService.FindAvailableAsync` | `StoreItemService.cs` · `RetailEndpoints.StockItems.cs` · `BuilderItemService.cs` · `StockModelLookupService.cs` |
| **`P04-BUG-02`** | عدم دعم `AssemblyStockMode.DisplayOnly` في `BuilderItemService.MatchBuildAsync`، وفقدان `StockMode` عند نسخ التجميعة، وإمكانية إرفاق وحدات فعلية بتجميعة `DisplayOnly` | دعم `DisplayOnly` في `MatchBuildAsync` عبر `PlannedParts`، حفظ `StockMode` في `AssemblyCopyService`، ومنع إرفاق وحدات فعلية أو نقلها لهدف `DisplayOnly` بـ `409` في `AssemblyPartService` | `BuilderItemService.cs` · `AssemblyCopyService.cs` · `AssemblyPartService.cs` |
| **`P04-BUG-03`** | ثغرات ثوابت التجميعة المنشورة (`Published`): قبول `SalePrice <= 0` أو تبديل `DisplayOnly → Reserved` أو إزالة آخر وحدة/مسح الأجزاء المخططة دون إنزال إلى `Draft` | فرض `SalePrice > 0` (`400`) ومنع تحويل `DisplayOnly → Reserved` وهي منشورة (`409`) والتحقق من ربط `PlannedParts` في `UpdateAssemblyAsync`/`SetPlannedPartsAsync`، وإنزال تجميعة `Reserved` المنشورة تلقائيًا إلى `Draft` عند إزالة آخر وحدة في `RemovePartAsync` | `AssemblyService.cs` · `AssemblyPartService.cs` |
| **`P04-BUG-04`** | تسريب السيريال في استجابات التجميعات لغير حاملي `Inventory.ViewSerials` | تمرير `includeSerials = context.HasPermission("Inventory.ViewSerials")` عبر جميع نقاط وخدمات التجميعات (`AssemblyService`, `AssemblyPartService`, `AssemblyCopyService`, `BuildPartPurchaseService`, `RetailEndpoints.Assemblies.cs`) | `AssemblyService.cs` · `AssemblyPartService.cs` · `AssemblyCopyService.cs` · `BuildPartPurchaseService.cs` · `RetailEndpoints.Assemblies.cs` |
| **`P04-BUG-05`** | ثلاث فجوات في `StocktakeService`: غياب حد لطول الكود (`128`)، احتمال تسجيل فائض خاطئ عند تزامن مسح كود `MA-xxxx` قبل تجريب الوحدات المتبقية، وبقاء عمود `serial` في التصدير دون `Inventory.ViewSerials` | رفض كود > 128 حرفًا (`400`)، المحاولة عبر الوحدات المتبقية غير الممسوحة عند تعارض التزامن قبل تسجيل `Unexpected`، وحذف عمود `serial` بالكامل من التصدير عند `!includeSerials` | `StocktakeService.cs` |
| **`P04-BUG-06`** | في `ScannerBridgeService`/`Endpoints`: احتمال فقدان إشعار في `PollEventsAsync`، عدم إغلاق الجلسة المطرودة عند سقف 5 جلسات، وإرجاع `404` خطأً بدل `400`/`409` للكود الفاسد وامتلاء السعة | دمج `SnapshotOrWait` ذريًا تحت `_gate`، استدعاء `evicted.Close()` عند الإخراج، وإضافة `ScannerPushOutcome`/`ScannerPushStatus` لتمييز `400 BadRequest` (`InvalidCode`) و`409 Conflict` (`CapacityReached`) عن `404 NotFound` | `ScannerBridgeService.cs` · `ScannerBridgeEndpoints.cs` |
| **`P04-BUG-07`** | عدم مزامنة `StockUnit.Name` للوحدات غير المباعة عند تعديل اسم الصنف، نقص المعاملة والقفل وفحص أحرف التحكم في `RestockAsync`، ونقص حقول الجدولة وحد العرض في `RetailAuditRestore` | تحديث اسم الوحدات `Available`/`InAssembly` فقط عند تعديل `StockItem` (مع حفظ الاسم التاريخي للمباعة)، تأمين `RestockAsync` بمعاملة وقفل `74829107` وفحص أحرف التحكم، وإضافة `MaxDisplayedCount`/`PublishAtUtc`/`UnpublishAtUtc` إلى `RetailAuditRestore` | `StockItemAdminService.cs` · `RetailAuditRestore.cs` |
| **`ApiErrors`** | تغطية الترجمة العربية الفصحى للرسائل الجديدة | إضافة ترجمات عربية فصحى لكل رسائل الخطأ التسع الجديدة والتحقق منها بـ `ApiErrorCatalogTests` | `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs` |
| **`P04-DATA-01`** | التحقيق في سبب ظهور قطع `BLD-01` غير متاحة في `from-build/BLD-01` محليًا | ثبت أن السبب من بيانات العرض التجريبية فقط (`PhotoCount == 0` في `PreviewDemoSeeder.Stock.cs` + استهلاك جميع وحدات `board-b550m` الـ 4 في التجميعات والطلبات)؛ **لم يُرخَ أي شرط نشر أو توفر** | موثّق في `01-functional-map.md` و`frontend-handoff.md` |
| **`DEC-01`** | تأكيد استقلالية مخزون البيع الفعلي عن `src/Modules/Inventory` | تأكيد `0` مراجع في `src/Modules/Retail` إلى `Modules/Inventory` واختبار تشغيل نقاط Retail كاملة مع `Features:LegacyWarehousesEnabled = false` (`404` للمخازن القديمة) | `Phase04InventoryStocktakeAndAssembliesTests.cs` |

---

## 3. عقد OpenAPI والملفات الاختبارية الجديدة

- **عقد API والعميل:** تحديث `packages/api-client/openapi.v1.json` وإعادة توليد `packages/api-client/src/generated/schema.d.ts` (توافق خلفي 100% مع `apps/web/` دون أي تعديل عليها).
- **ملفات الاختبار الجديدة (4 ملفات / 22 اختبارًا):**
  1. `tests/HardwareStore.Api.Tests/Phase04SerialsAndInvoiceSnapshotTests.cs` (`5` اختبارات PG17 شاملة ترقية `M80 → M81` و`HasPendingModelChanges() == false` والكاشير وتعديل ما قبل التسليم وأسباب عدم السيريال ولقطة الفاتورة وإعادة الطباعة بعد المرتجع وإعادة البيع).
  2. `tests/HardwareStore.Api.Tests/Phase04InventoryStocktakeAndAssembliesTests.cs` (`6` اختبارات PG17 شاملة `MaxDisplayedCount` والجدولة الزمنية و`DisplayOnly` و`MatchBuildAsync` وإخفاء السيريال وتحديث اسم الصنف و`Stocktake` الشامل و`DEC-01`).
  3. `tests/HardwareStore.Api.Tests/ScannerBridgeTests.cs` (`4` اختبارات وحدة + `1` اختبار HTTP على PG17).
  4. `tests/HardwareStore.Api.Tests/Phase04IndependentQaAndOwnerAddendumTests.cs` (`6` اختبارات PG17+HTTP — أضافها Neon Extra لتثبيت إصلاحات خط الأساس `P04-QA-01..05` وملحق قرارات المالك `P04-DEC-01..03`) + توسيع `StoreSettingsRulesTests.cs`.

---

## 4. إصلاحات التحقق المستقل وملحق قرارات المالك (`Neon Extra` — 2026-12-19)

| المعرّف | الوصف | الملفات |
|---|---|---|
| **`P04-QA-01`** | قفل `inventory_units ORDER BY id FOR UPDATE` قبل التقاط اللقطة في `OrderStatusService.SnapshotSerialsAndExceptionsAsync` + قراءة `SerialNumberSnapshot` في `WarrantyRegistry.IssueForOrderAsync` لإغلاق سباق التزامن مع `SetUnitSerialAsync`. | `OrderStatusService.cs` · `WarrantyRegistry.cs` |
| **`P04-QA-02`** | استبعاد المرتجعات المفحوصة وترتيب `SerialSnapshotCapturedAtUtc == null` ثم `Id DESC` في `StockItemAdminService.SetUnitSerialAsync` لإصلاح تعديل السيريال قبل التسليم بعد مرتجع وإعادة بيع لطلب أقدم إنشاءً. | `StockItemAdminService.cs` |
| **`P04-QA-03`** | دعم تجميعات `DisplayOnly` في `QuoteService.QuoteAsync` عبر إسقاط `PlannedParts` بدل `parts: []`. | `QuoteService.cs` |
| **`P04-QA-04`** | إضافة كاسر التعادل الحتمي `, id` / `.ThenBy(u => u.Id)` بعد `received_at_utc` في `OrderStockAllocator` و`PosService`، وترتيب `AdminOrderDetailView.units` بـ `(orderItemId, stockItemCode, componentId)` في `OrderService`. | `OrderStockAllocator.cs` · `PosService.cs` · `OrderService.cs` |
| **`P04-QA-05`** | رفض `[null]` (`400` بدل `500`) ورفض محارف التحكم في `MissingSerialReasons` (`400` + ترجمة عربية فصحى)، وتصحيح حد السيريال في `frontend-handoff.md` (`64` مقابل `128` للجرد). | `OrderStatusService.cs` · `ApiErrorMessages.cs` · `frontend-handoff.md` |
| **`P04-DEC-01`** | إضافة `SalesSettings.RequireSerialOrReasonOnDelivery` (افتراضي `false` كمقترح تقني للتوافق الخلفي) وإرجاعه في `OrderSerialSummaryView.RequireSerialOrReasonOnDelivery` وفرض `409 Conflict` بكود `SERIAL_REASON_REQUIRED` + `missingUnitIds` عند التفعيل عبر جميع مسارات التسليم دون المساس بالفواتير التاريخية. | `SimpleSettings.cs` · `SalesContracts.cs` · `OrderService.cs` · `OrderStatusService.cs` · `RetailEndpoints.Sales.cs` · `ApiErrorMessages.cs` · `openapi.v1.json` · `schema.d.ts` |
| **`P04-DEC-02`** | تثبيت حصر تعديل السيريال بمسؤول المخزون فقط (`Inventory.StockAdjust`) دون إضافة أي صلاحية لـ `Cashier` وإثبات `403` والتمييز التام بين `Redacted` و`Missing`. | `RetailEndpoints.Sales.cs` · `OrderService.cs` · `Phase04IndependentQaAndOwnerAddendumTests.cs` |
| **`P04-DEC-03`** | إضافة `PosPreview.HasMissingSerials` عبر `PosService.ResolveExpectedUnitsAsync` المطابقة لترتيب التخصيص المتوقع (FIFO/تجميعات/تفكيك) قراءة فقط بلا حجز أو كشف سيريال/تكلفة، مع توثيق فرق تغيّر الوحدة قبل التسليم وبقاء التحقق النهائي على الوحدات الفعلية. | `PosContracts.cs` · `PosService.cs` · `openapi.v1.json` · `schema.d.ts` |
