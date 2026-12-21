# ملخص التسليم المركّز إلى Neon Extra — Phase 03

> **تحديث بعد الجرد** — اعتمد المالك DEC-12 إلى DEC-15. الأولوية لـ [توجيه Neon](../../../neon-review.md#neon-p03-owner) و[تفاصيل الاعتماد والعمولة](../../../09-purchasing-commissions.md) عند اختلاف توصية سابقة.

- **التاريخ:** 2026-12-18
- **الحالة:** Phase 03 Mapping مكتملة وموثّقة ساكنًا (`REVIEWED` — `0` تعديلات على كود الإنتاج أو الاختبارات، `0` تعديلات في `apps/web/`، `0` تعديلات قاعدة بيانات، `0` Commit/Push/Deploy؛ كافة بنود Phase 01 وPhase 02 المفتوحة محفوظة بالكامل دون إغلاق أي بند).
- **ملفات Phase 03 المرجعية:**
  1. `docs/backend-review/phases/phase-03/01-functional-map.md` — الخريطة الوظيفية التفصيلية لـ `10` عمليات تجارية (`P03-01`–`P03-10`).
  2. `docs/backend-review/phases/phase-03/02-rules-and-traceability.md` — مصفوفة ربط `14` قاعدة تجارية بالتنفيذ والاختبارات وسجل العيوب (`P03-BUG-01`–`09`) و`P03-DEC-06` و`P03-ARCH-01` والفجوات (`P03-GAP-01`) والقرارات (`DEC-12`–`DEC-15`).
  3. `docs/backend-review/phases/phase-03/frontend-handoff.md` — متطلبات وقيود الواجهة لـ Codex (بلا تعديل `apps/web/` الآن).

---

## 1. الخلاصة الهندسية السريعة (ما يعمل بثبات في Phase 03)
- **ثبات تكلفة المخزون:** `InventoryUnit.AcquisitionCost` تُثبَّت عند الإنشاء فقط (`StockItemFactory` و`RestockAsync`) وغير قابلة للتعديل بعد الاستلام، مع قاعدة `StockValueRules.Counted` السليمة للاستثناء من قيمة المخزون.
- **دفتر الخزنة وقفل الرصيد:** `MoneyLedger.PostOutAsync` يقفل صف `money_accounts` بـ `FOR UPDATE` ويمنع نزول الرصيد تحت الصفر، مع قيد عكسي `append-only` (`MoneySource.PurchaseReversal`) ومفتاح عدم تكرار في `PayPurchaseAsync`/`PaySellerAsync`.
- **حماية قارئ Excel:** `XlsxImportReader` يمنع DTD والكيانات الخارجية ويفرض حدود الأجزاء والحجم والصفوف والأعمدة ولا يقيّم الصيغ.
- **عزل الحسابات (`FUT-01`):** ذمم الموردين (`purchases.Remaining`) معزولة كليًا عن حسابات ومبيعات العملاء (`store_orders`) دون أي مقاصة تلقائية.
- **تنظيف `DEC-06` جاهز:** تأكّد ساكنًا أن `Purchasing.csproj` لا يستخدم أي رمز من `Identity` أو `Auditing`، وأن `Common.Application` فارغ تمامًا (`0` ملفات `.cs` و`0` مراجع من أي مشروع آخر).

---

## 2. قائمة الأولويات للمراجعة المستقلة والتنفيذ في Phase 03 (البنود المستقلة عن قرارات المالك المعلقة)

### أولًا: عيوب كود جاهزة للمراجعة والإصلاح (لا تنتظر قرارًا جديدًا)
1. **`P03-BUG-01` [حرجة — سباق استلام الشراء وفقدان المخزون]:**
   - تأمين `PurchaseReceiptService.ReceiveAsync` و`InventoryUnitService.ReceiveAsync` و`PurchaseService.MarkReceivedAsync`/`RevertToDraftAsync` ضد السباق المتوازٍ:
     - إغلاق نافذة التزامن بحيث لا يمكن لمحاولتين متزامنتين تشغيل `inventory.ReceiveAsync` معًا أو تمكين الخاسر من استدعاء `RollbackUnreceivedReceiptAsync` على فاتورة نجح الفائز في وسمها `Received` ودفعها! (مثل: قفل/حجز ذري لحالة الاستلام أو التحقق من `IsUniqueViolation` على `ux_purchase_receipts_draft` → `409` ومنع `RevertToDraftAsync`/التراجع إلا إذا كانت الفاتورة لم تُحسَم من طلب آخر + فحص `RowVersion`).
     - حماية `CopyPhotosAsync` (لا تُفسد نجاح الاستلام الملتزم ماليًا ومخزنيًا بـ `500`؛ وعند دمج أسطر `New` في لوت واحد، جمع/استخدام أول `CopyPhotosFromItemId` غير فارغ ضمن أسطر اللوت بدل تجاهل السطر الثاني).
     - تقييم إضافة `RowVersion` اختياري على `/receive` (متوافق خلفيًا مع العقد الحالي دون كسر `PurchaseActions.tsx`).
2. **`P03-BUG-02` [عالية — تعويض `BuildPartPurchaseService.AddAsync`]:**
   - إلغاء المسودة `draft` عند فشل `ReceiveAsync`، وتنفيذ تعويض كامل (عكس الخزنة `CompensatePurchaseOutflowAsync` + التراجع عن الإذن والوحدة والفاتورة) إذا فشل `parts.AddPartAsync` بعد نجاح `ReceiveAsync` (مثل تعارض `assembly.RowVersion` → `409`)، مع حارس `line.Quantity == 1`.
3. **`P03-BUG-03` [عالية — `SupplierReturnCoordinator` و`SupplierReturnService`]:**
   - عند `UnitId != null` و`PurchaseId == null`: التحقق من أن الفاتورة المستنتجة من `unit.ReceiptId` تخص `SellerId` المرسل فعليًا (`400` خلاف ذلك) وملء `PurchaseCode` منها.
   - رفض `DeductFromOwed` عندما `RefundAmount <= 0` بـ `400`.
   - فحص طول `Reason` (`≤ 500`) قبل `SaveChangesAsync` (`400` بدل `500`/`22001`).
   - تقريب `RefundAmount` (`decimal.Round(request.RefundAmount, 2)`) قبل المقارنة مع `purchase.Remaining` في `SupplierReturnCoordinator`.
4. **`P03-BUG-05` [عالية — `RetailDataReset`]:**
   - نقل `"supplier_returns"` من `OrderTables` إلى `StockTables` في `src/Modules/Retail/Features/Reset/RetailDataReset.cs:16,23` حتى لا يؤدي تصفير `orders` وحده لمسح مرتجعات الموردين مع بقاء أثرها على `purchases` و`inventory_units`.
5. **`P03-BUG-04` [عالية — تقنيع السيريال والتناقض الداخلي في `ReceivePurchaseAsync`]:**
   - تقنيع `SerialNumber` داخل `PurchaseView` عند غياب `Inventory.ViewSerials` (في `ReceivePurchaseAsync` و`GetPurchaseAsync`)؛ وتطبيق DEC-13 المعتمد على تكلفة السطر وإجماليات الفاتورة والمورد وكشوف التصدير.
6. **`P03-BUG-06` [متوسطة–عالية — تفرد السيريال عبر المخزون وطول السيريال]:**
   - فحص تفرد `SerialNumber` (غير حساس لحالة الأحرف) ضد `db.Units` القائمة في `InventoryUnitService.ReceiveAsync` وفي `StockImportService.ImportAsync` (وكذلك داخل ملف Excel نفسه في `StockImportService`/`StockImportRules` مع الإبلاغ عنه كخطأ صف في `DryRun` و`400`/`409` عند الاستيراد).
   - توحيد الحد الأقصى لطول السيريال (`64` حرفًا) بين `StockImportRules.ParseSerial` و`PurchaseDraftRules` و`StockItemAdminService`.
7. **`P03-BUG-07` [متوسطة — أخطاء التزامن والتفرد `409` بدل `500`]:**
   - التقاط `DbUpdateConcurrencyException` و`DbUpdateException (IsUniqueViolation)` وإرجاع `409 Conflict` في: `SellerService.CreateAsync/UpdateAsync` (`ux_sellers_phone` و`RowVersion`)، `PurchaseService.UpdateAsync/CancelAsync/RecordPaymentAsync` (`RowVersion`)، و`StockImportService.ImportAsync` (`ux_stock_imports_sha256`).
8. **`P03-BUG-08` [متوسطة — `StockImport` و`XlsxImportReader`]:**
   - تصفية `LoadImportCategoriesAsync` و`GetBrandsAsync` في `RetailEndpoints.StockImport.cs` بالأقسام النشطة فعليًا (`IsEffectivelyActive`) والماركات النشطة (`IsActive`) فقط.
   - إصلاح تطبيع المسار النسبي في `XlsxImportReader.SheetPath` (`xl/` و`../` و`\`).
   - توحيد رسائل خطأ `StockImportService` و`RetailEndpoints.StockImport` عبر الإنجليزية + `ApiErrorMessages.cs` (مع اختبار `ApiErrorCatalogTests`)، والحفاظ على رسائل صفوف الإكسل المفهومة مع عدم كسر اختبارات `StockImportTests` القائمة أو تحديثها بتوافق كامل.
9. **`P03-BUG-09` [متوسطة — اتساق المسودة والتقريب والفلاتر]:**
   - رفض `PartnerPercent != null && PartnerId == null` في `PurchaseDraftRules.BuildLine`.
   - تقريب `UnitCost`, `Price`, `WithBoardExtra`, `AloneExtra`, `PaidAmount`, `TradeInValue` إلى خانتين عشريتين في `PurchaseDraftRules`، وتقريب `request.Amount` قبل المقارنة في `PurchasePaymentService`.
   - تطبيع/التحقق من فلترَي `Status` (في `PurchaseService.ListAsync`) و`Kind` (في `SellerService.ListSummaryAsync`) بلا حساسية لحالة الأحرف.
10. **`P03-DEC-06` [معتمد من المالك — جاهز للتنفيذ الآن]:**
    - إزالة المرجعين الميتين (`Identity`, `Auditing`) من `src/Modules/Purchasing/HardwareStore.Modules.Purchasing.csproj`.
    - إزالة المشروع الفارغ `src/Common/Common.Application` من `HARDWARE_STORE.slnx` وحذف مجلده بعد التحقق الكامل من البناء (`0` أخطاء/تحذيرات) والاختبارات.

### ثانيًا: فجوات الاختبار المطلوب إغلاقها لرفع Phase 03 إلى `VERIFIED` (`P03-GAP-01`)
1. اختبارات تزامن متوازٍ (`Task.WhenAll`) على `PurchaseReceiptService.ReceiveAsync` (`P03-BUG-01`), `PurchasePaymentService.PayAsync` (مع إثبات `CompensatePurchaseOutflowAsync` و`409`), `SellerService` (`23505` + `RowVersion`), و`StockImportService` (`23505`).
2. اختبارات تعويض لفشل `PurchaseReceiptService` (`CreateAssemblyAsync` / `PayPurchaseAsync` / `CopyPhotosAsync`) و`BuildPartPurchaseService` (`ReceiveAsync` / `AddPartAsync` — `P03-BUG-02`) و`RequestPurchaseConversion`.
3. ملف `SupplierReturnTests.cs` مخصص على PostgreSQL 17 يغطي: `CreditNote`، رفض `DeductFromOwed = 0`، ملكية المورد عند `PurchaseId = null` وملء `PurchaseCode`، حالات الوحدة المرفوضة (`PendingInspection`/`Reserved`/`Sold`/`InAssembly`)، `Reason > 500` (`400`)، نقاط HTTP والصلاحيات والتقنيع، وتصدير `supplier-returns`.
4. اختبارات HTTP لمصفوفة صلاحيات `PurchasingEndpoints` + `SellerService.ListSummaryAsync/GetProfileAsync` + تصدير `purchases` (غياب `NationalId`) + تقنيع `NationalId` في `audit_entries`.
5. اختبارات `StockImport` لتكرار السيريال (داخل الملف وضد `db.Units`)، رفض الأقسام/الماركات غير النشطة، و`XlsxImportReader` للمسارات النسبية، واختبار `RetailDataReset` (`orders` وحده مقابل `stock` — `P03-BUG-05`).

---

## 3. ضوابط التنفيذ بعد اعتماد المالك
- اعتمد المالك الخيارات الواردة في مرجع القرارات. نفّذ على دفعات معزولة، وسجّل ما لم يتم اختباره. لا ترحيل حي أو نشر.
- **حافظ على فصل حسابات البيع عن المشتريات ومنع أي مقاصة تلقائية (`FUT-01`).**
- **لا تعدّل أي ملفات في `apps/web/`** (كل متطلبات الواجهة موثّقة في `frontend-handoff.md` لـ Codex).
- **احتفظ بكافة بنود المتابعة المفتوحة من Phase 01 وPhase 02** في `docs/backend-review/10-pre-delivery-followup.md` دون إغلاق أي بند بمجرد الانتقال.
- **لا Commit أو Push أو Deploy.**
