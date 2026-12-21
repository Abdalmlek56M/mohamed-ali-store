# سجل دفعة إصلاح المرحلة 05 (`repair-01`) — بعد التحقق المستقل واعتماد `P05-FIN-01..03`

- **التاريخ:** 2026-12-19
- **الفرع:** `codex/fix-store-delivery` (`HEAD` الأساس: `a0b2fe16adf78f002da0e19d2c29625e2c1a56cd`)
- **المنفّذ:** Neon Extra
- **حالة المرحلة الحالية:** `FIXED` *(بانتظار إعادة التحقق المستقل قبل أي `VERIFIED` وقبل بدء Phase 06)*
- **قاعدة الاختبار:** حاويات Testcontainers PostgreSQL 17 معزولة فقط (قاعدة المتجر على `127.0.0.1:5543` غير ملموسة، و`0` تعديلات في `apps/web/`).
- **ملاحظة بيئة التشغيل:** على Windows الحالي يمنع نظام التشغيل تشغيل `testhost.exe` (`Win32Exception (5): Access is denied`) كما هو موثّق في `independent-qa.md §3.1`، لذا تُشغَّل اختبارات xUnit عبر مشغّل xUnit v2 داخل العملية في `%TEMP%\p05-repair-xunit-runner` (يُحذف نهائيًا فور انتهاء الاختبارات).

---

## 0. خط الأساس قبل الإصلاح (Pre-Repair Baseline)

- **البناء (`dotnet build HARDWARE_STORE.slnx --no-restore`):** `0 Warning(s), 0 Error(s)` (`5.74s`).
- **مجموعة التحقق المستقل الـ 12 (`Phase05IndependentCoreQaTests` + `Phase05IndependentFlowAndDownstreamQaTests`) قبل أي تعديل:**
  - الإجمالي المكتشف في التجميع: `1552` اختبارًا (`156` فئة).
  - المُشغَّل في خط الأساس: **`12` اختبارًا فريدًا — `Passed=7`, `Failed=5`, `Skipped=0`, `Errors=0` (`92.22s`)**.
  - النجاحات (7): `Independent_Migrations_*`, `Independent_Pkg1_*`, `Independent_Pkg2_*`, `Independent_Pkg3_*`, `Independent_Pkg4_*`, `Independent_Pkg5_*`, `Independent_Pkg6_*`.
  - الإخفاقات المؤكَّدة (5 — مطابق لنتيجة `independent-qa.md`):
    1. `Defect_P05_QA_01_below_cost_approval_must_reject_stale_preview_after_unit_cost_or_inventory_change_and_reject_publish_after_cost_rise`
    2. `Defect_P05_QA_01b_below_cost_publish_must_reject_when_approved_unit_cost_rises_after_approval`
    3. `Defect_P05_QA_02_online_order_confirmation_must_not_claim_unapproved_restocked_unit_for_below_cost_offer_or_higher_cost_unit`
    4. `Defect_P05_QA_03_builder_check_multi_unit_total_must_match_cart_and_quote_when_second_unit_is_unapproved_or_above_offer_cost`
    5. `Defect_P05_QA_04_cart_evaluation_must_preserve_quantity_reduced_when_stock_cap_and_partial_with_board_split_both_occur`

---

## 1. الباقة 1 — `P05-QA-01` & `P05-QA-01b` (BLOCKER)

### السبب الجذري
1. كانت `ComputeDefinitionScopeHash` في `src/Modules/Storefront/Offers.cs` تحسب البصمة من تعريف العرض فقط (`Id`, `StartsAtUtc`, `EndsAtUtc`, `ItemKind:ProductId:OfferPrice`) دون ربط `RowVersion` أو الوحدات المتاحة أو تكاليفها أو تمويل الشركاء أو إجمالي الخسارة القصوى.
2. كانت `ApproveBelowCostAsync` تتجاهل التحقق من `ScopeHash` إذا وصل فارغًا أو غائبًا.
3. لم تكن `SetPublishedAsync` تفتح معاملة أو تقفل صف العرض/الوحدات، وكانت `AllBelowCostUnitsApproved` تتحقق من وجود `UnitId` فقط دون التحقق من ارتفاع `AcquisitionCost` أو تغيّر النطاق/الشريك بعد الاعتماد.

### التغييرات المنفذة
- `src/Modules/Storefront/Offers.cs`:
  - جعل `ScopeHash` إلزاميًا في `ApproveBelowCostAsync` (رفض `400` بكود `BELOW_COST_PREVIEW_REQUIRED` عند غيابه) وإزالة القيمة الافتراضية `= null` من `OfferBelowCostApprovalRequest`.
  - استبدال `ComputeDefinitionScopeHash` بدالتَي `ComputeSnapshotScopeHash` (تربط تعريف العرض + جميع العناصر + جميع الوحدات المرتبطة مرتبةً بـ `(Id, AcquisitionCost, PartnerId)` + أرقام الأثر والخسارة القصوى وعدد وحدات الشركاء) و`ComputePreviewScopeHash(snapshotHash, rowVersion)` لربط معاينة الأثر بنسخة المسودة `rowVersion`.
  - تجميد لقطة كل وحدة `(Id, AcquisitionCost, PartnerId)` داخل `OfferItem.ApprovedUnitIdsJson` مع قراءة متوافقة خلفيًا لتنسيق `Guid[]` القديم عبر `ApprovedUnitCostSnapshot`.
  - في `ApproveBelowCostAsync` و`SetPublishedAsync`: تنفيذ التحقق داخل معاملة كتابة مع قفل `offers ... FOR UPDATE` وقفل `inventory_units ... ORDER BY id FOR SHARE`، ورفض أي انحراف بعد المعاينة أو بعد الاعتماد بـ `409 Conflict` مع كود `BELOW_COST_SCOPE_CHANGED` (مع الحفاظ على `400 BELOW_COST_APPROVAL_REQUIRED` عند عدم وجود اعتماد أصلًا).
  - تحديث `ResolveActiveBelowCostScope` و`ActiveOfferMatch` (`ApprovedUnitMaxCosts`) لرفض أي وحدة ارتفعت تكلفتها الحية فوق تكلفتها المعتمدة.
- `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`: إضافة ترجمات عربية فصحى للرسالتين الجديدتين.
- `docs/backend-review/phases/phase-05/frontend-handoff.md`: إضافة القسم `6.1` بعقد `BELOW_COST_PREVIEW_REQUIRED` و`BELOW_COST_SCOPE_CHANGED`.

### الاختبارات والنتائج (الباقة 1)
- `dotnet build HARDWARE_STORE.slnx --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`)**.
- `Defect_P05_QA_01` + `Defect_P05_QA_01b`: **2/2 PASS** (كانتا `FAIL` قبل الإصلاح).
- `ApiErrorCatalogTests`: **6/6 PASS**.
- `Phase05AddendumPostgreSqlTests.P05_DEC_03_owner_below_cost_offer_requires_OwnerOnly_StepUp_audit_and_strictly_isolates_scope`: **1/1 PASS**.
- `Phase05RepairTests.P05_QA_01_scopeHash_is_mandatory_and_rejects_cost_unit_and_partner_drift_at_same_rowVersion_on_approve_and_publish`: **1/1 PASS** (`15.15s`).

---

## 2. الباقة 2 — `P05-QA-02` (BLOCKER)

### السبب الجذري
كانت `OrderStatusService.UpdateStatusAsync` عند الانتقال `New → Confirmed` تحجز وحدات FIFO عبر `OrderStockAllocator.ClaimAsync` دون التحقق من أن الوحدات المحجوزة فعليًا (بعد منافسة طلبات أخرى أو إعادة توريد أو تغيّر تكلفة) تظل فوق حد التكلفة أو ضمن النطاق المعتمد فعليًا للعرض الأقل من التكلفة.

### التغييرات المنفذة
- `src/Modules/Storefront/Offers.cs`: إضافة `OfferBelowCostScope` و`OfferItemBelowCostScope` ودالة `GetBelowCostScopesAsync` (قراءة حية بدون كاش لـ `offers` و`offer_items` وأسقف تكلفة الوحدات المعتمدة).
- `src/Modules/Retail/Contracts/SalesContracts.cs` و`CartContracts.cs`: إضافة `ApprovedUnitMaxCosts` على `AppliedOfferSnapshot` و`CartActiveOffer`، وإضافة عقد `OrderConfirmationOfferScope` و`OfferBelowCostScopeLookup` مع الحفاظ على فصل الموديولات (Retail لا يعتمد على Storefront).
- `src/Modules/Retail/Features/Sales/OrderStatusService.cs`: إضافة `VerifyOnlineConfirmationCostFloorAsync` داخل نفس معاملة `Confirmed` بعد `OrderStockAllocator.ClaimAsync` مباشرة لطلبات `OrderChannel.Online`. يتحقق من كل مكوّن محجوز فعليًا: إما `Revenue - Discount >= CostAmount`، أو عرض منشور معتمد بأقل من التكلفة بمدة صالحة وقت التسعير وبنفس السعر المعتمد مع وجود الوحدة داخل الوحدات المعتمدة دون ارتفاع تكلفتها. عند الإخلال يُرمى `409 Conflict` بكود `ORDER_CONFIRMATION_COST_CONFLICT` و`orderId` و`orderItemIds` (دون أي كشف للتكلفة) وتتراجع المعاملة بالكامل.
- `src/Modules/Retail/Features/Sales/OrderDrafting.cs` و`CartEvaluationService.cs`: تشديد فحوصات العرض الأقل من التكلفة للتحقق من `ApprovedUnitMaxCosts` أيضًا.
- `src/Host/HardwareStore.Api/Retail/RetailEndpoints.Sales.cs` و`RetailEndpoints.Invoicing.cs`: حقن `OfferService` في `UpdateStatusAsync` وتمرير `ApprovedUnitMaxCosts` في جميع المحوّلات.
- `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`: إضافة الترجمة العربية الفصحى لرسالة تعارض التأكيد.
- `docs/backend-review/phases/phase-05/frontend-handoff.md`: إضافة القسم `6.2` بعقد `409 ORDER_CONFIRMATION_COST_CONFLICT`.

### الاختبارات والنتائج (الباقة 2)
- `dotnet build HARDWARE_STORE.slnx --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`)**.
- `ApiErrorCatalogTests`: **6/6 PASS**.
- `Phase05IndependentCoreQaTests.Defect_P05_QA_02_*`: **1/1 PASS** (كانت `FAIL` قبل الإصلاح).
- `Phase05RepairTests.P05_QA_02_online_confirmation_handles_concurrent_restock_cost_rise_coupon_isolation_and_retry_cleanly`: **1/1 PASS** (غطّى: التزامن المتنافس `Task.WhenAll`، إعادة التوريد غير المعتمدة، إلغاء الطلب الفائز وإعادة محاولة الطلب المرفوض بنجاح، ارتفاع تكلفة الوحدة المعتمدة قبل التأكيد، وعرض/كوبون مع إعادة توريد بتكلفة أعلى مع التحقق من عدم زيادة استخدام الكوبون وعدم ترك أي حجز أو قيد).

---

## 3. الباقة 3 — `P05-QA-03` (MEDIUM)

### السبب الجذري
كانت `BuilderItemService.GetPricingMetaAsync` تُحمّل `MinCost` فقط (أقل تكلفة وحدة متاحة واحدة)، وكانت `BuilderService.WithActiveOffer` تقارن `OfferPrice` ضد `MinCost` فقط دون فحص أول `Quantity` وحدة متاحة بترتيب FIFO `(ReceivedAtUtc, Id)` ودون فحص `ApprovedUnitIds` / `ApprovedUnitMaxCosts`. عند وجود قطعتَي RAM بتكلفتَي `800` و`950` وسعر عادي `1200` وسعر عرض `900`، كان `/api/v1/builder/check` يحسب `1800` لـ `qty=2` بينما يحسب `/api/v1/builder/quote` و`/api/v1/store/cart/evaluate` `2400`.

### التغييرات المنفذة
- `src/Modules/Retail/Contracts/StockItemContracts.cs`: إضافة `BuilderAvailableUnitMeta(Guid Id, decimal AcquisitionCost)` وحقل `AvailableUnitsFifo` على `BuilderItemPricingMeta` الداخلي (بلا تسريب للتكلفة في العقود العامة).
- `src/Modules/Retail/Features/StockItems/BuilderItemService.cs`: تحديث `GetPricingMetaAsync` لتحميل الوحدات المتاحة بترتيب FIFO `(ReceivedAtUtc, Id)` مع تكلفة كل وحدة.
- `src/Host/HardwareStore.Api/Builder/BuilderService.cs`: توحيد `WithActiveOffer` (المستدعاة في `EvaluateAsync` بـ `entry.Quantity` وفي `OptionsAsync` بـ `effectiveQuantity`) لفحص أول `quantity` وحدة FIFO مقابل `OfferPrice` و`ApprovedUnitIds` و`ApprovedUnitMaxCosts` (بلا تثبيت لنتيجة رقمية في الكود)، وتمرير `ApprovedUnitMaxCosts` في `QuoteAsync`.
- `docs/backend-review/phases/phase-05/frontend-handoff.md`: توثيق أثر التطابق في القسم `6.3`.

### الاختبارات والنتائج (الباقة 3)
- `Phase05IndependentCoreQaTests.Defect_P05_QA_03_*`: **1/1 PASS** (كانت `FAIL` قبل الإصلاح).
- `Phase05RepairTests.P05_QA_03_builder_check_quote_and_cart_agree_across_valid_mixed_cost_and_partial_below_cost_multi_unit_offers`: **1/1 PASS** (تطابق 100% بين `/builder/check` و`/builder/quote` و`/store/cart/evaluate` في 3 سيناريوهات: عرض صالح لكلتا القطعتين `[700, 850] -> 1800`، تكلفة مختلطة `[800, 950] -> 2400`، وعرض بخسارة معتمد لوحدة واحدة فقط مع `qty=1 -> 900` و`qty=2 -> 2400`).

---

## 4. الباقة 4 — `P05-QA-04` (LOW-MEDIUM) + `OBS-02` (وإبقاء `OBS-01` للتنسيق)

### السبب الجذري
1. **`P05-QA-04`:** في `src/Modules/Retail/Features/Sales/CartEvaluationService.cs` عند اجتماع قص الكمية لنقص المتاح (`RequestedQuantity -> stock.Quantity`) مع انقسام جزئي لـ `WithBoard` إلى شريحة مغطاة وشريحة `Alone`، كان التقييم يستبدل أسباب الشريحة ويُسقط `CartChangeReason.QuantityReduced` ومجموع `RequestedQuantity` الأصلي.
2. **`OBS-02`:** عند فقد شرط `InBuild` فقط (`stock.CameFromBundleLoss == true` و`Alone == false` و`0` لوحات) وحذف السطر كـ `RemovedBundleOnly`، كان المنطق يضبط `withBoardConditionLost = true` بالخطأ رغم أن السطر لم يكن `WithBoard`.
3. **`OBS-01`:** أُبقي للتنسيق دون اختراع سياسة جديدة لتداخل العروض المتعددة وفق تكليف الدفعة.

### التغييرات المنفذة
- `src/Modules/Retail/Features/Sales/CartEvaluationService.cs`:
  - حساب `droppedByStock = stock.Request.RequestedQuantity - stock.Quantity` وحفظ `CartChangeReason.QuantityReduced` ومجموع `RequestedQuantity` الأصلي عبر شرائح الانقسام (تُضاف `droppedByStock` إلى شريحة `Alone` غير المغطاة عند بقائها، أو إلى شريحة `WithBoard` المغطاة عند تعطيل `Alone`) دون أي مضاعفة للكمية أو للخصم.
  - عدم ضبط `withBoardConditionLost = true` عند `stock.CameFromBundleLoss` وحذف السطر كـ `RemovedBundleOnly`.
- `docs/backend-review/phases/phase-05/frontend-handoff.md`: توثيق دلالات `reasons` و`withBoardConditionLost` في القسم `6.3`.

### الاختبارات والنتائج (الباقة 4)
- `Phase05IndependentFlowAndDownstreamQaTests.Defect_P05_QA_04_*`: **1/1 PASS** (كانت `FAIL` قبل الإصلاح).
- `Phase05RepairTests.P05_QA_04_and_OBS_02_cart_preserves_reasons_separately_and_together_and_does_not_flag_withBoard_on_pure_inBuild_loss`: **1/1 PASS** (اختبر كل سبب منفردًا: قص المخزون وحده، انقسام `WithBoard` وحده، السببين معًا مع بقاء `Alone` ومع تعطيل `Alone` بلا مضاعفة للكمية أو الخصم، وإثبات `withBoardConditionLost == false` عند حذف `RemovedBundleOnly` لفقد `InBuild` وحده).

---

## 5. الباقة 5 — السياسات المالية الثلاث المعتمدة (`P05-FIN-01..03`)

### أ) `P05-FIN-01` — خسارة العرض الترويجي بخسارة على وحدة مموَّلة بشريك
- **القرار المعتمد:** يتحمّل المتجر كامل الخسارة الترويجية لوحدة موّلها شريك عند اعتماد المالك عرضًا دون التكلفة، إلا باتفاق صريح مع الشريك على هذه الخسارة. إعداد `LossSharingEnabled` وحده لا يكفي. وتبقى الخسائر العادية وفق قواعدها.
- **التغييرات المنفذة:**
  - `src/Modules/Retail/Domain/PartnerRules.cs`: إضافة الدالة `ShareForSale(profit, percent, lossSharing, promotionalLossAmount, explicitPromotionalLossAgreement = false)` بحيث يتحمّل المتجر 100% من الخسارة الترويجية (`promotionalLossAmount`) على وحدة الشريك حتى عند `LossSharingEnabled = true` (مع الإبقاء على تقاسم أي خسارة عادية غير ترويجية وفق `LossSharingEnabled` كما هو).
  - `src/Modules/Retail/Features/Partners/PartnerEarningsPosting.cs`: احتساب الخسارة الترويجية لكل مكوّن ناتج عن عرض رسمي (`OfferId != null && OfferUnitPrice != null && OfferDiscountAmount > 0`) سواءً للقطعة المفردة أو لتجميعة كاملة (`Whole Assembly`) واستدعاء `PartnerRules.ShareForSale(...)`، دون تعديل أي قيود تاريخية بأثر رجعي.
  - `src/Modules/Retail/Features/Sales/PosService.cs`: مواءمة معاينة حصص الشركاء (`PosPreview.PartnerShares`) مع `PartnerRules.ShareForSale(...)`.
- **تنبيه صريح للمالك (ما ينقص التمثيل البياني حاليًا — لم يُخترع):**
  - لا يوجد حاليًا في نموذج البيانات أو سير العمل أي حقل أو كيان أو موافقة تُمثّل **«الاتفاق الصريح مع الشريك على تحمّل خسارة عرض ترويجي معيّن»** (الموجود حاليًا هو `Partner.LossSharingEnabled` العام فقط).
  - التزامًا بتوجيهات الدفعة، لم نُخترع حقلًا أو نسبةً أو كيانًا جديدًا بلا اعتماد، ولم نعدّل أي قيود قديمة بأثر رجعي؛ وعليه يتحمّل المتجر الآن 100% من الخسارة الترويجية لكل وحدة شريك في عرض بخسارة، بينما تظل الخسارة العادية (غير الترويجية) خاضعة لقواعد `LossSharingEnabled` كما هي.
- **مواءمة توقّع سياسة واحد فقط في اختبار ما قبل القرار (دون إضعاف أي اختبار عيب):**
  - في `tests/HardwareStore.Api.Tests/Phase05IndependentCoreQaTests.cs` (`Independent_Pkg2`، الأسطر `723–731`) كان الاختبار يُثبت سلوك ما قبل القرار (`Amount == -50` ووجود `PartnerAdjustment` بقيمة `-50` على وحدة شريك في عرض بخسارة). حُدّث هذا التوقّع فقط ليطابق `P05-FIN-01` المعتمد (`GrossProfit = -100m`, `Amount = 0m`, `Status = Outstanding`, `PartnerAdjustments` فارغ)، مع إبقاء اختبار الخسارة العادية محفوظًا في `Phase05RepairTests` و`PartnerPostgreSqlTests`، وبقاء اختبارات العيوب الخمسة (`Defect_P05_QA_01`, `01b`, `02`, `03`, `04`) **دون أي تعديل**.
- **الاختبار:** `Phase05RepairTests.P05_FIN_01_store_absorbs_below_cost_promotional_loss_for_partner_unit_while_preserving_regular_loss_sharing` — **PASS** (أثبت POS preview + اكتمال البيع + المرتجع: صفر تسوية على الشريك في العرض الترويجي بخسارة مقابل استمرار تسوية الخسارة العادية `-50` عند `LossSharingEnabled = true`).

### ب) `P05-FIN-02` — المرتجع الجزئي الذي يُفقد الطلب شرط `MinOrderTotal` أو `WithBoard` أو `InBuild`
- **القرار المعتمد:** عند مرتجع جزئي يُفقد شرط `MinOrderTotal` أو `WithBoard` أو `InBuild`، يُرد صافي المدفوع عن الوحدة بعد نصيبها من الخصومات، دون إعادة تسعير الباقي أو استرداد الخصم منه أو رد المبلغ مرتين.
- **نتيجة المطابقة:** `src/Modules/Retail/Features/Sales/ReturnService.cs` يطابق السياسة 100% بالفعل (يحدد سقف الاسترداد بـ `Math.Min(RevenueAmount - DiscountAmount, PaidAmount - RefundedAmount)` ويرفض أي مبلغ أعلى بـ `400`، ويمنع ازدواج الاسترداد بـ `409`، ولا يعيد تسعير السطور المتبقية ولا يقتطع الخصم منها) — لم يلزم أي تعديل إنتاجي غير مبرر لهذا البند.
- **الاختبار:** `Phase05RepairTests.P05_FIN_02_partial_returns_breaking_MinOrderTotal_WithBoard_and_InBuild_refund_exact_net_without_repricing_clawback_or_double_refund` — **PASS** (أثبت الشروط الثلاثة كاملةً على PG17+HTTP: كسر `MinOrderTotal` لكوبون، كسر `WithBoard` بإرجاع اللوحة الأم، وكسر `InBuild` بإرجاع اللوحة الأم، مع رفض الاسترداد فوق الصافي `400` ومنع المرتجع المكرر `409` وبقاء صافي القطع المتبقية دون تغيير).

### ج) `P05-FIN-03` — عمولة البيع الثابتة `SaleFixedAmount` (`FUT-07`)
- **القرار المعتمد:** تستحق عمولة البيع الثابتة `SaleFixedAmount` حسب الاتفاق حتى في العرض الخاسر بعد اكتمال البيع والتحصيل بالكامل معًا، وتُسوّى عند المرتجع، دون تغيير عمولات النسبة أو الشراء.
- **التغييرات المنفذة (بلا أي ترحيل قاعدة بيانات جديد — أعمدة وقيم `OrderCompleted`/`CustomerReturn`/`OrderId`/`ReversedAfterPayoutReview` موجودة مسبقًا منذ `M79`):**
  - `src/Modules/Retail/Features/Commissions/CommissionService.cs`:
    - إضافة `AccrueSaleFixedForCompletedOrderInTxAsync`: تستحق `CommissionBasis.SaleFixedAmount` حصريًا عند تحقق الشرطين معًا (`OrderStatus.Completed` و`PaymentStatus == Paid && PaidAmount >= Total`)، حتى لو كانت الوحدة مُباعة بعرض بخسارة (`grossProfit < 0`)، مع منع التكرار لكل `(AgreementId, UnitId, Accrual, OrderId)` وعدم المساس بـ `PurchaseNetPercent`/`PurchaseProfitPercent`/`SaleNetPercent`.
    - إضافة `ReverseSaleFixedForCustomerReturnInTxAsync`: عند اعتماد مرتجع عميل (`InspectReturnAsync`)، تُقفل `commission_beneficiaries FOR UPDATE` وتُعكس عمولة `SaleFixedAmount` المستحقة للوحدة المرتجعة فقط (`Reversed` قبل الصرف، و`ReversedAfterPayoutReview` بعد الصرف مع إبقاء سجل الصرف كما هو بلا خصم تلقائي)، مع منع التكرار.
  - `src/Modules/Retail/Features/Sales/OrderStatusService.cs`: استدعاء `CommissionService.AccrueSaleFixedForCompletedOrderInTxAsync` داخل معاملة `CompleteOrderAsync`.
  - `src/Modules/Retail/Features/Sales/ReturnService.cs`: استدعاء `CommissionService.ReverseSaleFixedForCustomerReturnInTxAsync` داخل معاملة `InspectReturnAsync`.
- **الاختبار:** `Phase05RepairTests.P05_FIN_03_sale_fixed_commission_accrues_only_when_completed_and_fully_paid_even_on_below_cost_offer_and_reverses_on_return` — **PASS** (أثبت: صفر استحقاق عند الحجز أو التسليم أو التحصيل الجزئي أو الإعفاء من الدفع `Waived`، استحقاق كامل لـ `SaleFixedAmount` حتى على عرض بخسارة فور `Completed + Paid`، عدم تأثر عمولات `PurchaseNetPercent`/`SaleNetPercent`/`PurchaseProfitPercent`، وعكس `Reversed` قبل الصرف و`ReversedAfterPayoutReview` بعد الصرف مع ثبات الصرف السابق).

---

## 6. مزامنة OpenAPI و`@mas/api-client` وتسليم الواجهة (`frontend-handoff.md`)

- **OpenAPI:** تم تشغيل `UPDATE_API_CONTRACT=1` على `ApiContractTests` (ثم التحقق بدونه `4/4 PASS`) فتحدّث [`packages/api-client/openapi.v1.json`](../../../../packages/api-client/openapi.v1.json) بإلزام `"scopeHash"` داخل `OfferBelowCostApprovalRequest.required`.
- **العميل المولّد:** `npm run generate -w @mas/api-client` حدّث [`packages/api-client/src/generated/schema.d.ts`](../../../../packages/api-client/src/generated/schema.d.ts) (`scopeHash: null | string;` إلزامي)، واجتاز `tsc --noEmit` (`exit 0`) و`npm test -w @mas/api-client` (`5 / 5 PASS`).
- **دليل الواجهة:** حُدّث [`docs/backend-review/phases/phase-05/frontend-handoff.md`](frontend-handoff.md) فور استقرار كل عقد (الأقسام `6.1` إلى `6.4`) وأُبلغ المالك مباشرةً في كل محطة ليبدأ Codex الربط.

---

## 7. نتائج التحقق النهائية بعد آخر تعديل (Post-Repair Verification)

> **تنبيه شفافية التغطية:** النتائج أدناه هي **جولات محددة النطاق (`577` اختبارًا فريدًا عبر `44` فئة xUnit)** تُغطي كامل خط الأساس المعتمد من تقرير الجولة الأولى (`558` اختبارًا / `41` فئة) + اختبارات التحقق المستقل (`12` اختبارًا / `2` فئتان) + اختبارات دفعة الإصلاح الجديدة (`7` اختبارات / `1` فئة)، **وليست** تشغيلًا كاملًا لجميع حالات المشروع المكتشَفة (`1,559` حالة / `157` فئة). جميع اختبارات PostgreSQL 17 نُفِّذت على حاويات Testcontainers مؤقتة معزولة (`127.0.0.1:5543` غير ملموسة، و`0` تعديلات في `apps/web/`).

| الفحص / الدفعة | الأمر / النطاق | النتيجة قبل الإصلاح | النتيجة بعد آخر تعديل | المدة |
|---|---|---|---|---|
| **البناء النظيف** | `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore` | `0/0` (`5.74s` incremental) | **`0 Warning(s), 0 Error(s)`** | `38.20s` |
| **اكتشاف الاختبارات** | `--list` على `HardwareStore.Api.Tests.dll` | `1,552` حالة (`156` فئة) | **`1,559` حالة فريدة (`157` فئة؛ `+7` جديد، `0` محذوف)** | — |
| **Batch A (خط الأساس)** | `18` فئة وحدة + `ApiContractTests` (بدون `UPDATE_API_CONTRACT`) + `ApiErrorCatalogTests` + صلاحيات | `344 / 344` | **`344 / 344 PASS`** (`0 Failed, 0 Skipped, 0 Errors`) | `6.52s` |
| **Batch B (خط الأساس)** | `5` فئات Phase 05 الأساسية + الملحق (PG17) | `22 / 22` | **`22 / 22 PASS`** (`0 Failed, 0 Skipped, 0 Errors`) | `128.91s` |
| **Batch C (خط الأساس)** | `9` فئات Retail/Storefront/Builder PG17 شاملة `BuilderTests 34/34` | `134 / 134` | **`134 / 134 PASS`** (`0 Failed, 0 Skipped, 0 Errors`) | `487.45s` |
| **Batch D (خط الأساس)** | `9` فئات Auth/StepUp/Audit/Dashboard/Partners/Commissions/Phase04 (PG17) | `58 / 58` | **`58 / 58 PASS`** (`0 Failed, 0 Skipped, 0 Errors`) | `214.16s` |
| **إجمالي خط الأساس (`41` فئة)** | نفس الـ `41` فئة الموثّقة في `independent-qa.md §3.2` | `558 / 558` | **`558 / 558 UNIQUE PASS`** (`0 Failed, 0 Skipped`) | — |
| **التحقق المستقل (`2` فئتان)** | `Phase05IndependentCoreQaTests` + `Phase05IndependentFlowAndDownstreamQaTests` | **`7 PASS, 5 FAIL`** (`92.22s`) | **`12 / 12 UNIQUE PASS`** (`0 Failed, 0 Skipped, 0 Errors` — كل الـ 5 عيوب `FAIL → PASS`) | `79.62s` |
| **اختبارات الإصلاح (`1` فئة)** | `Phase05RepairTests` (`P05-QA-01..04`, `OBS-02`, `P05-FIN-01..03`) | غير موجودة قبل الإصلاح | **`7 / 7 UNIQUE PASS`** (`0 Failed, 0 Skipped, 0 Errors`) | `51.46s` |
| **الإجمالي الخلفي المُنفَّذ (`44` فئة)** | خط الأساس `558` + المستقل `12` + الإصلاح `7` | `565 PASS, 5 FAIL` | **`577 / 577 UNIQUE PASS`** (`0 Failed, 0 Skipped, 0 Errors`) | — |
| **عقد API و`@mas/api-client`** | `ApiContractTests` (بلا `UPDATE_API_CONTRACT`) + `npm run generate -w @mas/api-client` + `tsc --noEmit` + `npm test -w @mas/api-client` | `4/4`, `tsc 0`, `5/5` | **`4/4 PASS`** · `generate PASS` (`469.6ms`) · **`tsc exit 0`** · **`5 / 5 PASS`** (`165.49ms`) | — |
| **سلامة الفروقات والنظافة** | `git diff --check -- src/ tests/ packages/ docs/backend-review/` + إزالة `%TEMP%\p05-repair-xunit-runner` + فحص `docker ps` | — | **`exit 0`** · `TempRunnerExists=False` · قاعدة المتجر `5543` غير ملموسة | — |

---

## 8. جرد الملفات المُعدَّلة والمُنشأة في دفعة `repair-01`

- **إنتاج `src/` (`17` ملفًا):**
  - `src/Modules/Storefront/Offers.cs`
  - `src/Modules/Retail/Contracts/{SalesContracts,CartContracts,StockItemContracts}.cs`
  - `src/Modules/Retail/Domain/PartnerRules.cs`
  - `src/Modules/Retail/Features/Sales/{OrderStatusService,OrderDrafting,CartEvaluationService,PosService,ReturnService}.cs`
  - `src/Modules/Retail/Features/StockItems/BuilderItemService.cs`
  - `src/Modules/Retail/Features/Partners/PartnerEarningsPosting.cs`
  - `src/Modules/Retail/Features/Commissions/CommissionService.cs`
  - `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
  - `src/Host/HardwareStore.Api/Retail/{RetailEndpoints.Sales,RetailEndpoints.Invoicing}.cs`
  - `src/Host/HardwareStore.Api/Builder/BuilderService.cs`
- **اختبارات `tests/` (`2` ملفان):**
  - `tests/HardwareStore.Api.Tests/Phase05RepairTests.cs` *(جديد — `7` اختبارات PG17+HTTP)*
  - `tests/HardwareStore.Api.Tests/Phase05IndependentCoreQaTests.cs` *(تحديث توقّع سياسة ما قبل القرار `P05-FIN-01` في `Independent_Pkg2` الأسطر `723–731` فقط؛ اختبارات العيوب الخمسة بلا مساس)*
- **العقد والعميل `packages/api-client/` (`2` ملفان):**
  - `packages/api-client/openapi.v1.json`
  - `packages/api-client/src/generated/schema.d.ts`
- **توثيق المراجعة `docs/backend-review/` (`9` ملفات — مع بقاء `independent-qa.md` بلا أي تعديل):**
  - `docs/backend-review/phases/phase-05/{repair-01,frontend-handoff,02-decisions-p05}.md`
  - `docs/backend-review/{05-review-progress,06-decisions-required,07-test-coverage,08-change-log,09-resume-point,10-pre-delivery-followup}.md`

---

## 9. الخلاصة وحالة التسليم

- **أُغلقت برمجيًا واختباريًا** جميع العيوب الأربعة (`P05-QA-01`/`01b`, `P05-QA-02`, `P05-QA-03`, `P05-QA-04`) مع `OBS-02`، ونُفّذت وأُثبتت السياسات المالية الثلاث المعتمدة (`P05-FIN-01..03`) ضمن حدود Phase 05 بلا ترحيلات إضافية وبلا مساس بـ `apps/web/` أو قاعدة المتجر `5543` أو `OBS-01` أو `P05-COORD-01` أو `Sales.OverrideMinimumPrice` أو قرارات Phase 03 المعلّقة أو Phase 07 الكاملة.
- **الحالة المعتمدة:** **`FIXED`** — **لا يُمنَح `VERIFIED` ذاتيًا**؛ تنتظر الدفعة جولة **إعادة تحقق مستقل (`Independent Re-Verification`)** في محادثة منفصلة قبل اعتماد `VERIFIED` وقبل أي بدء لـ **Phase 06**.
