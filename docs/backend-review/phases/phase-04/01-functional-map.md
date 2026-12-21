# الخريطة الوظيفية التفصيلية — Phase 04 Functional Map

- **المرحلة:** Phase 04 — المخزون والوحدات والحد الأقصى للعرض والجرد الفعلي والتجميعات الجاهزة والماسح الضوئي وتبعية السيريالات (المشتركة مع Codex A10)
- **التاريخ:** 2026-12-19
- **الاعتماد المرجعي:** تم اعتماد نتيجة Independent QA للمرحلة Phase 03 للانتقال إلى Phase 04 فقط، مع إبقاء قرارات `06-remaining-decisions.md` معلّقة دون مساس.
- **نطاق التحقق من `DEC-01`:** تم التأكد من خلو `src/Modules/Retail/` بالكامل (`0` مراجع في `.csproj` أو `.cs`) من أي اعتماد على `src/Modules/Inventory/` أو جداول `warehouses`؛ مخزون البيع الفعلي يعمل مستقلاً بالكامل عبر `StockItem` و`InventoryUnit`.

---

## 1. جرد ملفات الإنتاج في نطاق Phase 04

| الطبقة | الملف | الدور الوظيفي |
|---|---|---|
| **Retail / Domain** | `StockEntities.cs`, `StockItemRules.cs`, `StockItemSlug.cs`, `PhotoOrder.cs` | كيان `StockItem`، قاعدة النشر (`!IsHidden && PhotoCount >= 3`)، `MaxDisplayedCount`، Slugs القديمة، الأسعار السياقية، طرق البيع |
| **Retail / Domain** | `InventoryEntities.cs`, `StockValueRules.cs`, `StocktakeEntities.cs`, `RetailStatuses.cs` | كيان `InventoryUnit`، حالات الوحدات (`Available`/`InAssembly`/`Sold`/`PendingInspection`/`Scrapped`/`Returned`)، استثناء قيمة المخزون، جلسات وقراءات الجرد |
| **Retail / Domain** | `AssemblyEntities.cs`, `AssemblyRules.cs`, `AllocationMath.cs` | كيان `Assembly` و`AssemblyUnit` و`PlannedPart`، وضع المخزون (`Reserved` / `DisplayOnly`)، طريقة البيع (`Full` / `FullOrSplit`)، توزيع الإيراد (`100%`)، وراثة الضمان |
| **Retail / Domain** | `SalesEntities.cs`, `InvoiceEntities.cs`, `InvoiceRules.cs` | `OrderItemComponent` (نطاق تبعية السيريالات ولقطة الفاتورة وسبب الاستثناء لكل وحدة)، `Invoice` |
| **Retail / Features / StockItems** | `StockItemAdminService.cs`, `StockItemFactory.cs`, `StockItemMapping.cs`, `StockItemSearch.cs`, `StockItemSlugs.cs`, `StoreItemService.cs`, `BuilderItemService.cs`, `StockModelLookupService.cs` | الإدارة، إعادة التزويد `Restock`، `SetUnitSerialAsync`، الصور، البحث، عرض المتجر بـ `MaxDisplayedCount` والجدولة، مطابقة `from-build`، و`NotifyMe` |
| **Retail / Features / Inventory** | `InventoryUnitService.cs`, `StocktakeService.cs`, `UnitStockValueService.cs`, `UnitPartnerService.cs` | عرض الوحدات وتقنيعها، الجرد الفعلي والتصدير، استثناء وحدة من قيمة المخزون، ربط الشريك |
| **Retail / Features / Assemblies** | `AssemblyService.cs`, `AssemblyPartService.cs`, `AssemblyCopyService.cs`, `AssemblyEditing.cs`, `AssemblyMapping.cs` | إنشاء وتعديل ونشر وتفكيك وتبديل ونسخ التجميعات (`Reserved` و`DisplayOnly`) والعرض العام |
| **Retail / Features / Sales & Invoicing** *(تبعية السيريالات)* | `OrderStockAllocator.cs`, `OrderFulfillmentService.cs`, `OrderService.cs`, `OrderStatusService.cs`, `PosService.cs`, `ReturnService.cs`, `InvoiceService.cs`, `InvoiceRegistry.cs`, `WarrantyRegistry.cs` | الحجز الذري `FOR UPDATE SKIP LOCKED`، فك الحجز، تفاصيل الطلب للكاشير (`AdminOrderDetailView.Units`)، التسليم ولقطة السيريالات، المرتجع وإعادة البيع، وإعادة طباعة الفاتورة |
| **Retail / Persistence & Audit** | `RetailDbContext.cs`, `StockItemConfiguration.cs`, `RetailAuditRestore.cs` | الجداول والفهارس والقيود (`ck_stock_items_max_displayed`, `ck_assemblies_stock_mode`, `ux_assembly_units_unit`, `ux_stocktake_scans_session_unit`) واستعادة سجل النشاط |
| **Host / API** | `RetailEndpoints.cs`, `RetailEndpoints.Inventory.cs`, `RetailEndpoints.StockItems.cs`, `RetailEndpoints.Assemblies.cs`, `RetailEndpoints.Stocktake.cs`, `RetailEndpoints.Sales.cs`, `RetailEndpoints.Invoicing.cs`, `InvoiceDocuments.cs`, `ScheduledChangesJob.cs`, `ReservationExpiryJob.cs`, `ScannerBridgeEndpoints.cs`, `ScannerBridgeService.cs`, `Builder/BuilderService.cs`, `PreviewDemoSeeder.Stock.cs`, `PreviewDemoDefinitions.cs` | نقاط HTTP، التفويض، تغليف الفاتورة، مهام الجدولة وانتهاء الحجز، جسر الماسح الضوئي، وتحليل `BLD-01` في بيانات المعاينة |

---

## 2. العمليات التجارية في Phase 04 (`P04-01` → `P04-11`)

### `P04-01` — إدارة أصناف المخزون (`StockItem`) وإعادة التزويد والـ Slugs والجدولة
- **نقاط API:**
  - `GET /api/v1/admin/retail/stock-items` (`Inventory.View`) · `GET /api/v1/admin/retail/stock-items/{id}` (`Inventory.View`)
  - `PUT /api/v1/admin/retail/stock-items/{id}` (`Inventory.StockAdjust`) · `POST /api/v1/admin/retail/stock-items/{id}/restock` (`Inventory.StockAdjust`)
  - `POST /api/v1/admin/retail/stock-items/visibility` (`Inventory.StockAdjust`) · `GET /api/v1/admin/retail/models/suggest` (`Inventory.View`)
  - صور المخزون: `POST/DELETE /stock-items/{id}/photos`, `PUT /photos/order`, `PUT /photos/meta` (`Inventory.StockAdjust`)
- **التحكم بالوصول والتقنيع:** التكلفة والشريك (`AcquisitionCost`, `PartnerId`, `PartnerPercentOverride`) تُحجب بـ `null` دون `Inventory.ViewCosts`؛ السيريال وبحث السيريال يُحجبان دون `Inventory.ViewSerials`.
- **التزامن والسلامة:** `RowVersion` (`IsConcurrencyToken`) على `StockItem` و`InventoryUnit`، تفرد `Code` و`Slug` و`StockItemOldSlug`، ومنع إعادة التزويد (`Restock`) لصنف `Used` (`409`).
- **الفجوات المرصودة:** `UpdateAsync` لا تحدّث `unit.Name` للوحدات غير المباعة (`Available`/`InAssembly`) عند تصحيح اسم الطراز؛ و`RetailAuditRestore` تغفل `MaxDisplayedCount`/`PublishAtUtc`/`UnpublishAtUtc`.

### `P04-02` — إدارة الوحدات الفردية والسيريالات (`InventoryUnit` + `PUT /units/{id}/serial`)
- **نقاط API:**
  - `GET /api/v1/admin/retail/units` (`Inventory.View`)
  - `PUT /api/v1/admin/retail/units/{id}/serial` (`Inventory.StockAdjust`)
  - `PUT /api/v1/admin/retail/units/{id}/stock-value` (`Inventory.StockAdjust`)
  - `PUT /api/v1/admin/retail/units/{id}/partner` (`Finance.ManagePartnerAgreements`)
- **الخلل المؤكد (`P04-SERIAL-04`):** `OrderStockAllocator.ClaimAsync` يضبط `unit.Status = UnitStatus.Sold` فور تأكيد الطلب (`Confirmed`) وقبل التسليم وإصدار الفاتورة، بينما `StockItemAdminService.SetUnitSerialAsync` يرفض `UnitStatus.Sold` مطلقًا (`409`)! وبذلك يستحيل إدخال سيريال ناقص لأي طلب مؤكد/قيد التجهيز/مشحون قبل تسليمه وإصدار فاتورته.

### `P04-03` — تبعية السيريالات المشتركة مع Codex (A10): عقد الكاشير، سبب الاستثناء لكل وحدة، ولقطة الفاتورة
- **المسارات القائمة (بدون إنشاء مسار مكرر):**
  - `GET /api/v1/admin/retail/orders/{id}` (`Sales.ViewOrders`) → `AdminOrderDetailView` (`Order` + `Units: AdminOrderUnitView[]` + `SerialSummary`)
  - `PUT /api/v1/admin/retail/units/{id}/serial` (`Inventory.StockAdjust`) → إدخال/تعديل السيريال قبل التسليم/الفوترة
  - `POST /api/v1/admin/retail/orders/{id}/status` (`Sales.ApproveOrder` أو `Sales.FulfillStorePickup` لطلبات الاستلام) → `OrderStatusRequest` (+ `MissingSerialReasons` الاختياري لكل وحدة عند `Delivered`)
  - `GET /api/v1/admin/retail/orders/{id}/invoice` (`Sales.ViewOrders`) و`GET /api/v1/invoices/{token}` (عام برمز غير قابل للتخمين) → `InvoiceDocument` / `InvoiceView` / `InvoicePartView`
- **دور الكاشير الفعلي (`CashierRoleTests` / `M49`):**
  - يملك: `Catalog.View`, `Inventory.View`, `Sales.CreatePOS`, `Sales.FulfillStorePickup`, `Sales.ViewCustomerContact`, `Sales.ViewOrders`.
  - **لا يملك:** `Inventory.ViewSerials`, `Inventory.ViewCosts`, `Inventory.StockAdjust`, `Sales.ApproveOrder`.
- **العيوب المؤكدة (`P04-SERIAL-01..04`):**
  1. `AdminOrderDetailView.Units` يعيد `serialNumber: null` لكل الوحدات دون `Inventory.ViewSerials`، فلا يميّز بين «سيريال موجود ومحجوب بالصلاحية» وبين «سيريال ناقص فعليًا».
  2. `OrderStatusRequest` لا يقبل سببًا مهيكلاً لكل وحدة بلا سيريال ولا يحفظه مع المنفذ والتوقيت.
  3. `InvoiceService.ViewAsync` يقرأ `unit.SerialNumber` حيًا من `inventory_units` بدل لقطة وقت إصدار الفاتورة؛ فأي مرتجع ثم تعديل سيريال أو إعادة بيع يُغيّر الفاتورة القديمة عند إعادة الطباعة!
  4. ترتيب `InvoiceLineView.Parts` يعتمد على `part.Code` وحده (غير حتمي مع القطع المكررة من نفس كود `MA-xxxx`).

### `P04-04` — الحد الأقصى للكمية المعروضة للعملاء (`MaxDisplayedCount`) والعرض العام
- **نقاط API:** `GET /api/v1/store/items`, `GET /api/v1/store/items/cards`, `GET /api/v1/store/items/{key}`, `GET /api/v1/store/assemblies`, `GET /api/v1/store/assemblies/{code}`, `POST /api/v1/orders`, `POST /api/v1/admin/retail/pos/*`, و`Builder/*`.
- **القاعدة:** العميل أونلاين والمجمّع وتجميعات `DisplayOnly` والدفع أونلاين يرون `Min(Available, MaxDisplayedCount)` فقط (مع `MaxDisplayedCount = 0` يُظهر الصنف منتهيًا أونلاين)، بينما الأدمن والـ POS يرون `Available` الكامل.
- **الخلل المؤكد (`P04-BUG-01`):** `StoreItemService.GetCardsAsync`، `BuilderItemService` (`ListOptionsAsync`, `GetByCodesAsync`, `MatchBuildAsync`)، و`StockModelLookupService.FindAvailableAsync` تتجاهل نافذة الجدولة `PublishAtUtc`/`UnpublishAtUtc`، مما يُظهر الأصناف المجدولة للمستقبل أو المنتهية للعملاء!

### `P04-05` — الحجز الذري عند `Confirmed` وفك الحجز التلقائي واليدوي
- **المنطق:** `OrderStockAllocator.ClaimAsync` يحجز ذريًا عبر `FOR UPDATE SKIP LOCKED` (أقدم وحدة متاحة FIFO)، وبقفل `SELECT 1 FROM assemblies WHERE id = ... FOR UPDATE` للتجميعات المحجوزة، و`Copies > 1` يستبدل القطع المباعة بوحدات متاحة من نفس كود `MA` أو يُرجع التجميعة `Draft` عند نقص بديل.
- **فك الحجز:** الإلغاء قبل `Completed` يعيد الوحدات (`InAssembly` إن بقيت مرتبطة بالتجميعة وتعود التجميعة `Published`، وإلا `Available`). مهمة `ReservationExpiryJob` (كل دقيقة) تفك تلقائيًا فقط إذا `ReservationAutoRelease = true` و`netPaid <= 0`؛ وإلا تُعلّم `ReservationExpiredAtUtc` للتنبيه دون مساس بالمدفوعات.

### `P04-06` — التجميعات الجاهزة (`Reserved` و`DisplayOnly`، التبديل، النسخ، التجزئة، التوزيع)
- **نقاط API:** `19` نقطة تحت `/api/v1/admin/retail/assemblies*` (`Catalog.ManageProducts`) + نقطتا المتجر العام `/api/v1/store/assemblies` و`/{code}`.
- **العيوب المؤكدة (`P04-BUG-02`, `P04-BUG-03`, `P04-BUG-04`):**
  1. يمكن إرفاق وحدات فعلية (`AddPartAsync`, `AddNewPartAsync`, أو نقل وحدة في `RemovePartAsync`) إلى تجميعة `DisplayOnly` فتُحبس الوحدات داخلها دون بيع!
  2. `AssemblyCopyService.CopyOneAsync` لا ينسخ `StockMode` فيتحول نسخ تجميعة `DisplayOnly` إلى مسودة `Reserved` مكسورة بـ `PlannedParts`.
  3. يمكن كسر شروط النشر لتجميعة منشورة (`Published`) عبر `SetPlannedPartsAsync` (إضافة قطع مكتوبة لتجميعة `Reserved` منشورة أو تفريغ/فك ربط `DisplayOnly` منشورة)، أو إزالة آخر قطعة في `RemovePartAsync` وبقاء التجميعة `Published` بلا قطع، أو التحويل `DisplayOnly → Reserved` أو تصفير `SalePrice` أثناء النشر.
  4. `RetailEndpoints.Assemblies.cs` لا يمرر `Inventory.ViewSerials` في `GetAssemblyAsync` وبقية نقاط التعديل (يمررها في `ListAssembliesAsync` فقط).

### `P04-07` — الجرد الفعلي (`Stocktake`) والتصدير
- **نقاط API:** `8` نقاط تحت `/api/v1/admin/retail/stocktakes*` (`Inventory.View` للقراءة/التصدير، `Inventory.StockAdjust` للإنشاء والمسح والحذف والإغلاق والإلغاء).
- **السلامة المحقّقة:** قفل استشاري لتسلسل `STK-YYYYMMDD-NNN`، قفل `FOR UPDATE` على الجلسة والوحدة، فهرس فريد `ux_stocktake_scans_session_unit`، ومعادلة `Expected == Matched + Missing` محفوظة حتى عند بيع وحدة أثناء الجرد، ولقطة `MissingSnapshot` عند الإغلاق.
- **العيوب المؤكدة (`P04-BUG-05`):** غياب فحص طول `request.Code <= 128` (`500` بدل `400`)؛ عند تزامن بيع أول وحدة مرشحة أثناء المسح بكود `MA-xxxx` يُسجَّل فائض `Unexpected` دون محاولة الوحدة المتاحة التالية؛ وتصدير الجرد يُبقي عمود `serial` حتى دون صلاحية `Inventory.ViewSerials`.

### `P04-08` — جسر الماسح الضوئي (`ScannerBridgeService` / `ScannerBridgeEndpoints`)
- **نقاط API:** `POST/DELETE /api/v1/admin/scanner-sessions`, `GET /api/v1/admin/scanner-sessions/{token}/events` (موظفون)، و`GET /status`, `POST /push` (عام برمز 256-بت ومحدد معدل).
- **العيوب المؤكدة (`P04-BUG-06`):** سباق فقدان تنبيه بين `SnapshotSince` و`WaitNextAsync` في `PollEventsAsync` (قد يعلّق 15 ثانية رغم وصول المسح)؛ عدم استدعاء `Close()` عند إزاحة أقدم جلسة للمستخدم؛ وإرجاع `404` بدل `400`/`409` عند وجود محارف تحكم في الرمز أو بلوغ حد `200` حدث.

### `P04-09` — تحويل التجميعة الجاهزة إلى `PC Builder` وفحص `BLD-01` في بيانات المعاينة
- **نقطة API:** `GET /api/v1/builder/from-build/{code}` → `BuilderService.FromBuildAsync` → `BuilderItemService.MatchBuildAsync`.
- **نتيجة التحقيق المؤكد في `BLD-01` (`P04-DATA-01`):**
  - سبب ظهور جميع مكونات `BLD-01` غير متاحة في بيئة Preview المحلية هو **بيانات العينة** وليس قاعدة المطابقة (ولا يجوز تخفيف شروط التوفر/النشر):
    1. `PreviewDemoSeeder.Stock.cs` ينشئ الأصناف الـ `32` بصفر صور (`PhotoCount = 0`) عمدًا (`PreviewInitializationTests`: `storefront.Total == 0`)، بينما `MatchBuildAsync` يشترط `StockItemRules.PublishedFilter` (`!IsHidden && PhotoCount >= 3`).
    2. حتى بعد رفع 3 صور لكل صنف، اللوحة `board-b550m` (`ASUS Prime B550M-A`) مُنشأة بكمية `4` وحدات في `PreviewDemoDefinitions.cs:39`، وتُستهلك كلها (`1` في `BLD-01` + `1` في `BLD-03` + `1` في طلب `demo4` المؤكد + `1` في طلب `demo8` المشحون) فتبقى **`0` وحدة حرة `Available`** لها، بينما تبقى وحدة واحدة حرة لكل من المكونات السبعة الأخرى في `BLD-01`.
  - **عيب كود حقيقي مصاحب (`P04-BUG-02` + `P04-BUG-01`):** `BuilderItemService.MatchBuildAsync` يتجاهل `AssemblyStockMode.DisplayOnly` (يقرأ `build.Units` الفارغة فقط ولا يقرأ `PlannedParts`)، كما يتجاهل نافذة الجدولة `PublishAtUtc`/`UnpublishAtUtc`.

### `P04-10` — استثناء قيمة المخزون (`ExcludedFromStockValue`)
- **النطاق:** `StockItem.ExcludedFromStockValue` + `InventoryUnit.ExcludedFromStockValue` عبر `StockValueRules` و`UnitStockValueService`.
- **المتحقق منه:** تظل القطع والوحدات المستثناة في المخزون وتُباع عاديًا، وتُستبعد تكلفتها من قيمة المخزون في الداشبورد والراكد والتصدير.

### `P04-11` — تأكيد `DEC-01` (استقلال مخزون البيع الفعلي عن `Modules/Inventory`)
- **المتحقق منه:** `HardwareStore.Modules.Retail.csproj` لا يشير إلى `HardwareStore.Modules.Inventory`، ولا يوجد أي `using` أو استعلام أو مرجع لجدول `warehouses` داخل `src/Modules/Retail/`.
