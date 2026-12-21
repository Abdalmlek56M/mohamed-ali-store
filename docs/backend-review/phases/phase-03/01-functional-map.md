# الخريطة الوظيفية التفصيلية — Phase 03: الموردون والمشتريات والاستلام واستيراد Excel وتكلفة المخزون ومرتجعات الموردين

- **تاريخ الإعداد:** 2026-12-18
- **النطاق:** `src/Modules/Purchasing/*` (`Seller`, `Purchase`, `PurchaseLine`, `SellerService`, `PurchaseService`, `PurchasingDataReset`)، منسّقات `src/Host/HardwareStore.Api/Purchasing/*` (`PurchaseReceiptService`, `PurchasePaymentService`, `BuildPartPurchaseService`, `SupplierReturnCoordinator`)، نقاط `Host/PurchasingEndpoints.cs` و`Host/Requests/RequestPurchaseConversion.cs`، ميزات `src/Modules/Retail/` المرتبطة بالشراء والاستيراد والمرتجع والتكلفة (`StockImport/*`, `Inventory/InventoryUnitService.cs`, `Inventory/UnitStockValueService.cs`, `StockItems/StockItemFactory.cs`, `Sales/SupplierReturnService.cs`, `Money/MoneyAccountService.cs`, `Money/MoneyLedger.cs`, `Dashboard/DashboardShopState.cs`, `Financials/BusinessReportService.cs`, `Export/RetailExportService.cs`, `Reset/RetailDataReset.cs`)، قارئ `Common.Infrastructure/Export/XlsxImportReader.cs`، ونقاط الربط مع `Identity.Person` (`DEC-09` و`FUT-01`) وحزمة التنظيف `DEC-06` (`Purchasing.csproj` و`Common.Application`).
- **الحالة:** `REVIEWED` *(توثيق ومراجعة ساكنة لمرحلة Mapping فقط — `0` تعديلات على كود الإنتاج أو الاختبارات، `0` تعديلات في `apps/web/`، `0` تعديلات قاعدة بيانات، `0` تشغيل اختبارات في هذه الخطوة، `0` Commit/Push/Deploy؛ كافة أعمال Codex وNeon وPhase 01 وPhase 02 محفوظة بالكامل دون إغلاق أي بند مفتوح)*.
- **المرجع الحاكم:** `AGENTS.md`، `docs/01-business.md` (§3، §4، §6، §7، §8، §13)، `docs/02-architecture.md` (القرارات 11، 18، 33)، `docs/04-engineering-standards.md`، `docs/08-codex-neon-delivery-plan.md`، و`docs/backend-review/06-decisions-required.md` (`DEC-06`, `DEC-09`, `FUT-01`).
- **تنبيه منهجي:** كل فقرة تميّز صراحةً بين `[قاعدة موثقة]`، `[سلوك موجود في التنفيذ]`، `[قرار تجاري غير محدد]`، و`[اقتراح تحسين]`.

---

## فهرس العمليات التجارية في Phase 03

| الرمز | العملية التجارية | الموديول / المكونات الرئيسية |
|---|---|---|
| **P03-01** | الموردون وبياناتهم وتصنيف الأشخاص وملف المورد (`DEC-09` + `FUT-01`) | `Purchasing/Features/Sellers/SellerService`, `Domain/Seller,SellerRules`, `Host/PurchasingEndpoints`, `Identity/Persistence/IdentityEntities.Person`, `Identity/PersonClassificationPolicy` |
| **P03-02** | إنشاء وتعديل فواتير الشراء (مسودات القطع والجهاز الكامل + تحويل الطلب + شراء قطعة لتجميعة) | `Purchasing/Features/Purchases/PurchaseService`, `Domain/Purchase,PurchaseRules,PurchaseDraftRules`, `Host/Requests/RequestPurchaseConversion`, `Host/Purchasing/BuildPartPurchaseService` |
| **P03-03** | استلام طلب الشراء في المخزون (الاستلام الكلي وغياب الاستلام الجزئي + نسخ الصور + التجميعة الآلية) | `Host/Purchasing/PurchaseReceiptService`, `Retail/Features/Inventory/InventoryUnitService`, `Retail/Features/StockItems/StockItemFactory`, `Host/Media/StockPhotoCopy`, `Retail/Assemblies/AssemblyService` |
| **P03-04** | استيراد المخزون الافتتاحي من Excel والتحقق المسبق (`Dry Run` + `All-or-Nothing`) | `Retail/Features/StockImport/StockImportService`, `Domain/StockImportRules,StockImportEntities`, `Host/Retail/RetailEndpoints.StockImport`, `Common.Infrastructure/Export/XlsxImportReader` |
| **P03-05** | تكلفة المخزون وربطها بالمشتريات وتمويل الشركاء والاستثناء من قيمة المخزون | `Retail/Domain/InventoryEntities.InventoryUnit`, `Domain/StockValueRules`, `Features/Inventory/UnitStockValueService`, `Features/Partners/PartnerFinancing`, `StockItems/StockItemAdminService.RestockAsync` |
| **P03-06** | مدفوعات الموردين والمستحقات والأرصدة (مقدم / لاحق / مقايضة / خارج الخزنة) | `Host/Purchasing/PurchasePaymentService`, `Purchasing/Domain/Purchase.AddPayment`, `Retail/Features/Money/MoneyAccountService,MoneyLedger`, `PurchaseService.OwedSummaryAsync` |
| **P03-07** | مرتجعات الموردين والتسويات المرتبطة بها (`RefundToAccount` / `DeductFromOwed` / `CreditNote`) | `Host/Purchasing/SupplierReturnCoordinator`, `Retail/Features/Sales/SupplierReturnService`, `Purchasing/Domain/Purchase.ApplyReturnDeduction`, `Host/Retail/RetailEndpoints.Sales` |
| **P03-08** | التكامل مع المخزون والخزنة والتقارير والتصدير والمزامنة اللحظية (`+ DEC-06`) | `Retail/Dashboard/DashboardShopState`, `Host/Retail/DashboardComposer`, `Retail/Financials/BusinessReportService`, `Retail/Export/RetailExportService`, `Host/Export/ExportDatasets`, `Host/Retail/StoreChanges`, `Purchasing.csproj`, `Common.Application` |
| **P03-09** | الصلاحيات وإخفاء البيانات الحساسة وسجل النشاط وسلة المهملات وتصفير البيانات | `Identity/PermissionCatalog`, `Host/PurchasingEndpoints`, `Host/Retail/RetailEndpoints`, `Purchasing/PurchasingRegistration`, `PurchasingDataReset`, `RetailDataReset` |
| **P03-10** | الإلغاء والتراجع والتعويض العابر للموديولات ومنع التكرار والتزامن | `PurchaseService.CancelAsync,RevertToDraftAsync`, `InventoryUnitService.RollbackUnreceivedReceiptAsync`, `AssemblyService.RollbackDraftBuildAsync`, `MoneyAccountService.CompensatePurchaseOutflowAsync`, `SupplierReturnService.CompensateFailedDeductionAsync` |

---

## P03-01: الموردون وبياناتهم وتصنيف الأشخاص وملف المورد (`DEC-09` + `FUT-01`)

1. **الهدف التجاري:** إدارة دليل الموردين (`Person` / `Trader` / `Company`) مع سجل واحد لكل رقم هاتف مصري مطبّع، وعرض ملف مالي كامل لكل مورد (عدد المشتريات المستلمة، إجمالي المشتريات، إجمالي المدفوع، المتبقي، تاريخ آخر شراء، وسجل الفواتير) `[قاعدة موثقة — docs/01-business.md §6]`، مع مراعاة `DEC-09` و`FUT-01` للتعامل مع الشخص نفسه كمورد وعميل دون تكرار ودون مقاصة تلقائية `[قاعدة موثقة — 06-decisions-required.md]`.
2. **المسؤول والصلاحيات المطلوبة:**
   - عرض وبحث ودليل وملف المورد: `GET /api/v1/admin/purchasing/sellers`، `/sellers/summary`، `/sellers/{id}`، `/sellers/{id}/profile` ← صلاحية `Purchasing.View` (`Cache-Control: no-store`). `[سلوك موجود في التنفيذ — PurchasingEndpoints.cs:19-22,36-60]`
   - إنشاء وتعديل مورد: `POST /api/v1/admin/purchasing/sellers`، `PUT /api/v1/admin/purchasing/sellers/{id}` ← صلاحية `Purchasing.ManageSuppliers`. `[سلوك موجود في التنفيذ — PurchasingEndpoints.cs:23-24]`
   - رؤية الرقم القومي (`NationalId`): مُقنَّع بـ `null` ما لم يحمل المتصل `Purchasing.ManageSuppliers`. `[سلوك موجود في التنفيذ — SellerService.cs:178-180]`
   - تحويل طلب بيع/بدل إلى مورد جديد (`RequestPurchaseConversion.FindOrCreateSellerAsync`): يتطلب `Requests.Manage` + `Purchasing.CreateOrder` فقط (دون اشتراط `Purchasing.ManageSuppliers`). `[سلوك موجود في التنفيذ — RequestEndpoints.cs:42,147]`
3. **شروط البداية والبيانات المطلوبة:**
   - `Kind` (`Person`/`Trader`/`Company` غير حساس لحالة الأحرف)، `Name` (إلزامي ≤160)، `Phone` (موبايل مصري يُطبَّع عبر `EgyptMobile.TryNormalize` إلى `01xxxxxxxxx`)، اختياري: `NationalId` (أرقام ASCII فقط ≤20، مخفي في الأوديت عبر `.AuditMasked()`)، `Governorate` (كود محافظة معروف من `EgyptGovernorates`)، `Area` (≤120)، `Source` (≤64)، `Notes` (≤1000)، و`RowVersion` إلزامي عند التعديل. `[سلوك موجود في التنفيذ — SellerRules.cs:5-29]`
4. **خطوات التنفيذ والحالات المسموحة:**
   - **البحث السريع (`ListAsync`):** بحث بهاتف مطبّع أو `ILike` على الاسم (باستخدام `LikePattern.Contains` + `LikePattern.Escape`) أو جزء من الهاتف (≥3 أرقام) بحد أقصى `50` نتيجة.
   - **الدليل المجمّع (`ListSummaryAsync`):** يحسب KPIs عامة (`TotalSellers`, `OwedSellers`, `TotalOwed` للفواتير `Received` ذات `Remaining > 0`) ويعيد صفحة مرقّمة مفلترة بالنوع/البحث/`OwedOnly` ومرتبة تنازليًا حسب `TotalOwed` ثم `TotalPurchased` ثم الاسم.
   - **الملف المالي (`GetProfileAsync`):** يجمع الفواتير `Received` لحساب `PurchaseCount`, `TotalPurchased`, `TotalPaid` (`PaidAmount + TradeInValue`), `TotalOwed` (`Remaining`), و`LastPurchaseDate` مع سجل كل الفواتير (بما فيها `Draft` و`Cancelled`).
   - **الإنشاء والتعديل (`CreateAsync`/`UpdateAsync`):** فحص تفرد الهاتف (`EnsurePhoneIsFreeAsync` → `409` باسم ومعرّف المورد القائم) ونسخة التزامن `RowVersion` (`409`). لا يوجد حذف أو أرشفة أو تعطيل للمورد (`DeleteBehavior.Restrict`). `[سلوك موجود في التنفيذ — SellerConfiguration.cs:28]`
5. **التغييرات المتوقعة في البيانات:** إدراج/تحديث في `sellers` + قيد تلقائي في `audit_entries` مع تقنيع `NationalId`. **لا يوجد أي تحديث على `persons` في `Identity` حاليًا.**
6. **التأثير المالي وعلى المخزون والتقارير:** يؤثر `Seller.Name` و`Seller.Kind` على لقطة المصدر المنسوخة إلى `inventory_units.source_name` و`source_type` وقت الاستلام (`PurchaseReceiptService.cs:30`)، ولا تتحدث الوحدات القديمة بأثر رجعي عند تعديل اسم المورد. وتظهر مؤشرات الديون في `/sellers/summary` و`/sellers/{id}/profile`.
7. **التكامل مع بقية الموديولات (`DEC-09` + `FUT-01`):**
   - **`[سلوك موجود في التنفيذ — فجوة معمارية P03-ARCH-01]`:** جدول `sellers` منفصل كليًا عن `Identity.Person` ولا يحمل `PersonId` (حُذف الربط `supplier_profiles.person_id` في الترحيل `M19` وفق `PurchaseIntakeMigrationTests.cs:39-58`). حقل `Person.IsSupplier` معرّف في `IdentityEntities.cs:11` و`IdentityDbContext.cs:42` ولا يُضبط أو يُقرأ في أي مكان بالكود!
   - **فصل الحسابات (متحقق حاليًا ويجب حفظه):** ذمم الموردين (`purchases.Remaining`) معزولة تمامًا عن مبيعات العملاء (`store_orders`) ولا توجد أي مقاصة تلقائية بين الحسابين.
8. **الإلغاء والتراجع والاسترداد:** لا يوجد حذف للمورد؛ ولا يوجد `IAuditRestoreTarget` لـ `Seller`. التصفير يحذف `sellers` ضمن قسم `stock` (`PurchasingDataReset.cs:10`).
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: حالتان في `PurchaseIntakeTests.cs:53-74` (تفرد الهاتف + إخفاء `NationalId`) واختبار الترحيل `PurchaseIntakeMigrationTests.cs`.
   - الفجوات: **`0` اختبارات** لـ `ListSummaryAsync` و`GetProfileAsync` و`UpdateAsync` (`RowVersion` وتزامن `23505`) وفلتر `Kind`/`OwedOnly` وهروب `%`/`_` و`NationalId` غير الرقمي، و`0` اختبارات HTTP لصلاحيات `/sellers*`.
10. **التناقضات والقرارات التجارية الناقصة / العيوب:**
    - **`P03-BUG-07`:** `CreateAsync`/`UpdateAsync` لا يلتقطان `DbUpdateException` (`23505` على `ux_sellers_phone`) ولا `DbUpdateConcurrencyException` → **`500`** بدل `409`.
    - **`P03-BUG-09`:** (أ) فلتر `Kind` في `ListSummaryAsync:58` حساس لحالة الأحرف وغير مطبّع عبر `PurchaseRules.ParseSellerKind`؛ (ب) بعد خصم مرتجع مورد (`DeductFromOwed`)، تصبح `TotalPurchased - TotalPaid != TotalOwed` في `SellerSummary` و`SellerProfileView` دون عرض إجمالي المرتجعات أو الإشعارات الدائنة.
    - **`P03-BUG-04`:** `ListSummaryAsync` و`GetProfileAsync` يعيدان إجمالي المشتريات والمدفوع والمتبقي لكل حامل `Purchasing.View` دون فحص `Inventory.ViewCosts`.
    - **`[قرار تجاري غير محدد — DEC-15]`:** هل نضيف عمود `person_id` اختياري على `sellers` مع ترحيل ربط السجلات القائمة بالهاتف المطبّع وضبط `Person.IsSupplier = true` تراكميًا داخل Phase 03 كأساس لـ `FUT-01`، أم نؤجل تعديل المخطط لجولة `FUT-01` الموحدة؟

---

## P03-02: إنشاء وتعديل فواتير الشراء (مسودات الشراء وتحويل الطلب وشراء قطعة لتجميعة)

1. **الهدف التجاري:** تسجيل عملية شراء (قطع منفردة `Parts` أو جهاز كامل `FullPc` قابل للتحويل لتجميعة `KeepAsBuild`) كمسودة قابلة للمراجعة والتعديل قبل إدخال البضاعة للمخزون أو صرف الأموال، مع دعم الإنشاء المباشر أو التحويل من طلب بيع/استبدال عميل (`RequestPurchaseConversion`) أو شراء قطعة فوري لتجميعة (`BuildPartPurchaseService`). `[قاعدة موثقة — docs/01-business.md §3, §4]`
2. **المسؤول والصلاحيات المطلوبة:**
   - عرض القائمة/التفاصيل/ملخص المستحقات: `Purchasing.View`.
   - إنشاء وتعديل المسودة: `Purchasing.CreateOrder` (+ `Finance.ManagePartnerAgreements` إلزامية إذا احتوى أي سطر على `PartnerId` أو `PartnerPercent`). `[سلوك موجود في التنفيذ — PurchasingEndpoints.cs:28-29,103-113]`
   - تحويل طلب عميل (`POST /api/v1/admin/requests/{id}/convert`): `Requests.Manage` + `Purchasing.CreateOrder`. `[سلوك موجود في التنفيذ — RequestEndpoints.cs:42,147]`
   - شراء قطعة جديدة لتجميعة (`POST /api/v1/admin/retail/assemblies/{id}/parts/new` مع `SellerId != null`): `Catalog.ManageProducts` + `Purchasing.CreateOrder` + `Purchasing.ReceiveGoods` (+ `Finance.ManagePartnerAgreements` لو محدد شريك). `[سلوك موجود في التنفيذ — RetailEndpoints.Assemblies.cs:98-103]`
3. **شروط البداية والبيانات المطلوبة:**
   - `SellerId` موجود في `sellers` (`400` خلاف ذلك)، `Kind` (`Parts` أو `FullPc`)، `Lines` (`1..100` سطر؛ `FullPc` يتطلب سطرين على الأقل؛ `KeepAsBuild` لـ `FullPc` فقط)، `PurchaseDate` (افتراضي اليوم بتوقيت القاهرة)، `PaymentMethod` (`Cash`/`InstaPay`/`Wallet`/`TradeIn`/`CashAndTradeIn`)، `PaidAmount ≥ 0`، `TradeInValue ≥ 0`، `TradeInNote` إلزامي عند `TradeInValue > 0`، و`PaidAmount + TradeInValue ≤ Total`، و`PayFromCash` (افتراضي `true`؛ `false` للمخزون القديم المدفوع خارج الخزنة).
   - لكل سطر: `ModelName` (كتابة حرة مطبّعة عبر `ModelName.Clean`/`ModelName.Key`)، `Condition` (`New`/`Used` فقط)، `Quantity` (`1..1000`)، `UnitCost ≥ 0`، `Price ≥ 0`، `WithBoardExtra`/`AloneExtra ≥ 0`، `SerialNumber` (≤64، مسموح فقط مع `Quantity == 1`)، `PartnerPercent` (`0..100`)، `PartnerId` (يُفحص وجوده ونشاطه وأساس تمويل القطع في `PartnerService.EnsureCanFinanceAsync`)، `Specs` (حتى 40 زوجًا)، `CategoryId`/`BrandId`/`ProductId`/`CopyPhotosFromItemId`/`WarrantyLabel`/`HasBox`/`IsHidden`/`InternalNote`. `[سلوك موجود في التنفيذ — PurchaseDraftRules.cs:28-99]`
4. **خطوات التنفيذ والحالات المسموحة:**
   - **الإنشاء (`CreateAsync`):** يتحقق من القواعد ← يولّد كودًا متسلسلًا `PO-0001` من `purchase_code_seq` ← يحفظ الفاتورة بحالة `Draft` مع `RowVersion = 1`.
   - **التعديل (`UpdateAsync`):** يسمح بالتعديل لـ `Draft` فقط (`EnsureDraft` → `409`) مع فحص `RowVersion` (`409`)، ويستبدل كل أسطر `purchase_lines` ويعيد حساب `Total` و`Remaining` ويرفع `RowVersion++`.
   - **الحالات المسموحة في `purchases` (`ck_purchases_status`):** `Draft → Received` أو `Draft → Cancelled`. لا تعديل بعد `Received` أو `Cancelled`. `[سلوك موجود في التنفيذ — Purchase.cs:83-87]`
5. **التغييرات المتوقعة في البيانات:** إدراج/تحديث `purchases` و`purchase_lines` + استهلاك تسلسل `purchase_code_seq` + قيد تلقائي في `audit_entries`.
6. **التأثير المالي وعلى المخزون والتقارير:** **صفر تأثير** على المخزون أو الخزنة أو التقارير أو إجماليات المورد طالما الفاتورة `Draft` (المؤشرات تحسب `Status == Received` فقط).
7. **التكامل مع بقية الموديولات:**
   - `Retail/Partners` (`PartnerService.EnsureCanFinanceAsync`) وقت الحفظ.
   - `Storefront/Requests` (`RequestPurchaseConversion`) ينشئ مسودة شراء `Used` بكمية 1 وتكلفة `OfferAmount` و`PaidAmount = 0` من الطلب المقبول.
   - `Retail/Assemblies` (`BuildPartPurchaseService`) ينشئ ويستلم فاتورة بسطر واحد ويضيف الوحدة للتجميعة مباشرة.
8. **الإلغاء والتراجع والاسترداد:** إلغاء المسودة عبر `POST /purchases/{id}/cancel` (يتحول لـ `Cancelled`). في `RequestPurchaseConversion`: إذا فشل `MarkConvertedAsync` يُلغي المسودة تلقائيًا عبر `purchases.CancelAsync`.
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: `PurchaseRulesTests.cs` (6 وحدة)، `PurchaseIntakeTests.cs` (إنشاء، تعديل، تزامن، إلغاء، `BuildPartPurchaseService`)، و`RequestsTests.cs` (تحويل طلب).
   - الفجوات: غياب اختبارات HTTP لـ `EnsureFinancingPartnersAsync` (`403`)، وحالة `PartnerPercent != null && PartnerId == null`، وحالة التقريب لأكثر من خانتين عشريتين، وفشل `BuildPartPurchaseService` عند `ReceiveAsync` أو `AddPartAsync`، وفشل `RequestPurchaseConversion` عند `MarkConvertedAsync`.
10. **التناقضات والقرارات التجارية الناقصة / العيوب:**
    - **`P03-BUG-02` [عالية]:** في `BuildPartPurchaseService.cs:19-24`: إذا فشل `ReceiveAsync` تبقى مسودة `Draft` يتيمة غير ملغاة؛ وإذا فشل `parts.AddPartAsync` بعد نجاح `ReceiveAsync` (مثل تغيّر `assembly.RowVersion` المتزامن `409`) **لا يوجد أي تعويض**: تبقى الفاتورة `Received` والفلوس مخصومة من الخزنة والوحدة يتيمة في المخزون!
    - **`P03-BUG-09` [متوسطة]:** (أ) `PurchaseDraftRules.BuildLine` لا يرفض `PartnerPercent != null && PartnerId == null` وقت المسودة (يمر الحفظ ويفشل لاحقًا عند الاستلام)؛ (ب) عدم تقريب `UnitCost`/`Price`/`PaidAmount`/`TradeInValue` إلى خانتين في `PurchaseDraftRules`؛ (ج) فلتر `Status` في `PurchaseService.ListAsync:18` خام وحساس لحالة الأحرف.
    - **`[اقتراح تحسين]`:** التحقق الاختياري من وجود `CategoryId`/`BrandId`/`WarrantyLabel` وقت المسودة لتفادي اكتشاف الأخطاء فقط لحظة الاستلام.

---

## P03-03: استلام طلب الشراء في المخزون (الاستلام الكلي وغياب الاستلام الجزئي)

1. **الهدف التجاري:** تحويل مسودة شراء معتمدة إلى أصناف ووحدات مخزون فعلية (`MA-xxxx`) في `Retail` (مع تجميع القطع الجديدة المتطابقة في لوت واحد وفصل كل قطعة مستعملة في صنف مستقل)، ونسخ صور الموديل المرجعي تلقائيًا (`نسخ من منتج موجود`)، وإنشاء تجميعة مسودة تلقائيًا إذا كان `KeepAsBuild = true`، وخصم الدفعة المقدمة من الخزنة إذا كان `PayFromCash = true`. `[قاعدة موثقة — docs/01-business.md §3, §4, §8]`
2. **المسؤول والصلاحيات المطلوبة:** `POST /api/v1/admin/purchasing/purchases/{id}/receive` ← صلاحية `Purchasing.ReceiveGoods` (`PurchasingEndpoints.cs:31`). يتم تمرير `Inventory.ViewCosts` و`Inventory.ViewSerials` لإخفاء الحقول في `ReceiptResult.Items` (مع خلل `P03-BUG-04` في `PurchaseView` المرافق).
3. **شروط البداية والبيانات المطلوبة:** لا يوجد جسم طلب (body) حاليًا! الشروط: الفاتورة في حالة `Draft`، رصيد الحساب المالي الافتراضي يكفي `PaidAmount` إن كان `PayFromCash = true` والطريقة ليست `TradeIn`، مسمى الضمان معروف في إعدادات المتجر، قيم المواصفات مطابقة لمخطط القسم في `Catalog` (`CategorySpecService.CheckValuesAsync`)، الشريك المموّل صالح (`PartnerFinancing.EnsureAsync`)، ولا سيريال مكرر داخل نفس إذن الاستلام. `[سلوك موجود في التنفيذ — PurchaseReceiptService.cs:17-29, InventoryUnitService.cs:51-57]`
4. **خطوات التنفيذ والحالات المسموحة:**
   1. `purchases.GetDraftAsync(purchaseId)` (قراءة بلا قفل صف!).
   2. `money.EnsureCanPayAsync(payKind, purchase.PaidAmount)` (فحص مبدئي بلا قفل).
   3. تحميل قائمة الضمانات (`StoreSettings`) والتحقق من مواصفات كل سطر (`Catalog/CategorySpecService`).
   4. `inventory.ReceiveAsync(...)` داخل معاملة `RetailDbContext`: فحص وجود `purchase_receipts` لنفس `PurchaseId` (idempotency) ← إنشاء `PurchaseReceipt` ← فحص تكرار السيريال داخل الإذن فقط ← دمج أسطر `New` ذات `StockItemRules.NewLotSignature` المتطابقة في `StockItem` واحد، وإنشاء `StockItem` لكل قطعة `Used` ← توليد أكواد `MA-xxxx` و`Slug` ووحدات `InventoryUnit` بحالة `Available` و`AcquisitionCost = line.UnitCost` ← حفظ وإغلاق المعاملة.
   5. إن كان `KeepAsBuild = true`: `assemblies.CreateAssemblyAsync` بحالة `Draft` وسعر مبدئي يساوي مجموع أسعار القطع داخل التجميعة.
   6. `purchases.MarkReceivedAsync(purchase.Id, createdAssemblyId)` (تغيير الحالة إلى `Received` وضبط `ReceivedAtUtc` و`AssemblyId` ورفع `RowVersion++`).
   7. إن كان `PaidAmount > 0 && payKind != null`: `money.PayPurchaseAsync` (خصم من الحساب الافتراضي مع قفل `FOR UPDATE` على `money_accounts` ومعرّف تكرار `Source = Purchase, SourceId = purchase.Id`).
   8. خارج `try/catch`: `CopyPhotosAsync` لنسخ صور `CopyPhotosFromItemId` عبر `StockPhotoCopyService` (من `.original` بالعلامة المائية الحالية).
   - **الاستلام الجزئي:** **`[سلوك موجود في التنفيذ — غير مبني حاليًا]`**: لا توجد حالة `PartiallyReceived`، ولا `ReceivedQuantity` على `PurchaseLine`، ويفرض `RetailDbContext.cs:104` فهرسًا فريدًا `ux_purchase_receipts_draft` على `purchase_draft_id` يمنع تعدد أذون الاستلام لفاتورة واحدة؛ أي أن الاستلام كلي ودفعة واحدة فقط!
5. **التغييرات المتوقعة في البيانات:**
   - `Retail`: إدراج `purchase_receipts`، `stock_items`، `inventory_units`، اختياريًا `assemblies` + `assembly_units`، اختياريًا `money_movements` (سالب `Purchase`)، وتحديث `stock_items.photos` بعد النسخ.
   - `Purchasing`: تحديث `purchases` (`Status = Received`, `ReceivedAtUtc`, `AssemblyId`, `RowVersion++`).
   - `Auditing`: قيود تلقائية عبر `AuditSaveChangesInterceptor` على سياقي `Retail` و`Purchasing`.
   - `SSE / Cache`: `StoreChanges.Affected` ينشر `Area.Catalog` للمسار المنتهي بـ `/receive` (`StoreChanges.cs:57`).
6. **التأثير المالي وعلى المخزون والتقارير:**
   - **المخزون:** دخول كل الوحدات بحالة `Available` (أو `InAssembly` عند `KeepAsBuild`) وارتفاع قيمة المخزون بالتكلفة (`DashboardShopState.SnapshotAsync`).
   - **الخزنة:** خصم `PaidAmount` فورًا من الحساب الافتراضي لنوع الطريقة (`Cash`/`InstaPay`/`Wallet`؛ `CashAndTradeIn` يخصم النقدي فقط من `Cash`؛ `TradeIn` و`PayFromCash=false` لا يحركان الخزنة).
   - **الذمم:** دخول `Remaining` ضمن مستحقات الموردين (`OwedSummaryAsync`, `SellerSummary`, `SellerProfile`).
7. **التكامل مع بقية الموديولات:** `Purchasing` + `Retail` (`Inventory`, `Assemblies`, `Money`, `Partners`) + `Catalog` (`CategorySpecService`, `StockPhotoCopyService`) + `Storefront` (`StoreSettingsService` للضمان) + `Host` (`StoreChanges`).
8. **الإلغاء والتراجع والاسترداد:**
   - بعد نجاح الاستلام: **لا يمكن إلغاء أو تعديل الفاتورة** (`EnsureDraft` → `409`)؛ التراجع العملي يتم عبر **مرتجع مورد (`P03-07`)**.
   - أثناء الاستلام عند فشل خطوة لاحقة: كتلة `catch` في `PurchaseReceiptService.cs:51-60` تعكس بترتيب عكسي: `RevertToDraftAsync` ← `RollbackDraftBuildAsync` ← `RollbackUnreceivedReceiptAsync`.
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: `PurchaseIntakeTests.cs` (`9` اختبارات للاستلام واللوت ونسخ الصور والتجميعة والدفع والمقايضة والرفض عند نقص الرصيد وتكرار الاستلام التسلسلي).
   - الفجوات: **`0` اختبارات تزامن متوازٍ (`Task.WhenAll`) على `ReceiveAsync`**، **`0` اختبارات لتعويض فشل `CreateAssemblyAsync` أو `PayPurchaseAsync`**، **`0` اختبارات لفشل `CopyPhotosAsync`**، و`0` اختبارات للوت مدموج سطره الأول بلا `CopyPhotosFromItemId` والثاني به، و`0` اختبارات للسيريال المكرر ضد مخزون قائم.
10. **التناقضات والقرارات التجارية الناقصة / العيوب:**
    - **`P03-BUG-01` [حرجة — فقدان بيانات وسلامة مالية]:** سباق استلام متوازٍ يسمح لـ Call B بوسم الفاتورة `Received` وخصم الخزنة بينما Call A (التي أنشأت الإذن `CreatedNow = true`) تتلقى `409` من `MarkReceivedAsync` فتستدعي `RollbackUnreceivedReceiptAsync` و**تحذف الوحدات والأصناف وإذن الاستلام لفاتورة أصبحت مستلمة ومدفوعة**! كما أن التداخل قبل commit الإذن يرمي `23505` (`500`) بدل `409`، وتشغيل `CopyPhotosAsync` خارج `try/catch` قد يرجع `500` بعد التزام المخزون والمال، وعدم إرسال/التحقق من `RowVersion` على `/receive` يسمح باستلام نسخة قديمة من المسودة.
    - **`P03-BUG-06` [متوسطة–عالية]:** `InventoryUnitService.ReceiveAsync` لا يتحقق من تفرد `SerialNumber` ضد `db.Units` القائمة في المتجر (يفحص التكرار داخل الإذن وحده).
    - **`[قرار تجاري غير محدد — DEC-12]`:** هل يُطلب بناء **استلام جزئي حقيقي (`PartiallyReceived`)** أم يُعتمد الاستلام الكلي فقط للإصدار الأول؟

---

## P03-04: استيراد المخزون الافتتاحي من Excel والتحقق المسبق (`Dry Run` + `All-or-Nothing`)

1. **الهدف التجاري:** السماح بتحميل رصيد مخزون افتتاحي جماعي من قالب `.xlsx` موحّد (بعناوين عربية أو إنجليزية) مع معاينة وفحص مسبق (`dryRun=true`) يذكر أخطاء كل صف دون كتابة، ثم استيراد ذري (`All-or-Nothing`) مع منع استيراد نفس الملف مرتين. `[قاعدة موثقة — docs/05-roadmap.md 4.8, StockImportService.cs]`
2. **المسؤول والصلاحيات المطلوبة:**
   - تنزيل القالب: `GET /api/v1/admin/retail/stock-import/template` ← صلاحية `Purchasing.ReceiveGoods` (`no-store`).
   - الفحص والاستيراد: `POST /api/v1/admin/retail/stock-import?dryRun=true|false` (الافتراضي `true`) ← صلاحية `Purchasing.ReceiveGoods`. `[سلوك موجود في التنفيذ — RetailEndpoints.cs:30-32]`
3. **شروط البداية والبيانات المطلوبة:**
   - طلب `multipart/form-data` يحمل حقل `file` بامتداد `.xlsx` وحجم `1 byte .. 2 MB`.
   - قيود الأمان في `XlsxImportReader`: حد أقصى `50` جزءًا بالـ ZIP، و`20 MB` مفكوكة لكل جزء، و`2000` صف، و`100` عمود، ومنع `DTD`/كيانات خارجية (`DtdProcessing.Prohibit`, `XmlResolver = null`)، وقراءة القيمة المخبأة للصيغ دون تقييمها.
   - `14` عمودًا (`5` إلزامية: القسم، الموديل، الحالة، التكلفة، السعر في تجميعة؛ و`9` اختيارية: الكمية، السعر مع بوردة، السعر لوحدها، الضمان بالشهور، بالكرتونة، السيريال، ملاحظة داخلية، مخفي، الماركة).
   - حدود الصفوف والقطع: حتى `500` صف بيانات، وحتى `2000` قطعة `StockItem` في الملف الواحد، والأموال `0 .. 100,000,000` (مع دعم الأرقام العربية الهندية والفواصل). `[سلوك موجود في التنفيذ — StockImportRules.cs:25-47]`
4. **خطوات التنفيذ والحالات المسموحة:**
   - قراءة الورقة الأولى عبر `XlsxImportReader.ReadFirstSheet` ← مطابقة الترويسة (`MapHeader`، عربي أو إنجليزي) ← تحليل كل صف غير فارغ (`ParseRow`) ومطابقة القسم بالكود أو الاسم والماركة بالاسم أو الـ Slug والضمان بالشهور ضد إعدادات المتجر ← تحويل أسعار `"مع بوردة"` و`"لوحدها"` الكاملة إلى زيادات (`WithBoardExtra`/`AloneExtra`) بشرط ألا تقل عن السعر الأساسي.
   - في `dryRun=true`: يعيد `StockImportResult` (`Imported = false`) بملخص الصفوف الصالحة والخاطئة دون لمس قاعدة البيانات.
   - في `dryRun=false`: إن وُجد خطأ واحد بأي صف يرمي `400` بقائمة الأخطاء لكل صف (`الصف N`) ولا يكتب شيئًا؛ ثم يحسب `SHA-256` للملف ويتحقق من عدم استيراده سابقًا (`409`)؛ ثم داخل معاملة واحدة ينشئ جميع `StockItems`/`InventoryUnits` عبر `StockItemFactory.CreateAsync` بـ `SourceType = "Import"` و`ReceiptId = null` ويسجل صفًا في `stock_imports`.
5. **التغييرات المتوقعة في البيانات:** إدراج `stock_items` و`inventory_units` و`stock_imports` + قيود `audit_entries` + بث `StoreChanges.Area.Catalog` (`StoreChanges.cs:54`).
6. **التأثير المالي وعلى المخزون والتقارير:**
   - **المخزون:** يدخل الوحدات بحالة `Available` بتكلفة `AcquisitionCost` محسوبة في قيمة المخزون (`StockValueAtCost`).
   - **الخزنة والموردون:** **صفر تأثير** على `money_accounts` أو `purchases` أو `sellers` (استيراد رصيد افتتاحي فقط).
7. **التكامل مع بقية الموديولات:** `Catalog` (`TaxonomyService.GetCategoryTreeAsync` + `GetBrandsAsync`) + `Storefront` (`StoreSettingsService` لقائمة الضمانات) + `Common.Infrastructure` (`XlsxImportReader`, `XlsxExportWriter`) + `Retail` (`StockItemFactory`).
8. **الإلغاء والتراجع والاسترداد:** ذري بالكامل عند أي خطأ (rollback تلقائي للمعاملة)؛ بعد النجاح لا يوجد إلغاء لدفعة الاستيراد (تُمسح فقط ضمن تصفير قسم `stock` في `RetailDataReset.cs:23`).
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: `StockImportRulesTests.cs` (`9` وحدة)، `XlsxImportReaderTests.cs` (`5` وحدة)، `StockImportTests.cs` (`7` تكامل PG17).
   - الفجوات: **`0` اختبارات** لتكرار السيريال داخل الملف أو ضد مخزون قائم، وتزامن رفع نفس الملف مرتين (`23505` → `409`)، ورفض الأقسام/الماركات غير النشطة، ومسارات OOXML النسبية مثل `xl/worksheets/sheet1.xml` في `XlsxImportReader`، وإعادة التحقق في `DryRun` من أن الملف مُستورَد مسبقًا.
10. **التناقضات والقرارات التجارية الناقصة / العيوب:**
    - **`P03-BUG-06` [متوسطة–عالية]:** غياب تام لفحص تكرار `SerialNumber` (لا داخل الملف ولا ضد `db.Units`) + سماح بطول سيريال حتى `128` حرفًا مقابل `64` في المشتريات و`SetUnitSerialAsync`.
    - **`P03-BUG-07` [متوسطة]:** فحص `Sha256` قبل المعاملة دون التقاط `DbUpdateException` (`23505` على `ux_stock_imports_sha256`) → **`500`** بدل `409` عند الرفع المتزامن.
    - **`P03-BUG-08` [متوسطة]:** (1) `RetailEndpoints.StockImport.cs:29-30,52-56` يقبل **الأقسام والماركات غير النشطة (`IsActive == false`)**؛ (2) `XlsxImportReader.SheetPath:56` يفسد المسار النسبي إن بدأ بـ `xl/` أو `../`؛ (3) رسائل خطأ `StockImportService` و`RetailEndpoints.StockImport` مكتوبة بالعربية مباشرةً بدل المرور عبر `ApiErrorMessages.cs` (مخالفة لدعم الإنجليزية الافتراضية على `/`).
    - **`[اقتراح تحسين]`:** إظهار تحذير/حالة في `DryRun` إذا كان `SHA-256` مستورَدًا بالفعل، ومراجعة دمج أسطر `New` المتطابقة في الاستيراد مقارنةً بالاستلام.

---

## P03-05: تكلفة المخزون وربطها بالمشتريات وتمويل الشركاء والاستثناء من قيمة المخزون

1. **الهدف التجاري:** تثبيت تكلفة شراء كل وحدة فعلية (`InventoryUnit.AcquisitionCost`) بدقة `decimal(18,2)` لحظة دخولها للمخزون (من استلام شراء أو استيراد Excel أو إعادة تموين `Restock`)، مع ربطها بالشريك المموّل إن وجد (`PartnerId`/`PartnerPercentOverride`) وإتاحة تعليم أي صنف أو وحدة كـ `"خارج قيمة المخزون"` لتظل قابلة للبيع دون تضخيم قيمة المخزون في التقارير. `[قاعدة موثقة — docs/01-business.md §3, §7]`
2. **المسؤول والصلاحيات المطلوبة:**
   - عرض التكلفة: `Inventory.ViewCosts` (في المخزون والوحدات والتجميعات والداشبورد وتصدير المخزون وPOS).
   - تعيين الشريك المموّل على مسودة الشراء أو الوحدة: `Finance.ManagePartnerAgreements` (`PUT /api/v1/admin/retail/units/{id}/partner`).
   - تبديل `"خارج قيمة المخزون"` على الصنف أو الوحدة: `Inventory.StockAdjust` (`PUT /api/v1/admin/retail/units/{id}/stock-value` أو `PUT /stock-items/{id}`).
   - إضافة وحدات جديدة لصنف `New` مباشرًا (`Restock`): `Inventory.StockAdjust` (`POST /api/v1/admin/retail/stock-items/{id}/restock`). `[سلوك موجود في التنفيذ — RetailEndpoints.cs:24,135-136]`
3. **شروط البداية والبيانات المطلوبة:** `AcquisitionCost ≥ 0` (`ck_inventory_units_cost`)؛ الشريك إن وُجد يجب أن يكون نشطًا وعلى أساس `FinancedParts` والنسبة `0..100` (والنسبة لا تُقبل بلا شريك في `PartnerFinancing.EnsureAsync`).
4. **خطوات التنفيذ والحالات المسموحة:**
   - **ثبات التكلفة (ميزة سليمة):** تُضبط `AcquisitionCost` فقط في ثلاث نقاط (`StockItemFactory.CreateAsync`, `AppendUnitsToNewLotAsync`, `StockItemAdminService.RestockAsync`) ولا توجد أي نقطة API لتعديل تكلفة وحدة بعد استلامها؛ كما يُنسخ لقطة منها في `order_items.unit_cost_snapshot` و`order_item_components.cost_amount` وقت البيع. `[سلوك موجود في التنفيذ]`
   - **قاعدة الاحتساب في قيمة المخزون (`StockValueRules.Counted`):** `!unit.ExcludedFromStockValue && !unit.StockItem.ExcludedFromStockValue` للوحدات بحالة `Available` أو `InAssembly`. `[قاعدة موثقة — docs/01-business.md §3]`
   - **إعادة التموين المباشر (`RestockAsync`):** يضيف وحدات لصنف `New` فقط (`Used` مرفوض `409`) بتكلفة و`SourceName` نصي حر وبلا `ReceiptId` أو سجل شراء/خزنة، مع فحص تفرد السيريال على مستوى `db.Units`. `[سلوك موجود في التنفيذ — StockItemAdminService.cs:47-91]`
5. **التغييرات المتوقعة في البيانات:** `inventory_units.acquisition_cost`, `receipt_id`, `partner_id`, `partner_percent_override`, `excluded_from_stock_value` (مع `RowVersion++`).
6. **التأثير المالي وعلى المخزون والتقارير:**
   - **الداشبورد (`DashboardShopState.cs:16-17,44-46`):** يحسب `StockValueAtCost` و`StockAging.CostTotal` باستخدام `StockValueRules.Counted`.
   - **تصدير المخزون (`RetailExportService.cs:66-68`):** يستثني الوحدات غير المحسوبة من `stock cost` و`potential profit`.
   - **تكلفة البضاعة المباعة (`BusinessReportService`):** تستخدم `CostAmount` المثبتة على `OrderItemComponents` وقت البيع (للمبيعات المكتملة والمرتجعات المفحوصة المعادة للمخزون).
7. **التكامل مع بقية الموديولات:** `Purchasing` (مصدر `UnitCost` و`PartnerId`/`PartnerPercent`) → `Retail/Inventory` → `Retail/Sales` (COGS وهامش الربح وتحذير البيع أقل من التكلفة في POS) → `Retail/Partners` (صافي ربح الشريك الممول) → `Retail/Dashboard` & `BusinessReport`.
8. **الإلغاء والتراجع والاسترداد:** تكلفة الوحدة غير قابلة للتعديل أو الاسترجاع من الأوديت؛ حقل `StockItem.ExcludedFromStockValue` قابل للاسترجاع من سجل النشاط (`RetailAuditRestore.cs:13`)، أما `InventoryUnit.ExcludedFromStockValue` فغير مسجل في `RetailAuditRestore`.
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: `StockValueRuleTests.cs` (3 وحدة)، واختبار `Excluded_from_stock_value_units_stay_sellable` و`Full_unit_lifecycle` في `BusinessReconciliationTests.cs`.
   - الفجوات: غياب اختبار يثبت أن `UnitStockValueService.SetExcludedAsync` يطلب `RowVersion` (لاحظ: `UnitStockValueRequest` لا يتحقق من `RowVersion` المرسَل أصلًا في `UnitStockValueService.cs:8-17`! يرفع `RowVersion++` دون فحص نسخة العميل، مع تسجيله لـ Phase 04 أيضًا).
10. **التناقضات والقرارات التجارية الناقصة / العيوب:**
    - **`[سلوك موجود في التنفيذ — ملاحظة ربط]`:** `StockItemAdminService.RestockAsync` يقبل `UnitCost` و`Source` نصيًا دون إنشاء فاتورة شراء أو حركة خزنة؛ مناسب لتسوية/إدخال مخزون يدوي، لكن يجب أن يبقى مقصورًا على `Inventory.StockAdjust` وتنبيه المالك في الدليل أن الشراء الفعلي من مورد يمر عبر `/admin/purchases`.
    - **`[سلوك موجود في التنفيذ — فجوة صغيرة في DashboardShopState.cs:45-48]`:** في `StockAgingAsync`، يحسب `CostTotal` بالوحدات المحسوبة فقط (`StockValueRules.Counted`) بينما يحسب `Count` وقائمة `Oldest` شاملاً الوحدات المستثناة من قيمة المخزون مع إظهار تكلفتها (`unit.AcquisitionCost`) في قائمة `Oldest`! (يُسجّل كملاحظة ربط لـ Phase 11 / التقرير.)

---

## P03-06: مدفوعات الموردين والمستحقات والأرصدة

1. **الهدف التجاري:** تسجيل سداد مستحقات المورد (سواء كمقدم وقت استلام الشراء، أو دفعات لاحقة مجزأة أو كاملة على المتبقي `Remaining`، أو كمقايضة `TradeIn` / `CashAndTradeIn`، أو كمخزون قديم مدفوع خارج الخزنة `PayFromCash = false`) مع ضمان عدم سداد أكثر من المتبقي وعدم سحب أي حساب مالي تحت الصفر. `[قاعدة موثقة — docs/01-business.md §6, §8]`
2. **المسؤول والصلاحيات المطلوبة:**
   - الدفع اللاحق على فاتورة مستلمة: `POST /api/v1/admin/purchasing/purchases/{id}/payments` ← صلاحية **`Purchasing.ReceiveGoods`** (`PurchasingEndpoints.cs:32`). **لا يتطلب `Finance.Disburse` ولا `Step-Up` ولا `Purchasing.PostBill`!** `[سلوك موجود في التنفيذ]`
   - ملخص المستحقات المفتوحة: `GET /api/v1/admin/purchasing/purchases/owed-summary` ← `Purchasing.View`.
3. **شروط البداية والبيانات المطلوبة:**
   - الفاتورة بحالة `Received` (`409` للـ `Draft`/`Cancelled`)، ومطابقة `RowVersion` (`409`)، و`Amount > 0` و`Amount ≤ Remaining` (`400`)، و`Method` من `{Cash, InstaPay, Wallet}` (الافتراضي `Cash`)، ورصيد الحساب الافتراضي النشط من نوع الطريقة يكفي المبلغ (`409`). `[سلوك موجود في التنفيذ — PurchasePaymentService.cs:15-25]`
4. **خطوات التنفيذ والحالات المسموحة:**
   - **الدفع وقت الاستلام (`PurchaseReceiptService.cs:48-49`):** يستدعي `money.PayPurchaseAsync(purchase.Id, purchase.Code, payKind, purchase.PaidAmount, purchase.PurchaseDate, actorId)` (حركة `MoneySource.Purchase` بـ `SourceId = purchase.Id`، idempotent، وتاريخها `purchase.PurchaseDate`).
   - **الدفع اللاحق (`PurchasePaymentService.PayAsync`):**
     1. يتحقق من `RowVersion` و`Status == Received` و`Amount` و`Method`.
     2. يولّد `paymentId = Guid.CreateVersion7()` ويستدعي `money.PaySellerAsync(paymentId, purchase.Code, method, request.Amount, today, actorId)` داخل معاملة `RetailDbContext` مع قفل `FOR UPDATE` على `money_accounts` والتحقق من عدم النزول تحت الصفر (`MoneyLedger.PostOutAsync`).
     3. يستدعي `purchases.RecordPaymentAsync(purchaseId, request.Amount, request.RowVersion)` لزيادة `PaidAmount` وخفض `Remaining` ورفع `RowVersion++`.
     4. عند فشل الخطوة 3: ينفّذ تعويضًا غير قابل للتعديل `money.CompensatePurchaseOutflowAsync(paymentId, purchase.Code, ...)` (حركة موجبة `MoneySource.PurchaseReversal`).
5. **التغييرات المتوقعة في البيانات:**
   - `Retail`: إدراج قيد سالب في `money_movements` (`Source = Purchase`, `Reference = PO-xxxx`)، وعند الفشل قيد موجب `PurchaseReversal`.
   - `Purchasing`: تحديث `purchases.paid_amount`, `remaining`, `updated_at_utc`, `row_version`.
   - `Auditing`: قيود تلقائية في `audit_entries`.
6. **التأثير المالي وعلى المخزون والتقارير:** يخفض رصيد الحساب المالي الافتراضي لنوع الطريقة ويخفض `TotalOwed` في `OwedSummary` و`SellerSummary` و`SellerProfile` و`Dashboard.CashAvailable`؛ لا تأثير على المخزون أو `BusinessReport` (المشتريات ليست مصروفًا فوريًا بل تتحول لتكلفة بضاعة مباعة عند البيع).
7. **التكامل مع بقية الموديولات:** `Host/PurchasePaymentService` يربط `Purchasing/PurchaseService` مع `Retail/MoneyAccountService` (حسابات الخزنة).
8. **الإلغاء والتراجع والاسترداد:** قيود `money_movements` **append-only** ولا تُحذف ولا تُعدّل أبدًا (`docs/01-business.md §8`)؛ أي فشل في تحديث الفاتورة بعد الخصم يُعوض بقيد عكسي `PurchaseReversal`. بعد إتمام الدفع اللاحق لا يوجد إلغاء لدفعة مسجلة.
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: `PurchaseIntakeTests.cs` (`4` اختبارات: الدفع وقت الاستلام، منع السحب فوق الرصيد، `PayFromCash=false`، والدفع اللاحق وحد المتبقي).
   - الفجوات: **`0` اختبارات** لمسار التعويض `CompensatePurchaseOutflowAsync` عند تزامن الدفع (`RowVersion` قديم بين `PaySellerAsync` و`RecordPaymentAsync`)، و`0` اختبارات لـ `OwedSummaryAsync`، و`0` اختبارات لـ `Wallet` أو مبالغ بأكثر من خانتين عشريتين.
10. **التناقضات والقرارات التجارية الناقصة / العيوب:**
    - **`P03-BUG-07`:** `PurchaseService.RecordPaymentAsync` لا يلتقط `DbUpdateConcurrencyException` → عند سباق دفعتين بنفس `RowVersion` تنجح الأولى والثانية تدخل `catch` وتعوض الخزنة ثم ترمي **`500`** بدل **`409`**!
    - **`P03-BUG-09`:** `PurchasePaymentService.cs:18` تقارن `request.Amount` غير المقرّب مقابل `purchase.Remaining` قبل تقريب `MoneyRules.Amount` (`decimal.Round(value, 2)`).
    - **`[قرار تجاري غير محدد — DEC-13]`:** (1) غياب `BankTransfer` وغياب اختيار `MoneyAccountId` محدد في دفع المورد (يقتصر على الحساب الافتراضي لـ `Cash`/`InstaPay`/`Wallet` فقط رغم دعم الحساب البنكي في `MoneyAccounts`)؛ (2) ربط دفع المورد بصلاحية `Purchasing.ReceiveGoods` بدل `Finance.Disburse` أو `Purchasing.PostBill` غير المستخدمة؛ (3) استخدام `purchase.PurchaseDate` كـ `OccurredOn` للدفعة المقدمة وقت الاستلام مقابل `Today` للدفعات اللاحقة (قد يضع حركة خزنة بتاريخ فاتورة قديم قبل `OpeningDate` للحساب!).

---

## P03-07: مرتجعات الموردين والتسويات المرتبطة بها (`SupplierReturn`)

1. **الهدف التجاري:** إرجاع قطعة/وحدة (متاحة أو مخرّدة) إلى المورد وتحديث حالتها إلى `Returned` مع اختيار آلية التسوية المالية: استرداد مباشر لحساب مالي (`RefundToAccount`)، أو خصم من المتبقي على فاتورة شراء مستلمة (`DeductFromOwed`)، أو تسجيل إشعار دائن (`CreditNote`). `[قاعدة موثقة — docs/01-business.md §6]`
2. **المسؤول والصلاحيات المطلوبة:**
   - عرض السجل والوحدات القابلة للإرجاع: `GET /api/v1/admin/retail/supplier-returns`، `/supplier-returns/units` ← `Purchasing.View` (مع إخفاء `SerialNumber` بدون `Inventory.ViewSerials` وإخفاء `AcquisitionCost` في قائمة الوحدات بدون `Inventory.ViewCosts`).
   - تسجيل مرتجع مورد: `POST /api/v1/admin/retail/supplier-returns` ← `Purchasing.ReceiveGoods`. `[سلوك موجود في التنفيذ — RetailEndpoints.cs:93-95, RetailEndpoints.Sales.cs:243-260]`
3. **شروط البداية والبيانات المطلوبة:**
   - `SellerId` موجود في `sellers` (`404` خلاف ذلك)؛ `Reason` مطلوب؛ `Category` (`Warranty`/`Damaged`/`NotReceived`، الافتراضي `Damaged`)؛ `Settlement` (`RefundToAccount`/`DeductFromOwed`/`CreditNote`، الافتراضي `RefundToAccount`)؛ `RefundAmount ≥ 0` (و`> 0` لـ `RefundToAccount`)؛ `UnitId` اختياري أو `ItemName` نصي إلزامي عند غياب الوحدة؛ `PurchaseId` إلزامي مع `DeductFromOwed` (يجب أن تخص نفس المورد وتكون `Received` و`RefundAmount ≤ Remaining`)؛ `RefundAccountId` اختياري لـ `RefundToAccount` (وإلا الحساب النقدي الافتراضي). `[سلوك موجود في التنفيذ — SupplierReturnCoordinator.cs, SupplierReturnService.cs]`
4. **خطوات التنفيذ والحالات المسموحة:**
   1. `SupplierReturnCoordinator`: يتحقق من وجود المورد؛ وإذا أُرسل `PurchaseId` يتحقق من تبعيتها للمورد وحالتها `Received` وسقف `Remaining` لـ `DeductFromOwed`.
   2. `SupplierReturnService.CreateTrackedAsync` داخل معاملة `RetailDbContext`:
      - إن وُجد `UnitId`: يقفل صف الوحدة (`SELECT 1 FROM inventory_units WHERE id = ... FOR UPDATE`) ← يرفض `PendingInspection` أو وجود مرتجع عميل مفتوح (`409`) ← يقبل فقط `Available` أو `Scrapped` (`409` لما عداها كـ `Sold`/`Reserved`/`InAssembly`/`Returned`) ← يطابق `PurchaseId` مع `ReceiptId` إن كانا كلاهما موجودين ← يحفظ `previousUnitStatus` ويغيّر `unit.Status = Returned` و`unit.AssemblyId = null` و`unit.RowVersion++`.
      - إن كان `Settlement == RefundToAccount && refund > 0`: يرحّل حركة موجبة `MoneySource.SupplierRefund` إلى الحساب المختار (أو الكاش الافتراضي).
      - يحفظ صف `supplier_returns` ويغلق المعاملة.
   3. إذا كان `DeductFromOwed && PurchaseId != null && RefundAmount > 0`: يستدعي `purchases.ApplyReturnDeductionAsync` (بقفل `FOR UPDATE` على `purchases` لخصم `Remaining` ذريًا). عند الفشل يستدعي `returns.CompensateFailedDeductionAsync` لاستعادة حالة الوحدة وحذف سجل المرتجع.
5. **التغييرات المتوقعة في البيانات:**
   - `Retail`: تحديث `inventory_units.status = 'Returned'`، إدراج `supplier_returns`، واختياريًا إدراج قيد موجب في `money_movements` (`SupplierRefund`).
   - `Purchasing`: خفض `purchases.remaining` ورفع `row_version` عند `DeductFromOwed`.
   - `SSE / Cache`: `StoreChanges.Affected` ينشر `Area.Catalog` للمسار `/supplier-returns` (`StoreChanges.cs:54`).
6. **التأثير المالي وعلى المخزون والتقارير:**
   - **المخزون:** خروج الوحدة من `Available`/`Scrapped` إلى `Returned` (فلا تعود قابلة للبيع ولا تُحسب في `StockValueAtCost`).
   - **الخزنة:** دخول نقدي/حسابي عند `RefundToAccount` فقط (`SupplierRefund`).
   - **ذمم الموردين:** انخفاض `Remaining` على الفاتورة عند `DeductFromOwed` فقط.
   - **التقارير والتصدير:** لا يظهر في `BusinessReport` ولا `Dashboard` (الداشبورد يتأثر تلقائيًا برصيد الخزنة وقيمة المخزون)، ويُصدَّر عبر `GET /api/v1/admin/system/export/supplier-returns`.
7. **التكامل مع بقية الموديولات:** `Host/SupplierReturnCoordinator` يربط `Purchasing` (`SellerService`, `PurchaseService`) مع `Retail` (`SupplierReturnService`, `InventoryUnit`, `MoneyLedger`).
8. **الإلغاء والتراجع والاسترداد:** لا يوجد إلغاء أو تعديل لمرتجع مورد مسجل؛ التعويض التلقائي (`CompensateFailedDeductionAsync`) يقتصر على فشل خصم الفاتورة لحظة الإنشاء.
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: اختبار واحد فقط داخل `BusinessReconciliationTests.cs:196-261` (يختبر `RefundToAccount` وتزامن `DeductFromOwed` مع التعويض).
   - الفجوات: **`0` اختبارات** لـ `CreditNote`، و`DeductFromOwed` بقيمة `0`، وتمرير `UnitId` لمورد آخر بدون `PurchaseId`، ورفض وحدات `Sold`/`Reserved`/`InAssembly`/`PendingInspection`، وطول `Reason > 500`، و`ListReturnableUnitsAsync` وتقنيع التكلفة/السيريال، ونقاط HTTP `/supplier-returns*`، وتصدير `supplier-returns`.
10. **التناقضات والقرارات التجارية الناقصة / العيوب:**
    - **`P03-BUG-03` [عالية]:** (1) عند إرسال `UnitId` بدون `PurchaseId`، يُكمَل `purchaseId` تلقائيًا من `unit.ReceiptId` **دون التحقق من أن الفاتورة تخص `SellerId` المرسل** ودون ملء `PurchaseCode`! (2) السماح بتسجيل `DeductFromOwed` بمبلغ `RefundAmount == 0` دون خطأ `400`! (3) غياب فحص طول `Reason` (`≤ 500`) قبل DB → **`500`** (`22001`) بدل `400`! (4) مقارنة `request.RefundAmount` غير المقرّب مقابل `purchase.Remaining` في `SupplierReturnCoordinator:22`.
    - **`P03-BUG-05` [عالية]:** `supplier_returns` موضوع في `OrderTables` بدل `StockTables` في `RetailDataReset.cs:16` (تصفير الطلبات وحدها يحذف مرتجعات الموردين ويبقي أثرها على `purchases.Remaining` و`inventory_units`!).
    - **`[قرار تجاري غير محدد — DEC-14]`:** (1) `CreditNote` مجرد سجل نصي لا يبني رصيدًا دائنًا قابلًا للخصم من مشتريات مستقبلية ولا يظهر في `SellerProfileView`؛ (2) عدم حسم أثر إرجاع وحدة مموّلة من شريك (`unit.PartnerId != null`) للمورد على حساب/رأس مال الشريك.

---

## P03-08: التكامل مع المخزون والخزنة والتقارير والتصدير والمزامنة اللحظية (`+ DEC-06`)

1. **الهدف التجاري:** ضمان اتساق البيانات المالية والمخزنية المتدفقة من المشتريات والاستلام والاستيراد ومرتجعات الموردين إلى المخزون والخزنة والداشبورد وتقارير الأعمال وملفات التصدير (`CSV`/`XLSX`/`XML`) والمزامنة اللحظية (SSE)، مع تنفيذ تنظيف الاعتماديات المعتمد في `DEC-06`. `[قاعدة موثقة — docs/01-business.md §8, §13; DEC-06]`
2. **المسؤول والصلاحيات المطلوبة:**
   - تصدير المشتريات (`GET /api/v1/admin/system/export/purchases`) ومرتجعات الموردين (`.../supplier-returns`): `Purchasing.View`، **دون `Step-Up`** (`ExportDatasets.cs:25-26,31-32`).
   - الداشبورد وتقرير الأعمال: `Finance.ViewReports` (مع قناع `Inventory.ViewCosts` و`Finance.ViewVaults` في `DashboardComposer`).
3. **شروط البداية والبيانات المطلوبة:** مدى تاريخي بتوقيت القاهرة (`BusinessDay.Range`) وحد أقصى `50,000` صف للتصدير (`ExportRules.ReadLimit`).
4. **خطوات التنفيذ والحالات المسموحة:**
   - **تصدير المشتريات (`PurchaseService.ExportAsync`):** يفلتر بـ `PurchaseDate` (بحد 50 ألف صف)، لا يصدّر `NationalId` أبدًا، ويصدّر `code, date, seller, seller phone, kind, status, payment method, total, paid, trade-in, remaining, lines, received`.
   - **تصدير مرتجعات الموردين (`RetailExportService.SupplierReturnsAsync`):** يفلتر بـ `CreatedAtUtc` بتوقيت القاهرة، ويقنّع `serial` دون `Inventory.ViewSerials`.
   - **المزامنة اللحظية (`StoreChanges.Affected`):** ينشر `Area.Catalog` تلقائيًا عند `POST .../purchases/{id}/receive` و`POST .../stock-import` و`POST .../supplier-returns` و`PUT .../units/*`. (ملاحظة: لا ينشر `Area` عند `POST .../purchases/{id}/payments` لأنها لا تغير الكتالوج العام، وهو مناسب.)
   - **تنظيف الاعتماديات (`DEC-06` — معتمد ومُتحقق منه ساكنًا):**
     - `HardwareStore.Modules.Purchasing.csproj:6-7` يحوي مرجعين غير مستخدمين إطلاقًا لـ `Identity` و`Auditing` (`0` استخدامات في كامل `src/Modules/Purchasing/`).
     - `src/Common/Common.Application/Common.Application.csproj` مشروع فارغ تمامًا (`0` ملفات `.cs`، مرجع وحيد في `HARDWARE_STORE.slnx:4` ولا يشير إليه أي مشروع آخر).
5. **التغييرات المتوقعة في البيانات:** قراءة فقط للتقارير والتصدير (مع تسجيل عملية التصدير في سجل الأمان عبر `ExportRunner`)؛ وتنظيف ملفات `.csproj`/`.slnx` ضمن `DEC-06` في مرحلة التنفيذ فقط.
6. **التأثير المالي وعلى المخزون والتقارير:**
   - الداشبورد (`DashboardShopState`) يعكس فورًا: `StockValueAtCost` (كل `Available`+`InAssembly` غير المستثناة)، `CashAvailable` (شامل حركات `Purchase`, `PurchaseReversal`, `SupplierRefund`)، والراكد >30 يومًا.
   - `BusinessReport` لا يتأثر مباشرةً بحركات المشتريات بل يتأثر بـ `AcquisitionCost` لحظة بيع الوحدة المكتملة (COGS).
   - **ملاحظة:** الداشبورد لا يعرض حاليًا KPI مستقلًا لـ `"إجمالي مستحقات الموردين"` (`PurchaseOwedSummary`)، بل يُعرض منفصلًا في شاشات المشتريات والموردين (`/purchases/owed-summary` و`/sellers/summary`). `[سلوك موجود في التنفيذ]`
7. **التكامل مع بقية الموديولات:** `Purchasing` ↔ `Retail` ↔ `Catalog` ↔ `Storefront` ↔ `Auditing` عبر منسّقات `Host` فقط (ما يجعل إزالة مراجع `Identity`/`Auditing` من `Purchasing.csproj` متوافقة 100% مع حدود الموديولات).
8. **الإلغاء والتراجع والاسترداد:** لا ينطبق على القراءات والتصدير؛ إزالة `Common.Application` ومراجع `Purchasing.csproj` قابلة للتحقق المباشر ببناء الحل الكامل وتشغيل الاختبارات.
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: `ExportEndpointTests.cs` (4 اختبارات عامة للتصدير)، `DashboardTests.cs` (8)، `BusinessReconciliationTests.cs` (7).
   - الفجوات: **`0` اختبارات** تتحقق من تصدير `purchases` (غياب `NationalId` ودقة الأرقام) وتصدير `supplier-returns` (إخفاء `SerialNumber` عند غياب `Inventory.ViewSerials`)، و`0` اختبارات لتفاعل `StoreChanges.Affected` مع مسارات المشتريات والاستيراد ومرتجع المورد.
10. **التناقضات والقرارات التجارية الناقصة / العيوب:**
    - **`P03-BUG-04`:** تصدير `purchases` (`ExportDatasets.cs:25-26`) يصدّر `total, paid, trade-in, remaining` لكل حامل `Purchasing.View` دون فحص `Inventory.ViewCosts`.
    - **`P03-DEC-06` (معتمد — جاهز للتنفيذ):** إزالة المرجعين غير المستخدمين في `Purchasing.csproj` وإزالة المشروع الفارغ `Common.Application` من الحل.

---

## P03-09: الصلاحيات وإخفاء البيانات الحساسة وسجل النشاط وسلة المهملات وتصفير البيانات

1. **الهدف التجاري:** فرض أقل صلاحية ممكنة على المشتريات والموردين والبيانات المالية الحساسة (التكلفة، السيريال، الرقم القومي)، وضمان تسجيل جميع التعديلات في سجل نشاط غير قابل للحذف (`audit_entries`) وسلامة التصفير الانتقائي (`DataReset`). `[قاعدة موثقة — AGENTS.md, docs/01-business.md §13]`
2. **المسؤول والصلاحيات المطلوبة (مصفوفة Phase 03 الكاملة):**

| العملية / المسار | الصلاحية المفروضة حاليًا | ملاحظات تقنيع / `Step-Up` |
|---|---|---|
| `GET /admin/purchasing/sellers*`, `/purchases*` | `Purchasing.View` | `NationalId` مقنّع دون `ManageSuppliers`؛ **التكلفة والسيريال غير مقنّعة (`P03-BUG-04`)** |
| `POST/PUT /admin/purchasing/sellers*` | `Purchasing.ManageSuppliers` | بلا `Step-Up` |
| `POST/PUT /admin/purchasing/purchases*`, `/cancel` | `Purchasing.CreateOrder` (+ `Finance.ManagePartnerAgreements` لسطر الشريك) | بلا `Step-Up` |
| `POST /admin/purchasing/purchases/{id}/receive` | `Purchasing.ReceiveGoods` | يقنّع `Items` فقط ويترك `PurchaseView` مكشوفًا (`P03-BUG-04`) |
| `POST /admin/purchasing/purchases/{id}/payments` | `Purchasing.ReceiveGoods` | يحرك الخزنة دون `Finance.Disburse` أو `Step-Up` (`DEC-13`) |
| `GET/POST /admin/retail/stock-import*` | `Purchasing.ReceiveGoods` | بلا `Step-Up` |
| `GET /admin/retail/supplier-returns*` | `Purchasing.View` | يقنّع التكلفة بـ `Inventory.ViewCosts` والسيريال بـ `Inventory.ViewSerials` |
| `POST /admin/retail/supplier-returns` | `Purchasing.ReceiveGoods` | يحرك الخزنة/ذمة الفاتورة دون `Finance.Disburse` (`DEC-13`) |
| `GET /admin/system/export/{purchases,supplier-returns}` | `Purchasing.View` | `supplier-returns` يقنّع السيريال؛ `purchases` لا يقنّع التكلفة ولا `NationalId` مُصدَّر |
| `Purchasing.PostBill` (في `PermissionCatalog.cs:14`) | **غير مستخدمة في أي نقطة API (`0` مراجع)** | مرفوعة في `DEC-13` |

3. **شروط البداية والبيانات المطلوبة:** جلسة مصادقة سارية + CSRF لجميع عمليات الكتابة + صلاحية المسار.
4. **خطوات التنفيذ والحالات المسموحة:**
   - **سجل النشاط (`audit_entries`):** `PurchasingRegistration.cs:16` يسجّل `AddAuditedDbContextFactory<PurchasingDbContext>`، و`RetailModule` يسجّل `AddAuditedDbContextFactory<RetailDbContext>` ← كل `Insert`/`Update`/`Delete` على `sellers`, `purchases`, `purchase_lines`, `purchase_receipts`, `stock_imports`, `supplier_returns`, `inventory_units`, `money_movements` يُسجَّل تلقائيًا بالـ Actor والـ Before/After، مع تقنيع `Seller.NationalId` عبر `.AuditMasked()`.
   - **سلة المهملات (`Trash`):** لا توجد كيانات قابلة للحذف الناعم في `Purchasing` (لا يوجد `ITrashSource`)، وهو متسق مع عدم حذف الموردين أو الفواتير.
   - **استرجاع الأوديت (`Audit.Restore`):** لا يوجد `IAuditRestoreTarget` لـ `Purchasing` (متسق مع `docs/01-business.md §13`: الفلوس والطلبات والمخزون لا تُسترجع من السجل).
   - **تصفير البيانات (`DataReset`):** `PurchasingDataReset` يمسح `purchase_lines`, `purchases`, `sellers` عند اختيار قسم `stock`؛ و`RetailDataReset` يمسح `stock_imports`, `purchase_receipts` ضمن `stock`، لكنه يضع `supplier_returns` خطأً ضمن `orders` (`P03-BUG-05`).
5. **التغييرات المتوقعة في البيانات:** قيود `audit_entries` دائمة (append-only) ولا تُمس في أي تصفير.
6. **التأثير المالي وعلى المخزون والتقارير:** يضمن حوكمة الوصول للتكاليف والعمليات المالية وعدم فقدان أثر التدقيق.
7. **التكامل مع بقية الموديولات:** `Identity` (`PermissionCatalog`, `RequirePermission`) + `Auditing` (`AuditSaveChangesInterceptor`, `AuditLogService`) + `Host/Backups/DataResetService`.
8. **الإلغاء والتراجع والاسترداد:** سجلات `audit_entries` غير قابلة للحذف أو التعديل؛ لا استرجاع للمشتريات/المرتجعات من السجل.
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: `StockImportTests.cs:185` (اختبار صلاحية واحد)، `DataResetTests.cs` (تصفير عام)، `AuditInterceptorTests.cs` (عام).
   - الفجوات: **`0` اختبارات مصفوفة صلاحيات HTTP لنقاط `PurchasingEndpoints` و`/supplier-returns*`**، و`0` اختبارات تتحقق من تقنيع `Seller.NationalId` في `audit_entries`، و`0` اختبارات لتصفير `orders` وحده مع وجود `supplier_returns` (`P03-BUG-05`).
10. **التناقضات والقرارات التجارية الناقصة / العيوب:** `P03-BUG-04`، `P03-BUG-05`، و`DEC-13`.

---

## P03-10: الإلغاء والتراجع والتعويض العابر للموديولات ومنع التكرار والتزامن

1. **الهدف التجاري:** ضمان عدم تكرار أي عملية استلام أو دفع أو استيراد أو مرتجع، وحماية سلامة البيانات والأموال عبر تعويضات عابرة للموديولات (`Saga Compensation`) وأقفال تزامن صريحة (`FOR UPDATE` + `RowVersion`) دون ترك بيانات نصف مكتملة. `[قاعدة موثقة — docs/02-architecture.md §4, docs/04-engineering-standards.md]`
2. **المسؤول والصلاحيات المطلوبة:** إلغاء المسودة `Purchasing.CreateOrder`؛ بقية التعويضات داخلية تُنفّذها منسّقات `Host` تلقائيًا عند الفشل.
3. **شروط البداية والبيانات المطلوبة:** `RowVersion` لكل عمليات التعديل والإلغاء والدفع؛ ومفاتيح منع التكرار (`ux_purchase_receipts_draft`، `ux_stock_imports_sha256`، `ux_sellers_phone`، `ux_purchases_code`، و`MoneySource + SourceId`).
4. **خطوات التنفيذ والحالات المسموحة (جرد آليات الحماية الفعلية):**
   - **إلغاء فاتورة شراء:** مسموح لـ `Draft` فقط (`CancelAsync`)؛ يرفض `Received`/`Cancelled` بـ `409`.
   - **استلام الشراء (`PurchaseReceiptService`):** يعتمد على `ux_purchase_receipts_draft` + `RowVersion` في `MarkReceivedAsync` + `PayPurchaseAsync` idempotent + تعويض ثلاثي (`RevertToDraftAsync`, `RollbackDraftBuildAsync`, `RollbackUnreceivedReceiptAsync`). **لكنه مصاب بسباق حرج `P03-BUG-01`!**
   - **دفع المورد اللاحق (`PurchasePaymentService`):** يولّد `paymentId` خاصًا لكل محاولة + `PaySellerAsync` بقفل `FOR UPDATE` على `money_accounts` + `RecordPaymentAsync` بـ `RowVersion` + تعويض append-only عبر `CompensatePurchaseOutflowAsync` (`MoneySource.PurchaseReversal`).
   - **مرتجع المورد (`SupplierReturnCoordinator` + `SupplierReturnService`):** قفل `FOR UPDATE` على `inventory_units` + قفل `FOR UPDATE` على `purchases` في `ApplyReturnDeductionAsync` + تعويض `CompensateFailedDeductionAsync` عند فشل الخصم.
   - **تحويل الطلب (`RequestPurchaseConversion`):** إذا فشل `MarkConvertedAsync` يلغي المسودة المنشأة عبر `purchases.CancelAsync`.
   - **شراء قطعة لتجميعة (`BuildPartPurchaseService`):** **بلا أي تعويض (`P03-BUG-02`)!**
   - **استيراد Excel (`StockImportService`):** معاملة واحدة `All-or-Nothing` + بصمة `SHA-256` فريدة (مع غياب معالجة `23505` المتزامن — `P03-BUG-07`).
5. **التغييرات المتوقعة في البيانات:** عند التعويض تعود الفاتورة/التجميعة/الإذن/الوحدة لحالتها السابقة (أو يُسجَّل قيد مالي عكسي `PurchaseReversal` دون حذف قيد الخزنة الأصلي).
6. **التأثير المالي وعلى المخزون والتقارير:** يمنع الازدواج المالي أو المخزني أو نزول الخزنة تحت الصفر، مع ثغرتين حرجتين/عاليتين (`P03-BUG-01`, `P03-BUG-02`) يجب إغلاقهما قبل الاعتماد.
7. **التكامل مع بقية الموديولات:** يغطي كل نقاط التماس بين `PurchasingDbContext` و`RetailDbContext` و`StorefrontDbContext`.
8. **الإلغاء والتراجع والاسترداد:** ملاحظة معمارية: كل كتل `catch` التعويضية تبلع أي استثناء ثانوي داخل التعويض (`catch { /* preserve original */ }`) دون تسجيل `ILogger.LogCritical` أو `security_audit_events`، ما يعني أن فشل التعويض ذاته (نادر لكنه ممكن عند انقطاع DB) قد يمر بلا تنبيه تشغيلي! `[اقتراح تحسين]`
9. **الاختبارات الحالية وفجوات التغطية:**
   - الحالية: اختبار تزامن `DeductFromOwed` في `BusinessReconciliationTests.cs:238-260` + اختبار تكرار الاستلام التسلسلي في `PurchaseIntakeTests.cs:153-164` + اختبار تكرار ملف Excel في `StockImportTests.cs:170-182`.
   - الفجوات: غياب اختبارات التزامن المتوازٍ (`Task.WhenAll`) لكل من: `ReceiveAsync`، `PayAsync`، `SellerService.CreateAsync/UpdateAsync`، `PurchaseService.UpdateAsync/CancelAsync`، و`StockImportService.ImportAsync`، وغياب اختبارات حقن الفشل لمسارات التعويض الأربعة (`RevertToDraft`/`RollbackReceipt`/`CompensatePurchaseOutflow`/`BuildPartPurchaseService`).
10. **التناقضات والقرارات التجارية الناقصة / العيوب:** `P03-BUG-01`, `P03-BUG-02`, `P03-BUG-07`, وملاحظة تسجيل `LogCritical` عند فشل التعويض.
