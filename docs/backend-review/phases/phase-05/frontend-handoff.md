# متطلبات وملاحظات تسليم الواجهة الأمامية لـ Codex — Phase 05 Frontend Handoff

- **المرحلة:** Phase 05 — التسعير والعروض (`DEC-02`)، الكوبونات، عقد السلة (`DEC-06`)، PC Builder + **ملحق القرارات التجارية المعتمدة (`P05-DEC-01` .. `P05-DEC-05`)**
- **تاريخ آخر تحديث:** 2026-12-19 *(عقود الباقات 1–4 + عقود ملحق القرارات `P05-DEC-01..05` مستقرة ومُزامَنة في `packages/api-client/openapi.v1.json` و`packages/api-client/src/generated/schema.d.ts` — `0` تعديلات في `apps/web/` أو ملفات خطة Codex)*
- **الجمهور المستهدف:** Codex (مسؤول `apps/web/` — شاشات السلة والدفع `A09`، المنتج والكتالوج `A08`، المجمّع `A03`، الفاتورة `A10`، POS `ADM-POS`، العروض والكوبونات، والداشبورد `A05`)

---

## 1. الباقة 1 (عقد مستقر) — تثبيت بيانات العرض في سطر الطلب والفاتورة وعرض السعر (`DEC-02`)

### أ) الحقول الجديدة المضافة بتوافق خلفي 100% (Nullable / اختيارية)

أُضيفت الترحيلة `M82_OrderItemOfferSnapshots` في `Retail` (بأعمدة قابلة للقيمة الفارغة فقط **دون اختراع أي بيانات تاريخية للطلبات القديمة**) وأُضيفت الحقول التالية بتوافق خلفي كامل إلى:
- **`OrderItemView`** (`GET /api/v1/admin/retail/orders`, `GET /api/v1/admin/retail/orders/{id}`, `POST /api/v1/admin/retail/pos/sales`, ...)
- **`CustomerOrderItemView`** (`POST /api/v1/orders`, `GET /api/v1/orders/mine`, `GET /api/v1/orders/mine/{id}`)
- **`InvoiceLineView`** (`GET /api/v1/invoices/{token}`, `GET /api/v1/admin/retail/orders/{id}/invoice`)

| الحقل | النوع | الوصف | سلوك البيانات القديمة (قبل `M82`) |
|---|---|---|---|
| `originalUnitPrice` | `number \| null` | سعر الوحدة الظاهر وقت الشراء قبل تطبيق أي عرض | `null` (لا يُختلق سعر أصلي) |
| `offerUnitPrice` | `number \| null` | سعر العرض الفعلي للوحدة بعد حد التكلفة (`OfferPriceFloor`) المجمَّد وقت الشراء | `null` |
| `offerDiscountAmount` | `number \| null` | إجمالي خصم العرض على السطر `(originalUnitPrice - offerUnitPrice) * quantity` | `null` |
| `offerId` | `string (uuid) \| null` | مرجع العرض وقت الشراء (مرجع منطقي مستقل عن `offers`) | `null` |
| `offerTitleAr` | `string \| null` | لقطة عنوان العرض بالعربية وقت الشراء (ثابتة حتى لو عُدّل أو أُلغي العرض لاحقًا) | `null` |
| `offerTitleEn` | `string \| null` | لقطة عنوان العرض بالإنجليزية وقت الشراء | `null` |
| `offerAppliedAtUtc` | `string (ISO-8601) \| null` | توقيت تطبيق العرض وقت إنشاء الطلب | `null` |

> **ملاحظة مالية مهمة:** يظل `discountAmount` (أو `discount` في `InvoiceLineView`) يمثل **إجمالي خصم السطر** (= خصم العرض + حصة الكوبون/الخصم الإداري)، وتظل كل الصيغ القائمة `subtotal = Σ(lineTotal - discountAmount)` متطابقة دون أي كسر في الواجهة أو الطباعة. يمكن للواجهة عرض شارة «سعر العرض» وسعر ما قبل العرض فقط عندما يكون `offerUnitPrice != null`.

### ب) عرض السعر للمشاركة (`POST /api/v1/store/quote` و`POST /api/v1/builder/quote`)
- أصبح `QuoteService` يقرأ الآن **العروض النشطة الحية** و**خيارات التسعير (`PriceOptions`)** مطابِقًا لـ `POST /api/v1/orders`.
- أُضيفت إلى `QuoteLineView` الحقول الاختيارية: `originalUnitPrice`, `offerUnitPrice`, `offerDiscountAmount`, `offerId`، وأصبح `unitPrice` و`lineTotal` و`quote.total` يعكسان السعر الفعلي بعد العرض.

### ج) توحيد تعارض `Decision 49` (`DEC-02`)
- كان `docs/02-architecture.md` (Decision 49) يذكر خطأً أن العروض للعرض فقط وغير مرتبطة بالطلبات؛ أُثبت فعليًا أن العروض مُطبَّقة في الدفع وتُجمَّد الآن بالكامل في `order_items` (`M82`). النص المقترح لتحديث `docs/02-architecture.md` عند المزامنة موثّق في `phases/phase-05/03-package-reports.md` (لم نعدّل `docs/02-architecture.md` التزامًا بحدود المجلدات).

---

## 2. الباقة 2 (عقد مستقر) — الكوبونات (المعاينة والاستخدام والصلاحيات)

- **المسارات القائمة دون أي تغيير كاسر في الشكل:**
  - `POST /api/v1/store/coupons/check` *(مجهول + `CouponCheck` rate limit + `Cache-Control: no-store` — قراءة فقط لا تستهلك أي رصيد أو استخدام)*
  - `GET / POST / PUT / DELETE /api/v1/admin/retail/coupons` *(صلاحية `System.StoreSettings` + كشف `revenue` و`discountGiven` فقط مع `Finance.ViewReports`)*
- **تحسينات وضمانات السلوك المهمة لـ Codex:**
  1. **حدود الإدخال والتحقق (`P05-BUG-10`):** يرفض `POST /api/v1/store/coupons/check` الآن أي `orderTotal` سالب أو بأكثر من خانتين عشريتين أو أكبر من `999,999,999` برد `400` واضح بدل `500`.
  2. **إظهار المبالغ بعد التعديل والإنشاء (`P05-BUG-09`):** `POST` و`PUT /api/v1/admin/retail/coupons` يمرران الآن صلاحية `Finance.ViewReports` ويدرجان `Cache-Control: no-store`؛ إذا كان الموظف يحمل `System.StoreSettings` فقط فستبقى `revenue` و`discountGiven` بقيمة `null` في كل من `List` و`Create` و`Update`، وإذا حمل `Finance.ViewReports` فسترجع القيم الفعلية فورًا بعد التعديل دون الحاجة لإعادة تحميل القائمة.
  3. **أكواد الرفض على `couponCode` (`400 Bad Request` داخل `errors.couponCode[0]`):**
     `NotFound` · `Inactive` · `NotStarted` · `Expired` · `BelowMinimum` · `UsedUp` · `AlreadyUsed`.
     - **توضيح ترتيب الحساب:** يُحتسَب `minOrderTotal` ونسبة الكوبون على إجمالي البنود **بعد خصم العروض النشطة** و**قبل مصاريف الشحن**، وفي POS بعد خصم الموظف وخارج سقف خصم الموظف.
     - **الإلغاء والتراجع:** أي فشل في حفظ الطلب أو الحجز أو الدفع، أو إلغاء الطلب (`New → Cancelled` من العميل أو الإدارة أو انتهاء الحجز التلقائي)، يُعيد استخدام الكوبون فورًا.
     - **تضمين الكوبون في تقييم السلة (الباقة 3):** يمكن للواجهة تمرير `couponCode` و`phone` مباشرةً داخل `POST /api/v1/store/cart/evaluate` للحصول على معاينة الكوبون محسوبًا على السعر الخادمي الفعلي بعد العروض وبعد إعادة التسعير (`DEC-06`) في طلب واحد.

---

## 3. الباقة 3 (عقد مستقر) — السلة وإعادة التسعير الخادمية (`DEC-06`)

> **تثبيت معماري:** لم تُنشَأ أي سلة خادمية دائمة (بناءً على `Decision 39` وتعليمات المالك). تبقى السلة مخزّنة في المتصفح (`localStorage`)، وأُضيفت نقطة خادمية **غير حافظة للحالة (`stateless`)** لإعادة التقييم الكامل من PostgreSQL المباشر + حارس تأكيد السعر في Checkout.

### أ) النقطة الجديدة: `POST /api/v1/store/cart/evaluate`
- **الوصول:** مجهول (`AllowAnonymous`) · **Rate Limit:** `BuilderCompute` · **Cache:** `Cache-Control: no-store`.
- **لا تحفظ شيئًا، ولا تحجز مخزونًا، ولا تستهلك الكوبون.**
- **مثال الطلب (`CartEvaluateRequest`):**
```json
{
  "lines": [
    { "code": "MA-0010", "quantity": 1, "priceOption": "InBuild", "expectedUnitPrice": 3000, "expectedPriceOption": "InBuild" },
    { "code": "MA-0011", "quantity": 1, "priceOption": "InBuild", "expectedUnitPrice": 2000, "expectedPriceOption": "InBuild" }
  ],
  "couponCode": "SAVE10",
  "phone": "01012345678",
  "governorate": "C",
  "fulfillmentMethod": "Delivery"
}
```
- **مثال الاستجابة عند نفاد اللوحة الأم (`DEC-06`) (`CartEvaluationView`):**
```json
{
  "lines": [
    {
      "kind": "Item",
      "code": "MA-0010",
      "slug": "ryzen-5-5600",
      "modelName": "Ryzen 5 5600",
      "condition": "New",
      "warrantyLabel": "ضمان الوكيل",
      "thumbnailStorageKey": "...",
      "priceOption": "Alone",
      "previousPriceOption": "InBuild",
      "quantity": 1,
      "requestedQuantity": 1,
      "maxQuantity": 3,
      "unitPrice": 3400,
      "previousUnitPrice": 3000,
      "originalUnitPrice": 3400,
      "offerUnitPrice": null,
      "offerDiscountAmount": null,
      "offerId": null,
      "offerEndsAtUtc": null,
      "lineTotal": 3400,
      "offeredPriceOptions": ["Alone", "WithBoard", "InBuild"],
      "priceChanged": true,
      "reasons": ["BundleConditionLost", "PriceChanged"]
    }
  ],
  "removedLines": [
    {
      "code": "MA-0011",
      "modelName": "B550 Motherboard",
      "previousPriceOption": "InBuild",
      "requestedQuantity": 1,
      "reason": "RemovedOutOfStock"
    }
  ],
  "usesBuildPrice": false,
  "bundleConditionLost": true,
  "originalSubtotal": 3400,
  "offerDiscountTotal": 0,
  "itemsSubtotalBeforeCoupon": 3400,
  "coupon": { "code": "SAVE10", "discount": 340, "problem": null },
  "couponDiscount": 340,
  "subtotal": 3060,
  "minimumOrder": 500,
  "meetsMinimumOrder": true,
  "deliveryFee": 0,
  "deliveryTime": "1-2 days",
  "freeShippingMinimum": 2000,
  "freeShippingRemaining": 0,
  "total": 3060,
  "upfrontAmount": 612,
  "depositAmount": 612,
  "hasChanges": true,
  "requiresCustomerConfirmation": true,
  "canCheckout": true,
  "evaluatedAtUtc": "2026-12-19T10:15:00Z"
}
```

### ب) كيف تعرف الواجهة أن السعر تغيّر وسبب التغيير؟
1. **قائمة أسباب التغيير القياسية (`reasons[]` على كل سطر و`reason` في `removedLines[]`):**
   - **على السطور الباقية (`lines[].reasons`):**
     - `BundleConditionLost`: فُقد شرط الباقة (`CPU + BOARD`) — مثل نفاد أو إخفاء اللوحة الأم — فتمت إعادة تسعير السطر من `InBuild` إلى `Alone` (أو `WithBoard` إن كان `Alone` معطّلًا).
     - `PriceOptionChanged`: أوقف المتجر خيار السعر السابق وتم نقله للخيار البديل المتاح.
     - `QuantityReduced`: قُلّصت الكمية إلى `maxQuantity` (أو `1` للقطع المستعملة أو عند تكرار الكود).
     - `PriceChanged`: اختلف `unitPrice` الفعلي عن `expectedUnitPrice` (أو عن السعر السابق قبل تغيير الخيار) — وتعرض الواجهة `previousUnitPrice` مقابل `unitPrice`.
     - `OfferApplied`: انخفض السعر بسبب تطبيق عرض نشط (`offerUnitPrice`, `offerEndsAtUtc`, `offerId`).
   - **على السطور المحذوفة (`removedLines[].reason`):**
     - `RemovedUnavailable`: الصنف/التجميعة مخفي أو غير منشور أو خارج الجدولة (`modelName` يكون `null` عمدًا لعدم تسريب بيانات الأصناف المخفية؛ تحتفظ الواجهة بالاسم المخزن محليًا إن أرادت عرضه).
     - `RemovedOutOfStock`: نفدت الكمية المعروضة (`available == 0` أو تجاوز `MaxDisplayedCount` أو نفاد نسخ التجميعة).
     - `RemovedBundleOnly`: فُقد شرط الباقة (`DEC-06`) وكان الصنف مضبوطًا للبيع **داخل التجميعة فقط (`InBuild`-only)** فلا يمكن بقاؤه منفردًا.
     - `RemovedOptionUnavailable`: الخيار المطلوب غير متاح والخيار الوحيد الباقي هو `InBuild`-only بلا باقة.
2. **الأعلام العامة في الاستجابة:**
   - `bundleConditionLost`: عرض بانر واضح يشرح فقدان سعر التجميعة (لنفاد أو إزالة المعالج أو اللوحة الأم) وإعادة التسعير للسعر المنفرد.
   - `hasChanges` و`requiresCustomerConfirmation`: عندما تكون `true` يجب على الواجهة تحديث سطور `localStorage` بالأسعار/الخيارات/الكميات الجديدة وإظهار تنبيه واضح للعميل ليُراجع التغييرات قبل الضغط على «تأكيد الطلب».
   - `canCheckout`: تكون `false` إذا أصبحت السلة فارغة أو لم تبلغ `minimumOrder` (`meetsMinimumOrder == false`).

### ج) حارس تأكيد السعر في `POST /api/v1/orders` (توافق خلفي 100%)
- أُضيف حقل اختياري **`expectedSubtotal?: number | null`** إلى `CheckoutRequest`:
  - تمرّر الواجهة فيه آخر `subtotal` عاد من `POST /api/v1/store/cart/evaluate` ووافق عليه العميل.
  - إذا تغيّر السعر أو العرض أو الكوبون لحظة التأكيد، يرفض الخادم الطلب دون حفظه ودون استهلاك الكوبون برد **`409 Conflict`**:
    ```json
    {
      "status": 409,
      "detail": "Order prices have changed since your last review. Please review the updated total and confirm again.",
      "code": "PRICE_CHANGED",
      "expectedSubtotal": 765,
      "actualSubtotal": 900
    }
    ```
    عند استلام `409` بكود `PRICE_CHANGED`: تستدعي الواجهة `POST /api/v1/store/cart/evaluate` (مع إرسال الأسعار القديمة في `expectedUnitPrice`)، وتعرض الفرق للعميل وتطلب منه إعادة التأكيد.
  - إذا وصل طلب بسطور `InBuild` قديمة بدون معالج ولوحة أم، يرفض الخادم بـ **`400 Bad Request`** مع الحقل المهيكل **`code: "BUNDLE_CONDITION_LOST"`** لتعرف الواجهة فورًا ضرورة استدعاء `/store/cart/evaluate`.
  - إغفال `expectedSubtotal` (قيمة `null`) يبقي المسار متوافقًا خلفيًا بنسبة 100% مع أي عميل قديم.

---

## 4. الباقة 4 (عقد مستقر) — PC Builder

### أ) الحقول الجديدة بتوافق خلفي 100% (اختيارية / Nullable)
1. **`BuilderItemView`** (داخل `POST /api/v1/builder/options`, `/check`, `/saved/{token}`, `/from-build/{code}`):
   - أُضيف `offerPrice?: number | null` و`offerEndsAtUtc?: string | null` (بنفس مسميات `StoreItemCard` و`StoreItemDetail`) لتظهر شارة العرض النشط داخل قائمة اختيارات المجمّع وتطابق الكتالوج والدفع.
2. **`BuilderPartView`** (داخل `BuilderEvaluation.parts`):
   - أُضيف `originalUnitPrice?: number | null`, `offerUnitPrice?: number | null`, `offerId?: string | null`.
   - أصبح `unitPrice` و`lineTotal` و`evaluation.total` و`POST /api/v1/builder/quote` تعكس جميعها **السعر الفعلي بعد العروض النشطة** (بعد `OfferPriceFloor`) مطابقةً بالقرش لـ `/store/cart/evaluate` و`POST /api/v1/orders`.
3. **كود تعارض جديد في `BuilderEvaluation.issues[]` (`P05-BUG-15`):**
   - `code: "RequiresBuild"`, `level: "Conflict"`, `slot: "<slot>"`: يظهر عندما تختار قطعة ممنوع بيعها منفردةً (`Alone = false`) بدون وجود `CPU + BOARD` في التجميعة، فيُضبط `canOrder = false` بدل السماح بإرسال طلب يرفضه Checkout بـ `400`. *(أضف ترجمة واضحة لـ `RequiresBuild` في رسائل أخطاء المجمّع: مثل «هذه القطعة تُباع داخل تجميعة كاملة تحتوي على معالج ولوحة أم فقط».)*

### ب) التمييز بين التحذير والمنع + مرونة الروابط المحفوظة
- **`Warning`** (`PowerNearCapacity` > 80% حتى 100%): تنبيه بصري فقط ويبقى `canOrder = true`.
- **`Conflict`** (`SpecMismatch`, `OverLimit`, `PowerOverCapacity` > 100%, `RequiresBuild`): يمنع الطلب (`canOrder = false` و`/builder/quote` يرد `409`).
- **المواصفات الناقصة:** غياب المواصفة أو نص فواصل فارغ أو PSU بقيمة `0W` لا يخلق تعارضًا كاذبًا (`P05-BUG-17`).
- **«عدّل فيها» (`GET /api/v1/builder/from-build/{code}`):** إذا كانت التجميعة الجاهزة تضم أكثر من قطعة من نفس الموديل والمخزون الحر أقل، يُوضع المتاح في `evaluation.parts` والفائض في `unmatched` بدل إنتاج كمية غير متاحة (`P05-BUG-18`).
- **الروابط المحفوظة والمعرض وطابور المراجعة (`P05-BUG-19`):** إذا أُزيل قسم قطعة محفوظة من المجمّع لاحقًا (`ShowInBuilder = false`)، لا ينهار `/saved/{token}` ولا `/community` ولا `/admin/customer-builds`؛ بل تُدرَج القطعة في `missingCodes` مع `canOrder = false`.
- **الانتقال من المجمّع إلى السلة:** عند الضغط على «أضف التجميعة للسلة»، تحتفظ الواجهة بـ `code`, `quantity`, `priceOption`, `unitPrice` لكل سطر من `evaluation.parts` وتستدعي `POST /api/v1/store/cart/evaluate` قبل التأكيد لالتقاط أي تغيّر فوري في السعر أو العرض أو التوفر أو شرط الباقة (`DEC-06`).

---

## 5. ملحق القرارات التجارية (عقود مستقرة — `P05-DEC-01` .. `P05-DEC-05`)

> جميع الإضافات أدناه **متوافقة خلفيًا 100%** (حقول اختيارية بقيم افتراضية واضحة، ومساران إداريان جديدان لاعتماد العروض الأقل من التكلفة). يمكن لـ Codex العمل بالتوازي فورًا اعتمادًا على `packages/api-client/openapi.v1.json` و`schema.d.ts`.

### 5.1 `P05-DEC-01` — عروض الكاشير (POS) وحارس تغيّر السعر

- **تطبيق العرض تلقائيًا في POS:**
  - في `POST /api/v1/admin/retail/pos/preview` و`POST /api/v1/admin/retail/pos/sales`:
    - عندما يكون `items[].salePrice == null` (لم يُدخل الكاشير سعرًا يدويًا)، يُطبِّق الخادم تلقائيًا أفضل عرض رسمي نشط ومؤهل للقطعة أو التجميعة (متجاوزًا الكاش)، ويُجمّد لقطة `DEC-02` على سطر الطلب والفاتورة.
    - عندما يُدخل الكاشير `salePrice` يدويًا، يغلب السعر اليدوي ولا تُسجَّل لقطة عرض رسمي زائفة.
    - **إعفاء خصم العرض الرسمي من سقف خصم الموظف (`PosMaxDiscountPercent`):** يُقاس سقف خصم الموظف على **الخصم اليدوي/الإضافي فقط (`staffDiscount`)** منسوبًا إلى الإجمالي بعد العرض (`linesTotal - offerDiscountTotal`)، وتبقى الأسعار اليدوية والخصومات الإضافية خاضعة لصلاحية `Sales.OverrideMinimumPrice` وحماية التكلفة.
- **حقول جديدة اختيارية في `PosSaleRequest`:**
  - `expectedSubtotal?: number | null` — آخر `subtotal` من `PosPreview` (يحمي من انتهاء العرض أو تغيّره أثناء البيع؛ عند التفاوت يرد `409 Conflict` بكود `PRICE_CHANGED` مع `expectedSubtotal` و`actualSubtotal`).
  - `expectedCouponDiscount?: number | null` — آخر خصم كوبون متوقع (عند تغيّره بعد تعديل الهاتف أو انتهاء الكوبون يرد `409 PRICE_CHANGED` مع `expectedCouponDiscount` و`actualCouponDiscount`).
  - `previousPhone?: string | null` — رقم الهاتف السابق في شاشة POS ليُعيد الخادم تقييم الكوبون ويُبلغ الواجهة بسبب التغيير وضرورة إعادة التأكيد.
- **حقول جديدة في `PosPreview` و`PosPreviewLine`:**
  - `PosPreview`:
    - `offerDiscountTotal: number` (مجموع خصومات العروض الرسمية فقط).
    - `staffDiscount: number` (الخصم اليدوي/الإضافي فقط؛ لاحظ `discount == offerDiscountTotal + staffDiscount`).
    - `evaluatedPhone?: string | null` (رقم الهاتف الموحّد الذي جرى عليه التقييم).
    - `couponChanged: boolean`, `couponChangeReason?: string | null`, `requiresConfirmation: boolean`.
  - `PosPreviewLine`:
    - `offerUnitPrice?: number | null`, `offerDiscountAmount?: number | null`, `offerId?: string | null`, `offerTitleAr?: string | null`, `offerTitleEn?: string | null`, `offerEndsAtUtc?: string | null`.
  - **عدم كشف التكلفة (`P05-DEC-03`):** عند غياب صلاحية `Inventory.ViewCosts` تكون `cost = null`, `costTotal = null`, `profit = null`, `partnerShares = null`, **`belowCost = false` دائمًا**، ولا تُعاد أي رسالة تحذير تذكر «التكلفة» — وإنما رسالة عامة (`The final price is below the allowed minimum price.`) إذا مُنع السعر لغياب `Sales.OverrideMinimumPrice`.

```json
// مثال استجابة POST /api/v1/admin/retail/pos/preview مع عرض نشط + خصم موظف ضمن الحد
{
  "lines": [
    {
      "name": "RTX 4060",
      "code": "MA-0042",
      "quantity": 1,
      "shownPrice": 15000,
      "salePrice": 13200,
      "cost": null,
      "belowCost": false,
      "offerUnitPrice": 13500,
      "offerDiscountAmount": 1500,
      "offerId": "019...",
      "offerTitleAr": "عرض نهاية الأسبوع",
      "offerTitleEn": "Weekend Offer",
      "offerEndsAtUtc": "2026-12-21T22:00:00Z"
    }
  ],
  "linesTotal": 15000,
  "discount": 1800,
  "offerDiscountTotal": 1500,
  "staffDiscount": 300,
  "subtotal": 13200,
  "deliveryFee": 0,
  "total": 13200,
  "evaluatedPhone": "01012345678",
  "couponChanged": false,
  "couponChangeReason": null,
  "requiresConfirmation": false
}
```

---

### 5.2 `P05-DEC-02` — نطاق العروض (المعتمد والمؤجَّل)

- **المعتمد حاليًا فقط:** العروض المحددة زمنيًا على **المنتجات (`Product` / `StockItem`)** و**التجميعات الجاهزة (`Assembly`)** فقط.
- **مؤجَّل (غير مُنفَّذ حاليًا — لا تُعرض له واجهة تشغيلية الآن):**
  - عروض القسم (`Category` offers)
  - عروض المتجر بالكامل (`StoreWide` offers)
  - حد الكمية للعرض (`MaxQuantity` cap)
  - استهداف القناة لكل عرض (القنوات تشترك في العروض النشطة)

---

### 5.3 `P05-DEC-03` — الخصومات، منع تداخل الكوبون، حماية التكلفة، واعتماد المالك للعرض الأقل من التكلفة

1. **أفضل سعر للعميل وعدم رفع السعر الأرخص:**
   - عند وجود أكثر من عرض نشط على نفس الصنف/المنتج يُختار أقل سعر مؤهل.
   - لا يرفع العرض أبدًا سعر `InBuild` أو `WithBoard` إذا كانا بالفعل أرخص من العرض.
2. **تداخل الكوبون مع العروض (`Coupon.allowWithOffers`):**
   - حقل جديد **`allowWithOffers: boolean`** (افتراضي **`false`**) في `CouponInput` (`POST/PUT /api/v1/admin/retail/coupons`) و`CouponView`.
   - عندما `allowWithOffers == false` (الافتراضي):
     - إذا كانت **كل** سطور السلة/الطلب عليها عروض نشطة → يُرفض الكوبون بكود جديد **`NotCombinableWithOffers`**.
     - في **السلة المختلطة** (بعض السطور عليها عروض وبعضها بدون عروض) → تُستبعد سطور العروض، ويُحسب `minOrderTotal` والخصم والتوزيع على السطور غير المشمولة بعرض فقط، ويعود في `CouponCheckView`: `eligibleSubtotal` و`excludedOfferLinesCount > 0`.
   - في `POST /api/v1/store/coupons/check` أُضيفت حقول اختيارية: `channel?: "Online" | "Store"`, `hasOfferItems?: boolean`, `eligibleOrderTotal?: number | null`.
3. **حماية تكلفة كل قطعة دون كشف التكلفة:**
   - بعد توزيع جميع الخصومات (العروض + خصم الموظف + الكوبون) وبحدود التقريب بالقرش (`AllocationMath.AllocateEqual`)، لا يُسمح بهبوط أي قطعة تحت تكلفتها (أو تحت سعر العرض الأقل من التكلفة المعتمد لها).
   - إذا تجاوز خصم الكوبون الهامش الآمن الكلي للسطور المؤهلة → **لا يُقصّ الكوبون إلى هامش التكلفة** (لأن ذلك يفضح التكلفة بدقة القرش!) بل يُرفض بكود آمن للعميل: **`DiscountNotAllowed`** *(عرض رسالة عامة مثل: «لا يمكن تطبيق هذه القسيمة على الأصناف الحالية» دون أي إشارة للتكلفة أو هامش الربح)*.
   - في POS بدون `Sales.OverrideMinimumPrice`: يُمنع إتمام البيع بأقل من التكلفة أو زيادة الخصم فوق عرض أقل من التكلفة برد **`403 Forbidden`** برسالة عامة لا تذكر التكلفة.
4. **اعتماد المالك لعرض ترويجي بخسارة عن قصد (`OwnerOnly` + Step-Up + تدقيق):**
   - **الصلاحية الجديدة (`OwnerOnly`):** `Sales.ApproveBelowCostOffer` (تُمنح تلقائيًا لدور `Owner` في ترحيلة Identity `M71_ApproveBelowCostOfferPermission` ولا يمكن منحها لأي دور آخر).
   - **إنشاء/تعديل مسودة أقل من التكلفة:** مرّر `allowBelowCostDraft: true` في `OfferInput` / `OfferUpdateRequest` مع تاريخ انتهاء إلزامي `endsAtUtc` (مطلوب صلاحية `Sales.ApproveBelowCostOffer` وإلا `403 PERMISSION_REQUIRED`). أي تعديل على العرض يُلغي الاعتماد السابق تلقائيًا ويفرض معاينة واعتمادًا جديدين.
   - **معاينة الأثر قبل الاعتماد (للمالك فقط):**
     - `GET /api/v1/admin/content/offers/{id}/below-cost-preview` *(يتطلب `Sales.ApproveBelowCostOffer` + `Inventory.ViewCosts`، `no-store`)*
     - يُعيد `OfferBelowCostImpactView`: `offerId`, `rowVersion`, `startsAtUtc`, `endsAtUtc`, `hasBoundedWindow`, `alreadyApproved`, `scopeHash`, `totalAffectedUnits`, `totalMaxExposure`, `hasPartnerFinancedUnits`, و`items[]` (`targetId`, `itemKind`, `targetCode`, `targetName`, `basePrice`, `offerPrice`, `minUnitCost`, `maxUnitCost`, `availableUnits`, `affectedUnitsCount`, `minLossPerUnit`, `maxLossPerUnit`, `maxTotalExposure`, `partnerFinancedUnitsCount`).
     - *(تنبيه للواجهة: إذا كان `hasPartnerFinancedUnits == true` اعرض تنبيهًا واضحًا للمالك قبل التأكيد بأن هناك وحدات مموَّلة بشريك ضمن العرض).*
   - **اعتماد العرض بخسارة مع Step-Up:**
     - `POST /api/v1/admin/content/offers/{id}/approve-below-cost` *(يتطلب `Sales.ApproveBelowCostOffer` + رأس `X-Step-Up-Code`)*
     - جسم الطلب (`OfferBelowCostApprovalRequest`): `{ "reason": "تصفية موديل قديم (5 أحرف على الأقل)", "rowVersion": 1, "scopeHash": "<من المعاينة>" }`.
     - يجمّد الخادم: المدة (`endsAtUtc`)، السعر المعتمد، `scopeHash`، ومعرّفات الوحدات المتاحة لحظة الاعتماد (`approved_unit_ids`)، ويسجّل حدثًا في `security_audit_events` (`Offer.BelowCostApproved`) + سجل التدقيق التجاري (`audit_entries`).
   - **النشر:** محاولة نشر عرض يحتوي أصنافًا أقل من التكلفة بدون اعتماد صالح (أو بعد تعديل العرض/تكاليفه) تُرفض بـ **`400 Bad Request`** بكود **`BELOW_COST_APPROVAL_REQUIRED`**.
   - **حقول جديدة على `OfferView`:** `belowCostApproved`, `belowCostApprovedByUserAccountId`, `belowCostApprovedAtUtc`, `belowCostApprovalReason`, `belowCostScopeEndsAtUtc`.
   - **حدود الاستثناء الصارمة:** الاستثناء محصور بالعرض والمدة والوحدات المجمَّدة فقط — لا ينتقل لوحدات مستلمة لاحقًا (Restock)، ولا لكوبون، ولا لخصم موظف إضافي.

---

### 5.4 `P05-DEC-04` — الضيف، البريد الاختياري، هوية الكوبون، وتغيير الهاتف

- **الضيف والبريد الاختياري:**
  - الشراء كضيف (`POST /api/v1/orders`) وتقييم السلة (`POST /api/v1/store/cart/evaluate`) وفحص الكوبون (`POST /api/v1/store/coupons/check`) متاحة جميعها **دون تسجيل دخول**، و`customer.email` اختياري تمامًا (`null` أو فارغ مقبول)، ولا يُنشأ أي حساب تلقائي للضيف.
- **قواعد تكرار الكوبون (`OncePerCustomer`):**
  - يتم توحيد الهاتف المصري تلقائيًا (`010...`, `+20 10...`, `+20 010...`, `0020 10...`, `0020 010...` → `010...`).
  - **الضيف وPOS:** التحقق بالهاتف الموحد فقط. في POS لا يُستخدم حساب الكاشير/الموظف أبدًا كهوية عميل (وفي `/store/coupons/check` مرّر `channel: "Store"` عند الاستدعاء من POS).
  - **العميل المسجّل دخوله على المتجر:** يُضاف التحقق من `userAccountId` بجانب الهاتف الموحد — ويكفي تطابق الهاتف **أو** حساب العميل لرد `AlreadyUsed`.
- **تغيير الهاتف أثناء البيع قبل التأكيد:**
  - أُضيفت في `CartEvaluateRequest` الحقول الاختيارية: `previousPhone`, `expectedSubtotal`, `expectedCouponDiscount`, `expectedCouponCode`، وفي `CheckoutRequest` الحقل الاختياري: `expectedCouponDiscount`.
  - عند تغيير الهاتف في شاشة Checkout أو POS: يجب على الواجهة **إلغاء صلاحية معاينة الكوبون السابقة فورًا** واستدعاء `/store/cart/evaluate` أو `/admin/retail/pos/preview` مع تمرير `previousPhone` و`expectedCouponDiscount` و`expectedSubtotal` حتى لو لم تتغير السطور أو إجمالي السلع!
  - يعيد الخادم في `CartEvaluationView` و`PosPreview`:
    - `evaluatedPhone`: الهاتف الموحّد الذي تم التقييم عليه.
    - `couponChanged`: `true` عند إعادة التقييم بسبب تغيّر الهاتف أو تغيّر نتيجة/خصم الكوبون.
    - `couponChangeReason`: كود السبب (`AlreadyUsed`, `NotCombinableWithOffers`, `DiscountNotAllowed`, `BelowMinimum`, `Expired`, `DiscountUpdated`, `ReevaluatedForPhone`, ...).
    - `requiresCustomerConfirmation` / `requiresConfirmation`: `true` إذا تغيّر المبلغ الصافي أو رُفض الكوبون — فتطلب الواجهة إعادة تأكيد العميل/الكاشير قبل الإرسال النهائي.
  - لا تعدّل شاشة البيع تلقائيًا بيانات `UserAccount` أو أي طلب مكتمل سابق.

---

### 5.5 `P05-DEC-05` — سعر القطعة مع اللوحة الأم (1:1) + هرمية التسميات وخيارات السعر

#### أ) قاعدة `WithBoard` بنسبة 1:1
- في المتجر الإلكتروني (`Cart`, `Checkout`, `Quote`): يشترط كل عدد مستفيد من `WithBoard` وجود **لوحة أم مؤهلة فعلية** (من قسم `BOARD` أو فروعه النشطة، وغير مسعّرة بنفسها `WithBoard`) في نفس الطلب بنسبة **1:1**.
- **في `POST /api/v1/store/cart/evaluate`:**
  - حقول جديدة على `CartEvaluationView`: `withBoardConditionLost: boolean`, `qualifyingBoardCount: number`.
  - أكواد أسباب جديدة:
    - `lines[].reasons[]` ← **`WithBoardConditionLost`**: الكمية غير المغطاة باللوحات أُعيد تسعيرها إلى `Alone` (وإذا كانت الكمية مغطاة جزئيًا — مثلًا كمية `3` مع لوحة واحدة — ينقسم السطر إلى سطر مغطّى `quantity: 1` بسعر `WithBoard` + سطر غير مغطّى `quantity: 2` بسعر `Alone` مع `reasons: ["WithBoardConditionLost", "PriceChanged"]`).
    - `removedLines[].reason` ← **`RemovedWithBoardOnly`**: الصنف غير مسموح ببيعه منفردًا (`Alone = false`) ولا توجد لوحة أم تغطي كميته، فتُزال الكمية غير المغطاة مع سبب واضح.
  - عند أي تغيير مماثل تصبح `hasChanges = true` و`requiresCustomerConfirmation = true`.
- **في `POST /api/v1/orders` و`POST /api/v1/store/quote`:**
  - إذا وصل طلب يحوي كمية `WithBoard` أكبر من عدد اللوحات المؤهلة في نفس الطلب → يرفض الخادم بـ **`400 Bad Request`**:
    ```json
    {
      "status": 400,
      "code": "WITH_BOARD_CONDITION_LOST",
      "requiredBoards": 2,
      "availableBoards": 1
    }
    ```
  - وإذا تغيّر الإجمالي عن `expectedSubtotal` → **`409 PRICE_CHANGED`**.

#### ب) هرمية تسميات الأسعار بالعربية والإنجليزية وخيارات التفعيل/الإيقاف
- **الأولوية الحتمية:** **المنتج (`StockItem.priceLabels`) ← القسم (`Category` من الفرع إلى الأصل) ← إعداد المتجر العام (`SalesSettings`) ← الافتراضي في الواجهة (`null`)**.
- **تغيير التسميات لا يغيّر أي قاعدة تجارية** (`Alone` / `WithBoard 1:1` / `InBuild CPU+BOARD` تبقى كما هي بالضبط).
- **في لوحة التحكم (`StockItemAdminView` و`PUT /api/v1/admin/retail/stock-items/{id}`):**
  - أُضيف في `StockItemUpdateRequest`:
    - `priceLabels?: PriceTierLabels | null` (`{ aloneAr, aloneEn, withBoardAr, withBoardEn, inBuildAr, inBuildEn }` — بحد أقصى 60 حرفًا نصًا عاديًا؛ إرسال `null` أو حقول فارغة يعيد المنتج صراحةً للتسمية الموروثة!).
    - `priceOptions?: ItemPriceOptions | null` (قائمة بالفعل؛ إرسال `{ alone, withBoard, inBuild }` يفصل المنتج ويتجاوز إعداد القسم حتى لو عطّل القسم خيارًا؛ إرسال `null` يعيد المنتج صراحةً لإعداد القسم!).
  - أُضيفت في `StockItemAdminView` حقول التمييز بين الموروث والمخصّص (وتنطبق على جميع وحدات الصنف):
    - `effectivePriceOptions: ItemPriceOptions` + `priceOptionsInherited: boolean`
    - `priceLabels?: PriceTierLabels | null` *(تخصيص المنتج فقط — `null` إذا كان موروثًا)*
    - `inheritedPriceLabels?: PriceTierLabels | null` *(القيمة الموروثة من القسم ← المتجر)*
    - `effectivePriceLabels?: PriceTierLabels | null` *(القيمة الفعلية النهائية المعروضة للعملاء)*
    - `priceLabelsSource: "Item" | "Category" | "Store" | "Default"`
- **في واجهة العميل (الكتالوج، صفحة المنتج، السلة، والمجمّع):**
  - أُضيف الحقل الاختياري **`priceLabels?: PriceTierLabels | null`** على:
    - `StoreItemCard` (`GET /api/v1/store/items`, `/cards`)
    - `StoreItemDetail` (`GET /api/v1/store/items/{key}`)
    - `CartEvaluatedLineView` (`POST /api/v1/store/cart/evaluate`)
    - `BuilderItemView` (`POST /api/v1/builder/options`, `/check`, `/saved/{token}`, `/from-build/{code}`)
  - عند عرض أسماء خيارات السعر، تستخدم الواجهة الحقل المناسب للّغة من `priceLabels` (`*Ar` في `/ar` و`*En` في `/`) وترجع للنص الافتراضي في `messages/{ar,en}.json` إذا كان الحقل `null`.

### 5.6 التوافق مع البيانات القديمة + ملاحظات خارج النطاق للتنسيق مع Codex

1. **البيانات القديمة (ترحيلات `M71` Identity + `M77` Storefront + `M83` Retail):**
   - كل الكوبونات القديمة تأخذ افتراضيًا `allow_with_offers = false` (لا تتداخل مع العروض إلا إذا فعّلها المالك صراحةً).
   - كل العروض القديمة تأخذ `below_cost_approved = false` و`allow_below_cost = false` (لا استثناءات قديمة).
   - كل أصناف المخزون القديمة تأخذ `price_labels = NULL` (ترث بسلاسة من القسم ← المتجر ← الافتراضي).
2. **مراجعة إضافة كميات لنفس الصنف ومنع تكرار الموديلات (خارج نطاق Phase 05 — للتنسيق مع Codex وPhase 03/04):**
   - **`POST /api/v1/admin/retail/stock-items/{id}/restock`** يدعم حاليًا بالكامل إضافة كميات (`1..1000`) من قطع `New` إلى نفس `StockItem` (`MA-xxxx` واحد، نفس التسميات والصفحة، مع تكلفة شراء وسيريال مستقل لكل وحدة، مع قفل تزامن للسيريالات `pg_advisory_xact_lock`، ورفض `409` للقطع `Used`).
   - **فجوة موثّقة خارج نطاق Phase 05 (تتعلق بـ Purchasing / Stock Import — لا نعدّلها هنا):**
     - عند استلام فاتورة شراء جديدة (أو الدفعة الثانية من استلام جزئي `DEC-12`) أو الاستيراد من Excel (`StockImportService`)، ينشئ `InventoryUnitService.ReceiveAsync` حاليًا `StockItem` جديدًا (`MA-xxxx` وslug `-2`) بدل الدمج في `StockItem` قائم لأن `PurchaseLine` لا يحمل `TargetStockItemId` (يحمل `CopyPhotosFromItemId` فقط). يُوصى في تنسيق لاحق بدعم اختيار `TargetStockItemId` صريحًا في شاشة الاستلام/المشتريات لدمج دفعات `New` المطابقة دون تكرار صفحات الموديل.
3. **قائمة مختصرة لما يحتاجه Codex الآن (يمكنه البدء فورًا بالتوازي):**
   - تشغيل `npm run generate -w @mas/api-client` (تم تحديث `openapi.v1.json` و`schema.d.ts` بالفعل).
   - **POS (`ADM-POS`):** عرض شارة العرض التلقائي من `PosPreviewLine.offer*`، عرض `offerDiscountTotal` منفصلًا عن `staffDiscount`، تمرير `expectedSubtotal`, `expectedCouponDiscount`, `previousPhone`، ومعالجة `409 PRICE_CHANGED` و`couponChanged`/`requiresConfirmation`.
   - **إدارة العروض:** إضافة تدفق اعتماد المالك (`below-cost-preview` ← عرض الأثر وتحذير الشريك ← Step-Up `approve-below-cost`) وإظهار `belowCostApproved*` للمالك فقط (`Sales.ApproveBelowCostOffer`).
   - **إدارة الكوبونات:** إضافة مفتاح «السماح بالتداخل مع العروض» (`allowWithOffers`, افتراضي `false`) وترجمة الأكواد الجديدة `NotCombinableWithOffers` و`DiscountNotAllowed`.
   - **السلة والدفع (`A09`):** إعادة استدعاء `/store/cart/evaluate` فور تغيير رقم الهاتف (مع `previousPhone` و`expectedCouponDiscount` و`expectedSubtotal`)، دعم أسباب `WithBoardConditionLost` و`RemovedWithBoardOnly`، معالجة `400 WITH_BOARD_CONDITION_LOST`، وعدم إلزام الضيف بالبريد الإلكتروني أو تسجيل الدخول.
   - **إدارة الأصناف والواجهة (`A08`/`A09`/`A03`):** إظهار التسميات الهرمية (`priceLabels`, `inheritedPriceLabels`, `effectivePriceLabels`, `priceLabelsSource`, `effectivePriceOptions`, `priceOptionsInherited`) مع زر صريح للرجوع للموروث (`null`)، واستخدام `priceLabels` في بطاقات وصفحة المنتج والسلة والمجمّع.

---

## 6. تحديثات عقود دفعة الإصلاح بعد التحقق المستقل (`repair-01` — 2026-12-19)

> تُضاف هنا التغييرات العقدية المستقرة فور الانتهاء من كل باقة إصلاح ليبدأ Codex ربطها بالواجهة بالتوازي دون انتظار نهاية الدفعة.

### 6.1 الباقة 1 (`P05-QA-01` & `01b` — عقد مستقر) — قفل `scopeHash` الإلزامي والتحقق وقت الاعتماد والنشر

- **المسارات المعنية:**
  - `GET /api/v1/admin/content/offers/{id}/below-cost-preview` *(لا تغيير في شكل الاستجابة؛ أصبح `scopeHash` مرتبطًا بنسخة المسودة `rowVersion` + تعريف العرض + جميع الوحدات المتاحة/المحجوزة للتجميعة + تكاليفها + تمويل الشركاء + إجمالي الخسارة القصوى، وأصبح `alreadyApproved` يعكس مطابقة النطاق الحي بالكامل وينقلب إلى `false` فور أي تغيّر في المخزون/التكاليف/الشريك)*
  - `POST /api/v1/admin/content/offers/{id}/approve-below-cost` *(يتطلب `Sales.ApproveBelowCostOffer` + `X-Step-Up-Code`)*
  - `POST /api/v1/admin/content/offers/{id}/publish` *(يتطلب `System.StoreSettings`)*
- **حقل `scopeHash` أصبح إلزاميًا في `OfferBelowCostApprovalRequest`:**
  ```json
  {
    "reason": "تصفية آخر الوحدات قبل الجيل الجديد",
    "rowVersion": 1,
    "scopeHash": "<القيمة الأخيرة العائدة من below-cost-preview>"
  }
  ```
- **أكواد الخطأ الجديدة والمحدّثة (ProblemDetails):**
  1. **`400 Bad Request` + `code: "BELOW_COST_PREVIEW_REQUIRED"`** على `POST /approve-below-cost`:
     - عند إرسال `scopeHash` فارغًا أو غائبًا.
     - **تصرف الواجهة:** منع إرسال الاعتماد قبل نجاح `GET /below-cost-preview` وإرفاق `impact.scopeHash` و`impact.rowVersion` دائمًا.
  2. **`409 Conflict` + `code: "BELOW_COST_SCOPE_CHANGED"`** على **كلٍ من** `POST /approve-below-cost` **و** `POST /publish`:
     - مثال الاستجابة على `/approve-below-cost`:
       ```json
       {
         "status": 409,
         "title": "The offer or its unit costs changed since you previewed the impact. Reload the preview and approve again.",
         "code": "BELOW_COST_SCOPE_CHANGED"
       }
       ```
     - مثال الاستجابة على `/publish` *(يحدث عند وصول وحدات جديدة أو ارتفاع/تغيّر تكلفة وحدة أو تغيّر شريك بعد الاعتماد وقبل النشر، حتى لو لم تتغير `rowVersion` للعرض)*:
       ```json
       {
         "status": 409,
         "title": "The offer's approved below-cost scope, available units, unit costs, or partner financing changed after approval. Reload the below-cost impact preview and approve again before publishing.",
         "code": "BELOW_COST_SCOPE_CHANGED"
       }
       ```
     - **تصرف الواجهة:** عند `409` بكود `BELOW_COST_SCOPE_CHANGED` في شاشة العروض (`OfferActions` / `CostApproval`)، أعد تحميل قائمة العروض وافتح/حدّث `GET /below-cost-preview` فورًا واعرض رسالة واضحة للمالك بضرورة مراجعة الأثر المحدّث وإعادة الاعتماد بـ Step-Up قبل النشر (تختلف عن `400 BELOW_COST_APPROVAL_REQUIRED` التي تعني عدم وجود اعتماد أصلًا).
  3. **`400 Bad Request` + `code: "BELOW_COST_APPROVAL_REQUIRED"`** على `POST /publish`:
     - تبقى كما هي عندما لا يكون العرض معتمدًا أصلًا (`belowCostApproved == false`).
- **التوافق مع البيانات القديمة:**
  - العروض المنشورة مسبقًا ذات تنسيق `approved_unit_ids` القديم (`Guid[]`) تظل مقروءة بسلاسة مع حماية التكلفة عبر `approved_unit_cost_snapshot`.
  - المسودات المعتمدة بالبصمة القديمة قبل الإصلاح ستُرفض عند `/publish` بـ `409 BELOW_COST_SCOPE_CHANGED` لإلزام إعادة المعاينة والاعتماد بالبصمة الكاملة الجديدة.
- **ملاحظة مزامنة OpenAPI:** ستُحدَّث `packages/api-client/openapi.v1.json` و`schema.d.ts` في خطوة مزامنة العقود لجعل `scopeHash` ضمن `required` في `OfferBelowCostApprovalRequest` *(الواجهة الحالية في `offer-rules.ts` ترسل `scopeHash` بالفعل)*.

### 6.2 الباقة 2 (`P05-QA-02` — عقد مستقر) — رفض تأكيد الطلب الأونلاين عند تعارض التكلفة أو انتهاء نطاق العرض المعتمد

- **المسار المعني:** `POST /api/v1/admin/retail/orders/{id}/status` *(عند الانتقال `New → Confirmed` لطلب `channel == "Online"`)*
- **شكل الطلب:** بدون أي تغيير (`{ "status": "Confirmed", "rowVersion": 1, "notes": "..." }`).
- **الاستجابة عند التعارض (`409 Conflict` ProblemDetails — لا تسريب لأي أرقام تكلفة):**
  ```json
  {
    "status": 409,
    "title": "Cannot confirm this order because the available units no longer qualify for the order's priced offer or minimum price.",
    "code": "ORDER_CONFIRMATION_COST_CONFLICT",
    "orderId": "019...",
    "orderItemIds": ["019..."]
  }
  ```
- **ضمانات الخادم عند `409 ORDER_CONFIRMATION_COST_CONFLICT`:**
  1. تتراجع المعاملة بالكامل: يبقى الطلب في حالة `New` بنفس `rowVersion` ونفس `subtotal` (لا يوجد رفع صامت للسعر).
  2. لا تُحجز أي وحدة مخزون، ولا يُسجّل أي قيد مكوّن أو حدث، ولا يُستهلك أي استخدام إضافي للكوبون.
  3. إذا أُفرج لاحقًا عن وحدة مؤهلة (مثل إلغاء طلب آخر حجز الوحدة المعتمدة)، ينجح إعادة إرسال `POST /status` (`Confirmed`) تلقائيًا بـ `200 OK`.
- **تصرف الواجهة المطلوب (شاشة تفاصيل الطلبات `OrderStatusActions` / `use-order-action`):**
  - عند استلام `409` بكود `ORDER_CONFIRMATION_COST_CONFLICT`: عرض رسالة واضحة بالعربية/الإنجليزية من `title` (مترجمة تلقائيًا عند طلب العربية) تُنبه الموظف بأن الوحدات المتاحة حاليًا لم تعد مؤهلة لسعر العرض أو الحد الأدنى المعتمد للطلب (مع تمييز السطور الواردة في `orderItemIds` إن أمكن)، ثم إعادة تحميل تفاصيل الطلب ليقرر الموظف إلغاء الطلب والتواصل مع العميل أو إعادة المحاولة بعد توافر الوحدة المؤهلة — دون أي تعديل صامت لسعر الطلب.

### 6.3 الباقتان 3 و4 (`P05-QA-03`, `P05-QA-04`, `OBS-02` — عقود مستقرة بدون تغيير كاسر في المخطط)

- **PC Builder (`POST /api/v1/builder/check` و`POST /api/v1/builder/options`):**
  - لا تغيير في شكل الطلب أو الاستجابة؛ أصبحت العروض متعددة الوحدات تُقيَّم على أول `quantity` وحدة FIFO الفعلية بنفس منطق `/builder/quote` و`/store/cart/evaluate` و`/orders`، فتتطابق الأسعار والإجماليات 100% بين جميع الشاشات.
- **تقييم السلة (`POST /api/v1/store/cart/evaluate`):**
  - لا تغيير في شكل الطلب أو الاستجابة.
  - عند اجتماع تقليص الكمية لحد المخزون مع التقسيم الجزئي لـ `WithBoard` (مثلاً طلب `3` مع توافر `2` ولوحة أم `1`):
    - يظل مجموع `quantity` للسطرين مساويًا للكمية الفعلية (`2` دون مضاعفة الكمية أو الخصم).
    - يظل مجموع `requestedQuantity` عبر السطور (الباقية والمحذوفة إن وُجدت) مساويًا للكمية المطلوبة الأصلية (`3`).
    - يُحفظ السبب `QuantityReduced` بجانب `WithBoardConditionLost` و`PriceChanged` على الشريحة غير المغطاة (أو على الشريحة المغطاة الباقية إن كان `Alone` معطّلًا وأُزيلت الشريحة غير المغطاة).
  - **إصلاح `OBS-02`:** عند فقدان شرط `InBuild` فقط لصنف لا يدعم `Alone` وبدون وجود لوحة أم في السلة (إزالة `RemovedBundleOnly`)، لم يعد الخادم يرفع `withBoardConditionLost = true` خطأً، بل يرفع `bundleConditionLost = true` فقط، فتظهر للعميل رسالة فقدان التجميعة فقط دون بانر `WithBoard` زائد.

### 6.4 السياسات المالية المعتمدة (`P05-FIN-01` .. `P05-FIN-03` — أثر محدود ومتوافق خلفيًا)

- **`P05-FIN-01` (خسارة العرض الترويجي على وحدة مموَّلة بشريك):**
  - في `POST /api/v1/admin/retail/pos/preview` وعند إتمام الطلب (`POST /complete`): إذا كانت الوحدة مموَّلة بشريك وبيعت ضمن عرض رسمي معتمد أقل من التكلفة، يتحمل المتجر 100% من الخسارة الترويجية ويعود نصيب الشريك `0` (حتى لو كان `LossSharingEnabled = true`) دون قيد استرداد سلبي على الشريك، وتظل الخسائر العادية على قواعدها.
  - **ملاحظة نص التنبيه في `CostApproval` (`hasPartnerFinancedUnits == true`):** التنبيه للمالك يظل مفيدًا ليوضح وجود وحدات مموَّلة بشريك وأن المتجر سيتحمّل كامل الخسارة الترويجية ما لم يُبرم اتفاق صريح منفصل *(ولا يوجد حاليًا حقل في النظام لتسجيل اتفاق خسارة ترويجية خاص بالشريك)*.
- **`P05-FIN-02` (المرتجع الجزئي الذي يكسر `MinOrderTotal` أو `WithBoard` أو `InBuild`):**
  - دون أي تغيير في العقد؛ سقف الاسترداد يظل صافي المدفوع الفعلي للوحدة بعد نصيبها من الخصومات دون إعادة تسعير باقي الطلب أو استرداد خصومات أو رد مزدوج.
- **`P05-FIN-03` (عمولة البيع الثابتة `SaleFixedAmount`):**
  - دون أي تغيير في عقود العمولات (`GET /api/v1/admin/retail/commissions/beneficiaries/{id}/statement` و`POST .../payouts`): أصبحت عمولة `SaleFixedAmount` تستحق تلقائيًا عند اكتمال البيع والتحصيل بالكامل معًا (`Completed` + `Paid`) — حتى لو بيع الصنف في عرض أقل من التكلفة — وتُعكس تلقائيًا عند مرتجع العميل (`Reversed` قبل الصرف، و`ReversedAfterPayoutReview` بعد الصرف) دون مساس بعمولات النسبة أو الشراء.
