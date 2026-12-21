# إعادة التحقق المستقل بعد `repair-01` — Phase 05 Independent Re-Verification

- **المرحلة:** Phase 05 — التسعير والعروض (`DEC-02`)، الكوبونات، السلة (`DEC-06`)، PC Builder، ملحق `P05-DEC-01..05`، ودفعة الإصلاح `repair-01` (`P05-QA-01..04`, `OBS-02`, `P05-FIN-01..03`)
- **المراجع المستقل:** Neon High *(محادثة مستقلة تمامًا عن جلسة الإصلاح `repair-01`)*
- **التاريخ:** 2026-12-19
- **الحكم النهائي:** **`FIXED` (`NOT VERIFIED` — إيقاف الاعتماد وتسليم دليل خللَين ماليَّين مُثبَتَين في `P05-FIN-03` إلى Neon Extra في جلسة إصلاح منفصلة؛ `NO-GO` لـ Phase 06؛ لا اعتماد للواجهة أو جاهزية النشر)**

> **ملخص تنفيذي سريع:**
> - **نجحت بالكامل ومُتحقَّق من إغلاقها مستقلًا:** جميع عيوب الجولة الأولى الأربعة **`P05-QA-01`/`01b`**، **`P05-QA-02`** (لنطاق الطلبات الأونلاين)، **`P05-QA-03`**، **`P05-QA-04`**، والملاحظة **`OBS-02`**، وكذلك السياستان الماليتان **`P05-FIN-01`** (مع تسجيل قيد غياب نموذج الاتفاق الصريح) و**`P05-FIN-02`**، والبناء النظيف وعقد OpenAPI و`@mas/api-client` وكامل الـ **`577 / 577`** اختبارًا خلفيًا (`558` أساسًا + `12` مستقلة + `7` إصلاح).
> - **سبب إيقاف الاعتماد (`Blockers` مالية مكتشَفة بحالات تحقق مستقلة جديدة في `P05-FIN-03`):**
>   1. **`P05-REVERIFY-01` [حرج / مالي — `CommissionService.cs:737-818`]:** المرتجع الجزئي المفحوص (`Inspected`) لوحدة على طلب مدفوع بحالة `Delivered` **قبل** استدعاء `CompleteOrderAsync` يؤدي إلى استحقاق عمولة `SaleFixedAmount` دائمة غير معكوسة (`50.00` ج.م) على الوحدة المرتجَعة والمستردّة بالفعل (`المتوقع: 50.00` للوحدة الباقية فقط، `الفعلي: 100.00` للوحدتين).
>   2. **`P05-REVERIFY-02` [حرج / مالي — `CommissionService.cs:758-788`]:** إعادة بيع وحدة سبق إرجاعها من عميل في طلب ثانٍ (`Completed + Paid`) يُجدّد تلقائيًا نفس اتفاق `SaleFixedAmount` ويستحق عمولة ثانية (`50.00` ج.م) دون اتفاق جديد (`المتوقع: 0.00`، `الفعلي: 50.00`)، بمخالفة صريحة لقاعدة `docs/09-purchasing-commissions.md:63` («لا تفترض تجديد الاتفاق تلقائيًا في البيع الجديد»).

---

## 1. خط الأساس، العزل التام، والالتزام بالقيود

| البند | القيمة الفعلية المرصودة |
|---|---|
| **الفرع و`HEAD`** | `codex/fix-store-delivery` · `HEAD = a0b2fe16adf78f002da0e19d2c29625e2c1a56cd` |
| **حالة Git قبل وبعد المراجعة** | `606` مسارًا معدّلًا/غير متتبع عند البدء (محفوظة بالكامل بلا مساس بـ `apps/web/`, `src/`, `tests/`, `packages/`, خطط Codex، `independent-qa.md`, `repair-01.md`, `frontend-handoff.md`). |
| **نسخة العمل المؤقتة المعزولة** | نُسخت الملفات الحالية (المتتبعة وغير المتتبعة: `src/`, `tests/`, `packages/api-client/`, `brand/`, وملفات الجذر دون `.env` أو `.git` أو `apps/web/`) عبر `robocopy` إلى `%TEMP%\neon-p05-reverify\work`؛ ونُفّذ كامل البناء والاختبارات والحالات الإضافية داخلها فقط ثم أُزيلت بالكامل (`TempDirExists=False`). |
| **عزل قواعد البيانات والحاويات** | Docker Desktop `29.9.2` بحاويات `postgres:17-alpine` مؤقتة جديدة لكل تشغيل عبر `Testcontainers` وتُحذَف تلقائيًا. `PORT_5432_OPEN=False`. قاعدة المتجر الحية `mohamedalistore-postgres-1` (`127.0.0.1:5543`) وحاوية Codex المؤقتة (`codex-mas-repair-local-1912` التي رُصدت في بداية الجلسة) **لم تُلمسا إطلاقًا (`0` استعلامات/ترحيلات/أوامر عليهما)**. بعد انتهاء الجلسة يعرض `docker ps` حاوية المتجر فقط (`0` حاويات اختبار متبقية). |
| **مشغّل xUnit** | مشغّل xUnit v2 معزول داخل العملية في `%TEMP%\neon-p05-reverify\runner` (`xunit.runner.utility 2.9.3`, تسلسلي `MaxParallelThreads=1`, `DisableParallelization=true`) لتفادي قيد Windows `testhost` (`Win32Exception 5`)، وأُزيل نهائيًا مع `%TEMP%\neon-p05-reverify`. |
| **العمليات المحظورة (التزام 100%)** | `0` تعديل في `src/` أو `tests/` أو `packages/` أو `apps/web/` أو خطط Codex · `0` بناء واجهة · `0` اختبار حمل · `0` Commit / Push / Deploy · `0` ترحيل على قاعدة المتجر. |

---

## 2. مطابقة كل إصلاح في `repair-01` مع القاعدة والتنفيذ والاختبار

| البند | الملفات الإنتاجية المراجَعة | مطابقة القاعدة والتنفيذ والاختبار | حالات `400`/`409` والبيانات القديمة والصلاحيات | الحكم المستقل |
|---|---|---|---|---|
| **`P05-QA-01` & `01b`** | `src/Modules/Storefront/Offers.cs`, `src/Host/HardwareStore.Api/OfferEndpoints.cs`, `ApiErrorMessages.cs` | `OfferBelowCostApprovalRequest.ScopeHash` إلزامي بلا قيمة افتراضية (`400 BELOW_COST_PREVIEW_REQUIRED` عند غيابه أو فراغه). `ComputeSnapshotScopeHash` (`v2|...`) يربط تعريف العرض وكل وحدة متاحة `(Id, AcquisitionCost, PartnerId)` وأرقام الأثر والتعرض وتمويل الشريك، و`ComputePreviewScopeHash` يربطه بـ `rowVersion`. تجميد لقطة كل وحدة في `ApprovedUnitIdsJson`. قفل `offers FOR UPDATE` و`inventory_units ORDER BY id FOR SHARE` في `ApproveBelowCostAsync` و`SetPublishedAsync` مع رفض أي انحراف بـ `409 BELOW_COST_SCOPE_CHANGED`. | **400/409:** `400 BELOW_COST_PREVIEW_REQUIRED` (غياب/فراغ `scopeHash`)، `400 BELOW_COST_APPROVAL_REQUIRED` (نشر بلا اعتماد)، `409 BELOW_COST_SCOPE_CHANGED` (تغيّر وحدة/تكلفة/شريك/بصمة عند الاعتماد أو النشر). **البيانات القديمة:** أُثبت مستقلًا (`Reverify_01`) أن العروض المنشورة القديمة ذات تنسيق `Guid[]` مقروءة وتفرض سقف `ApprovedUnitCostSnapshot` وترفض ارتفاع التكلفة (`409`)؛ والمسودات المعتمدة ببصمة v1 القديمة تُرفض عند `/publish` بـ `409 BELOW_COST_SCOPE_CHANGED`. **الصلاحيات:** دور مخصص بـ `System.StoreSettings` فقط يُمنع (`403`) من المسودة والمعاينة والاعتماد، ويُمنع صاحب `Sales.ApproveBelowCostOffer` بدون `Inventory.ViewCosts` (`403`) من `/below-cost-preview`؛ و`Sales.ApproveBelowCostOffer` مقفلة في `PermissionCatalog.OwnerOnly`. | **`PASS` (مُغلق)** |
| **`P05-QA-02`** | `src/Modules/Retail/Features/Sales/OrderStatusService.cs`, `OrderDrafting.cs`, `OrderStockAllocator.cs`, `Offers.cs`, `RetailEndpoints.Sales.cs`, `SalesContracts.cs` | `VerifyOnlineConfirmationCostFloorAsync` تعمل داخل نفس معاملة `New → Confirmed` بعد `OrderStockAllocator.ClaimAsync` لطلبات `OrderChannel.Online`: تقرأ نطاقات العروض الحية بدون كاش عبر `OfferService.GetBelowCostScopesAsync` وتفحص كل مكوّن محجوز فعليًا (قطع فردية وتجميعات `Reserved`/`DisplayOnly`) مع `ApprovedUnitMaxCosts` وحالة `Published` ونافذة التسعير `appliedAt`. عند المخالفة تُرمى `409 ORDER_CONFIRMATION_COST_CONFLICT` مع `orderId` و`orderItemIds` دون تسريب تكلفة وتتراجع المعاملة بالكامل. | **التراجع والخصم وإعادة المحاولة:** أُثبت بقاء الطلب `New` بنفس `RowVersion` و`Subtotal` و`0` مكوّنات و`0` حجوزات و`0` استهلاك كوبون إضافي عند `409`، ونجاح إعادة المحاولة بعد إلغاء الطلب الفائز وتحرير الوحدة. **النافذة:** أُثبت (`Reverify_02`) أن الطلب المُنشأ داخل نافذة العرض يقبل التأكيد بعد انتهاء الوقت طبيعيًا ما دام العرض `Published` والوحدة معتمدة، ويُرفض `409` إذا أُلغي نشر العرض (`Unpublish`). **ملاحظة غير حاجزة (`P05-REV-OBS-01`):** الحارس مشروط بـ `order.Channel == OrderChannel.Online`؛ طلبات POS المُنشأة بـ `confirm: false` (`Channel = Store`) لا تمر به (مبرر هندسيًا لأن `StoreOrder` لا يحفظ ما إذا كان مُنشئها يحمل `Sales.OverrideMinimumPrice` — يُوثَّق للمراجعة في Phase 07 عند فحص POS الكامل). | **`PASS` (مُغلق لنطاق Online)** |
| **`P05-QA-03`** | `src/Modules/Retail/Features/StockItems/BuilderItemService.cs`, `StockItemContracts.cs`, `src/Host/HardwareStore.Api/Builder/BuilderService.cs` | `GetPricingMetaAsync` يُحمّل الوحدات المتاحة بترتيب FIFO `(ReceivedAtUtc, Id)` مع تكلفتها داخل `BuilderItemPricingMeta` الداخلي (دون تسريب في أي DTO عام). `BuilderService.WithActiveOffer` يفحص أول `quantity` وحدة FIFO مقابل `OfferPrice` و`ApprovedUnitIds` و`ApprovedUnitMaxCosts` في `/builder/check` و`/builder/options`، ويمرّر `ApprovedUnitMaxCosts` في `/builder/quote`. | تطابق 100% بين `/builder/check` و`/builder/quote` و`/store/cart/evaluate` و`/orders` عبر 3 سيناريوهات (`[800, 850] -> 1800`، `[800, 950] -> 2400`، واعتماد جزئي لوحدة واحدة `qty=1 -> 800`, `qty=2 -> 2400`). | **`PASS` (مُغلق)** |
| **`P05-QA-04` & `OBS-02`** | `src/Modules/Retail/Features/Sales/CartEvaluationService.cs` | يحسب `droppedByStock = stock.Request.RequestedQuantity - stock.Quantity` ويُلحقه مع `QuantityReduced` بالشريحة غير المغطاة `Alone` عند بقائها أو بالشريحة المغطاة `WithBoard` عند تعطيل `Alone`، فيبقى `Σ Quantity` الفعلي بلا مضاعفة ويبقى `Σ RequestedQuantity` (الباقي + المحذوف) مساويًا للأصلي بلا مضاعفة للخصم. ولـ `OBS-02` لا يُفعَّل `withBoardConditionLost` عند `stock.CameFromBundleLoss` وحذف `RemovedBundleOnly`. | فُحص جدول الحقيقة كاملًا (قص وحده، انقسام وحده، قص+انقسام مع `Alone=true` و`Alone=false` مع كوبون 10% بلا مضاعفة، وفقد `InBuild` وحده بـ `0` لوحات → `BundleConditionLost=true`, `WithBoardConditionLost=false`). | **`PASS` (مُغلق)** |

---

## 3. المراجعة المالية المستقلة (`P05-FIN-01..03`) وتدقيق تعديل الاختبارات

### 3.1 `P05-FIN-01` — خسارة العرض الترويجي بخسارة على وحدة مموَّلة بشريك (`PASS` مع توثيق القيد)
- **التنفيذ المراجَع:** `PartnerRules.ShareForSale`, `PartnerEarningsPosting.PostForOrderAsync`, `PosService.PreviewAsync`/`PartnerSharesAsync`.
- **أمثلة مستقلة متحقَّق منها:**
  1. **خسارة ترويجية صافية (من `Phase05RepairTests` و`Independent_Pkg2`):** تكلفة `1000`، عرض `900`، شريك `40%` مع `LossSharingEnabled = true` → المتوقع: المتجر يتحمّل `-100` كاملة، نصيب الشريك `0` و`0` تسويات. الفعلي: `GrossProfit = -100, Amount = 0, Status = Outstanding, Adjustments = []` (وPOS preview = `0`). **مطابق.**
  2. **خسارة مختلطة (ترويجية + عادية من مصروف مباشر — `Reverify_03` على PG17):** تكلفة `1000`، عرض ترويجي بخسارة `900` (`promotionalLoss = 100`)، مصروف مباشر على الطلب `150` → إجمالي الربح `900 - 150 - 1000 = -250`، شريك `40%` مع `LossSharingEnabled = true`.
     - **المتوقع:** المتجر يتحمّل 100% من الخسارة الترويجية (`-100`)؛ وتبقى الخسارة العادية `-150` خاضعة لمشاركة الشريك (`40% × -150 = -60`، لا `-100`).
     - **الفعلي المرصود:** `GrossProfit = -250.00`, `Amount = -60.00`, `Status = Reversed`, `PartnerAdjustment.Amount = -60.00`. **مطابق 100%!**
  3. **خسارة عادية بدون عرض (`Phase05RepairTests`):** بيع يدوي `900` بتكلفة `1000` (`OfferId == null`) → `Amount = -40.00` و`PartnerAdjustment = -40.00`. **مطابق.**
- **تدقيق تعديل توقّع `Independent_Pkg2` وبقاء اختبارات العيوب الخمسة:**
  - فُحصت `tests/HardwareStore.Api.Tests/Phase05IndependentCoreQaTests.cs` (الأسطر `723–731`) وجميع اختبارات العيوب الخمسة (`Defect_P05_QA_01`, `01b`, `02`, `03`, `04`):
    - **مبرر التعديل في `Independent_Pkg2` سليم 100%:** كان الاختبار قبل `repair-01` يرصد سلوك ما قبل قرار المالك (`Amount == -50` على عرض بخسارة لشريك لديه `LossSharingEnabled = true`)؛ وبعد اعتماد المالك لـ `P05-FIN-01` في 19 ديسمبر 2026 أُعيد ضبط هذا التوقّع وحده ليطابق القرار المعتمد (`GrossProfit = -100, Amount = 0, Adjustments = empty`).
    - **اختبارات العيوب الخمسة:** محفوظة كما هي **دون أي تعديل أو تخفيف**، وقد تحوّلت جميعًا من `FAIL` إلى `PASS`.
- **القيد المسجّل رسميًا (دون اختراع حقل أو نسبة أو تغيير قرار):**
  - لا يوجد حاليًا في قاعدة البيانات أو العقود أو سير العمل أي حقل أو كيان يمثّل **«اتفاقًا صريحًا مع الشريك على تحمّل خسارة عرض ترويجي»** (الموجود فقط هو `Partner.LossSharingEnabled` العام، ومُعامل `explicitPromotionalLossAgreement = false` الافتراضي في `PartnerRules.ShareForSale`). وعليه يتحمّل المتجر حاليًا 100% من الخسارة الترويجية لكل وحدة شريك دون استثناء، ولم تُعدَّل أي قيود تاريخية بأثر رجعي. تبقى إضافة نموذج اتفاق خسارة ترويجية خاص قرارًا مستقبليًا بيد المالك.

### 3.2 `P05-FIN-02` — المرتجع الجزئي المتكرر وحصة الكوبون وكسر الشروط (`PASS`)
- **التنفيذ المراجَع:** `src/Modules/Retail/Features/Sales/ReturnService.cs` (`CreateReturnAsync`, `CreateManualReturnAsync`, `InspectReturnAsync`).
- **أمثلة مستقلة متحقَّق منها:**
  1. **كسر `MinOrderTotal` و`WithBoard` و`InBuild` (`Phase05RepairTests`):** صافي اللوحة بعد كوبون 10% = `1620` (رفض `1621` بـ `400`، قبول `1620`، رفض الازدواج `409`، بقاء سطر الرام دون إعادة تسعير أو استرداد خصم). **مطابق.**
  2. **مرتجع جزئي متكرر بحصة كوبون غير قابلة للقسمة الصحيحة (`Reverify_04` على PG17):**
     - **المدخلات:** `3` وحدات بسعر `1000` لكل وحدة (`LineTotal = 3000`) + كوبون مبلغ ثابت `100` (`MinOrderTotal = 2500`) → `Subtotal = 2900`، وحصة كل وحدة عبر `AllocationMath.AllocateEqual`: `[966.67, 966.67, 966.66]`.
     - **المتوقع:** استرداد متسلسل للوحدات الثلاث بحدودها الدقيقة (`966.67` → كسر `MinOrderTotal`، ثم `966.67`، ثم `966.66`) مع رفض `+0.01` على كل وحدة بـ `400`، ومنع التكرار بـ `409`، ووصول `RefundedAmount = 2900.00` وتحول `PaymentStatus = Refunded` دون أي قرش زائد أو عالق أو إعادة تسعير.
     - **الفعلي المرصود:** نجح بالكامل بدقة القرش (`PaidAmount = 2900.00, RefundedAmount = 2900.00, PaymentStatus = Refunded`). **مطابق 100%!**

### 3.3 `P05-FIN-03` — عمولة البيع الثابتة `SaleFixedAmount` (`FAIL` — عيبان ماليان حاجزان)
- **ما نجح في `P05-FIN-03`:**
  - الاستحقاق عند `Completed + Paid` معًا حتى على عرض بخسارة (`900 < 1000`)، وصفر استحقاق عند الحجز أو التسليم أو التحصيل الجزئي أو الإعفاء `Waived` (`Phase05RepairTests`).
  - عدم المساس بعمولات `PurchaseNetPercent` و`SaleNetPercent` و`PurchaseProfitPercent`.
  - دعم اتفاق `PurchaseLineId` (`UnitId == null`) والعكس بعد الصرف الجزئي (`30` من `75` → `PaidTotal = 30`, `PendingAfterPayoutReviewTotal = 30`, `ReversedTotal = 45`, `OutstandingTotal = 0`, `PayableBalance = 0` — أُثبت مستقلًا في `Reverify_05`).
- **العيوب المالية المثبتة بالتنفيذ المباشر على PostgreSQL 17 معزول (تُوقف الاعتماد):**

#### العيب المالي 1 — **`P05-REVERIFY-01` [`HIGH / FINANCIAL BLOCKER`]**
- **الموضع:** `src/Modules/Retail/Features/Commissions/CommissionService.cs:737-818` (`AccrueSaleFixedForCompletedOrderInTxAsync`) بالتفاعل مع `ReturnService.cs:87, 275` و`OrderStatusService.cs:337`.
- **القاعدة المخالَفة:** `P05-FIN-03` و`docs/09-purchasing-commissions.md:57` («عند المرتجع سوِّ أثر العملية الأصلية على الوحدات المرتجعة فقط» — لا يجوز استحقاق عمولة بيع على وحدة مرتجَعة ومستردّة بالفعل).
- **المدخلات وخطوات التكرار (`Reverify_06a`):**
  1. إنشاء وحدتين (`U1`, `U2`) بتكلفة `800` وسعر `1000`، وربط اتفاق `SaleFixedAmount = 50` لكل منهما.
  2. بيع الوحدتين في طلب واحد مدفوع بالكامل (`2000` نقدًا، `PaymentStatus = Paid`) وتحويله إلى `Delivered` (قبل `CompleteOrderAsync`).
  3. فتح وفحص مرتجع عميل لـ `U1` أثناء حالة `Delivered` (`ReturnService.CreateReturnAsync` يسمح بحالة `Delivered` في السطر `87`، و`InspectReturnAsync` يسترد `1000` ويعيد `U1` إلى `Available`؛ يبقى `order.PaymentStatus == Paid` لأن `RefundedAmount 1000 < PaidAmount 2000`؛ وتنتهي `ReverseSaleFixedForCustomerReturnInTxAsync` بـ `0` صفوف لأن الطلب لم يكتمل بعد).
  4. استدعاء `POST /api/v1/admin/retail/orders/{id}/complete` لإكمال الطلب.
- **المتوقع:** استحقاق **`50.00` ج.م** فقط (للوحدة `U2` التي لم تُرجَع)، وصفر استحقاق للوحدة `U1` المرتجَعة والمستردّة.
- **الفعلي المرصود:** `Assert.Equal(50m, stmt.OutstandingTotal)` أخفق بـ **`Expected: 50`, `Actual: 100.00`**! استحقّت الوحدة المرتجَعة `U1` عمولة `50.00` ج.م بحالة `Accrued` وقابلة للصرف، ولن تُعكس أبدًا لأن مرتجعها قد أُغلق بحالة `Inspected` بالفعل!
- **السبب الجذري:** `AccrueSaleFixedForCompletedOrderInTxAsync` لا تستبعد الوحدات التي لها سجل `OrderReturn` بحالة `ReturnStatus.Inspected` (أو غير `Rejected`) على نفس الطلب `order.Id`.
- **الإصلاح المطلوب (لـ Neon Extra):** استبعاد أي `component.UnitId` لديه مرتجع `Inspected` على نفس `order.Id` (مع مراعاة وجود مرتجع `PendingInspection`: إما السماح بعكسه عند الفحص اللاحق أو استبعاده لو فُحص، مع إبقاء السلوك حتميًا ومُثبَتًا باختبار).

#### العيب المالي 2 — **`P05-REVERIFY-02` [`HIGH / FINANCIAL BLOCKER`]**
- **الموضع:** `src/Modules/Retail/Features/Commissions/CommissionService.cs:758-788` (`AccrueSaleFixedForCompletedOrderInTxAsync`) و`825-907` (`ReverseSaleFixedForCustomerReturnInTxAsync`).
- **القاعدة المخالَفة:** `docs/09-purchasing-commissions.md:63` («مرتجع جزء من الوحدات قبل وبعد الصرف، مرتجع عميل ثم إرجاع للمورد، وبيع جديد بعد المرتجع. طابق كل قيد بكشف المستفيد والخزنة والمخزون والأرباح. **لا تفترض تجديد الاتفاق تلقائيًا في البيع الجديد.**»).
- **المدخلات وخطوات التكرار (`Reverify_06b`):**
  1. وحدة واحدة `U1` عليها اتفاق مباشر واحد `A1` (`SaleFixedAmount = 50`).
  2. الطلب 1: بيع `U1` + تحصيل كامل + إكمال (`Completed + Paid`) → استحقاق `50.00` على `order1.Id`.
  3. مرتجع عميل لـ `U1` + فحص (`Condition = New`) → عكس الاستحقاق (`Reversed` أو `ReversedAfterPayoutReview`) وعودة `U1` إلى `Available`، مع بقاء `A1.Status == Active`.
  4. الطلب 2: عميل جديد يشتري نفس الوحدة `U1` + تحصيل كامل + إكمال (`Completed + Paid`).
- **المتوقع:** **`0.00` ج.م** مستحق على الطلب 2 (عدم تجديد الاتفاق تلقائيًا في البيع الجديد — يتطلب البيع الجديد اتفاقًا مباشرًا جديدًا إن أراد المتجر).
- **الفعلي المرصود:** `Assert.Equal(0m, stmt.OutstandingTotal)` أخفق بـ **`Expected: 0`, `Actual: 50.00`**! استحق نفس الاتفاق `A1` عمولة ثانية بقيمة `50.00` ج.م تلقائيًا على `order2.Id` (وفي حالة صرف الاستحقاق الأول قبل المرتجع يصبح إجمالي التزام الاتفاق الواحد `50` مصروفًا تحت المراجعة + `50` جديدة قابلة للصرف = `100`!).
- **السبب الجذري:** فحص منع التكرار في `CommissionService.cs:768-776` مقيّد بـ `e.SourceEventId == order.Id` بدل منع إعادة استحقاق نفس `(AgreementId, UnitId)` لعملية بيع ثانية (أو إنهاء صلاحية استحقاق الاتفاق للوحدة بعد أول استحقاق/مرتجع).
- **الإصلاح المطلوب (لـ Neon Extra):** منع إعادة استحقاق نفس `(AgreementId, UnitId)` تلقائيًا عند بيع جديد بعد المرتجع (فحص وجود أي قيد `EntryType == Accrual && SourceEventType == OrderCompleted` سابق لنفس `(AgreementId, UnitId)` بغض النظر عن `SourceEventId`، وإثبات حالة البيع الجديد بعد المرتجع قبل الصرف وبعد الصرف باختبارات PG17).

---

## 4. نتائج التشغيل المستقل المعزول (فصل العقد والعميل عن الاختبارات الفريدة)

> **تصريح شفافية النطاق:** النتائج أدناه هي **جولات محددة النطاق داخل النسخة المؤقتة المعزولة** (تغطي كامل خط الأساس الموثق `41` فئة + `2` فئتين مستقلتين + `1` فئة إصلاح + `1` فئة تحقق إضافية مؤقتة = `45` فئة / `584` حالة منفّذة)، **وليست** تشغيلًا كاملًا لجميع حالات المشروع المكتشَفة (`1,559` حالة / `157` فئة).

### 4.1 البناء النظيف واكتشاف الاختبارات (النسخة المؤقتة المعزولة)
- **`dotnet build HARDWARE_STORE.slnx --no-incremental`:** **PASS (`0 Warning(s), 0 Error(s)`, `31.04s`)**.
- **اكتشاف xUnit (قبل إضافة حالات التحقق المؤقتة):** **`DISCOVERED_TOTAL = 1,559` · `UNIQUE_IDS = 1,559` · `CLASSES = 157`** (مطابق 100% لجرد `repair-01.md`، `0` اختبارات محذوفة).

### 4.2 نتائج العقد والعميل (`OpenAPI` + `@mas/api-client` — مفصولة عن إجمالي الاختبارات الفريدة، وبلا إعادة توليد داخل مجلد العمل)
| الفحص | الأمر / الطريقة (قراءة فقط داخل مجلد العمل) | النتيجة |
|---|---|---|
| **عقد OpenAPI الخلفي** | `ApiContractTests` (`4` حالات، بدون `UPDATE_API_CONTRACT`) داخل النسخة المعزولة | **`4 / 4 PASS`** |
| **حقل `scopeHash` الإلزامي** | فحص `OfferBelowCostApprovalRequest.required` في `openapi.v1.json` | **`reason,rowVersion,scopeHash`** (مطابق) |
| **تطابق `schema.d.ts`** | توليد مؤقت بـ `openapi-typescript 7.13.0` إلى `%TEMP%\neon-p05-reverify\temp-schema.d.ts` ومقارنة `SHA-256` مع `packages/api-client/src/generated/schema.d.ts` | **`100% MATCH`** (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) |
| **فحص الأنواع للعميل** | `tsc --noEmit -p packages/api-client/tsconfig.json` | **`PASS (exit 0)`** |
| **اختبارات عميل API** | `node --test "packages/api-client/src/**/*.test.ts"` | **`5 / 5 PASS`** (`211.23ms`) |

### 4.3 نتائج الاختبارات الخلفية الفريدة (دون دمج `@mas/api-client`، مع فصل `ApiContractTests` الـ `4`)
| المجموعة | الفئات | الفريد المُنفَّذ | النتيجة | المدة |
|---|---|---:|---|---:|
| **خط الأساس — Batch A (وحدة وحراس، دون العقد)** | `17` فئة: `Phase05AddendumUnitTests (13)`, `ApiErrorCatalogTests (6)`, `PermissionLiteralsTests (1)`, `OfferPriceFloorTests (12)`, `PriceOptionRuleTests (4)`, `CategoryPriceRulesTests (5)`, `CouponRulesTests (17)`, `OrderRulesTests (80)`, `InvoiceRulesTests (25)`, `BusinessReportRulesTests (5)`, `BuilderRulesTests (22)`, `BuildRulesTests (17)`, `BuildViewRulesTests (14)`, `StockItemRulesTests (41)`, `StoreSettingsRulesTests (45)`, `PartnerRulesTests (23)`, `CommissionRulesTests (10)` | `340` | **`340 / 340 PASS`** | `5.63s` *(مع العقد)* |
| **خط الأساس — Batch B (Phase 05 PG17)** | `5` فئات: `Phase05AddendumPostgreSqlTests (6)`, `Phase05PricingAndOffersTests (4)`, `Phase05CouponsTests (5)`, `Phase05CartAndDec06Tests (3)`, `Phase05PcBuilderTests (4)` | `22` | **`22 / 22 PASS`** | `139.04s` |
| **خط الأساس — Batch C (انحدار Retail/Storefront/Builder PG17)** | `9` فئات: `BuilderMigrationTests (2)`, `BuilderTests (34)`, `CouponPostgreSqlTests (6)`, `InvoicePostgreSqlTests (21)`, `PriceOptionPostgreSqlTests (2)`, `ReviewsAndOffersPostgreSqlTests (2)`, `SalesPostgreSqlTests (39)`, `StockItemPostgreSqlTests (19)`, `StoreSettingsPostgreSqlTests (9)` | `134` | **`134 / 134 PASS`** | `516.01s` |
| **خط الأساس — Batch D (انحدار Auth/Audit/Dashboard/Partners/Commissions/Phase04 PG17)** | `9` فئات: `DashboardPostgreSqlTests (8)`, `IdentityAdministrationPostgreSqlTests (12)`, `PartnerPostgreSqlTests (11)`, `Phase04IndependentQaAndOwnerAddendumTests (6)`, `Phase04SerialsAndInvoiceSnapshotTests (5)`, `RetailAuthorizationMatrixTests (8)`, `SecurityAuditQueryPostgreSqlTests (2)`, `StepUpTests (2)`, `SupplierCreditPartnerAndCommissionTests (4)` | `58` | **`58 / 58 PASS`** | `216.26s` |
| **إجمالي خط الأساس (`40` فئة وظيفية + `1` عقد = `41` فئة)** | مطابق لخط أساس `independent-qa.md §3.2` بلا أي فرق (`0` فئات ناقصة) | **`554` وظيفي + `4` عقد = `558`** | **`558 / 558 UNIQUE PASS`** | — |
| **مجموعة التحقق المستقل (`2` فئتان PG17)** | `Phase05IndependentCoreQaTests (7)` + `Phase05IndependentFlowAndDownstreamQaTests (5)` | **`12`** | **`12 / 12 UNIQUE PASS`** *(كل العيوب الـ 5 `PASS`)* | `103.84s` |
| **مجموعة إصلاح `repair-01` (`1` فئة PG17)** | `Phase05RepairTests (7)` | **`7`** | **`7 / 7 UNIQUE PASS`** | `55.19s` |
| **إجمالي حزم المستودع المُعاد تشغيلها (`44` فئة)** | `43` فئة وظيفية/وحدة/PG17 (`573`) + `ApiContractTests` (`4`) | **`573` وظيفي + `4` عقد = `577`** | **`577 / 577 UNIQUE PASS`** | — |
| **حالات التحقق الإضافية المستقلة (داخل النسخة المعزولة فقط)** | `Phase05ReverificationTests` (`7` حالات PG17+HTTP أُضيفت مؤقتًا في النسخة المعزولة فقط) | **`7`** | **`5 PASS, 2 FAIL`** (`Reverify_01..05 PASS`; **`Reverify_06a` & `Reverify_06b FAIL`** — إثبات `P05-REVERIFY-01` و`02`) | `53.37s` |

### 4.4 ملخص إعادة إنتاج حالات التحقق الإضافية المستقلة (`Phase05ReverificationTests`)
لإعادة إنتاج الحالات الـ `7` في أي نسخة معزولة (أو عند قيام Neon Extra بتثبيتها في `Phase05RepairTests.cs` خلال `repair-02`):
1. **`Reverify_01` (`PASS`):** حقن عرض قديم بحالة `Draft` ببصمة v1 وتنسيق `Guid[]` → `POST /publish` يعيد `409 BELOW_COST_SCOPE_CHANGED`؛ ثم تحويله إلى `Published` (محاكاة عرض منشور قديم) → طلب أونلاين وتأكيد `200` على تكلفة `1000` ورفض `409 ORDER_CONFIRMATION_COST_CONFLICT` عند رفع التكلفة إلى `1100`؛ وفحص أدوار مخصصة (`System.StoreSettings` فقط → `403` على المسودة والمعاينة و`400 BELOW_COST_APPROVAL_REQUIRED` على النشر بلا تسريب تكلفة؛ `Sales.ApproveBelowCostOffer` بدون `Inventory.ViewCosts` → `403` على المعاينة؛ `scopeHash = "   "` → `400 BELOW_COST_PREVIEW_REQUIRED`).
2. **`Reverify_02` (`PASS`):** طلبان أونلاين أُنشئا داخل نافذة عرض بخسارة → بعد تجاوز `EndsAtUtc` طبيعيًا مع بقاء العرض `Published` ينجح تأكيد الطلب 1 (`200`)؛ وبعد `POST /unpublish` يُرفض تأكيد الطلب 2 بـ `409 ORDER_CONFIRMATION_COST_CONFLICT`.
3. **`Reverify_03` (`PASS`):** شريك `40%` (`LossSharingEnabled = true`) يموّل وحدة بتكلفة `1000`، عرض بخسارة `900` (`promotionalLoss = 100`)، مصروف مباشر `150` على الطلب → إجمالي الربح `-250` → نصيب الشريك `-60` فقط (40% من `-150` العادية) و`PartnerAdjustment = -60`.
4. **`Reverify_04` (`PASS`):** طلب `3` وحدات × `1000` مع كوبون ثابت `100` (`MinOrderTotal = 2500`) → صافي `2900` (`966.67`, `966.67`, `966.66`) → ثلاث مرتجعات جزئية متتابعة تقبل القيم الدقيقة فقط وترفض `+0.01` (`400`) والازدواج (`409`) وتُحوّل الطلب إلى `PaymentStatus = Refunded` بإجمالي `2900.00`.
5. **`Reverify_05` (`PASS`):** اتفاق `SaleFixedAmount = 75` مرتبط بـ `PurchaseLineId` (`UnitId == null`) → استحقاق `75` عند `Completed + Paid` → صرف جزئي `30` → مرتجع عميل مفحوص → `PaidTotal = 30`, `PendingAfterPayoutReviewTotal = 30`, `ReversedTotal = 45`, `OutstandingTotal = 0`, `PayableBalance = 0`.
6. **`Reverify_06a` (`FAIL` — إثبات `P05-REVERIFY-01`):** وحدتان `U1, U2` باتفاق `SaleFixedAmount = 50` لكل منهما → طلب مدفوع `2000` بحالة `Delivered` → مرتجع وفحص `U1` (`refund = 1000`) → استدعاء `POST /complete` → **المتوقع `OutstandingTotal = 50.00` (لـ `U2` فقط)، الفعلي `100.00` (استحقاق دائم لـ `U1` المرتجَعة)**.
7. **`Reverify_06b` (`FAIL` — إثبات `P05-REVERIFY-02`):** وحدة `U1` باتفاق `SaleFixedAmount = 50` → بيع 1 (`Completed + Paid`) → مرتجع عميل وفحص (`New` → `Available`) → بيع 2 لعميل جديد (`Completed + Paid`) → **المتوقع `OutstandingTotal = 0.00` (عدم تجديد الاتفاق تلقائيًا وفق `09-purchasing-commissions.md:63`)، الفعلي `50.00` (استحقاق ثانٍ تلقائي على نفس الاتفاق)**.

---

## 5. ما بقي دون اختبار صراحةً (Scope Exclusions)

1. **بقية الـ `1,559` حالة اختبار خارج الـ `44` فئة المُشغَّلة:** هذه الجولة شغّلت `577` حالة فريدة (`44` فئة) + `7` حالات تحقق إضافية مؤقتة؛ لم تُشغَّل بقية فئات المراحل الأخرى (`113` فئة) ولا يُعلَن تشغيل كل اختبارات المشروع.
2. **الواجهة الأمامية (`apps/web/`) وبناء Next.js وPlaywright:** لم تُختبر ولم تُعتمد هنا (تتبع مسار Codex المستقل؛ **لا اعتماد للواجهة**).
3. **جاهزية النشر واختبارات الحمل والترحيل على قاعدة المتجر `5543`:** محظورة صراحةً ولم تُنفَّذ (**لا اعتماد لجاهزية النشر**).
4. **البنود المؤجلة/المنفصلة:** `P08-TEST-01` (`WarrantyTests.cs:173`)، ملاحظة `P05-QA-OBS-01` (تداخل العروض المتعددة)، `P05-COORD-01` (`docs/p05-coord-01-receiving.md`)، قرارات Phase 03 الفرعية المفتوحة، ونموذج «الاتفاق الصريح مع الشريك على خسارة عرض ترويجي» (`P05-FIN-01`).
5. **الملاحظة غير الحاجزة `P05-REV-OBS-01`:** سلوك تأكيد مسودة POS غير مؤكدة (`confirm: false`, `Channel = Store`) عبر `/orders/{id}/status` يُؤجّل تقييمه لـ Phase 07 ضمن مراجعة POS الكاملة.

---

## 6. الحكم النهائي وتسليم الدليل إلى Neon Extra

- **الحكم المعتمد لـ Phase 05 (بعد `repair-01`):** **`FIXED` / `NOT VERIFIED` — إيقاف الاعتماد والتوقف التام قبل Phase 06 (`NO-GO`).**
- **التسليم المطلوب إلى Neon Extra (في جلسة إصلاح منفصلة ومحدّدة النطاق — `repair-02`):**
  1. إصلاح **`P05-REVERIFY-01`** في `src/Modules/Retail/Features/Commissions/CommissionService.cs` (`AccrueSaleFixedForCompletedOrderInTxAsync`): عدم استحقاق `SaleFixedAmount` لأي وحدة سبق فحص وإتمام مرتجعها (`ReturnStatus.Inspected`) على نفس الطلب `order.Id` قبل `CompleteOrderAsync`.
  2. إصلاح **`P05-REVERIFY-02`** في `src/Modules/Retail/Features/Commissions/CommissionService.cs` (`AccrueSaleFixedForCompletedOrderInTxAsync`): عدم تجديد نفس اتفاق `SaleFixedAmount` تلقائيًا عند إعادة بيع وحدة مرتجَعة في طلب جديد (`docs/09-purchasing-commissions.md:63` — التحقق من عدم وجود استحقاق `OrderCompleted` سابق لنفس `(AgreementId, UnitId)` قبل إنشاء استحقاق جديد).
  3. إضافة اختبارات تكامل PG17+HTTP في `tests/HardwareStore.Api.Tests/Phase05RepairTests.cs` تغطي الحالتين (`Reverify_06a` و`Reverify_06b`، شاملةً حالة البيع الجديد بعد الصرف وقبل الصرف وحالة المرتجع المرفوض `Rejected` الذي يجب أن يُبقي الوحدة مؤهلة).
  4. إعادة التحقق المستقل السريع في جلسة منفصلة بعد `repair-02` لإصدار `VERIFIED` لنطاق الباك إند، **ثم انتظار موافقة المالك قبل بدء Phase 06**.
