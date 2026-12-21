# خريطة القواعد والتتبع والفجوات — Phase 05 Rules & Traceability Map

- **المرحلة:** Phase 05 — التسعير والعروض (`DEC-02`)، الكوبونات، عقد السلة (`DEC-06`)، وPC Builder
- **المنفّذ:** Neon Extra · **التاريخ:** 2026-12-19
- **الحالة:** `FIXED` *(بانتظار التحقق المستقل `Independent QA` قبل `VERIFIED` — Phase 04 تبقى `VERIFIED` بلا إعادة فتح؛ قرارات Phase 03 الفرعية المعلّقة بلا مساس؛ التوقف التام قبل Phase 06)*
- **المرجع الحاكم:** `AGENTS.md` · `docs/01-business.md` (§3, §4, §5, §11, §13) · `docs/02-architecture.md` (D16, D17, D18, D20, D25, D39, D40, D42, D49, D51) · `docs/08-codex-neon-delivery-plan.md` (`DEC-02`, `DEC-06`).

---

## 1. خريطة ربط القواعد بمصادرها وتنفيذها واختباراتها (باقات 1 → 4)

### الباقة 1: التسعير والعروض (`DEC-02` + تعارض Decision 49)

| # | القاعدة | التصنيف | المصدر | التنفيذ الفعلي | الاختبار القائم (قبل 05) | الحالة / العيب |
|---|---|---|---|---|---|---|
| **R05-01** | التسعير حسب طريقة البيع (`InBuild` أساسي + `WithBoardExtra` + `AloneExtra`)؛ اختيار القطعة يغلب القسم بشرط طريقة واحدة على الأقل؛ في المجمّع `InBuild` فقط مع `CPU + BOARD` | **قاعدة معتمدة** | `01-business.md §3` | `StockItemRules.Prices`, `PriceOptionRule`, `CatalogPriceOptionSource`, `OrderDrafting.cs`, `OrderRules.EnsureBuildPrice` | `PriceOptionTests`, `CategoryPriceRulesTests`, `SalesTests` | عيب **`P05-BUG-12`**: `BuilderCatalogLoader.BuildPriceRuleForAsync` لا يحمّل `BuildPriceRule` عند غياب `PriceOption` على صنف `InBuild`-only |
| **R05-02** | حد سعر العرض (`OfferPriceFloor`): لا يجوز لأي عرض تنزيل السعر تحت تكلفة الشراء الدنيا للوحدات المتاحة | **قاعدة معتمدة** | `01-business.md §11` | `Common.Domain/OfferPriceFloor.cs`, `Storefront/Offers.cs`, `OrderDrafting.cs` | `OfferPriceFloorTests` (وحدة فقط، بلا PG17 كامل) | فجوة اختبار PG17 + توسيع `EffectiveOfferPrice` على المجمّع وعرض السعر (`P05-BUG-04`) |
| **R05-03** | **`DEC-02`:** تصحيح تعارض `Decision 49` + تثبيت **السعر الأصلي وسعر العرض والخصم ومرجع العرض وتاريخه وقت الشراء** في سطر الطلب (`order_items`) + ثباتها بعد تعديل/انتهاء/إلغاء العرض + مطابقة الفاتورة والمرتجعات والتحليلات + **عدم اختراع بيانات تاريخية للطلبات القديمة** | **قرار مالك معتمد (`DEC-02`)** | `08-codex-neon-delivery-plan.md`, `02-architecture.md D49` | `SalesEntities.cs` (`OrderItem`), `M82_OrderItemOfferSnapshots`, `OrderDrafting.cs`, `OrderMapping.cs`, `InvoiceService.cs`, `ReturnService.cs`, `BusinessReportRules.cs`, `DashboardBreakdowns.cs` | `Phase05PricingAndOffersTests` (`M81→M82`, `DEC-02` كاملة, `P05-BUG-01`) | **`FIXED`** (ترحيل `M82` + لقطة كاملة + `P05-BUG-01` + توثيق تعديل `Decision 49`) |
| **R05-04** | نافذة العرض الزمنية ونشر الأهداف: العرض النشط `[StartsAtUtc, EndsAtUtc)` وعلى أهداف منشورة وظاهرة وضمن جدولها الزمني فقط؛ ومنع حقن هدف مخفي/مسودة بتعديل عرض منشور؛ وتحديث الكاش عند إخفاء هدف | **قاعدة معتمدة + سلامة بيانات** | `01-business.md §4, §11`, `ScheduledChangesJob.cs` | `Storefront/Offers.cs`, `StorefrontDbContext.cs`, `OfferEndpoints.cs` | `ReviewsAndOffersTests` (منتج واحد فقط، بلا حدود وقت/تخفّي/تزامن) | عيوب **`P05-BUG-02`** (`EndsAtUtc >= now` بدل `>`), **`P05-BUG-03`** (تسريب أصناف مخفية/مجدولة، تجاوز شروط النشر في `UpdateAsync`، غياب `DbUpdateConcurrencyException -> 409` وكاسر تعادل `.ThenBy(Id)`), **`P05-BUG-05`** (حرج: تعطل إنشاء أي عرض لتجميعة جاهزة `500` بسبب اسم العمود الخاطئ `assembly_id` بدل `"AssemblyId"` في `OfferAssemblyUnitReference`), **`P05-BUG-06`** (`GET /content/offers` كان على كاش `public-content` فلا يتجدد فورًا عند إخفاء صنف مخزون عبر HTTP) |
| **R05-05** | اتساق السعر والعرض عبر الكتالوج والتفاصيل وعرض السعر (`Quote`) والمجمّع (`PC Builder`) والدفع (`Checkout`) | **قاعدة معتمدة** | `01-business.md §3, §11`, `08-codex-neon-delivery-plan.md A08` | `RetailEndpoints.{StockItems,Assemblies,Invoicing,Sales}.cs`, `QuoteService.cs`, `BuilderService.cs`, `StoreReadCache.cs` | لا توجد اختبارات مطابقة عرض عبر المسارات | عيب **`P05-BUG-04`**: `QuoteService` و`BuilderService` يتجاهلان العروض النشطة؛ `QuoteService` لا يفرض `PriceOptions`؛ `StockItems` يقارن العرض بـ `Alone` حتى لو `Alone` معطل |
| **R05-06** | نقطة البيع (`POS`): سعر البيع يُكتب وقت البيع مع تحذير تحت التكلفة وسقف الخصم (افتراضي 10% بدون `Sales.OverrideMinimumPrice`)، والكوبون خارج سقف الخصم | **قاعدة معتمدة** | `01-business.md §5` | `PosService.cs`, `OrderRules.EnsureDiscountAllowed`, `RetailEndpoints.Sales.cs` | `SalesTests`, `CouponTests` | سليم مع رصد قرار تجاري ناقص **`P05-DEC-01`** حول تطبيق عروض المتجر تلقائيًا في POS |
| **R05-07** | نطاق العرض بالـ `قسم/المتجر` والانتهاء `بكمية` وتداخل العرض مع الكوبون تحت التكلفة | **فجوة قاعدة / سلوك حالي** | `01-business.md §11` مقابل `Offers.cs` | `Offers.cs` يدعم `Product`/`StockItem`/`Assembly` والزمن فقط؛ الكوبون يُطبَّق بعد العرض دون قيد `OfferPriceFloor` | غير مبني | مسجَّل كقرارين للمالك: **`P05-DEC-02`** و**`P05-DEC-03`** (لا اختراع قاعدة) |

---

### الباقة 2: الكوبونات

| # | القاعدة | التصنيف | المصدر | التنفيذ الفعلي | الاختبار القائم (قبل 05) | الحالة / العيب |
|---|---|---|---|---|---|---|
| **R05-08** | الكوبون: كود غير حساس لحالة الأحرف (`3–30`, `A-Z0-9-`)، نسبة (`1–90%` مع سقف اختياري) أو مبلغ ثابت، أقل طلب (قبل الشحن وبعد العروض)، حد استخدام إجمالي، مرة لكل عميل، نافذة زمنية `[Starts, Ends)`، مصدر (`SourceName`) | **قاعدة معتمدة** | `01-business.md §11`, `CouponRules.cs` | `CouponRules.cs`, `CouponService.cs`, `CouponRedemption.cs`, `RetailEndpoints.Coupons.cs` | `CouponRulesTests` (6), `CouponTests` (6) | عيوب **`P05-BUG-09`** (`UpdateAsync` يخفي `Revenue`/`DiscountGiven` حتى مع `Finance.ViewReports`) و**`P05-BUG-10`** (`OverflowException -> 500` عند `OrderTotal` ضخم في `CheckAsync`/تقريب)؛ قرار **`P05-DEC-04`** حول نطاق `OncePerCustomer` للحساب مقابل الهاتف |
| **R05-09** | توزيع خصم الكوبون/الطلب على السطور وتقريب المبالغ بلا سطور سالبة وعدم تكرار الخصم | **قاعدة معتمدة + سلامة مالية** | `04-engineering-standards.md`, `OrderDrafting.cs` | `OrderDrafting.ApplyOrderDiscount`, `AllocationMath.AllocateAmount` | اختبارات بسيطة على سطرين متساويين | عيب **`P05-BUG-07`**: عند وجود سطر بصافي `0` (أو متبقٍ ضئيل) في نهاية القائمة، يعطي `AllocateAmount` باقي التقريب للسطر الأخير فيصبح صافيه **سالبًا**! |
| **R05-10** | التزامن لآخر استخدام، المعاينة بلا استهلاك، الفشل والتراجع، والإلغاء يعيد الاستخدام؛ ومنع حذف/تغيير اسم كوبون مستعمل | **قاعدة معتمدة + تزامن PG17** | `CouponRedemption.cs`, `CouponService.cs`, `OrderStatusService.cs`, `OrderService.cs` | `SELECT ... FOR UPDATE` في `CouponRedemption.RedeemAsync`; لا قفل في `CouponService.UpdateAsync`/`DeleteAsync` | `0` اختبارات تزامن متوازٍ (`Task.WhenAll`) أو تراجع بعد فشل حجز/دفع | عيب **`P05-BUG-08`**: سباق `DeleteAsync`/`UpdateAsync` مع `RedeemAsync` قد يرمي `500` (`23503`/`23505`/`DbUpdateConcurrencyException`)؛ وتحتاج اختبارات PG17 متوازية شاملة + اختبار تكرار الطلب والإلغاء |

---

### الباقة 3: السلة وعقد الواجهة (`DEC-06` — قراءة `apps/web/src/features/cart` فقط)

| # | القاعدة | التصنيف | المصدر | التنفيذ الفعلي | الاختبار القائم (قبل 05) | الحالة / العيب |
|---|---|---|---|---|---|---|
| **R05-11** | السلة تبقى عميلية (`localStorage: mas.cart.v1`) **دون إنشاء سلة خادمية جديدة بلا قرار**، ولكن للخادم الكلمة النهائية في السعر والكمية والتوفر | **قاعدة معتمدة** | `02-architecture.md D39`, `08-codex-neon-delivery-plan.md`, طلب المالك | `apps/web/src/features/cart/*` (يستدعي `/store/items/{key}` و`/store/assemblies/{code}` منفردةً) + `OrderDrafting.cs` | اختبارات عميل فقط (`cart-rules.test.ts`) | لا توجد نقطة تقييم/إعادة تسعير خادمية موحدة (`stateless`) تشرح تغيّر السعر وسببه وتتحقق من شرط الباقة |
| **R05-12** | **`DEC-06`:** إعادة تسعير السلة فور فقد شرط الباقة (مثل نفاد اللوحة الأم أو إخفائها)، مع تنبيه العميل بوضوح بتغير السعر وسببه وما يلزم قبل التأكيد، وتحقيق السعر النهائي على الخادم | **قرار مالك معتمد (`DEC-06`)** | `08-codex-neon-delivery-plan.md`, `delivery-checkpoint.md:96` | `CartContracts.cs`, `CartEvaluationService.cs`, `RetailEndpoints.Sales.cs` (`POST /api/v1/store/cart/evaluate`), `OrderRules.EnsureBuildPrice` (`BUNDLE_CONDITION_LOST`), `OrderService.CreateOnlineAsync` (`expectedSubtotal -> 409 PRICE_CHANGED`) | `Phase05CartAndDec06Tests` (`3` اختبارات PG17+HTTP) | **`FIXED`** (تقييم سلة خادمي غير حافظ للحالة + `BUNDLE_CONDITION_LOST` + `409 PRICE_CHANGED` + عقد `frontend-handoff.md`) |
| **R05-13** | التحقق من خيار `WithBoard` منفردًا أونلاين | **سلوك حالي موثق بالاختبار** | `SalesTests.cs:114`, `PriceOptionTests.cs:97` | `OrderDrafting.cs` يسمح بـ `WithBoard` لأي قطعة يتيح قسمها/إعدادها هذا الخيار دون اشتراط وجود بوردة في نفس السلة | `SalesTests`, `PriceOptionTests` | مُثبّت كقرار للمالك **`P05-DEC-05`** دون كسر الاختبارات القائمة |

---

### الباقة 4: PC Builder

| # | القاعدة | التصنيف | المصدر | التنفيذ الفعلي | الاختبار القائم (قبل 05) | الحالة / العيب |
|---|---|---|---|---|---|---|
| **R05-14** | حدود الخانات والكميات والتوافق والطاقة: `SSD` حتى 3 قطع (موديلات متعددة)، `FAN` موديل واحد حتى 6، الباقي موديل واحد حتى 4، إجمالي ≤ 11؛ لا مقارنة بين قطعتين في نفس الخانة؛ المواصفات الناقصة لا تخلق تعارضًا؛ الطاقة >100% منع (`Conflict`)، >80% تحذير (`Warning`) غير مانع، ≤80% سليم | **قاعدة معتمدة** | `01-business.md §3`, `02-architecture.md D25, D51` | `PcBuilder/Domain/BuilderRules.cs`, `Host/Builder/BuilderService.cs`, `BuilderCatalog.cs` | `BuilderRulesTests`, `BuilderTests`, `BuilderTests.Slots` | عيب **`P05-BUG-17`**: قيمة مواصفة بفواصل فارغة (مثل `", /"`) تُحدث تعارضًا كاذبًا في `CompareValues`، وقدرة PSU `<= 0` تُعامَل كسعة `0W` بدل قيمة ناقصة |
| **R05-15** | اتساق الأسعار والتوفر والبدائل والانتقال للسلة وعرض السعر و«عدّل فيها» (`from-build`) | **قاعدة معتمدة** | `01-business.md §3`, `02-architecture.md D25` | `BuilderService.cs`, `BuilderItemService.cs`, `QuoteService.cs` | `BuilderTests`, `BuilderTests.Slots` | عيوب: **`P05-BUG-14`** (تجاهل العروض النشطة)، **`P05-BUG-15`** (`CanOrder = true` لقطعة تمنع `Alone` بلا CPU+BOARD بينما Checkout يرفضها بـ `400`!)، **`P05-BUG-18`** (`FromBuildAsync` يتجاوز `Available` لموديل مكرر ولا يضع الفائض في `Unmatched`) |
| **R05-16** | الحفظ والمشاركة والمجتمع والتفاعلات والمشاهدات وصلاحيات البيانات العامة والخاصة | **قاعدة معتمدة** | `02-architecture.md D25, D49`, `BuildVisibilityRules`, `BuildModerationRules` | `SavedBuildStore.cs`, `CommunityBuildStore.cs`, `BuildReactionStore.cs`, `BuildViewStore.cs`, `SavedBuildService.cs`, `CommunityBuildService.cs`, `BuilderEndpoints.cs`, `CommunityBuildEndpoints.cs` | `BuilderTests`, `BuilderTests.Community`, `BuilderTests.Views` | عيوب **`P05-BUG-19`**: (أ) كسر المعرض وصفحة التجميعة المحفوظة وطابور المراجعة بـ `400` إذا خرج قسم قطعة محفوظة من المجمّع؛ (ب) قيم enum غير معرّفة (`99`) وسباقات `DbUpdateConcurrencyException` ترمي `500` بدل `400`/`409`؛ (ج) غياب `Cache-Control: no-store` على `GET /admin/customer-builds` |

---

## 2. ملخص العيوب المثبتة المستهدف إصلاحها في Phase 05 (كل عيب باختبار انحدار)

| المعرّف | الباقة | الخطورة | الملخص |
|---|---|---|---|
| **`P05-DEC02`** | 1 | حرجة | تطبيق `DEC-02`: ترحيلة `M82` لتثبيت حقول العرض (`OriginalUnitPrice`, `OfferUnitPrice`, `OfferDiscountAmount`, `OfferId`, `OfferTitleArSnapshot`, `OfferTitleEnSnapshot`, `OfferAppliedAtUtc`) في `order_items` دون اختراع تاريخ للطلبات القديمة، وإظهارها في `OrderItemView`/`CustomerOrderItemView`/`InvoiceLineView`، وتوثيق تعارض `Decision 49` |
| **`P05-BUG-01`** | 1 | عالية | `DashboardBreakdowns.BuildSalesAsync` يجمع `LineTotal` قبل الخصم بدل `LineTotal - DiscountAmount` (تضخيم مبيعات التجميعات/القطع عند وجود عرض أو كوبون أو خصم POS) |
| **`P05-BUG-02`** | 1 | متوسطة | `Offers.cs` يستخدم `EndsAtUtc >= now` بدل `>` (تضارب مع `ScheduledChangesJob` و`CouponRules` و`UnpublishAtUtc`) |
| **`P05-BUG-03`** | 1 | عالية | تسريب أصناف مخفية/بلا 3 صور/خارج الجدولة أو تجميعات مسودة في `OfferService`، تجاوز شروط النشر في `UpdateAsync` لعرض منشور، غياب كاسر تعادل `.ThenBy(Id)`، و`DbUpdateConcurrencyException -> 500` بدل `409` |
| **`P05-BUG-04`** | 1 / 4 | عالية | تجاهل العروض النشطة في `QuoteService` و`BuilderService` وعدم تمرير `PriceOptions` إلى `QuoteService`، ومقارنة العرض بـ `Alone` في `StockItems` حتى حين يكون `Alone` معطلًا |
| **`P05-BUG-05`** | 1 | حرجة | إنشاء/تحميل عرض يتضمن تجميعة جاهزة (`OfferItemKind.Assembly`) يتعطل بـ `500` (`42703: column a.assembly_id does not exist`) لأن `assembly_units` أعمدتها `"AssemblyId"` و`"UnitId"` بينما `OfferAssemblyUnitReference` يطلب `assembly_id`/`unit_id` |
| **`P05-BUG-06`** | 1 | متوسطة | `GET /api/v1/content/offers` مربوط بكاش `public-content` فلا يبطل فورًا عند إخفاء/إظهار صنف مخزون أو تجميعة عبر HTTP (`Area.Catalog`)؛ نُقل إلى `public-catalog` |
| **`P05-BUG-07`** | 2 | عالية | `OrderDrafting.ApplyOrderDiscount` يعطي باقي التقريب للسطر الأخير حتى لو كان صافيه `0` مما يُنتج سطرًا صافيًا سالبًا |
| **`P05-BUG-08`** | 2 | عالية | غياب القفل `FOR UPDATE` ومعالجة `DbUpdateConcurrencyException`/`23505`/`23503` في `CouponService` (`Create`/`Update`/`Delete`) عند التزامن مع Checkout/POS |
| **`P05-BUG-09`** | 2 | متوسطة | `CouponService.UpdateAsync` و`CreateAsync` لا يمرران `includeMoney` (`Finance.ViewReports`) فيُرجِعان `null` للمبالغ حتى للمالك بعد التعديل |
| **`P05-BUG-10`** | 2 | متوسطة | `CouponService.CheckAsync` و`CouponRules.Normalize` معرضان لـ `OverflowException -> 500` عند إدخال مبالغ ضخمة جدًا |
| **`P05-BUG-12`** | 1 / 3 | عالية | `BuilderCatalogLoader.BuildPriceRuleForAsync` يُعيد `null` عند غياب `PriceOption` على أصناف `InBuild`-only فيرفض Checkout الطلب حتى بوجود `CPU + BOARD` |
| **`P05-DEC06`** | 3 | حرجة | تطبيق `DEC-06`: نقطة تقييم سلة خادمية غير حافظة للحالة `POST /api/v1/store/cart/evaluate` (إعادة تسعير فورية عند فقد شرط الباقة أو تغيّر السعر/العرض/الكمية/التوفر مع أسباب مهيكلة و`requiresCustomerConfirmation`) + كود `BUNDLE_CONDITION_LOST` وحماية `expectedSubtotal` (`409 PRICE_CHANGED`) في `POST /api/v1/orders` |
| **`P05-BUG-15`** | 4 | عالية | `BuilderService.EvaluateAsync` يُرجِع `CanOrder = true` لقطعة تمنع البيع منفردةً (`Alone = false`) بدون `CPU + BOARD` بينما يرفضها `Checkout` بـ `400` |
| **`P05-BUG-17`** | 4 | متوسطة | `BuilderRules.CompareValues` يُحدث تعارضًا كاذبًا على نص فواصل فارغة (`", /"`), و`Power` يعامل PSU `0W` كسعة `0` بدل مواصفة ناقصة |
| **`P05-BUG-18`** | 4 | متوسطة | `BuilderService.FromBuildAsync` لا يراعي سقف `Available` لموديل مكرر داخل التجميعة فيحجز كمية غير متاحة دون إدراج الفائض في `Unmatched` |
| **`P05-BUG-19`** | 4 | عالية | كسر `/saved/{token}` و`/community` و`/admin/customer-builds` بـ `400` إذا خرج قسم قطعة محفوظة من المجمّع؛ و`500` عند قيم enum غير صالحة (`99`) أو تزامن `SavedBuildStore`/`CommunityBuildStore`؛ وغياب `no-store` في `/admin/customer-builds` |

---

## 3. الباقة 5 — ملحق القرارات التجارية المعتمدة (`P05-DEC-01 .. P05-DEC-05`)

| # | القاعدة / القرار | التصنيف | التنفيذ الفعلي | الاختبار | الحالة |
|---|---|---|---|---|---|
| **R05-17** | **`P05-DEC-01`:** تطبيق العرض المؤهل تلقائيًا في POS عند غياب `salePrice` اليدوي، إظهاره في `PosPreview`، تثبيت `DEC-02` في الفاتورة، استثناؤه من سقف خصم الموظف، وحماية انتهاء/تغيّر العرض بـ `409 PRICE_CHANGED` | **قرار مالك معتمد** | `PosService.cs`, `PosContracts.cs`, `OrderDrafting.cs`, `RetailEndpoints.Sales.cs`, `Offers.cs` (`includeUnlistedInStorefront`) | `Phase05AddendumPostgreSqlTests.P05_DEC_01_*` | **`FIXED`** |
| **R05-18** | **`P05-DEC-02`:** تثبيت نطاق العروض الزمنية على المنتجات والتجميعات فقط وتوثيق تأجيل عروض القسم/المتجر/الكمية دون تصميم يعيق التوسع | **قرار مالك معتمد** | `Storefront/Offers.cs` (`Product`/`StockItem`/`Assembly` + `[StartsAtUtc, EndsAtUtc)`) + `02-decisions-p05.md` | `Phase05PricingAndOffersTests` + `Phase05AddendumPostgreSqlTests` | **`FIXED`** |
| **R05-19** | **`P05-DEC-03` (التسعير والتداخل والتكلفة):** أفضل سعر مؤهل دون رفع `InBuild`/`WithBoard`، منع تداخل الكوبون افتراضيًا (`M83` `allow_with_offers = false`) مع التفعيل الصريح، وحماية تكلفة كل قطعة مع تقريب عادل وعدم كشف التكلفة/الهامش | **قرار مالك معتمد** | `Offers.cs` (`PreferLowerPrice`), `AllocationMath.AllocateEqual`, `OrderStockAllocator.cs`, `CouponRules.cs`, `OrderDrafting.cs`, `CartEvaluationService.cs`, `PosService.cs`, `M83` | `Phase05AddendumUnitTests` + `Phase05AddendumPostgreSqlTests.P05_DEC_03_best_price_*` | **`FIXED`** |
| **R05-20** | **`P05-DEC-03` (عروض المالك بخسارة):** صلاحية `OwnerOnly` (`Sales.ApproveBelowCostOffer` في `M71`)، معاينة أثر، Step-Up + تدقيق `Offer.BelowCostApproved` (`M77`)، عزل صارم للوحدات والسعر والنافذة وبصمة النطاق | **قرار مالك معتمد** | `PermissionCatalog.cs`, `M71`, `M77`, `Storefront/Offers.cs`, `OfferEndpoints.cs`, `SecurityAuditQueryService.cs` | `Phase05AddendumPostgreSqlTests.P05_DEC_03_owner_below_cost_*` + `Migrations_M71_M77_M83` | **`FIXED`** |
| **R05-21** | **`P05-DEC-04`:** الشراء كضيف بلا حساب وبريد اختياري، توحيد الهاتف المصري، `OncePerCustomer` بالهاتف (+ الحساب للمسجل أونلاين فقط، بلا استخدام حساب الموظف في POS)، وإبطال معاينة الكوبون عند تغيّر الهاتف | **قرار مالك معتمد** | `OrderRules.TryPhone`, `CouponRedemption.cs`, `CouponService.cs`, `CartEvaluationService.cs`, `PosService.cs`, `RetailEndpoints.Coupons.cs` | `Phase05AddendumUnitTests` + `Phase05AddendumPostgreSqlTests.P05_DEC_04_*` | **`FIXED`** |
| **R05-22** | **`P05-DEC-05` (`WithBoard` 1:1 + تسميات التسعير الهرمية):** اشتراط لوحة أم مؤهلة 1:1 عبر Cart/Checkout/Quotes (`400 WITH_BOARD_CONDITION_LOST`)، هرمية تسميات عربي/إنجليزي (`Item → Category → Parent → Store → Default`) مع الرجوع للموروث وفصل خيارات المنتج عن القسم دون المساس بالقاعدة التجارية | **قرار مالك معتمد** | `PriceTierLabels.cs`, `M83` (`stock_items.price_labels`), `CatalogPriceOptionSource.cs` (`StorePriceLabelSource`), `OrderRules.EnsureWithBoardPrice`, `CartEvaluationService.cs`, `QuoteService.cs`, `StockItemMapping.cs`, `StoreItemService.cs`, `BuilderService.cs` | `Phase05AddendumUnitTests` + `Phase05AddendumPostgreSqlTests.P05_DEC_05_*` | **`FIXED`** |

### عيوب إضافية كُشفت وأُصلحت أثناء تنفيذ واختبار الباقة 5 (كل عيب باختبار انحدار)
- **`P05-ADD-BUG-01` (عالية — تقريب القروش على الوحدات):** `OrderStockAllocator.ClaimStockLineAsync` كان يوزّع إجمالي السطر عبر `AllocationMath.AllocateAmount` بنسبة `33.33%` مما يُحدث فرق `-0.01` على قطعة مباعة عند التكلفة بالضبط (`3 × 100.00`). أُصلح بـ `AllocationMath.AllocateEqual(total, count)`.
- **`P05-ADD-BUG-02` (عالية — تسريب التكلفة في POS):** `PosService.PreviewAsync` كان يضبط `BelowCost` ورسالة تحذير تذكر `"cost"` حتى عند `!includeCosts`، و`PosService.SellAsync` ذكر كلمة `"cost"` في رسالة `403`. أُصلح لإخفاء كل إشارة للتكلفة عن غير المصرح لهم.
- **`P05-ADD-BUG-03` (حرجة — اكتُشف أثناء اختبار PG17):** في `Offers.cs` حين تنفد الوحدات المعتمدة لعرض بخسارة (`item.AllowBelowCost == true` و`allowBelow == false`)، كان `OfferPriceFloor.EffectiveOfferPrice` يقص سعر العرض إلى `minCost` بدل إيقاف العرض، مما يمنح الوحدات المضافة حديثًا (`Restock`) عرضًا عند التكلفة! أُصلح بتخطي العرض تمامًا فور انتهاء الوحدات المعتمدة (`if (item.AllowBelowCost && !allowBelow) continue;`).
