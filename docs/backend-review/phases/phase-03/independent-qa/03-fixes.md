# 03 — سجل الإصلاحات المنفذة — Phase 03 Independent QA Fixes

توثّق هذه الوثيقة كافة التعديلات الخلفية المنفّذة لحل المشكلات المؤكدة `P03-QA-01` إلى `P03-QA-10` مع الإبقاء على `0` تعديلات في `apps/web/` وتوافق كامل مع الواجهة الحالية.

---

## 1. موديول الهوية (`src/Modules/Identity`)
- **[`PersonSupplierLinkService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Identity/PersonSupplierLinkService.cs):**
  - إضافة `FindCandidatesForSellerAsync` للبحث المستهدف عن مرشحي الربط لمورد واحد (بالهاتف أو الاسم أو المعرّف المرتبط) بدل مسح كامل جدول `persons` (`P03-QA-10`).
  - إضافة `DeactivateOrphanSupplierPersonAsync` كإجراء تعويضي إذا فشل ربط `Seller` بعد إنشاء `Person` جديد (`P03-QA-07`).

## 2. موديول المشتريات (`src/Modules/Purchasing`)
- **[`PurchaseContracts.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Purchasing/Contracts/PurchaseContracts.cs):**
  - إضافة `Guid? Id = null` اختياري في `PurchaseLineRequest` للحفاظ على معرّفات السطور عند تعديل المسودة (`P03-QA-01`).
  - إضافة `Page = 1, PageSize = 50, TotalEntries = 0` في `SupplierCreditLedgerView` (`P03-QA-10`).
- **[`PurchaseDraftRules.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Purchasing/Domain/PurchaseDraftRules.cs) و[`Purchase.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Purchasing/Domain/Purchase.cs):**
  - التحقق من صحة وعدم تكرار `PurchaseLineRequest.Id` والحفاظ على المعرّف الممرّر؛ وفصل `ApplyHeader(...)` عن `Revise(...)` لتعديل سطور المسودة في موضعها دون إعادة إنشائها (`P03-QA-01`).
- **[`PurchaseService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Purchasing/Features/Purchases/PurchaseService.cs):**
  - إضافة أقفال PostgreSQL الاستشارية على اتصال مثبّت (`AcquireCoordinationLockAsync(purchaseId)` و`AcquireSellerCoordinationLockAsync(sellerId)`) لتسلسل العمليات العابرة للموديولات (`P03-QA-01`, `P03-QA-02`, `P03-QA-03`, `P03-QA-07`).
  - إعادة كتابة `UpdateAsync` داخل معاملة `FOR UPDATE` للمحافظة على `PurchaseLine.Id` وحماية `lockedLineIds` بـ `409 PURCHASE_LINE_LOCKED_BY_COMMISSION` (`P03-QA-01`).
  - إضافة `GetLineForCommissionAsync`, `GetCommissionReferencesAsync` (بإسقاط عمودين فقط `p.Id, p.Code`), `ListPurchaseIdsForSellerAsync` (`P03-QA-01`, `P03-QA-04`, `P03-QA-10`).
  - إضافة فحص تطابق الحمولة في `ReserveReceiptBatchAsync` (`EnsureBatchIdempotencyMatch` → `409 IDEMPOTENCY_KEY_CONFLICT`) (`P03-QA-06`).
  - إضافة `FindPaymentByIdempotencyKeyAsync` و`RecordPaymentTrackedAsync` لتتبع التسجيل الفعلي وكشف تعارض الحمولة (`P03-QA-02`, `P03-QA-06`).
- **[`SupplierCreditService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Purchasing/Features/Credits/SupplierCreditService.cs):**
  - حساب إجماليات الرصيد الدائن بـ SQL `GroupBy(EntryType)` مع ترقيم خادمي (`page`, `pageSize`) بدل تحميل كل السطور في الذاكرة (`P03-QA-10`).
  - فحص تطابق المبلغ عند إعادة استخدام `IdempotencyKey` (`409 IDEMPOTENCY_KEY_CONFLICT`) وإضافة `BuildPaymentIdempotencyKey` لمنع فيضان `varchar(128)` (`P03-QA-06`).
- **[`SellerService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Purchasing/Features/Sellers/SellerService.cs):**
  - إضافة `GetForLinkScanAsync`، وتخطي استعلامات التكلفة الفرعية في `ListSummaryAsync` عند `!includeCosts`، وتحويل حساب أرصدة الدائن في `GetProfileAsync` إلى SQL `GroupBy` (`P03-QA-10`).
- **ترحيل `M61` (`Purchasing`):** [`20261219120000_M61_SupplierCreditCompositeIndex.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Purchasing/Persistence/Migrations/20261219120000_M61_SupplierCreditCompositeIndex.cs) + [`SupplierCreditConfiguration.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Purchasing/Persistence/SupplierCreditConfiguration.cs) + تحديث Snapshot بإضافة الفهرس المركّب `ix_supplier_credit_entries_seller_created (seller_id, created_at_utc, id)` (`P03-QA-10`).

## 3. موديول التجزئة والعمولات والخزنة (`src/Modules/Retail`)
- **[`CommissionEntities.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Domain/CommissionEntities.cs), [`CommissionRules.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Domain/CommissionRules.cs), [`CommissionContracts.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Contracts/CommissionContracts.cs):**
  - إضافة `IdempotencyKey` على المستفيد والاتفاق، و`CancelIdempotencyKey` على الاتفاق، و`ReversedPaidAmount` على قيد السجل (`P03-QA-05`, `P03-QA-06`).
  - إضافة `CommissionCancelAgreementRequest`, `CommissionAgreementQuery`, `UnitCommissionOwnership`، والحقول التكميلية الاختيارية على `ItemCommissionAgreementView`, `CommissionLedgerEntryView`, `CommissionStatementQuery`, `CommissionStatementView` (`TotalReversedAccrual`, `PayableBalance`, `PayoutsTotalAmount`, بيانات الترقيم المنفصل، `TotalsComplete`, `ReversedPaidAmount`, `ReversedUnpaidAmount`, `PurchaseCode`, `ItemCode`, `ItemName`, `AgreementReference`).
  - إضافة `FormatAgreementReference` (`CA-XXXXXXXX`) وفحص الحالة غير الحساس لحالة الأحرف في `CommissionRules`.
- **[`CommissionService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Features/Commissions/CommissionService.cs):**
  - تطبيق Idempotency + كشف تعارض الحمولة (`409 IDEMPOTENCY_KEY_CONFLICT`) + معالجة سباق `23505` على `CreateBeneficiaryAsync`, `CreateAgreementAsync`, `CancelAgreementAsync`, `PayoutBeneficiaryAsync` مع الإبقاء التام على السماح باتفاقات متعددة لنفس القطعة والمستفيد بمفاتيح مختلفة (`P03-QA-06`).
  - فرض التحقق الكامل من ملكية وحالة `UnitId` ومنع `PurchaseNetPercent` على وحدة مستلمة ومنع عمولات البيع/الربح على وحدات مباعة/مرتجعة/تالفة (`P03-QA-01`).
  - إعادة كتابة `ReversePurchaseCommissionsForSupplierReturnInTxAsync` بقفل المستفيدين أولًا قبل قراءة الاستحقاقات المتتبعة وتفريق `ReversedPaidAmount` عن الجزء غير المصروف المعكوس (`P03-QA-05`).
  - إعادة كتابة `GetBeneficiaryStatementAsync` بإجماليات SQL كاملة دون حد 500 + `PayableBalance` غير مفلتر + ترقيم منفصل + إضافة `ListAgreementsPagedAsync`, `ListBeneficiaryEntriesPagedAsync`, `ListBeneficiaryPayoutsPagedAsync` + قص مرجع الصرف إلى 128 حرفًا + رفض `to < from` (`P03-QA-04`, `P03-QA-08`, `P03-QA-09`).
- **[`MoneyAccountService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Features/Money/MoneyAccountService.cs):**
  - إضافة `PaySellerTrackedAsync` الذي يعيد `(AccountId, PostedNow)` ويتعامل بأمان مع سباق `23505` على `ux_money_movements_source` (`P03-QA-02`).
- **[`SupplierReturnService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Features/Sales/SupplierReturnService.cs):**
  - إضافة `allowedPurchaseIds` الاختياري في `ListReturnableUnitsAsync` لعزل وحدات كل مورد، وقص مرجع `RefundToAccount` إلى 128 حرفًا، ورفض `to < from` (`P03-QA-08`, `P03-QA-09`, `P03-QA-10`).
- **ترحيل `M80` (`Retail`):** [`20261219120001_M80_CommissionHardeningAndPhase03Indexes.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Persistence/Migrations/20261219120001_M80_CommissionHardeningAndPhase03Indexes.cs) + [`CommissionConfiguration.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Persistence/CommissionConfiguration.cs) + [`RetailDbContext.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Modules/Retail/Persistence/RetailDbContext.cs) + تنظيف الكتلة المكررة في `RetailDbContextModelSnapshot.cs`:
  - الأعمدة الجديدة + Backfill SQL لـ `reversed_paid_amount` على بيانات `M79` القديمة + قيد `ck_commission_ledger_reversed_paid` + **10 فهارس جديدة** تشمل `ix_inventory_units_receipt`.

## 4. طبقة التنسيق وواجهات API (`src/Host/HardwareStore.Api`)
- **جديد — [`PurchaseCommissionCoordinator.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Purchasing/PurchaseCommissionCoordinator.cs):** تنسيق مقفل بين المشتريات والعمولات (التعديل، الإلغاء، إلغاء المتبقي، إنشاء وإلغاء الاتفاق، والإثراء الدفعي للمراجع المقروءة) ومسجل في [`Program.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Program.cs) (`P03-QA-01`, `P03-QA-04`).
- **[`PurchaseReceiptService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Purchasing/PurchaseReceiptService.cs) و[`BuildPartPurchaseService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Purchasing/BuildPartPurchaseService.cs):** قفل `AcquireCoordinationLockAsync(purchaseId)` واستخدام `reserved.Batch.Id` لمعرف الدفعة المقدمة وتعويضها وفحص تطابق الحمولة عند إعادة المفتاح (`P03-QA-03`).
- **[`PurchasePaymentService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Purchasing/PurchasePaymentService.cs):** قفل الفاتورة + `paymentId` حتمي من `(purchaseId, idempotencyKey)` + كشف تعارض الحمولة + تعويض متتبَّع يمنع الخصم المزدوج من الخزنة (`P03-QA-02`, `P03-QA-06`).
- **[`SellerPersonLinkService.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Purchasing/SellerPersonLinkService.cs):** قفل المورد + تعويض الشخص اليتيم + دعم `sellerId`/`page`/`pageSize` في تقرير المرشحين (`P03-QA-07`, `P03-QA-10`).
- **[`RequestPurchaseConversion.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Requests/RequestPurchaseConversion.cs):** حماية تعويض إلغاء المسودة بـ `try/catch` + `LogCritical` (`P03-QA-10`).
- **نقاط API والترجمة:** [`PurchasingEndpoints.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/PurchasingEndpoints.cs), [`RetailEndpoints.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Retail/RetailEndpoints.cs), [`RetailEndpoints.Commissions.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Retail/RetailEndpoints.Commissions.cs), [`RetailEndpoints.Sales.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/Retail/RetailEndpoints.Sales.cs), [`ApiErrorMessages.cs`](file:///c:/Users/Abdalmlek/Downloads/Claude/MOHAMED%20ALI%20STORE/src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs) (إضافة 18 ترجمة عربية فصحى جديدة، ومزامنة `packages/api-client/openapi.v1.json` و`schema.d.ts`).
