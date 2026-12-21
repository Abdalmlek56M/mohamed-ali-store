# تقارير الباقات التنفيذية — Phase 05 Package Reports

- **المرحلة:** Phase 05 — التسعير والعروض (`DEC-02`)، الكوبونات، عقد السلة (`DEC-06`)، وPC Builder
- **المنفّذ:** Neon Extra · **التاريخ:** 2026-12-19

---

## الباقة 1 — التسعير والعروض (`DEC-02` + تعارض `Decision 49`)

### 1.1 ملخص المراجعة والإصلاحات المثبتة
1. **تنفيذ `DEC-02` (تثبيت لقطة العرض في سطر الطلب بلا اختراع تاريخ):**
   - أُضيفت `7` أعمدة قابلة للقيمة الفارغة في `order_items` عبر الترحيلة **`M82_OrderItemOfferSnapshots`** (`Retail`):
     `original_unit_price`, `offer_unit_price`, `offer_discount_amount`, `offer_id`, `offer_title_ar_snapshot`, `offer_title_en_snapshot`, `offer_applied_at_utc` + فهرس جزئي `ix_order_items_offer_id` وقيدَي سلامة `ck_order_items_original_price` و`ck_order_items_offer_snapshot`.
   - **لا ترحيل عكسي / لا اختراع تاريخ:** جميع الطلبات السابقة لـ `M82` تحتفظ بـ `NULL` في هذه الأعمدة؛ أُثبت بالاختبار الفعلي للترقية `M81 → M82` على PostgreSQL 17 أن `HasPendingModelChanges() == false` لكل من `RetailDbContext` و`StorefrontDbContext` وأن `OrderItemView` و`InvoiceLineView` للطلبات القديمة تُرجع `null` بلا أي افتراض.
   - **ثبات اللقطة بعد تعديل/انتهاء/إلغاء العرض:** كل سطر طلب جديد يجمّد `OriginalUnitPrice` (= السعر الظاهر للخيار وقت الشراء)، وحين يطبّق عرض نشط (بعد `OfferPriceFloor`) يجمّد `OfferUnitPrice` و`OfferDiscountAmount` و`OfferId` و`OfferTitleArSnapshot` و`OfferTitleEnSnapshot` و`OfferAppliedAtUtc`. تظل الفاتورة (`InvoiceService`) وعرض العميل (`CustomerOrderItemView`) وعرض الإدارة (`OrderItemView`) والمرتجعات (`MaxRefund = Revenue - Discount`) والتحليلات ثابتة تمامًا حتى بعد تعديل عنوان/سعر العرض أو انتهائه أو إلغائه.
2. **معالجة تعارض `Decision 49` في `docs/02-architecture.md:163` (توثيق دون تعديل خارج النطاق):**
   - **النص المتعارض حاليًا في `docs/02-architecture.md` (سطر 163):**
     > *"offers (`Offers.cs`) are display-only today and are not linked to orders, so no offer history exists to show."*
   - **الواقع المثبت + التعديل المقترح تطبيقه على `docs/02-architecture.md` عند المزامنة مع Codex/المالك:**
     > *"Active offers (`Offers.cs`) are applied during online checkout, price quotes, cart evaluation, and PC Builder evaluation (respecting `OfferPriceFloor`), and per `DEC-02` (`M82_OrderItemOfferSnapshots`) every new `order_items` row freezes `original_unit_price`, `offer_unit_price`, `offer_discount_amount`, `offer_id`, `offer_title_ar_snapshot`, `offer_title_en_snapshot`, and `offer_applied_at_utc` at purchase time (legacy pre-M82 orders keep `NULL` without fabricated history)."*
3. **العيوب المثبتة التي أُصلحت في الباقة 1 (مع اختبار انحدار لكل عيب):**
   - **`P05-BUG-01` (عالية — تحليلات الداشبورد):** في `DashboardBreakdowns.BuildSalesAsync` كان يُجمَع `item.LineTotal` قبل الخصم بدل `item.LineTotal - item.DiscountAmount` مما يُضخّم مبيعات التجميعات والقطع في الداشبورد مقارنةً بـ `BusinessReportService`؛ أُصلح وأُثبت بالاختبار.
   - **`P05-BUG-02` (متوسطة — حد نافذة العرض):** `Offers.cs` استخدم `EndsAtUtc >= now` بدل `EndsAtUtc > now` (نصف مفتوح `[StartsAtUtc, EndsAtUtc)`) بالتعارض مع `ScheduledChangesJob` و`CouponRules` و`UnpublishAtUtc`؛ أُصلح وأُثبت عند اللحظة الدقيقة `now == EndsAtUtc`.
   - **`P05-BUG-03` (عالية — تسريب أهداف مخفية/مجدولة وتجاوز شروط النشر وتزامن التعديل):** أُضيف كاسر تعادل `.ThenBy(offer => offer.Id)`، وتصفية الأهداف غير الظاهرة (`is_hidden`, `photo_count < 3`, خارج `publish_at_utc`/`unpublish_at_utc`, أو تجميعة غير `Published`) في `GetPublicAsync` و`GetActiveOfferMapAsync`، وإعادة فرض شروط النشر داخل `UpdateAsync` للعرض المنشور، ومعالجة `DbUpdateConcurrencyException -> 409` ورفض محارف التحكم.
   - **`P05-BUG-04` (عالية — اتساق السعر عبر المسارات):** رُبط `QuoteService` و`RetailEndpoints.Invoicing.QuoteAsync` بالعروض النشطة الحية وخيارات السعر (`PriceOptions`)، وعُدّل `RetailEndpoints.StockItems` ليقارن سعر العرض بالسعر المرجعي الفعلي لخيارات الصنف (`ShownReferencePrice`) بدل `Alone` دائمًا حتى لو كان `Alone` معطلًا.
   - **`P05-BUG-05` (حرجة — اكتُشف فعليًا أثناء تشغيل PG17):** كان إنشاء أو تحميل أي عرض يحتوي على تجميعة جاهزة (`OfferItemKind.Assembly`) ينهار بـ **`500 Internal Server Error`** (`PostgresException 42703: column a.assembly_id does not exist`) لأن جدول `assembly_units` أعمدته في PostgreSQL هي `"AssemblyId"` و`"UnitId"` بينما `OfferAssemblyUnitReference` في `StorefrontDbContext` طلب `assembly_id`/`unit_id`. أُصلح في `OfferService.LoadOfferCostContextAsync` بقراءة صريحة للأعمدة الفعلية `"AssemblyId"` و`"UnitId"` دون إحداث أي انحراف في `StorefrontDbContextModelSnapshot`.
   - **`P05-BUG-06` (متوسطة — اكتُشف فعليًا أثناء تشغيل PG17):** كان `GET /api/v1/content/offers` مرتبطًا بـ `OutputCache("public-content")` فقط، بينما إخفاء صنف مخزون عبر `POST /api/v1/admin/retail/stock-items/visibility` يُبطل `Area.Catalog` فقط؛ نُقل إلى `CacheOutput("public-catalog")` (والعروض أصلًا تبطل `Area.Catalog | Area.Content`) فأصبح إخفاء/إظهار أي صنف يحدّث `/api/v1/content/offers` فورًا.
   - **`P05-BUG-12` (عالية):** كان `BuilderCatalogLoader.BuildPriceRuleForAsync` لا يحمّل `BuildPriceRule` إذا أغفل العميل `PriceOption` على صنف `InBuild`-only فيرفض Checkout الطلب حتى بوجود `CPU + BOARD`؛ أُصلح وأُثبت بالاختبار.

### 1.2 نتائج تحقق الباقة 1 (PG17 معزول — قبل الباقة 2)
- `dotnet build HARDWARE_STORE.slnx --no-restore`: **PASS (`0` Warning, `0` Error)**.
- `OfferPriceFloorTests (12/12)`, `PriceOptionRuleTests (4/4)`, `BusinessReportRulesTests (5/5)`, `ApiErrorCatalogTests (6/6)`: **`27/27 PASS`**.
- `ReviewsAndOffersPostgreSqlTests (2/2)`, `PriceOptionPostgreSqlTests (2/2)`: **`4/4 PASS`**.
- `Phase05PricingAndOffersTests (4/4)`, `DashboardPostgreSqlTests`, `InvoicePostgreSqlTests`, `SalesPostgreSqlTests`: **`72/72 PASS`** (`0 Failed`, `0 Skipped`).

---

## الباقة 2 — الكوبونات

### 2.1 ملخص المراجعة والإصلاحات المثبتة
1. **النطاق والتوقيت والحدود والتقريب والتداخل:**
   - التحقق من النطاق (`A-Z0-9-`, `3–30` حرفًا، غير حساس لحالة الأحرف)، نسبة (`1–90%` مع سقف `MaxDiscount`) أو مبلغ ثابت، `MinOrderTotal` يُحسَب **بعد العروض النشطة وقبل الشحن**، التقريب بـ `MidpointRounding.AwayFromZero`، والنافذة الزمنية نصف المفتوحة `[StartsAtUtc, EndsAtUtc)` (تحقق عند `Starts - 1s`, `== Starts`, `Ends - 1s`, `== Ends`).
   - التداخل مع العروض والباقة: يطبّق الكوبون على صافي البنود بعد خصم العروض النشطة دون ازدواجية خصم أو استهلاك، ومعاينة `POST /api/v1/store/coupons/check` و`PosService.PreviewAsync` لا تغيّر أي رصيد أو عداد.
2. **العيوب المثبتة التي أُصلحت في الباقة 2 (مع اختبار انحدار لكل عيب):**
   - **`P05-BUG-07` (عالية — سطور سالبة عند توزيع خصم الطلب/الكوبون):** أُعيد بناء `OrderDrafting.ApplyOrderDiscount` لتوزيع الخصم على السطور ذات المتبقي الموجب (`left > 0`) فقط مع موازنة أي فائض/عجز ناتج عن التقريب؛ أُثبت على سطر أخير بصافي `0` وسطر `0.02` بلا أي صافي سالب ومع تساوي مجموع الخصم بالقرش.
   - **`P05-BUG-08` (عالية — تزامن وتنافس `CouponService` مع `RedeemAsync`):** أُضيفت معاملة + قفل صف `SELECT 1 FROM coupons WHERE id = {id} FOR UPDATE` في `UpdateAsync` و`DeleteAsync` ومعالجة `DbUpdateConcurrencyException -> 409` و`23505 -> 400 (code)` و`23503 -> 409` في `Create`/`Update`/`Delete`.
   - **`P05-BUG-09` (متوسطة — صلاحيات كشف المبالغ):** تمرير `Finance.ViewReports` (`includeMoney`) + `Cache-Control: no-store` في `CreateCouponAsync` و`UpdateCouponAsync` بمطابقة `ListCouponsAsync`.
   - **`P05-BUG-10` (متوسطة — حماية `OverflowException`):** إضافة سقف `CouponRules.MaxMoney = 999_999_999m` وفحص المنازل العشرية في `CouponService.CheckAsync` و`CouponRules.Normalize` وحماية `CouponRules.Discount` ضد تجاوز السعة.
3. **اختبارات التزامن والتراجع والإلغاء على PostgreSQL 17 معزول:**
   - سباق `6` طلبات متوازية (`Task.WhenAll`) على `MaxUses = 1` → ينجح **طلب واحد بالضبط** ويرفض `5` بـ `400 UsedUp`.
   - سباق `5` طلبات مكررة متوازية لنفس العميل (`OncePerCustomer = true`) بصيغ هاتف متعددة (`010...`, `+20...`, `0020...`, شرطات/مسافات) → ينجح **طلب واحد بالضبط** ويرفض `4` بـ `400 AlreadyUsed`.
   - سباق `CreateAsync` المكرر وسباق `DeleteAsync` مقابل `RedeemAsync` → `0` أخطاء `500`.
   - فشل POS عند `ClaimAsync` (`409` نقص مخزون) وعند القائمة السوداء (`409` بلا دفع كامل) → تراجع كامل وبقاء عداد الاستخدام `0`.
   - إلغاء العميل (`POST /orders/mine/{id}/cancel`) وإلغاء الإدارة وانتهاء الحجز التلقائي (`ProcessExpiredReservationsAsync`) → استعادة فورية للاستخدام.

### 2.2 نتائج تحقق الباقة 2 (PG17 معزول)
- `CouponRulesTests (17/17)`, `ApiErrorCatalogTests (6/6)`, `CouponPostgreSqlTests (6/6)`, `Phase05CouponsTests (5/5)`: **`34/34 PASS`** (`0 Failed`, `0 Skipped`).

---

## الباقة 3 — السلة وعقد الواجهة (`DEC-06`)

### 3.1 ملخص المراجعة والتصميم المنفّذ (دون إنشاء سلة خادمية دائمة)
1. **قراءة عقد الواجهة فقط (`apps/web/src/features/cart/*` — `0` تعديلات في `apps/web/`):**
   - تبقى السلة عميلية في المتصفح (`localStorage: mas.cart.v1`) التزامًا بـ `Decision 39` وتعليمات المالك بعدم إنشاء سلة خادمية دائمة بلا قرار.
   - كان التحديث العميلي (`refresh-lines.ts` + `cart-rules.ts`) يستدعي `/store/items/{key}` و`/store/assemblies/{code}` منفردةً دون علم بقواعد `BuildPriceRule` (`CPU + BOARD`)، فكان عند نفاد اللوحة الأم يُبقي المعالج على `InBuild` حتى يفشل `POST /orders` بـ `400` غير مفسَّر.
2. **تنفيذ `DEC-06` (`POST /api/v1/store/cart/evaluate` + حارس Checkout):**
   - إضافة خدمة غير حافظة للحالة **`CartEvaluationService`** ونقطة **`POST /api/v1/store/cart/evaluate`** (`AllowAnonymous`, `BuilderCompute` rate limit, `Cache-Control: no-store`, قراءة فقط بلا حجز مخزون وبلا استهلاك كوبون).
   - **تمريرتان موثوقتان على PostgreSQL المباشر:**
     - التمريرة 1: فحص النشر والجدولة و`MaxDisplayedCount` والنسخ وتجميع الطلب المشترك عبر السطور المكررة وتجميعات `DisplayOnly`، وإسقاط المخفي/غير المنشور في `removedLines` بـ `RemovedUnavailable` مع `modelName: null` (عدم تسريب أسماء المخفي)، وقص المستعمل إلى `1` والجديد إلى المتاح المعروض (`QuantityReduced`).
     - التمريرة 2 (`DEC-06`): التحقق من وجود `CPU + BOARD` بين سطور `InBuild` الباقية؛ وعند فقده (مثل نفاد اللوحة أو إخفائها) يُضبط `bundleConditionLost = true` وتُعاد تسعير السطور القابلة للبيع منفردةً إلى `Alone` (أو `WithBoard` إن كان `Alone` معطلًا) بأسباب مهيكلة `["BundleConditionLost", "PriceChanged"]`، بينما تُنقل القطع المضبوطة `InBuild`-only إلى `removedLines` بسبب `RemovedBundleOnly`.
     - التمريرة 3: تطبيق العروض النشطة (`OfferPriceFloor`)، ومعاينة الكوبون (قراءة فقط على الصافي بعد العرض)، وفحص الحد الأدنى للطلب، ومصاريف الشحن/الشحن المجاني والعربون، وضبط `hasChanges` و`requiresCustomerConfirmation` و`canCheckout`.
   - **حارس Checkout (`POST /api/v1/orders` بتوافق خلفي 100%):**
     - `OrderRules.EnsureBuildPrice` يرفق `code: "BUNDLE_CONDITION_LOST"` على رد `400`.
     - حقل اختياري `expectedSubtotal` في `CheckoutRequest`: إذا تغيّر `order.Subtotal` لحظة التأكيد يُلغى الطلب داخل المعاملة (دون إنشاء طلب ودون استهلاك الكوبون!) برد **`409 Conflict`** مرفقًا بـ `code: "PRICE_CHANGED"`, `expectedSubtotal`, `actualSubtotal`.

### 3.2 نتائج تحقق الباقة 3 (PG17 معزول)
- `OrderRulesTests`, `ApiErrorCatalogTests (6/6)`, `Phase05CartAndDec06Tests (3/3)`: **PASS** (`0 Failed`, `0 Skipped`).

---

## الباقة 4 — PC Builder

### 4.1 ملخص المراجعة والإصلاحات المثبتة
1. **التوافق والطاقة والمواصفات الناقصة (فصل التحذير عن المنع):**
   - `Warning` (`PowerNearCapacity` > 80% حتى 100%) يبقي `CanOrder = true`، بينما `Conflict` (`SpecMismatch`, `OverLimit`, `PowerOverCapacity` > 100%, `RequiresBuild`) يضبط `CanOrder = false` ويرفض `/builder/quote` بـ `409`.
   - **`P05-BUG-17`:** معالجة نص فواصل فارغة في `BuilderRules.CompareValues` (مثل `", / | "`) كمواصفة ناقصة لا تعارض كاذب، ومعاملة `power_w <= 0` على PSU كسعة غير محددة (`null`) لا `0W`.
2. **اتساق الأسعار والعروض والتوفر والبدائل والانتقال للسلة:**
   - **`P05-BUG-14`:** ربط `BuilderService` بـ `OfferService` و`BuilderItemService.GetPricingMetaAsync` (دون تسريب `MinCost` في أي DTO عام!) لتطبيق العروض النشطة (`OfferPriceFloor`) باتساق كامل عبر `/options`, `/check`, `/saved`, `/from-build`, `/community`, `/quote`, `/store/cart/evaluate`, و`/orders`، وإضافة `offerPrice`/`offerEndsAtUtc` إلى `BuilderItemView` و`originalUnitPrice`/`offerUnitPrice`/`offerId` إلى `BuilderPartView`.
   - **`P05-BUG-15`:** فحص `PriceOptionRule` عند `!UsesBuildPrice` داخل `BuilderService.EvaluateAsync` وإضافة تعارض `RequiresBuild` (`Conflict`) لأي قطعة تمنع `Alone` بدون `CPU + BOARD` حتى يطابق `CanOrder = false` قرار Checkout.
   - **`P05-BUG-18`:** تقييد تكرار نفس الموديل في `BuilderService.FromBuildAsync` بسقف `found.Available` وإدراج الفائض في `Unmatched` بدل حجز كمية غير متاحة.
3. **الحفظ والمشاركة والمجتمع والصلاحيات والبيانات الخاصة والعامة:**
   - **`P05-BUG-19`:**
     - السماح بقراءة التجميعات المحفوظة والمعرض وطابور المراجعة بـ `allowStaleSlots: true` بحيث لو أُخرج قسم قطعة من المجمّع (`ShowInBuilder = false`) تُنقل إلى `missingCodes` مع `canOrder = false` بدل كسر `/saved/{token}` و`/community` و`/admin/customer-builds` بـ `400`.
     - التحقق من `Enum.IsDefined` لقيم `BuildVisibility` و`BuildModerationStatus` و`BuildReactionKind` (`400` بدل `500` عند إرسال `99`)، وحارس طول الرمز `token.Length > 64 -> 404`، ومعالجة `DbUpdateConcurrencyException -> 409`.
     - إضافة `Cache-Control: no-store` على `GET /api/v1/admin/customer-builds`.
     - إثبات عزل التجميعات الخاصة (`404` للمجهول ولغير المالك على القراءة والنسخ والتفاعل وعدم كشف `moderation` لغير المالك)، وصلاحية المراجعة المخصصة (`Catalog.ManageProducts` = `200`، غيرها = `403`).

### 4.2 نتائج تحقق الباقة 4 (PG17 معزول)
- `BuilderRulesTests`, `BuildRulesTests`, `BuildViewRulesTests`, `Phase05PcBuilderTests (4/4)`, `ApiErrorCatalogTests (6/6)`: **PASS** *(ومراجعة نتائج `BuilderTests` و`BuilderMigrationTests` الكاملة في سجل التحقق النهائي)*.

---

## الباقة 5 — ملحق القرارات التجارية المعتمدة (`P05-DEC-01 .. P05-DEC-05`)

### 5.1 المشكلة والسبب والإصلاح والاختبار والنتيجة لكل قرار
1. **`P05-DEC-01` (عروض الكاشير POS):**
   - **المشكلة والسبب:** `PosService` لم يكن يقرأ `OfferService` فكان يبيع بالسعر العادي عند غياب السعر اليدوي ويرفض مطابقة العرض اليدوي فوق سقف خصم الموظف (`10%`) بـ `403`.
   - **الإصلاح:** حقن `OfferService.GetActiveOfferMapAsync(..., includeUnlistedInStorefront: true)` في `PosPolicy`، تطبيق العرض الرسمي تلقائيًا عند `salePrice == null`، إظهاره في `PosPreviewLine`/`PosPreview` وتثبيت حقول `DEC-02` على `OrderItem` والفاتورة، استثناء خصم العرض الرسمي من `PosMaxDiscountPercent`، وإضافة حارس `ExpectedSubtotal`/`ExpectedCouponDiscount -> 409 PRICE_CHANGED` في `PosSaleRequest`.
   - **الاختبار والنتيجة:** `Phase05AddendumPostgreSqlTests.P05_DEC_01_*` — **PASS** (تطبيق عرض 30% تلقائيًا فوق سقف 10%، تطابق المعاينة والبيع والفاتورة، رفض الخصم اليدوي الإضافي فوق السقف، ورفض البيع بـ `409 PRICE_CHANGED` عند انتهاء العرض أثناء البيع بلا استهلاك مخزون).
2. **`P05-DEC-02` (نطاق العروض):**
   - **القرار والتوثيق:** تثبيت العروض الزمنية على المنتجات والتجميعات فقط حاليًا وتأجيل عروض القسم والمتجر وحد الكمية وتحديد القناة دون تصميم يعيق إضافتها لاحقًا (موثّق في `02-decisions-p05.md` و`frontend-handoff.md`).
3. **`P05-DEC-03` (أفضل سعر + منع تداخل الكوبون افتراضيًا + حماية التكلفة + عروض المالك بخسارة):**
   - **المشكلة والسبب:** (أ) اختيار العرض اعتمد الأولوية فقط بدل السعر الأفضل للعميل؛ (ب) تداخل الكوبون مع العروض كان مفتوحًا افتراضيًا ودون فحص تكلفة لكل وحدة؛ (ج) توزيع القروش في `ClaimStockLineAsync` بـ `AllocateAmount` أنتج فرق `-0.01`؛ (د) `PosPreview`/`PosSell` كشفا إشارات للتكلفة لغير المصرح لهم؛ (هـ) لم توجد آلية محكومة لموافقة المالك على عرض بخسارة.
   - **الإصلاح:** `PreferLowerPrice` في `Offers.cs`؛ ترحيلة `M83` (`coupons.allow_with_offers DEFAULT FALSE`) + `NotCombinableWithOffers`/`DiscountNotAllowed`؛ `AllocationMath.AllocateEqual` + `ApplyCouponWithCostFloor` + `EnsureClaimedComponentsAboveFloor`؛ إخفاء التكلفة تمامًا عند `!includeCosts`؛ وصلاحية `OwnerOnly` (`Sales.ApproveBelowCostOffer` في `M71`) + ترحيلة `M77` + `below-cost-preview` + `approve-below-cost` (`.RequireStepUp()` + `FOR UPDATE` + `Offer.BelowCostApproved` في `security_audit_events`) + عزل صارم للوحدات المعتمدة والنافذة والسعر وبصمة النطاق + إصلاح **`P05-ADD-BUG-03`** (تخطي العرض فور نفاد الوحدات المعتمدة بدل قصّه لـ `minCost`).
   - **الاختبار والنتيجة:** `Phase05AddendumUnitTests` (`13/13`) + `Phase05AddendumPostgreSqlTests.P05_DEC_03_*` (`2/2`, شاملًا المرتجع الجزئي على طلب عرض+كوبون وحظر استرداد أعلى من الصافي المدفوع) — **PASS**.
4. **`P05-DEC-04` (الضيف ببريد اختياري + هوية الكوبون + إبطال المعاينة عند تغيّر الهاتف):**
   - **المشكلة والسبب:** `OncePerCustomer` فحص الهاتف فقط ولم يشمل `UserAccountId` للعميل المسجّل أونلاين، ولم يوحّد صيغ `+20 01...`/`0020 01...`، ولم يبطل معاينة الكوبون عند تغيّر الهاتف مع ثبات إجمالي السطور.
   - **الإصلاح:** توسيع `OrderRules.TryPhone`، تحديث `CouponRedemption`/`CouponService` للتحقق من الهاتف أو `UserAccountId` أونلاين فقط (وتجاهل حساب الموظف في POS و`channel: "Store"`)، وإضافة `PreviousPhone`/`ExpectedCouponDiscount`/`ExpectedSubtotal` و`EvaluatedPhone`/`CouponChanged`/`CouponChangeReason`/`RequiresConfirmation` في `CartEvaluate` و`PosPreview` دون تعديل الحساب أو الطلبات المكتملة.
   - **الاختبار والنتيجة:** `Phase05AddendumPostgreSqlTests.P05_DEC_04_*` — **PASS** (ضيف بلا بريد و`0` حسابات جديدة، 4 صيغ هاتف، عميل مسجّل بهاتف مختلف، حساب آخر بنفس الهاتف، كاشير لعميلين، تغيّر الهاتف في Cart وPOS، تزامن 6 طلبات متوازية PG17، فشل `409` وإعادة المحاولة، وإلغاء يعيد الكوبون).
5. **`P05-DEC-05` (شرط `WithBoard` 1:1 + تسميات التسعير الهرمية + مراجعة إضافة الكميات):**
   - **المشكلة والسبب:** لم يكن الخادم يفرض وجود لوحة أم بنسبة 1:1 على سطور `WithBoard` أونلاين، ولم تكن هناك تسميات تسعير عربية/إنجليزية على مستوى الصنف مع أولوية هرمية واضحة (`Item → Category → Parent → Store → Default`).
   - **الإصلاح:** `OrderRules.EnsureWithBoardPrice` (`400 WITH_BOARD_CONDITION_LOST` مع `requiredBoards`/`availableBoards`) في Checkout وQuote + تقسيم الكميات وإزالة `RemovedWithBoardOnly` في `CartEvaluationService`؛ وإضافة `PriceTierLabels.cs` + عمود `stock_items.price_labels` (`M83`) + `StorePriceLabelSource` مع عرضها باتساق في Admin وCatalog وDetails وCart وPC Builder، والرجوع الصريح للموروث (`null`)، وفصل خيارات المنتج عن القسم دون تغيير القاعدة التجارية بتغيير التسمية.
   - **الاختبار والنتيجة:** `Phase05AddendumPostgreSqlTests.P05_DEC_05_*` + `Migrations_M71_M77_M83` — **PASS**.

### 5.2 المتبقي والمرفوع للمالك / التنسيق
- **سياسات مالية فرعية للمالك (`02-decisions-p05.md`):** `P05-FIN-01` (خسارة عرض المالك على وحدة شريك `LossSharingEnabled`)، `P05-FIN-02` (مرتجع جزئي يُفقد `MinOrderTotal`/`WithBoard`/`InBuild`)، و`P05-FIN-03` (عمولة `SaleFixedAmount` على بيعة بخسارة).
- **ملاحظة تنسيق خارج Phase 05 (`P05-COORD-01`):** `RestockAsync` يضيف كميات `New` لنفس `StockItem` بسيريال وتكلفة مستقلين، بينما فواتير الشراء المنفصلة والدفعة الثانية من `PartiallyReceived` و`StockImportService` ما زالت تنشئ `StockItem` جديدًا (موثّق للتنسيق في Phase 03/04 و`frontend-handoff.md`).
- **التحقق المستقل (`Independent QA`):** Phase 05 الأساسية والملحق بحالة **`FIXED`** بانتظار المراجعة المستقلة قبل `VERIFIED`، مع التوقف التام قبل Phase 06.
