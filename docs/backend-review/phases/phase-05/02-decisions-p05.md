# القرارات التجارية في المرحلة الخامسة — Phase 05 Decisions (`P05-DEC`)

> **حالة القرارات:** اعتمد المالك رسميًا جميع البنود الخمسة (`P05-DEC-01 .. P05-DEC-05`) والسياسات المالية الثلاث (`P05-FIN-01 .. P05-FIN-03`) ونُفّذت وأُثبتت بالكامل على PostgreSQL 17 معزول بحالة **`FIXED`** *(بعد إتمام دفعة الإصلاح `repair-01` — بانتظار إعادة التحقق المستقل قبل أي `VERIFIED` وقبل بدء Phase 06)*. وتبقى قرارات Phase 03 الفرعية المعلّقة (`phases/phase-03/independent-qa/06-remaining-decisions.md`) كما هي دون تعديل.
> **تحديث 19 ديسمبر 2026 (`repair-01`)** · أُغلقت العيوب الأربعة (`P05-QA-01..04` + `OBS-02`) ونُفّذت وأُثبتت السياسات المالية `P05-FIN-01..03` في [`repair-01.md`](repair-01.md) (`577/577 PASS` شاملة `12/12` التحقق المستقل و`7/7` اختبارات الإصلاح). يظل `P05-COORD-01` منفصلًا، وتُبقى الحالة `FIXED` حتى إعادة التحقق المستقل.

---

## القسم الأول — القرارات التجارية الخمسة المعتمدة والمنفّذة (`FIXED`)

### `P05-DEC-01` — عروض الكاشير (POS Auto-Offers) — **`APPROVED & FIXED`**
- **قرار المالك:** تطبيق العرض الرسمي المؤهل تلقائيًا في POS عند غياب `salePrice` اليدوي؛ إظهاره في `PosPreview` وتثبيته في الفاتورة؛ استثناء خصم العرض الرسمي من سقف خصم الموظف (`PosMaxDiscountPercent`)؛ إبقاء الأسعار اليدوية والخصومات الإضافية تحت الصلاحيات المعتمدة؛ تطابق المعاينة مع البيع النهائي؛ ومراجعة تغيّر/انتهاء العرض أثناء البيع.
- **التنفيذ المثبت:**
  - رُبط `PosPolicy` و`PosService` و`OrderDrafting` بـ `OfferService.GetActiveOfferMapAsync(..., includeUnlistedInStorefront: true)`؛ يُطبَّق العرض تلقائيًا عند `line.SalePrice == null` وتُجمَّد حقول `DEC-02` على `OrderItem` و`InvoiceLineView`.
  - خُصص حقل `OfferUnitPrice`, `OfferDiscountAmount`, `OfferId`, `OfferTitleAr`, `OfferTitleEn`, `OfferEndsAtUtc` في `PosPreviewLine` وحقول `OriginalSubtotal`, `OfferDiscountTotal` في `PosPreview`.
  - تُستثنى قيمة الخصم الرسمي للعرض من حساب سقف `PosMaxDiscountPercent` عبر `OrderRules.EnsureDiscountAllowed(subtotalBeforeExtra, extraDiscount, ...)`.
  - حارس تغيّر/انتهاء العرض أثناء البيع: `ExpectedSubtotal` و`ExpectedCouponDiscount` في `PosSaleRequest` يعيدان `409 Conflict` (`code: "PRICE_CHANGED"`) مع التراجع الكامل داخل المعاملة دون استهلاك الكوبون أو حجز المخزون.
- **الاختبار:** `Phase05AddendumPostgreSqlTests.P05_DEC_01_POS_auto_applies_offers_exempt_from_staff_cap_freezes_invoice_and_guards_expiry` — **PASS**.

### `P05-DEC-02` — نطاق العروض (المنتجات والتجميعات الزمنية + تأجيل الباقي) — **`APPROVED & FIXED`**
- **قرار المالك:** اعتماد عروض المنتجات (`Product`/`StockItem`) والتجميعات (`Assembly`) المحددة زمنيًا فقط حاليًا؛ تأجيل عروض القسم (`Category`) والمتجر بالكامل (`StoreWide`) وحد الكمية (`MaxQuantity`) وتحديد القناة (`Channel`) مع توثيقها وتجنّب تصميم يمنع إضافتها مستقبلًا.
- **التنفيذ والتوثيق:**
  - بقي قيد قاعدة البيانات `ck_offer_items_kind` محصورًا في `Product`, `StockItem`, `Assembly` بنافذة زمنية `[StartsAtUtc, EndsAtUtc)`، مع تصميم قابل للتوسع (`OfferItemKind`, `AppliedOfferSnapshot`, `OfferPriceFloor`, `OfferScope`).
  - **التوسعات المؤجلة صراحةً (لم تُنفَّذ):** `Category` offers، `StoreWide` offers، عدّاد `MaxQuantity` الذري، واستهداف القناة المنفصل (`OnlineOnly`/`StoreOnly`).

### `P05-DEC-03` — أفضل سعر، منع تداخل الكوبون افتراضيًا، حماية التكلفة لكل قطعة، وعروض المالك بخسارة — **`APPROVED & FIXED`**
- **قرار المالك:** اختيار أفضل سعر مؤهل للعميل؛ عدم رفع سعر `InBuild`/`WithBoard` لو كان أرخص من العرض؛ منع تداخل الكوبون مع العرض افتراضيًا مع السماح للمالك بتفعيل التداخل لكل كوبون؛ حماية تكلفة كل قطعة بعد توزيع جميع الخصومات؛ السماح للمالك فقط باعتماد عرض ترويجي بخسارة عن قصد وفق صلاحية خاصة + Step-Up + تدقيق ونطاق مقيد لا ينتقل لخصومات أو عمليات أخرى؛ وعدم كشف التكلفة أو هامش الربح لغير المصرح لهم.
- **التنفيذ المثبت:**
  - **أفضل سعر مؤهل:** `OfferService.PreferLowerPrice` يختار أقل سعر مؤهل عبر العروض النشطة المتعددة وبين `StockItem` و`Product`، و`OfferPriceFloor.EffectiveOfferPrice` لا يرفع أبدًا سعر `InBuild`/`WithBoard` الأرخص.
  - **منع تداخل الكوبون افتراضيًا (`M83`):** أُضيف `coupons.allow_with_offers` (`DEFAULT FALSE`, متوافق مع الكوبونات القديمة). عند `false`: تُستثنى سطور العرض من الوعاء المؤهل للكوبون، وفي سلة كلها عروض يُعاد `CouponProblem.NotCombinableWithOffers`. وعند `true`: يتداخل الكوبون مع احترام حد التكلفة لكل قطعة.
  - **حماية تكلفة كل قطعة (`AllocationMath.AllocateEqual` + `OrderDrafting.ApplyCouponWithCostFloor` + `EnsureClaimedComponentsAboveFloor`):** توزيع الخصم على السطور والوحدات يضمن `netUnitPrice >= acquisitionCost` لكل وحدة على حدة، مع إعادة توزيع الخصم على السطور ذات الهامش المتاح أو رفض الكوبون بـ `CouponProblem.DiscountNotAllowed` (بلا كشف أي رقم تكلفة)، ومعالجة تقريب القروش بلا خسارة وهمية (`-0.01`).
  - **عروض المالك بخسارة عن قصد (`M71` + `M77`):**
    - صلاحية `Sales.ApproveBelowCostOffer` (`OwnerOnly` في `PermissionCatalog` ومُمنوحة لـ `Owner` فقط في `M71`).
    - معاينة الأثر `GET /api/v1/admin/content/offers/{id}/below-cost-preview` (تُظهر التكلفة والخسارة لكل وحدة والحد الأقصى للتعرض وتحذير الوحدات الممولة بشركاء وبصمة النطاق `scopeHash`).
    - موافقة المالك `POST /api/v1/admin/content/offers/{id}/approve-below-cost` محمية بـ `.RequireStepUp()` + قفل `FOR UPDATE` + حدث أمان `Offer.BelowCostApproved` في `security_audit_events` + سجل تدقيق الأعمال.
    - **عزل النطاق الصارم:** يشترط نافذة زمنية مغلقة (`EndsAtUtc`), يُقيَّد بـ `approved_unit_ids` والسعر المعتمد `approved_min_offer_price` والنافذة وبصمة النطاق `scope_hash`; لا ينتقل للكوبونات ولا لخصومات الموظف الإضافية ولا لوحدات Restock الجديدة، ويتوقف العرض تلقائيًا فور نفاد الوحدات المعتمدة (إصلاح `P05-ADD-BUG-03`)، وتُبطَل الموافقة عند أي تعديل على العرض.
  - **منع كشف التكلفة/الهامش:** `CouponProblem.DiscountNotAllowed` للعملاء، وإخفاء `BelowCost`/`Cost` وتحذيرات التكلفة في `PosPreview` عند `!includeCosts` (إصلاح `P05-ADD-BUG-02`)، ورسالة `403` عامة بلا ذكر كلمة تكلفة في `PosSell`.
- **الاختبارات:** `Phase05AddendumUnitTests` + `Phase05AddendumPostgreSqlTests` (`P05_DEC_03` × 2 بما فيها المرتجع الجزئي على طلب عرض+كوبون) — **PASS**.

### `P05-DEC-04` — الضيف (بريد اختياري) وهوية الكوبون وإبطال المعاينة عند تغيّر الهاتف — **`APPROVED & FIXED`**
- **قرار المالك:** الشراء كضيف متاح دون إنشاء حساب؛ البريد الإلكتروني اختياري؛ لا فرض لتسجيل الدخول للكوبون ولا إنشاء حساب تلقائي؛ `OncePerCustomer` يتحقق من الهاتف الموحّد للضيف والكاشير ويضيف فحص حساب العميل إذا كان مسجلًا (يكفي تطابق أحدهما للمنع)؛ لا يُستخدم حساب الموظف باعتباره حساب العميل أبدًا؛ تصحيح الهاتف قبل التأكيد يُبطل معاينة الكوبون السابقة ويُعيد التقييم مع إظهار السبب وطلب إعادة التأكيد عند تغيّر المبلغ دون تعديل الحساب أو الطلبات المكتملة.
- **التنفيذ المثبت:**
  - توسيع `OrderRules.TryPhone` لتوحيد كل صيغ الهاتف المصري (`01...`, `+20 1...`, `+20 01...`, `0020 1...`, `0020 01...` → `01...`).
  - تحديث `CouponRedemption.CheckAsync` و`RedeemAsync` و`CouponService.CheckAsync`: منع استخدام `OncePerCustomer` عند تطابق الهاتف الموحّد **أو** `UserAccountId` للعميل المسجّل أونلاين، وتجاهل `UserAccountId` تمامًا في `OrderChannel.Store` (`POS` و`/store/coupons/check?channel=Store`).
  - إبطال المعاينة عند تغيّر الهاتف في `CartEvaluate` و`PosPreview` (`previousPhone`, `expectedCouponDiscount`, `expectedSubtotal` → `evaluatedPhone`, `couponChanged`, `couponChangeReason`, `requiresCustomerConfirmation`/`requiresConfirmation`) حتى لو لم يتغير إجمالي السطور.
- **الاختبار:** `Phase05AddendumPostgreSqlTests.P05_DEC_04_guest_without_email_signed_in_account_phone_POS_isolation_phone_change_concurrency_and_retry` (ضيف بلا بريد، `0` حسابات منشأة، 4 صيغ هاتف، مسجّل بهاتف آخر، حساب آخر بنفس الهاتف، كاشير لعميلين، تغيّر الهاتف، تزامن 6 خيوط PG17، فشل `409` وإعادة المحاولة، وإلغاء يعيد الاستخدام) — **PASS**.

### `P05-DEC-05` — سعر القطعة مع اللوحة الأم (`WithBoard` 1:1) + مرونة تسميات وخيارات التسعير — **`APPROVED & FIXED`**
- **قرار المالك:** اشتراط وجود لوحة أم مؤهلة فعلية في نفس الطلب بنسبة **1:1** بين الوحدات المستفيدة واللوحات المؤهلة؛ عدم منح السعر المشروط لكميات غير مغطاة أو سطور مكررة؛ عند حذف/نفاد اللوحة تُعاد تسعير الكمية المتأثرة إلى `Alone` أو تُمنع إن لم يُسمَح بالبيع المنفرد مع موافقة العميل وإعادة التقييم الخادمي؛ ودعم تسميات عربية/إنجليزية هرمية (منتج → قسم → قسم أب → متجر → افتراضي) مع الرجوع الصريح للموروث، وفصل خيارات التسعير للمنتج عن القسم، وتطبيقها على كل وحدات نفس الصنف، دون تغيير القاعدة التجارية بتغيير التسمية.
- **التنفيذ المثبت:**
  - **`WithBoard` 1:1 (`OrderRules.EnsureWithBoardPrice` + `CartEvaluationService` + `OrderService` + `QuoteService`):** عدّ اللوحات الأم المؤهلة الفعلية (قسم `BOARD` وفروعه النشطة غير المسعّرة `WithBoard`)؛ تقسيم الكمية المغطاة وغير المغطاة في السلة مع `withBoardConditionLost`, `qualifyingBoardCount`, و`RemovedWithBoardOnly`؛ ورفض Checkout وQuote بـ `400` (`code: "WITH_BOARD_CONDITION_LOST"`, `requiredBoards`, `availableBoards`).
  - **الهرمية والتسميات (`PriceTierLabels.cs` + `M83` `stock_items.price_labels` + `StorePriceLabelSource`):** حل الأولوية `Item → Category Leaf → Category Parent → Store Settings → Default` عبر `StockItemAdminView`, `StoreItemCard`, `StoreItemDetail`, `CartEvaluatedLineView`, و`BuilderItemView`، مع دعم `priceOptions: null` و`priceLabels: null` للرجوع الصريح للموروث، وتجاوز `StockItem.PriceOptions` لخيارات القسم فور فصله.
- **الاختبار:** `Phase05AddendumPostgreSqlTests.P05_DEC_05_WithBoard_1_to_1_splits_uncovered_qty_blocks_checkout_and_hierarchical_labels_never_alter_rules` — **PASS**.

---

## القسم الثاني — السياسات المالية الثلاث المعتمدة والمنفّذة (`P05-FIN-01..03` — `APPROVED & FIXED` بانتظار إعادة التحقق المستقل)

| المعرّف | المسألة المالية | قرار المالك المعتمد في 19 ديسمبر 2026 | التنفيذ والإثبات في دفعة `repair-01` |
|---|---|---|---|
| **`P05-FIN-01`** | **عرض المالك بخسارة على وحدة مموَّلة بشريك لديه `LossSharingEnabled = true`** | يتحمّل المتجر كامل الخسارة الترويجية لوحدة موّلها شريك عند اعتماد المالك عرضًا دون التكلفة، إلا باتفاق صريح مع الشريك على هذه الخسارة. إعداد `LossSharingEnabled` وحده لا يكفي. تظل الخسائر العادية وفق قواعدها. | **`APPROVED & FIXED`** (`PartnerRules.ShareForSale`, `PartnerEarningsPosting`, `PosService.PartnerSharesAsync` + `Phase05RepairTests.P05_FIN_01_*` PASS + تحديث توقّع ما قبل القرار في `Independent_Pkg2`). **ملاحظة مرفوعة للمالك:** لا يوجد حاليًا نموذج بيانات أو سير عمل لتمثيل «اتفاق صريح مع الشريك على خسارة عرض ترويجي»، فلم يُخترع حقل/نسبة ولم تُعدَّل قيود قديمة بأثر رجعي؛ حاليًا يتحمّل المتجر 100% من الخسارة الترويجية وتظل الخسارة العادية خاضعة لـ `LossSharingEnabled`. |
| **`P05-FIN-02`** | **مرتجع جزئي يُفقد الطلب شرط `MinOrderTotal` للكوبون أو شرط `WithBoard`/`InBuild`** | عند مرتجع جزئي يُفقد شرط `MinOrderTotal` أو `WithBoard` أو `InBuild`، يُرد صافي المدفوع عن الوحدة بعد نصيبها من الخصومات، دون إعادة تسعير الباقي أو استرداد الخصم منه أو رد المبلغ مرتين. | **`APPROVED & FIXED`** (مُثبت أن `ReturnService.cs` يطابق السياسة 100% بلا تعديل غير مبرر + `Phase05RepairTests.P05_FIN_02_*` PASS للشروط الثلاثة `MinOrderTotal` و`WithBoard` و`InBuild` ورفض الاسترداد فوق الصافي `400` والازدواج `409`). |
| **`P05-FIN-03`** | **عمولة المبيعات الثابتة (`SaleFixedAmount` / `FUT-07`) عند عرض المالك بخسارة** | تستحق عمولة البيع الثابتة `SaleFixedAmount` حسب الاتفاق حتى في العرض الخاسر بعد اكتمال البيع والتحصيل بالكامل معًا، وتُسوّى عند المرتجع. لا تغيير لعمولات النسبة أو الشراء. | **`APPROVED & FIXED`** (`CommissionService.AccrueSaleFixedForCompletedOrderInTxAsync` داخل `OrderStatusService.CompleteOrderAsync` و`ReverseSaleFixedForCustomerReturnInTxAsync` داخل `ReturnService.InspectReturnAsync` بلا ترحيل جديد؛ + `Phase05RepairTests.P05_FIN_03_*` PASS للحجز/التحصيل الجزئي/الإعفاء/الاكتمال بالتحصيل الكامل حتى على عرض بخسارة/العكس قبل وبعد الصرف/عدم المساس بباقي الأسس). |

## القسم الثالث — ملاحظة تنسيق خارج نطاق Phase 05 (`P05-COORD-01`)

- **إضافة كميات لنفس الصنف (`StockItem` / `MA-xxxx`) ومنع تكرار الموديلات:**
  - نقطة `POST /api/v1/admin/retail/stock-items/{id}/restock` (`StockItemAdminService.RestockAsync`) تدعم حاليًا إضافة `1..1000` وحدة `New` على نفس الصنف (`MA-xxxx`) مع الاحتفاظ بنفس التسميات وإعدادات التسعير وتكلفة وسيريال مستقلين لكل وحدة (`pg_advisory_xact_lock`)، وترفض `Used` بـ `409`.
  - **الفجوة خارج Phase 05 (في Purchasing / Stock Import — للتنسيق مع Codex وPhase 03/04 لاحقًا):** عند استلام دفعة جديدة من نفس الموديل عبر فاتورة شراء منفصلة، أو الدفعة الثانية من `PartiallyReceived` (`DEC-12`)، أو `StockImportService`، تُنشئ `InventoryUnitService.ReceiveAsync` صنف `StockItem` جديدًا (`MA-xxxx` آخر و`slug` بلاحقة `-2`) لعدم وجود `TargetStockItemId` على `PurchaseLine`. لم تُعدَّل هذه الوحدة احترامًا لحدود Phase 05 ووُثّقت في `frontend-handoff.md` للتنسيق.
