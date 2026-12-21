# المراجعة الهندسية المستقلة وخطة التنفيذ — Phase 03 (Neon Extra)

- **تاريخ المراجعة:** 2026-12-18
- **الفرع المحلي:** `codex/fix-store-delivery` (بلا Commit / Push / Deploy / Live Migration؛ `0` تعديلات على `apps/web/`).
- **المرجع الحاكم:** `docs/neon-review.md#neon-p03-owner`، `docs/09-purchasing-commissions.md` (اعتماد المالك لـ `DEC-12`–`DEC-15` و`FUT-07`)، `docs/backend-review/phases/phase-03/{01-functional-map,02-rules-and-traceability,03-handoff-neon-extra,frontend-handoff}.md`، و`docs/backend-review/09-resume-point.md`.
- **حالة المرحلة وقت هذه الوثيقة:** `IN PROGRESS` (تظل غير `VERIFIED` لحين انتهاء التحقق المستقل `Independent QA`).

---

## 1. نتائج التحقق المستقل من جرد Phase 03

بعد فحص كود الإنتاج والاختبارات ومستهلكي الواجهة (`apps/web/` قراءة فقط) مباشرةً، تبيّن ما يلي:

### أ. تأكيد كافة بنود الجرد الساكن (`P03-BUG-01`..`09` + `P03-DEC-06` + `P03-ARCH-01` + `P03-GAP-01`)
1. **`P03-BUG-01` [حرجة — مؤكدة وموسّعة]:**
   - `PurchaseReceiptService.ReceiveAsync` تقرأ المسودة بلا قفل (`GetDraftAsync`)، و`InventoryUnitService.ReceiveAsync` تعيد `CreatedNow = false` عند وجود إذن سابق، مما يتيح للطلب B وسم الفاتورة `Received` وصرف الخزنة بينما يتلقى الطلب A (`CreatedNow = true`) خطأ `409` من `MarkReceivedAsync` فيحذف الإذن والوحدات والأصناف عبر `RollbackUnreceivedReceiptAsync`!
   - التداخل قبل commit الإذن يرمي `23505` (`500` بدل `409`)، و`CopyPhotosAsync` خارج `try/catch` قد ترمي `500` بعد التزام المخزون والمال، والسطر `75` يتخطى نسخ صور سطر `New` ثانٍ مدموج في نفس اللوت.
   - `RevertToDraftAsync` لا تتحقق من `RowVersion`، ومسار `/receive` لا يدعم `RowVersion` اختياريًا.
2. **`P03-BUG-02` [عالية — مؤكدة]:** `BuildPartPurchaseService.AddAsync` بلا أي تعويض عند فشل `ReceiveAsync` (مسودة يتيمة) أو فشل `parts.AddPartAsync` (فاتورة `Received` وفلوس مخصومة ووحدة يتيمة)، وبلا حارس `line.Quantity == 1`.
3. **`P03-BUG-03` [عالية — مؤكدة وموسّعة]:**
   - عند إرسال `UnitId` بدون `PurchaseId` يتجاوز `SupplierReturnCoordinator` فحص ملكية الفاتورة للمورد ويترك `PurchaseCode = null`.
   - **اكتشاف إضافي مستقل (`P03-BUG-03ب`):** عند إرسال `PurchaseId != null` مع `UnitId` وارد من استيراد Excel أو `Restock` (`unit.ReceiptId == null`)، يتخطى `SupplierReturnService.cs:103` فحص المطابقة تمامًا لأن الشرط `if (unit.ReceiptId is Guid receiptId)` يتجاهل حالة `null`! يجب رفض ربط وحدة بلا إيصال شراء بفاتورة شراء محددة (`400`).
   - قبول `DeductFromOwed` بقيمة `0`؛ غياب فحص طول `Reason > 500` (`500` بدل `400`)؛ مقارنة `RefundAmount` غير المقرّب مقابل `Remaining`.
4. **`P03-BUG-04` [عالية — مؤكدة وموسّعة وفق `DEC-13`]:**
   - انكشاف `UnitCost`/`LineTotal`/`Total`/`PaidAmount`/`TradeInValue`/`Remaining`/`SerialNumber` في `PurchaseView` و`PurchaseListItem` و`PurchaseOwedSummary` و`SellerSummary`/`SellerProfile` وتصدير `purchases` دون فحص `Inventory.ViewCosts`/`Inventory.ViewSerials`.
   - **اكتشافان إضافيان مستقلان (`P03-BUG-04ب/ج`):**
     - `SupplierReturnService.ListReturnableUnitsAsync:62` يعيد `includeCosts ? u.AcquisitionCost : 0m` — **قيمة محجوبة معروضة كصفر** بمخالفة صريحة لـ `DEC-13`! و`SupplierReturnView`/`RetailExportService.SupplierReturnsAsync` يعرضان `RefundAmount` دون فحص `Inventory.ViewCosts`.
     - **تسريب جانبي (Side-Channel Leak):** السماح بفلتر `owed=true` أو الترتيب بـ `TotalOwed`/`TotalPurchased` في `ListSummaryAsync`/`ListAsync` لمن لا يملك `Inventory.ViewCosts` يكشف تكاليف ومديونيات محجوبة! يجب رفض `owed=true` بـ `403` (منظم) والترتيب أبجديًا بالاسم/التاريخ عند غياب `Inventory.ViewCosts`.
5. **`P03-BUG-05` [عالية — مؤكدة]:** `supplier_returns` موجودة في `OrderTables` بدل `StockTables` في `RetailDataReset.cs:16`.
6. **`P03-BUG-06` [متوسطة–عالية — مؤكدة]:** غياب فحص تفرد السيريال ضد `db.Units` في `InventoryUnitService.ReceiveAsync` و`StockImportService` (وداخل ملف Excel نفسه)، وتضارب حد الطول (`128` في `StockItemRules.MaxSerialLength` مقابل `64` في المشتريات و`SetUnitSerialAsync`).
7. **`P03-BUG-07` [متوسطة — مؤكدة]:** عدم التقاط `DbUpdateConcurrencyException` و`DbUpdateException (IsUniqueViolation)` في `SellerService` و`PurchaseService` و`StockImportService`.
8. **`P03-BUG-08` [متوسطة — مؤكدة]:** قبول أقسام/ماركات غير نشطة في `RetailEndpoints.StockImport.cs`، عيب `XlsxImportReader.SheetPath` مع `xl/` و`../` و`\`، ورسائل عربية صلبة في `StockImportService`/`RetailEndpoints.StockImport` بدل الإنجليزية المترجمة عبر `ApiErrorMessages.cs`.
9. **`P03-BUG-09` [متوسطة — مؤكدة]:** `PartnerPercent != null && PartnerId == null` في المسودة، تقريب الأموال إلى خانتين في `PurchaseDraftRules`/`PurchasePaymentService`، حساسية حالة الأحرف في فلاتر `Status`/`Kind`، وغياب إجماليات مرتجعات المورد والرصيد الدائن عن ملف المورد.
10. **`P03-DEC-06` [معتمدة وجاهزة]:** مرجعا `Identity` و`Auditing` غير مستخدمَين في `Purchasing.csproj`، و`src/Common/Common.Application` فارغ (`0` ملفات `.cs`).

---

## 2. خطة التنفيذ على دفعات (Phase 03 فقط — دون بدء Phase 04)

| الدفعة | النطاق والبنود | التسليمات والاختبارات |
|---|---|---|
| **الدفعة 1** | سلامة الاستلام وملكية الوحدة والمرتجع ومنع تكرار أثر المخزون والمال + إصلاح `P03-BUG-01, 02, 03, 05, 06, 07, 08, 09` + `P03-DEC-06` | اختبارات تزامن `Task.WhenAll` للاستلام والدفع والمورد والاستيراد + اختبارات تعويض `PurchaseReceiptService`/`BuildPartPurchaseService`/`RequestPurchaseConversion` + `SupplierReturnTests.cs` + `RetailDataReset` + `XlsxImportReader`/`StockImport` |
| **الدفعة 2** | **`DEC-13` + `P03-BUG-04` + تسليم Codex الأول:** فصل صلاحيات `Purchasing.View` / `ReceiveGoods` / `PostBill` / `Finance.Disburse` / `Finance.VerifyPayment` / `Inventory.ViewCosts` / `Inventory.ViewSerials`، إخفاء التكلفة والسيريال (`null` لا `0`) في الردود والتصدير ومنع التسريب الجانبي، عقد الحقول المحجوبة وسبب الرفض المنظّم (`code`, `requiredPermissions`, `redactedFields`)، دعم `BankTransfer` واختيار `MoneyAccountId` وسجل دفعات الموردين بتوقيت الدفع الفعلي، والترقيم الخادمي + إجماليات مرتجعات المورد الكاملة (غير محدودة بـ 300) | مزامنة `openapi.v1.json` + توليد `@mas/api-client` + اختبارات مصفوفة الصلاحيات (موظف استلام فقط، محاسب `PostBill`، موظف صرف `Finance.Disburse`، دور مركّب، سحب صلاحية) + اختبارات تصدير `purchases` و`supplier-returns` + تحديث `frontend-handoff.md` |
| **الدفعة 3** | **`DEC-15` (ربط الشخص بالمورد بمراجعة التطابقات دون دمج تلقائي) + `DEC-12` (الاستلام الجزئي متعدد الدفعات وإلغاء المتبقي وفصل العربون)** | ترحيل `Purchasing` و`Retail` على PG17 معزول (بلا ترحيل حي) + اختبار ترقية الطلبات القديمة + اختبارات التزامن ومنع تكرار الإذن بـ `IdempotencyKey` + اختبارات حالات الشخص والمورد المشتركة والملتبسة + مزامنة OpenAPI والتوثيق |
| **الدفعة 4** | **`DEC-14` (رصيد دائن فعلي للمورد باختيار صريح + تسوية الشريك عند مرتجع المورد) + `FUT-07` (أساس عمولة القطعة في المشتريات والمستفيد المباشر والاستحقاق عند الاستلام والعكس عند مرتجع المورد)** | اختبارات قبول `DEC-14` (10k رصيد / 30k فاتورة / استخدام 6k + تزامن آخر رصيد + شريك قبل البيع وبعد مرتجع العميل) + اختبارات قبول `FUT-07` (الجدول الحسابي + الاستلام الجزئي + إعادة المحاولة + اتفاقين على قطعة + مرتجع قبل وبعد الصرف) + توثيق ما ينتظر المراحل 07 و09 و11 + مزامنة OpenAPI والتوثيق |

---

## 3. نقاط يُعلَّق فيها القيد المالي غير المحسوم (وفق توجيه المالك)
- **`DEC-12` (فائض العربون/المقايضة عند إلغاء المتبقي + الاستلام الجزئي لـ `KeepAsBuild`):** لا نفترض توزيعًا ماليًا جديدًا؛ عند إلغاء المتبقي يُرفض الطلب بـ `409` إذا تجاوز `PaidAmount + TradeInValue` قيمة الوحدات المستلمة فعليًا لحين تسوية الفائض صراحةً، ويُقيَّد `KeepAsBuild` بالاستلام الكامل لدفعة واحدة لحين اعتماد قاعدة تكلفة أجزاء التجميعة المجزّأة.
- **`DEC-14` (توزيع فرق الخسارة على الشريك المموّل وتوقيت رد أصل تمويل الشريك):** عند مرتجع وحدة شريك للمورد، يُسجَّل أثر التسوية وسناب شوت التكلفة والمسترد في سجل دائم (`partner_return_settlements`) مع منع خلق مديونية تلقائية بدون اتفاق خسارة ومنع اعتبار `CreditNote` تحصيلًا نقديًا ومنع الازدواج بعد مرتجع العميل، ويُعلَّق القيد التلقائي لتوزيع الفرق/رد رأس المال بانتظار اعتماد المالك للقاعدة التفصيلية.
- **`FUT-07` (قيود البيع والربح والتحصيل ومرتجع العميل والربحية النهائية):** يثبت أساس الشراء والاستحقاق عند الاستلام (`PurchaseNetPercent`) وتُحفظ اتفاقات البيع والربح (`PurchaseProfitPercent`, `SaleFixedAmount`, `SaleNetPercent`) كاتفاقات معلّقة (`PendingSaleSettlement`) لحين تكامل المراحل 07 (البيع والمرتجعات) و09 (التحصيل والصرف وتسوية الشركاء) و11 (تقارير الربحية دون ازدواج)، دون خصم تلقائي من الرواتب أو مقاصة أو استحداث صلاحيات جديدة.
