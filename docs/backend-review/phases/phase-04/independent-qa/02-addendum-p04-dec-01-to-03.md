# 02 — تنفيذ ملحق قرارات المالك وإصلاح عيوب خط الأساس — Phase 04 QA Fixes & Owner Addendum (`P04-DEC-01..03`)

- **التاريخ:** 2026-12-19
- **المنفّذ:** Neon Extra (كملحق محدود داخل Phase 04 فقط، بالتنسيق مع Codex `A10` دون فتح Phase 05 أو 07 بالكامل، ودون المساس بـ `apps/web/` أو قرارات Phase 03 المعلّقة)

---

## 1. إصلاح العيوب الخمسة المؤكدة من تقييم خط الأساس (`P04-QA-01..05`)

| المعرّف | الإصلاح المُنفَّذ | الملفات | اختبار الرجوع المثبِت |
|---|---|---|---|
| **`P04-QA-01`** | قفل صفوف `inventory_units` بترتيب حتمي (`SELECT 1 FROM inventory_units WHERE id = ANY(@ids) ORDER BY id FOR UPDATE`) داخل `OrderStatusService.SnapshotSerialsAndExceptionsAsync` قبل قراءة السيريالات (مع الحفاظ على ترتيب الأقفال `orders → inventory_units` بلا أي خطر Deadlock)، وتعديل `WarrantyRegistry.IssueForOrderAsync` لقراءة `component.SerialNumberSnapshot` عند `SerialSnapshotCapturedAtUtc != null` بدل إعادة قراءة `unit.SerialNumber`. | `OrderStatusService.cs`, `WarrantyRegistry.cs` | `P04_QA_01_concurrent_delivery_and_serial_edit_are_linearizable_with_matching_invoice_and_warranty` (`5` جولات `Task.WhenAll`) |
| **`P04-QA-02`** | في `StockItemAdminService.SetUnitSerialAsync` (`unit.Status == UnitStatus.Sold`): استبعاد المرتجعات المفحوصة (`!db.OrderReturns.Any(r => r.OrderItemId == c.OrderItemId && r.UnitId == c.UnitId && r.Status == ReturnStatus.Inspected)`) والترتيب بـ `.OrderByDescending(c => c.SerialSnapshotCapturedAtUtc == null).ThenByDescending(c => c.Id)` (مع `Guid.CreateVersion7()` المولَّد لحظة الحجز) لاختيار الطلب النشط الحقيقي دائمًا. | `StockItemAdminService.cs` | `P04_QA_02_pre_delivery_serial_edit_works_after_return_and_resale_to_an_earlier_created_order` |
| **`P04-QA-03`** | دعم تجميعات `AssemblyStockMode.DisplayOnly` في `QuoteService.QuoteAsync` عبر إسقاط `PlannedParts` مع `StockItem` المرتبط (`Code`, `Name`, `Condition`, `part.Price ?? AlonePrice`) مرتّبة بـ `Code` بدل إرجاع `parts: []`. | `QuoteService.cs` | `P04_QA_03_and_04_display_only_quote_lists_planned_parts_and_fifo_and_detail_unit_order_are_deterministic` |
| **`P04-QA-04`** | إضافة كاسر التعادل الحتمي `, id` / `.ThenBy(u => u.Id)` بعد `received_at_utc` في `OrderStockAllocator` (`ClaimDisplayOnlyBuildAsync`, `RefillCopyAsync`, `ClaimStockLineAsync`) و`PosService`، وترتيب `AdminOrderDetailView.units` في `OrderService.GetAdminOrderDetailAsync` حسب `(orderItemId, stockItemCode, componentId)` بالتطابق مع `InvoiceService` و`frontend-handoff.md`. | `OrderStockAllocator.cs`, `PosService.cs`, `OrderService.cs` | `P04_QA_03_and_04_display_only_quote_lists_planned_parts_and_fifo_and_detail_unit_order_are_deterministic` |
| **`P04-QA-05`** | رفض عنصر `null` في مصفوفة `missingSerialReasons` (`400` بدل `500`) ورفض محارف التحكم غير الصالحة في `Reason` (`400` مع ترجمة عربية فصحى في `ApiErrorMessages.cs`)، وتصحيح خطأ حد طول السيريال في `frontend-handoff.md` من `120` إلى **`64`** (`StockItemRules.MaxSerialLength = 64`) مع توضيح أن **`128`** خاص فقط بمسحة الجرد `StocktakeService`. | `OrderStatusService.cs`, `ApiErrorMessages.cs`, `frontend-handoff.md` | `P04_DEC_01_and_02_setting_toggle_strict_enforcement_permissions_and_historical_immutability` |

---

## 2. تنفيذ قرارات المالك المعتمدة (`P04-DEC-01` → `P04-DEC-03`)

### أ) `P04-DEC-01` — إعداد الإلزام الاختياري عند التسليم (`requireSerialOrReasonOnDelivery`)
- **الإعداد والتخزين:**
  - أُضيف `public bool RequireSerialOrReasonOnDelivery { get; init; }` إلى `SalesSettings` (`src/Modules/Storefront/Domain/Settings/SimpleSettings.cs`).
  - يُحفَظ تلقائيًا ضمن عمود `store_settings.sales` (`jsonb`) عبر `PUT /api/v1/admin/storefront/settings/sales` (يتطلب `System.StoreSettings` + `X-Step-Up-Code`)، ومغطّى بالفعل بـ `StorefrontAuditRestore` و`StoreChanges` (`Area.Catalog | Area.Settings`) **بدون الحاجة لأي ترحيل جديد** (`HasPendingModelChanges() == false` لكلا `RetailDbContext` و`StorefrontDbContext`).
  - **القيمة الافتراضية (`false`) — اقتراح تقني للتوافق الخلفي وليس قرارًا تجاريًا إضافيًا:**
    - تم التحقق من سلوك الخادم السابق (`Phase04SerialsAndInvoiceSnapshotTests.Delivery_missing_serial_reasons_validation_and_backwards_compatibility`): الخادم كان يسمح بالتسليم غير المانع افتراضيًا عند إغفال `missingSerialReasons`.
    - لذا جُعلت القيمة الافتراضية `false` للمتاجر القائمة/المتقدمة في الترقية حتى يفعّله المالك من الإعدادات بعد اكتمال ربط شاشة Codex دون تعطيل الطلبات القائمة، ويُعرَض ذلك للمالك صراحةً كمقترح تقني فقط.
- **نقل السياسة للكاشير دون صلاحية إعدادات:**
  - أُضيف `bool RequireSerialOrReasonOnDelivery = false` إلى `OrderSerialSummaryView` (`src/Modules/Retail/Contracts/SalesContracts.cs`).
  - يقرأ `RetailEndpoints.Sales.GetOrderDetailAsync` القيمة الحية من `StoreSettingsService.GetAdminAsync` ويمررها إلى `OrderService.GetAdminOrderDetailAsync`، فتصل للكاشير في `AdminOrderDetailView.serialSummary.requireSerialOrReasonOnDelivery` مع بقاء `GET /api/v1/admin/storefront/settings` محظورًا عنه (`403 Forbidden`).
- **التنفيذ الصارم وقت التسليم (`POST /api/v1/admin/retail/orders/{id}/status`):**
  - تمرّ جميع مسارات التسليم في النظام (الاستلام `Pickup`، التوصيل `Delivery`، طلبات `POS`، الطلبات ذات الوحدات المكررة `quantity > 1`، وتجميعات `Reserved` و`DisplayOnly`) عبر نقطة واحدة هي `OrderStatusService.UpdateStatusAsync`.
  - يقرأ `RetailEndpoints.Sales.UpdateStatusAsync` السياسة الحية وقت التسليم ويمررها إلى `OrderStatusService.UpdateStatusAsync`.
  - عند التفعيل (`true`): إذا كانت أي وحدة فعلية مخصّصة للطلب بلا سيريال وبلا سبب واضح (حتى لو أُغفلت `missingSerialReasons` أو أُرسلت فارغة `[]` وحتى مع وجود نص في `notes`)، يرفض الخادم التحول إلى `Delivered` قبل إصدار الفاتورة أو الضمان أو تغيير الحالة أو حفظ أي سبب جزئي، برمز **`409 Conflict`** مع ProblemDetails:
    - `code = "SERIAL_REASON_REQUIRED"`
    - `missingUnitIds = [ ... ]` (المعرّفات الفعلية للوحدات غير الموثقة مرتّبة)
    - `title` بالعربية الفصحى: `"يجب إدخال سبب واضح لكل وحدة بدون رقم تسلسلي قبل التسليم."`
  - عند الإيقاف (`false`): يسمح بالتسليم مع تنبيه الواجهة، ويستمر في التحقق من أي أسباب مُرسلة وحفظها كاملةً.
  - الأسباب غير الصالحة (`null`، فراغ، > 500، محارف تحكم، وحدة خارج الطلب، وحدة مكررة، وحدة بسيريال، أو حالة غير `Delivered`) مرفوضة في كلا الوضعين (`400`/`409`)، ومفصولة تمامًا عن `notes`.
  - تغيير الإعداد ON/OFF لا يمس الفواتير التاريخية ولا الطلبات المُسلَّمة سابقًا.

### ب) `P04-DEC-02` — حصر تعديل السيريال بمسؤول المخزون فقط (`Inventory.StockAdjust`)
- لم تُضَف أي صلاحية لدور `Cashier` (لا تزال صلاحياته الـ 6 كما هي مُثبتة في `CashierRoleTests`).
- يظل `PUT /api/v1/admin/retail/units/{id}/serial` محصورًا بـ `Inventory.StockAdjust` (`403 Forbidden` للكاشير؛ `200 OK` لمسؤول المخزون قبل التسليم).
- يستطيع الكاشير معرفة حالة السيريال (`Redacted` مقابل `Missing` و`serialSummary` شاملة `requireSerialOrReasonOnDelivery`) وتوثيق سبب غياب السيريال لكل وحدة عند التسليم دون قراءة أي رقم تسلسلي مخفي أو تكلفة، ودون خلط `Redacted` مع `Missing`.

### ج) `P04-DEC-03` — التنبيه المبكر في معاينة الكاشير (`PosPreview.hasMissingSerials`)
- أُضيف `bool HasMissingSerials = false` إلى `PosPreview` (`src/Modules/Retail/Contracts/PosContracts.cs`).
- في `PosService.PreviewAsync`: أضيفت دالة `ResolveExpectedUnitsAsync` التي تحاكي **بنفس الترتيب الدقيق** آلية التخصيص الفعلية في `OrderStockAllocator.ClaimAsync` (التجميعات الكاملة `Reserved` و`DisplayOnly` ← أجزاء التفكيك المختارة فقط ← سطور المخزون بترتيب FIFO `(ReceivedAtUtc, Id)` مع تتبع `previewedUnitIds` عبر السطور المكررة أو المختلطة بين تجميعة `DisplayOnly` وسطـر منفصل).
- تعمل بقراءة فقط (`AsNoTracking`) **بدون أي قفل أو حجز أو تعديل للمخزون**، و**بدون كشف أي سيريال أو تكلفة أو ربح** للكاشير، و**بدون تغيير `PosPreview.Warnings`** (حفاظًا على توافق `SalesTests.cs:791`).
- **توثيق فرق المعاينة مقابل التسليم الفعلي:**
  - نظرًا لأن `PosPreview` قراءة فقط بلا حجز، يمكن أن تتغيّر الوحدة الفعلية بين المعاينة والتأكيد/التسليم (مثلًا: طلب منافس يحجز الوحدة الأقدم التي كانت بسيريال فتُخصَّص لطلب POS الوحدة التالية التي بلا سيريال، أو يُدخل مسؤول المخزون السيريال للوحدة قبل التسليم).
  - أُثبت كلا الاتجاهين اختباريًا في `P04_DEC_03_pos_preview_hasMissingSerials_covers_fifo_builds_split_privacy_and_allocation_drift`: يظل فحص `Delivered` على **الوحدات الفعلية** و**السياسة الحية** هو المرجع النهائي المُلزم دائمًا.

---

## 3. ملخص الملفات المعدّلة والمضافة في جولة Neon Extra

- **إنتاج Backend (`12` ملفًا):**
  1. `src/Modules/Storefront/Domain/Settings/SimpleSettings.cs` (`SalesSettings.RequireSerialOrReasonOnDelivery`)
  2. `src/Modules/Retail/Contracts/SalesContracts.cs` (`OrderSerialSummaryView.RequireSerialOrReasonOnDelivery`)
  3. `src/Modules/Retail/Contracts/PosContracts.cs` (`PosPreview.HasMissingSerials`)
  4. `src/Modules/Retail/Features/Sales/OrderService.cs` (تمرير `requireSerialOrReasonOnDelivery` + ترتيب `units` الحتمي `P04-QA-04`)
  5. `src/Modules/Retail/Features/Sales/OrderStatusService.cs` (قفل `inventory_units FOR UPDATE` `P04-QA-01` + تحصين `null`/محارف التحكم `P04-QA-05` + فرض `409 SERIAL_REASON_REQUIRED` `P04-DEC-01`)
  6. `src/Modules/Retail/Features/Warranty/WarrantyRegistry.cs` (قراءة `SerialNumberSnapshot` `P04-QA-01`)
  7. `src/Modules/Retail/Features/StockItems/StockItemAdminService.cs` (إصلاح اختيار `latestOrder` بعد المرتجع وإعادة البيع `P04-QA-02`)
  8. `src/Modules/Retail/Features/Sales/OrderStockAllocator.cs` (كاسر تعادل FIFO `, id` `P04-QA-04`)
  9. `src/Modules/Retail/Features/Sales/PosService.cs` (`ResolveExpectedUnitsAsync` و`HasMissingSerials` `P04-DEC-03` + كاسر تعادل FIFO `P04-QA-04`)
  10. `src/Modules/Retail/Features/Invoicing/QuoteService.cs` (دعم `DisplayOnly` في عروض الأسعار `P04-QA-03`)
  11. `src/Host/HardwareStore.Api/Retail/RetailEndpoints.Sales.cs` (تمرير `store.Sales.RequireSerialOrReasonOnDelivery` إلى `GetOrderDetailAsync` و`UpdateStatusAsync`)
  12. `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs` (الترجمتان الفصحى للرسالتين الجديدتين)
- **العقد والعميل (`2` ملفان):**
  - `packages/api-client/openapi.v1.json` · `packages/api-client/src/generated/schema.d.ts`
- **الاختبارات (`2` ملفان — `+6` اختبارات PG17+HTTP شاملة + توسيع اختبار قواعد):**
  - `tests/HardwareStore.Api.Tests/Phase04IndependentQaAndOwnerAddendumTests.cs` *(جديد — `6` اختبارات PG17+HTTP)*
  - `tests/HardwareStore.Api.Tests/StoreSettingsRulesTests.cs` *(توسيع `Sales_defaults_match_the_business_rules`)*
- **`0` تعديلات في:** `apps/web/`، ملفات خطة Codex (`docs/delivery-checkpoint.md`, `docs/07-delivery-plan.md`, `docs/08-codex-neon-delivery-plan.md`)، قرارات Phase 03 المعلّقة، أو قاعدة المتجر الحية.
