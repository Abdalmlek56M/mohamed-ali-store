# سجل التنفيذ — Phase 03 Implementation Log (Neon Extra)

- **المرحلة:** Phase 03 — الموردون والمشتريات والاستلام واستيراد Excel وتكلفة المخزون ومرتجعات الموردين
- **الحالة الحالية:** `FIXED` *(أُنجزت الدفعات 1–4 كاملةً واكتملت اختبارات PG17 المعزولة ومزامنة OpenAPI؛ تبقى Phase 03 بانتظار **Independent QA** قبل أي انتقال إلى `VERIFIED`)*
- **القيود الملتزم بها في جميع الدفعات:** `0` تعديلات في `apps/web/`، `0` Commit/Push/Deploy، `0` ترحيل على قاعدة بيانات حيّة، `0` بدء لـ Phase 04، حفظ كافة تعديلات Codex وPhase 01 وPhase 02.

---

## الدفعة 1 — سلامة الاستلام وملكية الوحدة والمرتجع ومنع تكرار المخزون والمال + تنظيف `P03-DEC-06`

**النطاق المُنجَز:** `P03-DEC-06`، `P03-BUG-01`، `P03-BUG-02`، `P03-BUG-03` (+ `P03-BUG-03ب`)، `P03-BUG-05`، `P03-BUG-06`، `P03-BUG-07`، `P03-BUG-08`، `P03-BUG-09` (باستثناء إجماليات مرتجع المورد في ملف المورد التي تتكامل مع الدفعة 2).

### 1. ملفات الإنتاج المعدَّلة / المحذوفة (18 ملفًا + 1 محذوف)
1. `HARDWARE_STORE.slnx` — إزالة مشروع `Common.Application` الفارغ (`P03-DEC-06`).
2. `src/Common/Common.Application/Common.Application.csproj` — حذف المشروع الفارغ (`P03-DEC-06`).
3. `src/Common/Common.Infrastructure/Common.Infrastructure.csproj` — إزالة المرجع الميت إلى `Common.Application` (`P03-DEC-06`).
4. `src/Modules/Purchasing/HardwareStore.Modules.Purchasing.csproj` — إزالة المرجعين الميتين إلى `Identity` و`Auditing` (`P03-DEC-06`).
5. `src/Modules/Retail/Features/Inventory/InventoryUnitService.cs` — رفض تكرار الاستلام بـ `409` بدل إرجاع `CreatedNow = false`، والتقاط تعارض الفهرس الفريد (`23505`) بـ `409`، وفحص تفرد الرقم التسلسلي عبر المخزون (`P03-BUG-01`، `P03-BUG-06`، `P03-BUG-07`).
6. `src/Modules/Purchasing/Features/Purchases/PurchaseService.cs` — إضافة `expectedRowVersion` إلى `GetDraftAsync`/`MarkReceivedAsync`/`RevertToDraftAsync`، ومعالجة `DbUpdateConcurrencyException` إلى `409`، وتطبيع مرشّح `Status` بلا حساسية لحالة الأحرف (`P03-BUG-01`، `P03-BUG-07`، `P03-BUG-09`).
7. `src/Host/HardwareStore.Api/Purchasing/PurchaseReceiptService.cs` — تمرير `RowVersion` للانتقال والتعويض، وتقييد حذف الاستلام/التجميعة بنجاح إرجاع الفاتورة إلى `Draft`، وتسجيل `LogCritical` عند فشل التعويض، وعزل `CopyPhotosAsync` بـ `try/catch` (`LogWarning`)، وإصلاح نسخ الصور للأسطر المدمجة من نوع `New` عندما يحمل سطر لاحق `CopyPhotosFromItemId` (`P03-BUG-01`).
8. `src/Host/HardwareStore.Api/Purchasing/BuildPartPurchaseService.cs` — اشتراط `Quantity == 1` (`400`)، وإلغاء المسودة عند فشل `ReceiveAsync`، وتشغيل تعويض كامل (عكس حركة الخزنة + إرجاع المسودة + إلغائها + حذف الاستلام) عند فشل `parts.AddPartAsync` (`P03-BUG-02`).
9. `src/Host/HardwareStore.Api/Purchasing/SupplierReturnCoordinator.cs` — استنتاج فاتورة الوحدة عبر `FindUnitPurchaseIdAsync` حتى مع `PurchaseId = null` لضمان التحقق من ملكية المورد وملء `PurchaseCode`، ورفض `PurchaseId` صريح مع وحدة غير مرتبطة بشراء، ورفض `DeductFromOwed` بمبلغ `<= 0`، وتقريب المبلغ قبل المقارنة مع `Remaining` (`P03-BUG-03`، `P03-BUG-03ب`).
10. `src/Modules/Retail/Features/Sales/SupplierReturnService.cs` — إضافة `FindUnitPurchaseIdAsync`، وتقييد طول `Reason <= 500` (`400`)، ومنع `DeductFromOwed <= 0`، ورفض `PurchaseId` صريح لوحدة بلا `ReceiptId` (`P03-BUG-03`، `P03-BUG-03ب`).
11. `src/Modules/Retail/Features/Reset/RetailDataReset.cs` — نقل `"supplier_returns"` من `OrderTables` إلى `StockTables` (`P03-BUG-05`).
12. `src/Modules/Retail/Domain/StockItemRules.cs` — توحيد `MaxSerialLength = 64` (`P03-BUG-06`).
13. `src/Modules/Retail/Features/StockImport/StockImportService.cs` — كشف تكرار السيريال داخل الملف وفحص تعارضه مع المخزون القائم في `DryRunAsync` و`ImportAsync` (`409`)، وتحويل استثناءات الاستيراد إلى نصوص إنجليزية موحدة مترجمة في `ApiErrorMessages.cs` (`P03-BUG-06`، `P03-BUG-07`، `P03-BUG-08`).
14. `src/Host/HardwareStore.Api/Retail/RetailEndpoints.StockImport.cs` — استبعاد الأقسام المعطّلة (بأب غير نشط) والماركات غير النشطة، وتوحيد نصوص الاستثناءات الإنجليزية (`P03-BUG-08`).
15. `src/Common/Common.Infrastructure/Export/XlsxImportReader.cs` — إصلاح تطبيع مسار الورقة (`xl/`، `./`، `\`) ورفض اجتياز المسار `..` (`P03-BUG-08`).
16. `src/Modules/Purchasing/Features/Sellers/SellerService.cs` — معالجة `DbUpdateConcurrencyException` و`23505` إلى `409` وتطبيع `Kind` في `ListSummaryAsync` (`P03-BUG-07`، `P03-BUG-09`).
17. `src/Modules/Purchasing/Domain/PurchaseDraftRules.cs` — رفض `PartnerPercent` بلا `PartnerId` وتقريب القيم المالية لخانتين عشريتين (`P03-BUG-09`).
18. `src/Host/HardwareStore.Api/Purchasing/PurchasePaymentService.cs` — تقريب `Amount` لخانتين قبل فحص `Remaining` (`P03-BUG-09`).
19. `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs` — إضافة الترجمة العربية الفصحى لكل رسالة خطأ جديدة في الدفعة 1 (`ApiErrorCatalogTests`).

### 2. ملفات الاختبارات المضافة / الموسّعة في الدفعة 1 (5 ملفات)
1. `tests/HardwareStore.Api.Tests/SupplierReturnTests.cs` *(جديد — `4` اختبارات PG17)*: ملكية المورد مع `PurchaseId = null`، رفض `PurchaseId` لوحدة بلا شراء، رفض `DeductFromOwed <= 0` و`Reason > 500`، واختبار خصم وتعويض `DeductFromOwed`.
2. `tests/HardwareStore.Api.Tests/PurchaseIntakeTests.cs` *(+`4` اختبارات PG17)*: سباق 5 طلبات استلام متوازية (`Concurrent_receives_commit_once_and_never_delete_inventory_or_throw_500`)، نسخ صور `New` المدمج وتعارض السيريال (`409`)، تعويض `BuildPartPurchaseService`، وسباق إنشاء المورد/الدفع المتوازي مع تعويض الخزنة.
3. `tests/HardwareStore.Api.Tests/StockImportTests.cs` *(+`1` اختبار PG17)*: تكرار السيريال داخل الملف وتعارضه مع المخزون واستبعاد الأقسام/الماركات غير النشطة.
4. `tests/HardwareStore.Api.Tests/XlsxImportReaderTests.cs` *(+`1` اختبار وحدة)*: تطبيع `xl/` و`./` و`\` ورفض `..`.
5. `tests/HardwareStore.Api.Tests/DataResetTests.cs` *(+`1` اختبار PG17)*: التحقق من تصفير `supplier_returns` مع قسم `stock` وبقائها عند تصفير `orders` وحدها.

---

## الدفعة 2 — `DEC-13` (فصل الصلاحيات وإخفاء التكلفة والسيريال كـ `null` و`BankTransfer` واختيار الحساب) + عقد Codex للترقيم وإجماليات المرتجعات

**النطاق المُنجَز:** `DEC-13`، `P03-BUG-04` (+ `P03-BUG-04ب` و`P03-BUG-04ج`)، الترقيم الخادمي وإجماليات مرتجعات المورد الكاملة (`SupplierReturnTotalsView` و`GET /supplier-returns/paged` و`SellerProfileView.ReturnTotals`)، `BankTransfer` + `MoneyAccountId` + تاريخ الدفع الفعلي + `purchase_payments` (`M58`)، ومزامنة `openapi.v1.json` و`@mas/api-client`.

### 1. ملفات الإنتاج والترحيلات المعدَّلة / الجديدة
1. `src/Common/Common.Domain/SupplierReturnTotalsView.cs` *(جديد)* — إجماليات مرتجعات الموردين الكاملة مفصولة حسب التسوية مع `RedactedFields` و`null` عند الحجب.
2. `src/Host/HardwareStore.Api/ApiProblemException.cs`، `src/Modules/Retail/Domain/RetailException.cs`، `src/Modules/Purchasing/Domain/PurchaseRules.cs` — دعم `extensions` المنظمة (`code`, `action`, `requiredPermissions`, `missingPermissions`) وإضافة `SellerPaymentMethod.BankTransfer` و`PurchasePaymentMethod` و`PurchaseRules.MoneyMethodOf`.
3. `src/Modules/Retail/Domain/MoneyRules.cs`، `src/Modules/Retail/Features/Money/MoneyLedger.cs`، `src/Modules/Retail/Features/Money/MoneyAccountService.cs` — رمز الخطأ المنظم `INSUFFICIENT_ACCOUNT_BALANCE`، والتحقق من تطابق نوع الحساب المختار مع طريقة الدفع (`requireKindMatch`)، وإرجاع `accountId` الفعلي المستخدم في `PayPurchaseAsync`/`PaySellerAsync`.
4. `src/Modules/Purchasing/Domain/Purchase.cs`، `PurchaseDraftRules.cs`، `Contracts/{PurchaseContracts,SellerContracts}.cs` — إضافة `IsBillPosted`/`BillPostedAtUtc`/`BillPostedByUserAccountId`/`MoneyAccountId`/`RequiresDisbursementOnReceipt` وكيان `PurchasePayment`، وتحويل حقول التكلفة/الرصيد/المدفوعات إلى `decimal?` مع `RedactedFields`.
5. `src/Modules/Purchasing/Persistence/{PurchaseConfiguration,PurchasePaymentConfiguration,PurchasingDbContext}.cs`، `Features/Reset/PurchasingDataReset.cs`، وترحيل **`20261218220000_M58_PurchaseBillPostingAndPayments`** + `PurchasingDbContextModelSnapshot.cs` — جدول `purchase_payments` (مع فهرس فريد لـ `idempotency_key`) وأعمدة اعتماد الفاتورة والحساب المالي وتوسيع `ck_purchases_method` لـ `BankTransfer` وترقية الفواتير المستلمة القديمة إلى `is_bill_posted = TRUE`.
6. `src/Modules/Purchasing/Features/Purchases/PurchaseService.cs`، `Features/Sellers/SellerService.cs` — إخفاء التكاليف والسيريال كـ `null` (لا `0`)، وحماية `owed=true` بـ `403`، والفرز بـ `Name` دون `Inventory.ViewCosts`، و`PostBillAsync` و`RecordPaymentAsync`/`RecordAdvancePaymentAsync`، وحذف أعمدة التكلفة من `ExportAsync` عند الحجب.
7. `src/Modules/Retail/Contracts/SalesContracts.cs`، `Features/Sales/SupplierReturnService.cs`، `Features/Export/RetailExportService.cs` — إصلاح `acquisitionCost: null` بدل `0` في `ListReturnableUnitsAsync`، وإخفاء `refundAmount`/`serialNumber` في العرض والتصدير، وإضافة `ListPagedAsync` و`GetTotalsAsync` بإجماليات كاملة دون سقف 300.
8. `src/Host/HardwareStore.Api/Purchasing/{PurchaseReceiptService,PurchasePaymentService,SupplierReturnCoordinator,BuildPartPurchaseService}.cs`، `PurchasingEndpoints.cs`، `Retail/{RetailEndpoints,RetailEndpoints.Sales,RetailEndpoints.Assemblies}.cs`، `Export/ExportDatasets.cs`، `ApiErrors/ApiErrorMessages.cs` — فصل صلاحيات الاستلام (`Purchasing.ReceiveGoods`) واعتماد الفاتورة (`Purchasing.PostBill`) والصرف (`Finance.Disburse`) ووارد مرتجع المورد (`Finance.VerifyPayment`)، واستخدام يوم الدفع الفعلي بدل `PurchaseDate`، وربط `ReturnTotals` بملف المورد، وإضافة `POST /purchases/{id}/post-bill` و`GET /supplier-returns/paged` وترجمة كافة الرسائل الجديدة للعربية.
9. `packages/api-client/openapi.v1.json` و`packages/api-client/src/generated/schema.d.ts` — مزامنة العقد وتوليد العميل بنجاح (`0` أخطاء، `5/5` اختبارات).

### 2. ملفات الاختبارات المضافة / المحدَّثة في الدفعة 2
1. `tests/HardwareStore.Api.Tests/PurchasingAuthorizationAndRedactionTests.cs` *(جديد — `5` اختبارات HTTP + PG17)*: فحص `HasPendingModelChanges() == false` بعد `M58`، ومصفوفة فصل الأدوار والصلاحيات + سحب الصلاحية الديناميكي + `BankTransfer` والحساب المحدد وتاريخ الدفع الفعلي و`idempotencyKey` و`INSUFFICIENT_ACCOUNT_BALANCE`، وإخفاء التكلفة والسيريال كـ `null` وإغلاق التسريبات الجانبية والتصدير، والترقيم الخادمي وإجماليات المرتجعات الكاملة، واشتراط `Finance.Disburse` لشراء قطعة تجميعة نقدًا.
2. `tests/HardwareStore.Api.Tests/PurchaseReceiptTesting.cs` — تمرير `TimeProvider.System` و`RetailSales.BusinessZone`.

---

## الدفعة 3 — `DEC-15` (ربط الشخص بالمورد دون دمج تلقائي) + `DEC-12` (الاستلام الجزئي على دفعات وإلغاء المتبقي)

**النطاق المُنجَز:** `DEC-15`، `DEC-12`، ترحيلتا **`M59_SellerPersonAndPartialReceiving`** (`PurchasingDbContext`) و**`M78_MultiBatchPurchaseReceipts`** (`RetailDbContext`) مع ترقية الطلبات المستلمة القديمة واختبار عدم وجود تغييرات نموذج معلّقة، ومزامنة `openapi.v1.json` و`@mas/api-client`.

### 1. ملفات الإنتاج والترحيلات المعدَّلة / الجديدة
1. `src/Modules/Identity/PersonSupplierLinkService.cs` *(جديد)* + `IdentityAccountsRegistration.cs` — خدمة مراجعة الأشخاص النشطين وتفعيل `Person.IsSupplier = true` تراكميًا (`DEC-09`) أو إنشاء `Person` مورد بلا حساب دخول/دور.
2. `src/Host/HardwareStore.Api/Purchasing/SellerPersonLinkService.cs` *(جديد)* + `Program.cs` — منسّق تقرير المرشحين (`ExactPhoneSingleMatch`, `AmbiguousSharedPhone`, `NameOnlyCandidate`, `NoMatch`) والربط والفصل الصريحين دون دمج تلقائي أو مقاصة.
3. `src/Modules/Purchasing/Domain/{Seller,Purchase,PurchaseRules}.cs`، `Contracts/{SellerContracts,PurchaseContracts}.cs` — أعمدة `PersonId`/`PersonLinkedAtUtc`/`PersonLinkedByUserAccountId` على `Seller`، وحالة `PartiallyReceived`، وكميات السطر (`ReceivedQuantity`, `CancelledQuantity`, `RemainingQuantity`)، و`ReceivedTotal`/`ReturnDeductedAmount`/`CancelRemaining`، وكيانا `PurchaseReceiptBatch` و`PurchaseReceiptBatchLine`.
4. `src/Modules/Purchasing/Persistence/{SellerConfiguration,PurchaseConfiguration,PurchaseLineConfiguration,PurchaseReceiptBatchConfiguration,PurchasingDbContext}.cs`، `Features/Reset/PurchasingDataReset.cs`، وترحيل **`20261218223000_M59_SellerPersonAndPartialReceiving`** + `PurchasingDbContextModelSnapshot.cs` — يشمل ترقية SQL للطلبات المستلمة القديمة (`received_total`, `received_quantity`, `return_deducted_amount`).
5. `src/Modules/Retail/Domain/InventoryEntities.cs`، `Contracts/InventoryContracts.cs`، `Persistence/RetailDbContext.cs`، `Features/StockItems/StockItemFactory.cs`، `Features/Inventory/InventoryUnitService.cs`، وترحيل **`20261218223001_M78_MultiBatchPurchaseReceipts`** + `RetailDbContextModelSnapshot.cs` — إزالة القيد الفريد المفرد `ux_purchase_receipts_draft` وإضافة `batch_number` و`idempotency_key` (فهرس فريد مفلتر) على `purchase_receipts` و`purchase_line_id` على `inventory_units` ودعم السيريالات المتعددة لكل دفعة.
6. `src/Modules/Purchasing/Features/{Sellers/SellerService,Purchases/PurchaseService}.cs`، `src/Host/HardwareStore.Api/Purchasing/{PurchaseReceiptService,PurchasePaymentService,SupplierReturnCoordinator,BuildPartPurchaseService}.cs`، `PurchasingEndpoints.cs`، `ApiErrors/ApiErrorMessages.cs` — حجز الدفعة ذريًا تحت قفل `FOR UPDATE`، ومنع تكرار الدفعة المقدمة/المقايضة بعد الدفعة الأولى، وتعويض الدفعة الفاشلة وحدها دون المساس بالدفعات السابقة، وإلغاء المتبقي مع حارس فائض العربون `EXCESS_SETTLEMENT_ON_CANCEL_REMAINING`، ومسارات `/sellers/person-link-candidates` و`/sellers/{id}/{link,unlink}-person` و`/purchases/{id}/cancel-remaining`.
7. `packages/api-client/openapi.v1.json` و`packages/api-client/src/generated/schema.d.ts` — مزامنة العقد بعد الدفعة 3.

### 2. ملفات الاختبارات المضافة / المحدَّثة في الدفعة 3
1. `tests/HardwareStore.Api.Tests/PurchasingPartialReceivingAndPersonLinkTests.cs` *(جديد — `4` اختبارات PG17)*: فحص `HasPendingModelChanges() == false` للـ `PurchasingDbContext` و`RetailDbContext` + اختبار ترقية فعلي من `M58`/`M77` إلى `M59`/`M78` ببيانات قديمة؛ ومثال القبول 100→60→إعادة→40 و100→60→إلغاء 40 وحارسي فائض العربون و`KeepAsBuild`؛ وسباق استلام جزئي متوازٍ (60+60 على 100)؛ وكافة حالات `DEC-15` (مورد بلا حساب، عميل قديم، شخصان بهاتف مشترك، تغيّر الهاتف، إعادة الربط، فصل الأرصدة بلا مقاصة، والانفصال القابل للرجوع).

---

## الدفعة 4 — `DEC-14` (رصيد الدائن الفعلي للمورد + تسوية مرتجع الشريك) + `FUT-07` (أساس عمولة القطعة المباشرة)

**النطاق المُنجَز:** `DEC-14`، `FUT-07` (أساس الشراء + المستفيدون + الاتفاقات + المعاينة + الاستحقاق عند الاستلام + عكس مرتجع المورد قبل وبعد الصرف + الصرف عبر `Finance.Disburse` + كشف المستفيد مع إخفاء التكلفة/الربح)، ترحيلتا **`M60_SupplierCredits`** (`PurchasingDbContext`) و**`M79_PartnerReturnSettlementsAndCommissions`** (`RetailDbContext`) مع التحقق من عدم وجود تغييرات نموذج معلّقة، ومزامنة `openapi.v1.json` و`@mas/api-client`.

### 1. ملفات الإنتاج والترحيلات المعدَّلة / الجديدة في الدفعة 4
1. `src/Modules/Purchasing/Domain/SupplierCredit.cs` *(جديد)*، `Domain/Purchase.cs`، `Contracts/{PurchaseContracts,SellerContracts}.cs` — سجل الرصيد الدائن (`SupplierCreditEntry`, `SupplierCreditEntryType`)، حقل `CreditAppliedAmount` و`Purchase.ApplySupplierCredit`، وعرض `AvailableCredit`/`UsedCredit` في ملف المورد مع حجب `null` دون `Inventory.ViewCosts`.
2. `src/Modules/Purchasing/Persistence/{SupplierCreditConfiguration,PurchaseConfiguration,PurchasingDbContext}.cs`، `Features/Reset/PurchasingDataReset.cs`، `PurchasingRegistration.cs`، `Features/Credits/SupplierCreditService.cs` *(جديد)*، `Features/{Purchases/PurchaseService,Sellers/SellerService}.cs`، وترحيل **`20261218230000_M60_SupplierCredits`** + `PurchasingDbContextModelSnapshot.cs` — إنشاء `supplier_credit_entries` (بأقفال `FOR UPDATE` على الفاتورة والمورد وفهرس `idempotency_key` فريد)، ومنع الاستخدام التلقائي أو المشترك بين موردين، وصفر حركة خزنة عند التطبيق.
3. `src/Modules/Retail/Domain/{RetailStatuses,PartnerReturnSettlement,CommissionRules,CommissionEntities}.cs` (`3` ملفات جديدة + إضافة `MoneySource.CommissionPayout`) و`Contracts/{PartnerContracts,CommissionContracts}.cs` — قواعد `PartnerReturnSettlementRules` وقواعد `CommissionRules` النقية (الأسس الأربعة المعتمدة فقط وحسابات `decimal` وتقريب المشروع)، وكيانات `PartnerReturnSettlement`, `CommissionBeneficiary`, `ItemCommissionAgreement`, `CommissionLedgerEntry`, `CommissionPayout`.
4. `src/Modules/Retail/Persistence/{CommissionConfiguration,RetailDbContext}.cs`، `Features/Reset/RetailDataReset.cs`، `RetailModule.cs`، وترحيل **`20261218230001_M79_PartnerReturnSettlementsAndCommissions`** + `RetailDbContextModelSnapshot.cs` — الجداول الخمسة الجديدة بفهارس منع التكرار (`ux_partner_return_settlements_return`, `ux_commission_ledger_idempotency`, `ux_commission_payouts_beneficiary_idempotency`) وقيود الفحص.
5. `src/Modules/Retail/Features/{Commissions/CommissionService,Inventory/InventoryUnitService,Sales/SupplierReturnService,Partners/PartnerLedgerService}.cs` — خدمة العمولات الكاملة (مستفيدون بلا دخول/أدوار، اتفاقات متعددة، معاينة الالتزام الكلي، استحقاق `PurchaseNetPercent` عند الاستلام الفعلي، عكس مرتجع المورد داخل نفس المعاملة قبل وبعد الصرف، صرف FIFO عبر `MoneyLedger.PostOutAsync` بمصدر `CommissionPayout`، وكشف المستفيد مع إخفاء التكلفة والربح)، وتسوية مرتجع الشريك داخل `SupplierReturnService.CreateTrackedAsync` مع التعويض في `CompensateFailedDeductionAsync`.
6. `src/Host/HardwareStore.Api/{Purchasing/SupplierReturnCoordinator,Purchasing/PurchaseReceiptService,PurchasingEndpoints,Retail/RetailEndpoints,Retail/RetailEndpoints.Partners,Retail/RetailEndpoints.Commissions,ApiErrors/ApiErrorMessages}.cs` — ربط إصدار رصيد الدائن في `SupplierReturnCoordinator` مع تعويض الفشل، واستحقاق العمولات في `PurchaseReceiptService` مع تعويض الدفعة الفاشلة، ومسارات `/sellers/{id}/credits`, `/purchases/{id}/apply-credit`, `/partners/{id}/return-settlements`, و`/commissions/*`، وترجمة `32` رسالة خطأ عربية جديدة (`ApiErrorCatalogTests 6/6`).
7. `packages/api-client/openapi.v1.json` و`packages/api-client/src/generated/schema.d.ts` — مزامنة العقد النهائية لـ Phase 03.

### 2. ملفات الاختبارات المضافة / المحدَّثة في الدفعة 4
1. `tests/HardwareStore.Api.Tests/CommissionRulesTests.cs` *(جديد — `10` حالات وحدة نقية)*: مثال المالك الرقمي (`8,000 / 10,500 / 500 / 300 → 160 / 170 / 100 / 75`)، الربح الصفري والسالب (`0`)، رفض الأسس غير المعتمدة (`PurchaseFixedAmount`, `SaleProfitPercent`)، واختبارات `PartnerReturnSettlementRules`.
2. `tests/HardwareStore.Api.Tests/SupplierCreditPartnerAndCommissionTests.cs` *(جديد — `4` اختبارات تكامل وHTTP على PG17)*: فحص `HasPendingModelChanges() == false` بعد `M60`/`M79`؛ مثال `DEC-14` (`10,000 → 30,000 → استخدام 6,000 → متبقي 4,000 و24,000` بلا حركة خزنة + لا خصم تلقائي + حماية عبر الموردين + سباق متزامن على آخر `4,000` + حجب `null`)؛ حالات مرتجع الشريك الـ 5 (قبل البيع، `CreditNote` لا نقد، خسارة بلا اتفاق، خسارة باتفاق معلّقة للمالك، وبعد بيع ثم مرتجع عميل دون ازدواج عكس الربح)؛ وحالات `FUT-07` الكاملة (بلا حساب/دور، 4 اتفاقات على سطر واحد، معاينة الالتزام `485`، استلام جزئي 2 ثم 3 حتى بلا سداد للمورد، إعادة الإذن، عكس وحدة قبل الصرف، صرف `Finance.Disburse` وحظر غير المخوّل، عكس وحدة بعد الصرف مع إبقاء الصرف والرواتب ووسم `ReversedAfterPayoutReview`، عدم عكس عمولة الشراء عند مرتجع العميل، وإخفاء التكلفة/الربح كـ `null`).
3. `tests/HardwareStore.Api.Tests/{PurchaseReceiptTesting,RetailTestServices,SupplierReturnTests,BusinessReconciliationTests}.cs` — تمرير `SupplierCreditService` و`CommissionService` في مصانع الاختبارات.

---

## ملخص `Re-review Required` لـ Independent QA (Phase 03)
- **الحالة:** **`FIXED` — جاهزة بالكامل لجولة التحقق المستقل (`Independent QA`)** قبل أي نقل إلى `VERIFIED` وقبل بدء Phase 04.
- **الترحيلات المضافة (معزولة ولم تُشغَّل على قاعدة حية):**
  - `PurchasingDbContext`: `M58_PurchaseBillPostingAndPayments` · `M59_SellerPersonAndPartialReceiving` · `M60_SupplierCredits`
  - `RetailDbContext`: `M78_MultiBatchPurchaseReceipts` · `M79_PartnerReturnSettlementsAndCommissions`
- **ملفات الاختبارات الجديدة في Phase 03 (`5` ملفات، `+34` حالة xUnit مكتشَفة → الإجمالي `1,476` حالة عبر `142` فئة):** `SupplierReturnTests.cs`, `PurchasingAuthorizationAndRedactionTests.cs`, `PurchasingPartialReceivingAndPersonLinkTests.cs`, `CommissionRulesTests.cs`, `SupplierCreditPartnerAndCommissionTests.cs` (إضافةً لتوسيع `PurchaseIntakeTests`, `StockImportTests`, `XlsxImportReaderTests`, `DataResetTests`, `BusinessReconciliationTests`).
- **ضوابط محفوظة:** `0` تعديلات في `apps/web/`، `0` Commit/Push/Deploy، `0` ترحيل على `127.0.0.1:5543`، `0` بدء لـ Phase 04، حفظ كافة تعديلات Codex وPhase 01 وPhase 02.
