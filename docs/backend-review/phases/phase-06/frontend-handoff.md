# متطلبات وملاحظات تسليم الواجهة الأمامية لـ Codex — Phase 06 Frontend Handoff

**20 ديسمبر 2026، مراجعة محلية بعد تقرير High.** يسبق هذا التحديث أي وصف سابق مخالف. يعيد `ReturnView` حقل `canReject` منطقيًا إلزاميًا. يتطلب ظهور الرفض صلاحية `Sales.ProcessReturn` وحالة `PendingInspection` وقيمة `true` صريحة. لا نستنتج إمكانية الرفض من التصنيف أو المبلغ. إذا غاب الحقل نخفي الرفض ونترك الفحص. يظل الخادم صاحب القرار الأخير بعد قفل الطلب. لم تتغير نقطة نهاية التحصيل النقدي.

- **المرحلة:** Phase 06 — الطلبات الأونلاين والحجز الذري والشحن والعربون والحالات والإلغاء والتتبع وبريد الطلب
- **تاريخ آخر تحديث:** 2026-12-20 · [إصلاح الملحق الأول](repair-01.md) محليًا، بانتظار إعادة التحقق المستقلة.
- **حالة العقد و`@mas/api-client`:** `packages/api-client/openapi.v1.json` و`packages/api-client/src/generated/schema.d.ts` مُحدَّثان ومتطابقان بعد **الباقة 4** (`ApiContractTests 4/4 PASS`, `tsc --noEmit 0`, `node --test 5/5 PASS`).

---

## §1. الباقة 1 — عقد الطلب الأونلاين ومنع التكرار (`POST /api/v1/orders` و`POST /api/v1/store/cart/evaluate`)

### 1.1 ما تغيّر في العقد (متوافق 100% مع السابق — Additive Only)
- **`POST /api/v1/orders` (`CheckoutRequest`):**
  - أُضيف حقل اختياري جديد في جسم الطلب: `idempotencyKey?: string | null` (بحد أقصى `128` حرفًا، بدون محارف تحكم).
  - يدعم المسار أيضًا ترويسة HTTP اختيارية **`Idempotency-Key`** (إذا غاب `idempotencyKey` من الجسم تُستخدم الترويسة؛ وإن أُرسلا معًا بقيمتين مختلفتين يُرد `400 Bad Request`).
  - **ملاحظة التوافق:** الطلبات التي لا ترسل مفتاحًا تستمر بالعمل كما كانت دون كسر أي عميل قديم.
- **`POST /api/v1/store/cart/evaluate`:**
  - أصبح يحترم `ShippingSettings.PickupEnabled == false` ويعيد `400 Bad Request` برسالة `"Pickup from the store is not available."` (بالعربية: `"الاستلام من المتجر غير متاح."`) عند تمرير `fulfillmentMethod: "Pickup"` — تطابقًا تامًا مع `GET /api/v1/storefront/checkout-quote` و`POST /api/v1/orders`.
- **`POST /api/v1/orders` توحيد أخطاء التحقق:**
  - عند تمرير `fulfillmentMethod` غير صالح حتى مع تعطيل الاستلام من الفرع، يُرد `400` برسالة `"Fulfillment must be Delivery or Pickup."`.
  - عند تمرير محافظة غير معروفة مع `Delivery`، يُرد `400` برسالة `"Choose the governorate for delivery."` مطابقةً لـ `/store/cart/evaluate`.
  - رُفع تدقيق `customer.email` لرفض الصيغ الفاسدة مثل `bad@@example.com` أو `user@nodot` برمز `400` بدل قبولها ثم فشل الإرسال لاحقًا.

### 1.2 أمثلة النجاح والخطأ و`409` وسلوك إعادة المحاولة
- **طلب جديد (`200 OK`) وإعادة المحاولة عند انقطاع الاستجابة (`200 OK`):**
  ```json
  // Request POST /api/v1/orders (optional header: Idempotency-Key: <uuid>)
  {
    "customer": { "name": "Ahmed Hassan", "phone": "+20 100 123 4567", "phoneHasWhatsApp": true, "email": "buyer@example.com" },
    "fulfillmentMethod": "Delivery",
    "address": { "governorate": "C", "area": "Nasr City", "street": "Abbas St", "building": "Bldg 4", "landmark": null },
    "paymentMethod": "CashOnDelivery",
    "items": [{ "code": "MA-0001", "quantity": 1, "priceOption": "Alone" }],
    "termsAccepted": true,
    "couponCode": "ONCE100",
    "expectedSubtotal": 1900,
    "expectedCouponDiscount": 100,
    "idempotencyKey": "chk_0195a2b3-c4d5-7e6f-8a9b-0c1d2e3f4a5b"
  }
  ```
  - عند إعادة إرسال الطلب نفسه (متوازيًا أو بعد انقطاع الشبكة) بنفس المفتاح ونفس الحمولة ونفس الجلسة/الحساب: يُعيد `200 OK` بنفس كائن `CustomerOrderView` (`id`, `reference`, `trackingToken`, `total`) دون إنشاء طلب ثانٍ أو رفض كوبون `OncePerCustomer` أو إرسال بريد مكرر.
- **تعارض مفتاح منع التكرار (`409 Conflict` — `IDEMPOTENCY_KEY_CONFLICT`):**
  - عند إعادة استخدام نفس `idempotencyKey` مع حمولة مختلفة (تعديل السلة/الهاتف/العنوان/الكوبون/الكمية) أو مع حساب مستخدم آخر / ضيف مختلف:
  ```json
  {
    "status": 409,
    "title": "This idempotency key was already used for a different order.",
    "code": "IDEMPOTENCY_KEY_CONFLICT"
  }
  ```
  *(بالعربية مع `Accept-Language: ar`: `"تم استخدام مفتاح منع التكرار هذا مسبقًا لطلب مختلف."` — ولا يُسرَّب أي رقم مرجعي أو `trackingToken` للطلب الأصلي.)*
- **تغيّر الأسعار (`409 PRICE_CHANGED`) وفقدان شروط التسعير (`400 BUNDLE_CONDITION_LOST` / `400 WITH_BOARD_CONDITION_LOST`):**
  - بقيت كما هي دون تغيير وتُبطل المعاملة بالكامل قبل حفظ المفتاح، بحيث يمكن للعميل مراجعة الأسعار وإعادة الإرسال بمفتاح جديد أو بنفس المفتاح بعد فشل محاولة لم تُحفظ.

### 1.3 ما يحتاجه Codex في `apps/web/` (نطاق `A09` / `checkout`)
1. توليد `idempotencyKey` (مثل `crypto.randomUUID()`) عند بدء محاولة إرسال الطلب وحفظه في حالة محاولة الإرسال (أو `sessionStorage` مرتبطة ببصمة السلة/النموذج)؛ عند حدوث خطأ شبكة / انقطاع استجابة وإعادة الضغط على «إعادة المحاولة»، يُرسل نفس المفتاح في `body.idempotencyKey` (أو ترويسة `Idempotency-Key`).
2. تدوير المفتاح (توليد مفتاح جديد) فور تعديل العميل لأي حقل في النموذج أو السلة أو الكوبون أو بعد استلام `409 PRICE_CHANGED` / `409 IDEMPOTENCY_KEY_CONFLICT`، وحذفه فور نجاح الطلب (`200 OK`) وتفريغ السلة.
3. معالجة `400` في `/store/cart/evaluate` عندما يكون `pickupEnabled === false` (إخفاء خيار الاستلام من الفرع أو تحويله لـ `Delivery` تلقائيًا).
4. التحقق مبكرًا في الواجهة من صحة البريد الإلكتروني الاختياري (`@` + نطاق بنقطة) لتجنب `400` عند الإرسال.

---

*(ستُضاف أقسام الباقات 3–5 فور استقرار أي تعديل عقدي أو سلوكي فيها.)*

---

## §2. الباقة 2 — الحجز الذري ومهلة الحجز (`POST /api/v1/admin/retail/orders/{id}/status` و`PUT /reservation`)

- **تغيير عقد OpenAPI:** **لا يوجد** (نفس المسارات والحقول 100%).
- **تحسينات سلوكية يجب أن يعلم بها Codex (`A05` / `A11`):**
  1. تأكيد طلبين متنافسين على آخر قطعة أو على نفس التجميعات/الأصناف لم يعد يعيد `500` أو يرفض الطلبين معًا بـ `409`؛ يفوز طلب واحد (`200 OK`) ويرجع الثاني بـ `409 Conflict` نظيف دون أثر جزئي.
  2. تعديلات الشحن (`PUT /shipping`) وتمديد/تعديل الحجز (`PUT /reservation`) وتعليم تعذّر الوصول (`POST /unreachable`) أصبحت مؤمّنة بقفل صف وتعيد `409 Conflict` (`"The order was changed by another user."`) عند التزامن مع انتهاء الحجز أو تغيير الحالة بدل `500` — ما يتيح للواجهة إعادة التحميل وإظهار رسالة التحديث القياسية.
  3. انتهاء مهلة الحجز في وضع الإشعار فقط (`AutoRelease = false`) يبث الآن حدث `StoreChanges.Area.Orders` لحظيًا (لتحديث عدّاد لوحة المتابعة وقائمة الطلبات عبر `A11`)، وعند شحن الطلب (`Shipped`) يُصفَّر `reservationExpiredAtUtc` تلقائيًا فيزول التنبيه من لوحة المتابعة.
  4. تحويل طلب منتهي الحجز (إشعار فقط) إلى `autoRelease: true` بدون إرسال `hours` يعيد تفعيل التحرير التلقائي في الدورة التالية للوظيفة الخلفية.

---

## §3. الباقة 3 — الحالات والتنفيذ والصلاحيات (`transfer-receipt` و`complete` و`status`)

- **تحديث عقد OpenAPI (`openapi.v1.json` + `schema.d.ts` مُحدَّثان):**
  - `GET /api/v1/admin/retail/orders/{id}/transfer-receipt` يعرّف في `openapi.v1.json` استجابتي `200` و`default (ProblemDetails)` مع `description: "Signed-in user."`، ويعيد فعليًا `403 Forbidden` عند غياب الصلاحيات الثلاث، ويسمح بعرض صورة الإيصال لأي موظف يحمل `Sales.ViewOrders` **أو** `Finance.VerifyPayment` **أو** `Sales.ApproveOrder` (مطابقة تامة لصلاحيات `POST /transfer-receipt/review` — تصحيح توثيق `P06-OBS-02`).
- **سلوكيات أخطاء محدّثة (`A05`):**
  1. محاولة إلغاء طلب `Delivered` مرتبط بأي مرتجع غير مرفوض تعيد `409 Conflict` برسالة `"An order with a return record cannot be cancelled."` (بالعربية: `"لا يمكن إلغاء طلب مرتبط بسجل مرتجع."`).
  2. حقل `notes` في `POST /orders/{id}/complete` مقيد بـ `2000` حرف ويعيد `400 Bad Request` عند التجاوز (بدل `500`).
  3. **مطلوب Codex (واجهة بطاقة الإيصال `OrderTransferReceiptCard.tsx`):** يمكن الآن عرض معاينة إيصال التحويل لأصحاب صلاحية `Finance.VerifyPayment` أو `Sales.ApproveOrder` حتى دون امتلاك `Sales.ViewOrders`.

---

## §4. الباقة 4 — العربون والتحصيل ومنع تكرار الدفعة (`POST /api/v1/admin/retail/orders/{id}/payments` و`payment` / `waive` / `transfer-receipt/review`)

### 4.1 ما تغيّر في العقد (متوافق 100% مع السابق — Additive Only)
- **`POST /api/v1/admin/retail/orders/{id}/payments` (`OrderPaymentRequest`):**
  - أُضيف حقل اختياري جديد في جسم الطلب: `idempotencyKey?: string | null` (بحد أقصى `128` حرفًا، بدون محارف تحكم).
  - يدعم المسار أيضًا ترويسة HTTP اختيارية **`Idempotency-Key`** (تُستخدم عند غياب `body.idempotencyKey`، وتعيد `400 Bad Request` عند إرسال قيمتين مختلفتين في الجسم والترويسة).
  - **سلوك إعادة المحاولة الآمنة:** عند إعادة إرسال دفعة الطلب نفسها بنفس `idempotencyKey` ونفس `(method, amount, moneyAccountId)` (حتى لو تغيّر `rowVersion` لأن الطلب الأول نجح بالفعل قبل انقطاع الاستجابة!): يعيد الخادم `200 OK` بالحالة الحالية للطلب دون تسجيل دفعة ثانية أو حركة خزنة ثانية.
  - **تعارض مفتاح منع التكرار (`409 Conflict` — `IDEMPOTENCY_KEY_CONFLICT`):** عند إعادة استخدام نفس `idempotencyKey` على نفس الطلب بمبلغ أو طريقة دفع أو حساب خزنة مختلف:
  ```json
  {
    "status": 409,
    "title": "This idempotency key was already used with different payment details.",
    "code": "IDEMPOTENCY_KEY_CONFLICT"
  }
  ```
  *(بالعربية مع `Accept-Language: ar`: `"تم استخدام مفتاح منع التكرار هذا مسبقًا مع تفاصيل دفع مختلفة."` — مطابقة `ApiErrorMessages.cs:613`، تصحيح توثيق `P06-OBS-01`.)*
- **تطابق طريقة الدفع مع نوع الخزنة (`P06-BUG-16`):**
  - أصبح تسجيل الدفعة يفرض تطابق `method` مع `moneyAccount.kind` (`Cash ↔ Cash`, `InstaPay ↔ InstaPay`, `Wallet ↔ Wallet`, `BankTransfer ↔ Bank`)؛ تمرير خزنة من نوع مختلف يعيد `400 Bad Request` (`"The selected money account does not match the payment method."` / `"الحساب المالي المختار لا يطابق طريقة الدفع المحددة."` — مطابقة `MoneyLedger.cs:26` و`ApiErrorMessages.cs:135`، تصحيح توثيق `P06-OBS-01`) دون أي أثر جزئي في الدفعات أو الخزنة.
- **حراس الطلب المغلق أو المُسترد (`P06-BUG-17..19` و`P06-BUG-13`):**
  - `POST /orders/{id}/payment/waive`: يرفض الطلبات `Paid`/`Waived`/`Refunded`/`Cancelled`/`Completed` بـ `409 Conflict`، ويفحص طول `reason <= 500` بـ `400`.
  - `POST /orders/{id}/deposit/waive`: يفحص طول `reason <= 500` بـ `400`.
  - `POST /orders/{id}/payment`: يرفض الطلبات المغلقة (`Cancelled`/`Completed`) أو المسوّاة (`Paid`/`Waived`/`Refunded`) بـ `409 Conflict`، ويفحص طول `notes <= 2000` بـ `400`.
  - `POST /orders/{id}/transfer-receipt/review`: يرفض مراجعة إيصال لطلب مغلق (`Cancelled`/`Completed`) بـ `409 Conflict` (`"A closed order cannot change payment."`).

### 4.2 ما يحتاجه Codex في `apps/web/` (نطاق `A05` / `orders-api.ts` وبطاقة التحصيل)
1. توليد `idempotencyKey` (مثل `crypto.randomUUID()`) لكل محاولة تسجيل دفعة جديدة على طلب، والاحتفاظ به عند إعادة المحاولة بعد انقطاع الشبكة، وتدويره عند تغيير المبلغ أو طريقة الدفع أو الحساب المالي أو بعد نجاح الدفعة.
2. تصفية قائمة الخزائن (`MoneyAccount`) في نموذج تحصيل الدفعة بحسب طريقة الدفع المختارة (`method ↔ kind`) لتجنب `400`.
3. تعطيل أزرار `WaivePayment` / `UpdatePayment` / `ReviewTransferReceipt` تلقائيًا للطلبات في حالة `Cancelled` أو `Completed` أو `PaymentStatus ∈ {Paid, Waived, Refunded}`.

---

## §5. الباقة 5 — تتبع الضيف والعميل وبريد الطلب (`/api/v1/track/{token}*`, `/api/v1/orders/mine*`)

- **تغيير عقد OpenAPI:** **لا يوجد** (نفس المسارات والحقول 100%؛ `ApiContractTests 4/4 PASS` بدون `UPDATE_API_CONTRACT`).
- **تحسينات سلوكية وضوابط يجب أن يعلم بها Codex (`A09` / `/t/[token]` و`/account/orders`):**
  1. **`POST /api/v1/track/{token}/rating` (`P06-BUG-21`):** بعد انتهاء نافذة التتبع (`90` يومًا من التسليم، حيث يصبح `detailsHidden: true` و`canRate: false`)، أصبح الخادم يرفض التقييم بـ **`409 Conflict`** (`"The rating window for this order has expired."` / `"انتهت مهلة تقييم هذا الطلب."`) مع ترويسة `Cache-Control: no-store`.
  2. **الجدول الزمني للعميل والضيف (`P06-BUG-22`):** `TrackingView.timeline` و`CustomerOrderView.timeline` أصبحا يعرضان خطوة `Cancelled` مع توقيتها عند إلغاء العميل لطلبه (`CustomerCancelled`) وعند الإلغاء التلقائي بانتهاء مهلة الحجز (`ReservationExpired:Released`)، وليس عند الإلغاء الإداري فقط.
  3. **`POST /api/v1/track/{token}/transfer-receipt` (`P06-BUG-24`):** يرسل الآن ترويسة `Cache-Control: no-store`، ويحفظ استبدال الإيصال بنجاح (`200 OK`) حتى لو تعذّر حذف الملف السابق من القرص بعد الالتزام.
  4. **جدول مبالغ بريد العميل (`P06-BUG-25`):** `OrderEmails.SummaryOf` يطابق الآن حسابيًا كل رسائل الطلب (`Σ Lines == Subtotal` قبل الكوبون، و`Subtotal - CouponDiscount + DeliveryFee == Total`) حتى عند الجمع بين عرض ترويجي وكوبون قابل للتداخل مع العروض.
- **مطلوب Codex في `apps/web/`:** لا يوجد أي كسر عقدي؛ فقط إخفاء/تعطيل نموذج التقييم عندما يكون `detailsHidden === true || !canRate` في صفحة `/t/[token]`، والتأكد من عرض خطوة `Cancelled` في شريط خطوات التتبع عند ظهورها في `timeline`.

---

## 6. ملحق Phase 06 — الباقة 1 (`P06-DEC-02 ب`): رد كامل صافي المقبوض قبل التسليم + حارس إلغاء الطلب المشحون (`STABLE — READY FOR CODEX`)

> **التوافق الرجعي (Backward Compatibility):**
> - إضافة نقطة نهاية جديدة بالكامل (`POST /api/v1/admin/retail/orders/{id}/pre-delivery-refund`) وحقل اختياري ذيلي `preDeliveryRefunds` في `OrderView` (`OrderPreDeliveryRefundView[] | null`) — **لا يوجد أي كسر لعقود Phase 06 السابقة**.
> - التزامن مع العقد: تم تحديث `packages/api-client/openapi.v1.json` وإعادة توليد `packages/api-client/src/generated/schema.d.ts` (`npm run typecheck -w @mas/api-client` + `npm test -w @mas/api-client 5/5 PASS`).

### 6.1 المسار والمدخلات والمخرجات
- **المسار:** `POST /api/v1/admin/retail/orders/{id}/pre-delivery-refund`
- **الصلاحية والتأكيد:** `Finance.Disburse` + `Finance.ViewVaults` معًا + `Step-Up` إلزامي (`X-Step-Up-Code` صالح لمرة واحدة لكل طلب) + `X-CSRF-TOKEN`.
- **جسم الطلب (`PreDeliveryRefundRequest`):**
  ```json
  {
    "moneyAccountId": "0194b1e0-0000-7000-8000-000000000001",
    "reason": "إلغاء الطلب بناءً على رغبة العميل قبل التسليم",
    "rowVersion": 4,
    "idempotencyKey": "refund-0194b1e0-attempt-1"
  }
  ```
  - **ملاحظة حاسمة:** لا يوجد حقل `amount` في الطلب؛ الخادم يحسب `netPaid = PaidAmount - RefundedAmount` حصريًا داخل قفل الصف (شاملًا الشحن المحصّل، بلا خصم أو مصادرة)، ويتجاهل أي مبلغ يرسله العميل.
  - **`moneyAccountId`:** إلزامي وغير فارغ (`Guid`)؛ يقبل أي خزنة/حساب مالي **نشط** (كاش أو إنستاباي أو محفظة أو تحويل بنكي) حتى لو اختلف عن حساب التحصيل الأصلي.
  - **`reason`:** إلزامي من `5` إلى `500` حرفًا بعد التنظيف.
  - **`idempotencyKey`:** اختياري (حد أقصى `128` حرفًا بلا محارف تحكم)، ويُقبل إما في الجسم أو في ترويسة `Idempotency-Key` (تعارضهما يعيد `400`).
- **الاستجابة (`200 OK`):** كائن `OrderView` محدَّث يحتوي على:
  - `paidAmount` (كما هو)، `refundedAmount` (= `paidAmount`)، `paymentStatus: "Refunded"`، `remaining: 0`، `upfrontDue: 0`، و`rowVersion` جديد.
  - `preDeliveryRefunds`: مصفوفة مرتبة زمنيًا من `OrderPreDeliveryRefundView`:
    ```json
    [
      {
        "id": "0194b1e2-...",
        "amount": 1600,
        "moneyAccountId": "0194b1e0-...",
        "reason": "إلغاء الطلب بناءً على رغبة العميل قبل التسليم",
        "actorUserAccountId": "0194b100-...",
        "createdAtUtc": "2026-12-20T08:05:00Z"
      }
    ]
    ```
  - حدث جديد في `events`: `eventType: "Payment:PreDeliveryRefund"`.

### 6.2 أكواد الحالة والأخطاء وسلوك إعادة المحاولة والتعارض
| الحالة | `code` (إن وُجد) | المعنى وسلوك الواجهة المطلوب |
|---|---|---|
| `200 OK` | — | تم صرف كامل صافي المقبوض أو أُعيدت استجابة إعادة محاولة مطابقة بنفس `idempotencyKey` (حتى لو كان الطلب قد أُلغي بعدها). |
| `400 BadRequest` | — | `moneyAccountId` فارغ، أو `reason` أقل من 5 أحرف أو يتجاوز 500، أو تعارض `Idempotency-Key` في الترويسة مع الجسم. |
| `403 Forbidden` | `STEP_UP_REQUIRED` / صلاحية | غياب أي من صلاحيتَي الصرف وعرض الخزائن أو غياب/انتهاء رمز التأكيد. |
| `404 NotFound` | — | الطلب أو الحساب المالي غير موجود. |
| `409 Conflict` | `POST_DELIVERY_USE_RETURNS` | الطلب `Delivered` أو `Completed` — توجيه الموظف لمسار المرتجعات المعتاد (`/returns`). |
| `409 Conflict` | `NO_REFUNDABLE_BALANCE` | لا يوجد رصيد صافي مدفوع قابل للاسترداد (`PaidAmount - RefundedAmount <= 0`). |
| `409 Conflict` | `INSUFFICIENT_ACCOUNT_BALANCE` | رصيد الحساب المالي المختار لا يكفي — تتراجع العملية بالكامل ولا يُستهلك `idempotencyKey` (يمكن اختيار خزنة أخرى أو تمويلها وإعادة المحاولة). |
| `409 Conflict` | `IDEMPOTENCY_KEY_CONFLICT` | إعادة استخدام `idempotencyKey` سابق مع `moneyAccountId` أو `reason` مختلفين. |
| `409 Conflict` | — | الحساب المالي غير نشط، أو الطلب `Cancelled` بالفعل، أو تعارض `rowVersion` (أعد تحميل الطلب). |

- **إعادة المحاولة عند فقد الاستجابة (Network Timeout):** لأن `X-Step-Up-Code` يُستهلك في كل طلب، عند انقطاع الشبكة تطلب الواجهة رمز Step-Up جديدًا وتعيد إرسال الطلب بـ **نفس `idempotencyKey` ونفس `moneyAccountId` و`reason`**؛ الخادم يتحقق من `idempotencyKey` قبل فحص `rowVersion` وحالة الطلب فيُعيد `200 OK` دون تكرار الصرف.

### 6.3 القواعد التشغيلية بعد الرد وعند إلغاء الطلب المشحون (`Shipped`)
1. **قبل الرد:** محاولة إلغاء أي طلب به صافي مدفوع (`paidAmount - refundedAmount > 0`) تعيد `409`. يجب تنفيذ `POST /orders/{id}/pre-delivery-refund` أولًا ثم `POST /orders/{id}/status` (`Cancelled`).
2. **بعد الرد (`paymentStatus === "Refunded"`):**
   - يُمنع التقدم لأي حالة تشغيلية (`Confirmed`/`Preparing`/`Shipped`/`Delivered` → `409`) وتُمنع أي دفعة جديدة (`409`). الإجراء التشغيلي الوحيد المتاح هو الإلغاء (`Cancelled`).
   - لا يُنشأ أي مصروف تلقائيًا؛ إذا تحمّل المتجر تكلفة شحن فعلية لشركة الشحن يسجلها الموظف كمصروف مستقل من شاشة المصروفات (`/expenses`).
3. **إلغاء طلب بحالة `Shipped`:**
   - لا تعود الوحدات تلقائيًا إلى `Available` ولا يُعاد نشر أي تجميعة؛ تدخل الوحدات تلقائيًا حالة `PendingInspection` ويفتح النظام سجل مرتجع (`OrderReturn` بفئة `NotReceived` ومبلغ استرداد `0`) لكل وحدة لحين إثبات استلامها وفحصها فعليًا عبر شاشة المرتجعات (`POST /returns/{id}/inspect`).
   - رفض ذلك المرتجع (`POST /returns/{id}/reject`) ممنوع (`409`)، وفحصه لا يرسل بريد مرتجع بقيمة 0 للعميل ولا يشوّه `BusinessReport` أو عمولات البيع المستقبلية للوحدة.

### 6.4 مطلوب Codex في `apps/web/` (الباقة 1)
- إضافة زر/حوار **"رد صافي المقبوض قبل التسليم"** في تفاصيل الطلب الإدارية عندما:
  - المستخدم يحمل `Finance.Disburse` و`Finance.ViewVaults` معًا، و
  - `order.status` ضمن `New | Confirmed | Preparing | Shipped`، و
  - `order.paidAmount - order.refundedAmount > 0`.
- يعرض الحوار المبلغ الصافي المحسوب للعرض فقط (`paidAmount - refundedAmount` — دون إرسال حقل `amount`)، وقائمة الخزائن النشطة (من `GET /money/accounts` عند وجود `Finance.ViewVaults`؛ مع الانتباه لملف الصلاحيات)، وحقل سبب إلزامي (`>= 5` أحرف)، وخطوة `Step-Up` مع توليد `idempotencyKey` ثابت لكل محاولة.
- عرض سجل `order.preDeliveryRefunds` في بطاقة الدفعات/الاستردادات بالطلب، وتوضيح تنبيه للموظف عند إلغاء طلب `Shipped` بأن الوحدات انتقلت إلى "بانتظار الفحص" في شاشة المرتجعات حتى وصولها الفعلي من شركة الشحن.

---

## 7. ملحق Phase 06 — الباقة 2 (`P06-DEC-03 أ`): حصر الإعفاءات في المالك فقط + منع إعفاء الدفع بعد تحصيل أي مبلغ (`STABLE — READY FOR CODEX`)

> **التوافق الرجعي (Backward Compatibility) وتغيير الحوكمة:**
> - **تغيير صلاحية مقصود ومعتمد من المالك:** نقطتا `POST /api/v1/admin/retail/orders/{id}/deposit/waive` و`POST /api/v1/admin/retail/orders/{id}/payment/waive` أصبحتا حصريًا لدور **`Owner` فقط** + `Step-Up` (بدلًا من `Finance.VerifyPayment`). أي دور مخصص — حتى لو حمل `Finance.VerifyPayment` و`Step-Up` — سيحصل على `403 Forbidden`.
> - **تشديد قاعدة `WaivePayment`:** الإعفاء من الدفع مسموح فقط عندما `paidAmount === 0` (لم يُحصَّل أي مبلغ على الطلب). إذا حُصِّل أي مبلغ (مثلًا `500` من طلب `2000`) يُرفض الطلب بـ `409 Conflict` وكود `PAYMENT_ALREADY_COLLECTED` وتبقى الـ `1500` مستحقة.
> - لا يوجد أي تغيير في شكل جسم الطلب أو الاستجابة (`WaiveDepositRequest`, `WaivePaymentRequest`, `OrderView`)، ولا يوجد ترحيل قاعدة بيانات جديد. حُدّث وصف OpenAPI (`Role: Owner. Step-up: ...`) و`schema.d.ts` (`npm run typecheck -w @mas/api-client` + `5/5 PASS`).

### 7.1 المسارات والمدخلات والأخطاء
- **إعفاء العربون (المقدم):** `POST /api/v1/admin/retail/orders/{id}/deposit/waive`
  - **الصلاحية:** `roles.includes("Owner")` (من `GET /api/v1/identity/me`) + `X-Step-Up-Code` + `X-CSRF-TOKEN`.
  - **الأثر:** يُسقط `depositAmount` فقط إلى `0` ويخفّض `upfrontAmount` بنفس القيمة؛ **لا يسقط رسوم الشحن (`deliveryFee`) ولا يسقط الدين ولا يغيّر `total` أو `remaining`**.
- **إعفاء الدفع كاملًا:** `POST /api/v1/admin/retail/orders/{id}/payment/waive`
  - **الصلاحية:** `roles.includes("Owner")` + `X-Step-Up-Code` + `X-CSRF-TOKEN`.
  - **الأثر:** يُسقط ثمن الطلب (`paymentRequired = false`, `paymentStatus = "Waived"`, `remaining = 0`, `upfrontDue = 0`) مع حفظ `paymentWaivedAtUtc`, `paymentWaivedByUserAccountId`, `paymentWaiverReason` وسجل `audit_entries` وحدث `Payment:Waived`.
  - **أثر التقارير:** الطلب المكتمل بحالة `Waived` يظهر بإيراد `0` وخزنة `0` وعمولة `0` وصافي خسارة بتكلفة القطعة الفعلية (`-COGS - DirectExpense`) في `BusinessReport` و`Dashboard` و`ExpenseSummary` دون تضخيم المبيعات.
  - **أكواد الأخطاء المحدّثة:**
    | الحالة | `code` | المعنى |
    |---|---|---|
    | `400 BadRequest` | — | سبب الإعفاء أقل من `5` أحرف أو أكثر من `500`. |
    | `403 Forbidden` | — / `STEP_UP_REQUIRED` | المستخدم ليس بدور `Owner` أو غياب/انتهاء `X-Step-Up-Code`. |
    | `409 Conflict` | `PAYMENT_ALREADY_COLLECTED` | تم تحصيل مبلغ على الطلب بالفعل (`paidAmount > 0`) — لا يمكن الإعفاء من الدفع. |
    | `409 Conflict` | — | الطلب مغلق (`Cancelled`/`Completed`) أو `Paid`/`Waived`/`Refunded` أو تعارض `rowVersion` (مثلاً سباق مع دفعة متزامنة). |

### 7.2 مطلوب Codex في `apps/web/` (الباقة 2)
- ربط ظهور زري **"إعفاء العربون"** و**"إعفاء الدفع"** في واجهة الطلب بفحص **`me.roles.includes("Owner")`** وليس `hasPermission("Finance.VerifyPayment")`!
- إظهار **"إعفاء الدفع"** فقط عندما `me.roles.includes("Owner") && order.paidAmount === 0 && order.status ∉ {Completed, Cancelled} && order.paymentStatus ∉ {Paid, Waived, Refunded}`.
- إظهار **"إعفاء العربون"** فقط عندما `me.roles.includes("Owner") && order.depositAmount > 0 && order.paidAmount <= order.upfrontAmount - order.depositAmount && order.status ∉ {Completed, Cancelled} && order.paymentStatus ∉ {Paid, Waived, Refunded}`، مع توضيح نصي أن الإعفاء يخفّض شرط العربون فقط ويبقي الشحن وإجمالي الطلب مستحقين.
- التعامل مع كود `PAYMENT_ALREADY_COLLECTED` برسالة واضحة عند تعارض متزامن مع تحصيل دفعة.

---

## 8. ملحق Phase 06 — الباقة 3 (`P06-DEC-04 ب`): صلاحية تحصيل كاش الاستلام المستقلة `Sales.CollectPickupCash` (`STABLE — READY FOR CODEX`)

> **التوافق الرجعي (Backward Compatibility):**
> - إضافة صلاحية جديدة مستقلة وقابلة للتفويض: **`Sales.CollectPickupCash`** (ترحيل Identity `20261220070001_M72_CollectPickupCashPermission`؛ تُمنح لدور `Owner` افتراضيًا ولا تُمنح لدور `Cashier` ولا تُورّث تلقائيًا من `Sales.FulfillStorePickup`).
> - مسار `POST /api/v1/admin/retail/orders/{id}/payments` يظل كما هو 100% لحاملي `Finance.VerifyPayment` (جميع طرق التسليم وطرق الدفع)، ويقبل الآن أيضًا حاملي `Sales.CollectPickupCash` بشرط **`fulfillmentMethod === "Pickup"` و`method === "Cash"` فقط**.
> - إضافة نقطة نهاية خفيفة بلا أرصدة: **`GET /api/v1/admin/retail/orders/pickup-cash-accounts`** (`Cache-Control: no-store`) تعيد الخزائن النقدية النشطة فقط (`{ id, name, sortOrder }[]`) دون كشف أي أرصدة أو حسابات غير نقدية أو الحاجة لصلاحية `Finance.ViewVaults`.
> - تم تحديث `packages/api-client/openapi.v1.json` وإعادة توليد `schema.d.ts` (`npm run typecheck -w @mas/api-client` + `5/5 PASS`).

### 8.1 المسارات والمدخلات والمخرجات
1. **قائمة خزائن الكاش النشطة (بلا أرصدة):** `GET /api/v1/admin/retail/orders/pickup-cash-accounts`
   - **الصلاحية:** أي من `Sales.CollectPickupCash` أو `Finance.VerifyPayment` أو `Finance.ViewVaults`.
   - **الاستجابة (`200 OK`, `Cache-Control: no-store`):** مصفوفة `CashAccountOptionView[]`:
     ```json
     [
       { "id": "0194b1e0-...", "name": "الخزنة الرئيسية", "sortOrder": 1 },
       { "id": "0194b1e1-...", "name": "درج الكاشير 2", "sortOrder": 2 }
     ]
     ```
2. **تسجيل دفعة كاش الاستلام:** `POST /api/v1/admin/retail/orders/{id}/payments`
   - **الصلاحية:** `Finance.VerifyPayment` (كامل النطاق) **أو** `Sales.CollectPickupCash` (نطاق محصور: `Pickup` + `Cash` فقط).
   - **جسم الطلب (`OrderPaymentRequest` — دون تغيير):**
     ```json
     {
       "method": "Cash",
       "amount": 1500,
       "moneyAccountId": "0194b1e0-...",
       "note": "تحصيل عند الاستلام من الفرع",
       "rowVersion": 5,
       "idempotencyKey": "pickup-cash-0194b1e0-1"
     }
     ```
     - إذا أُهمل `moneyAccountId` يُرحَّل القيد تلقائيًا إلى أول خزنة `Cash` نشطة حسب `sortOrder`.
     - إذا أُرسل `moneyAccountId` يجب أن يكون خزنة `Cash` نشطة (خزنة غير نقدية → `400`، غير نشطة → `409`، غير موجودة → `404`).

### 8.2 أكواد الحالة والأخطاء والسحب الحيّ للصلاحية
| الحالة | `code` (إن وُجد) | المعنى |
|---|---|---|
| `200 OK` | — | تم تسجيل الدفعة وتحديث `paidAmount`/`remaining`/`paymentStatus` (أو إعادة استجابة مطابقة لنفس `idempotencyKey`). |
| `400 BadRequest` | — | المبلغ غير موجب أو أكبر من `remaining`، أو `moneyAccountId` ليس من نوع `Cash`، أو تعارض `Idempotency-Key` في الترويسة مع الجسم. |
| `401 Unauthorized` | — | عند سحب الصلاحية حيًا من الدور (`RbacRevision++`) تنتهي الجلسة فورًا ويُطلب إعادة تسجيل الدخول. |
| `403 Forbidden` | — | غياب الصلاحيتين، أو حامل `Sales.CollectPickupCash` فقط يحاول الدفع بطريقة غير `Cash` (`InstaPay`/`Wallet`/`BankTransfer`) أو على طلب `Delivery`. |
| `409 Conflict` | `IDEMPOTENCY_KEY_CONFLICT` | إعادة استخدام `idempotencyKey` بمبلغ أو طريقة أو خزنة مختلفة. |
| `409 Conflict` | — | الخزنة غير نشطة، أو الطلب مغلق (`Cancelled`/`Completed`) أو `Waived`/`Refunded`، أو تعارض `rowVersion`. |

### 8.3 مطلوب Codex في `apps/web/` (الباقة 3)
- إضافة `Sales.CollectPickupCash` لقائمة الصلاحيات المترجمة (عربي/إنجليزي) في شاشة إدارة الأدوار والموظفين (قابلة للاختيار والتفويض مثل بقية صلاحيات المبيعات، وليست مقيّدة بـ Owner-only).
- في شاشة تفاصيل الطلب الإدارية:
  - عند وجود `Finance.VerifyPayment`: إظهار نموذج إضافة الدفعة الكامل (كل طرق الدفع والطلبات).
  - عند عدم وجود `Finance.VerifyPayment` مع وجود **`Sales.CollectPickupCash`**:
    - إظهار نموذج **"تحصيل كاش الاستلام"** فقط عندما `order.fulfillmentMethod === "Pickup"` و`order.remaining > 0` و`order.status ∉ {Completed, Cancelled}` و`order.paymentStatus ∉ {Paid, Waived, Refunded}`.
    - قفل حقل طريقة الدفع على `"Cash"` فقط، وجلب قائمة الخزائن النقدية من **`GET /api/v1/admin/retail/orders/pickup-cash-accounts`** (لا تستدعِ `/money/accounts` لهذا الموظف حتى لا يحصل على `403`!).
    - عدم إظهار أزرار الخزنة أو التقارير أو الإعفاءات أو الاسترداد أو إكمال الطلب (`CompleteOrder`) لهذا الموظف ما لم يحمل صلاحياتها الخاصة.

---

## 9. ملحق Phase 06 — الباقة 4 (`P06-DEC-01 ب`): تصحيح بيانات التواصل والعنوان للطلب المفتوح (`STABLE — READY FOR CODEX`)

> **التوافق الرجعي (Backward Compatibility):**
> - إضافة نقطة نهاية جديدة بالكامل (`PUT /api/v1/admin/retail/orders/{id}/customer-contact`) دون تعديل أي عقد سابق ودون ترحيل قاعدة بيانات.
> - تم تحديث `packages/api-client/openapi.v1.json` وإعادة توليد `schema.d.ts` (`npm run typecheck -w @mas/api-client` + `5/5 PASS`).

### 9.1 المسار والمدخلات والمخرجات
- **المسار:** `PUT /api/v1/admin/retail/orders/{id}/customer-contact`
- **الصلاحية المطلوبة (كلاهما معًا — AND):** `Sales.ApproveOrder` **و** `Sales.ViewCustomerContact` + `X-CSRF-TOKEN`.
- **الحالات المسموحة فقط:** `New`, `Confirmed`, `Preparing` (قبل `Shipped` لطلبات التوصيل وقبل `Delivered` لطلبات الاستلام من الفرع).
- **جسم الطلب (`OrderCustomerContactUpdateRequest`):**
  ```json
  {
    "phone": "+20 109 999 0002",
    "phoneHasWhatsApp": false,
    "whatsAppNumber": "01112223333",
    "customerEmail": "fixed@example.test",
    "address": {
      "area": "مصر الجديدة",
      "street": "شارع الميرغني",
      "building": "عمارة 15، الدور 3",
      "landmark": "بجوار المترو"
    },
    "rowVersion": 4,
    "note": "تصحيح رقم الهاتف والشارع بناءً على اتصال العميل"
  }
  ```
  - **قواعد صارمة:**
    - `phone` يُطبَّع تلقائيًا لصيغة الهاتف المصري المحلي (`01xxxxxxxxx`, من `8` إلى `15` رقمًا)؛ وعند `phoneHasWhatsApp: true` يُصفَّر `whatsAppNumber` تلقائيًا إلى `null`.
    - `customerEmail` اختياري (يمكن مسحه بـ `null` أو فراغ لطلب ضيف أو إضافة بريد صحيح؛ ولا يمس حساب المستخدم `UserAccount` أو `Person` أبدًا).
    - **لا يوجد حقل `governorate` في `OrderAddressDetails`**؛ المحافظة (`governorate`) ورسوم الشحن (`deliveryFee`) والإجمالي (`total`) والحجز (`reservedUntilUtc`) والأصناف محمية بالكامل ولا تتغير.
    - في طلبات **`Pickup`**: إرسال أي قيمة غير فارغة داخل `address` يُرفض بـ `400 BadRequest`؛ اترك `address: null`.
    - في طلبات **`Delivery`**: عند إرسال `address` تكون `area` (`<= 120`) و`street` (`<= 200`) إلزاميتين و`building` (`<= 120`) و`landmark` (`<= 200`) اختياريتين؛ وعند ترك `address: null` يبقى العنوان الحالي كما هو.
- **الاستجابة (`200 OK`):** كائن `OrderView` محدَّث.
  - **الخصوصية والتدقيق.** قبل التعديل وبعده محفوظان في سجل التدقيق. عند غياب `Sales.ViewCustomerContact` يظهر حدث `Contact:Updated` مع `notes: null` في القائمة والتفاصيل والرد المعاد تنقيحه، بما في ذلك الأحداث القديمة. يظل وصف الحقول والملاحظة متاحين لصاحب الصلاحية.

### 9.2 أكواد الحالة والأخطاء
| الحالة | `code` | المعنى وسلوك الواجهة |
|---|---|---|
| `200 OK` | — | تم التحديث (أو لا تغيير فعلي في الحقول فبقي `rowVersion` كما هو). |
| `400 BadRequest` | — | رقم هاتف/واتساب أو بريد غير صالح، أو عنوان مُرسَل لطلب `Pickup`، أو `area`/`street` ناقصتان في `Delivery`، أو `note` يتجاوز `500` حرف. |
| `403 Forbidden` | — | غياب إحدى الصلاحيتين (`Sales.ApproveOrder` أو `Sales.ViewCustomerContact`). |
| `404 NotFound` | — | الطلب غير موجود. |
| `409 Conflict` | `ORDER_CONTACT_EDIT_LOCKED` | الطلب في حالة `Shipped`, `Delivered`, `Completed`, أو `Cancelled` — التعديل مغلق. |
| `409 Conflict` | `BLACKLIST_CONFLICT` | الهاتف أو البريد أو العنوان المحدَّث يطابق القائمة السوداء لطلب مؤكد غير مدفوع بالكامل — تم التراجع الذري بلا أي أثر جزئي. *(في حالة `New` يُسمح بالتحديث ويُفعَّل `isBlacklisted = true` تلقائيًا).* |
| `409 Conflict` | `COUPON_ALREADY_USED` | الطلب يستخدم كوبون `OncePerCustomer` والرقم الجديد سبق أن استخدم نفس الكوبون في طلب آخر غير ملغى — تم التراجع الذري بلا أي أثر جزئي. |
| `409 Conflict` | `COUPON_CONFLICT` | الكوبون المرتبط بالطلب تجاوز الحد الأقصى للاستخدام (`MaxUses`) — تم التراجع الذري. |
| `409 Conflict` | — | تعارض `rowVersion` (مثلاً تزامن مع الشحن أو الإلغاء — أعد تحميل الطلب). |

### 9.3 مطلوب Codex في `apps/web/` (الباقة 4)
- إضافة زر/نموذج **"تصحيح بيانات التواصل / العنوان"** في تفاصيل الطلب الإدارية فقط عندما يحمل المستخدم **كلتا** الصلاحيتين (`Sales.ApproveOrder` و`Sales.ViewCustomerContact`) وحالة الطلب ضمن `New | Confirmed | Preparing`.
- عرض حقل المحافظة (`order.address.governorate`) للقراءة فقط مع توضيح أن تغيير المحافظة يتطلب إلغاء الطلب وإعادة إنشائه حتى تبقى رسوم الشحن دقيقة.
- لطلبات `Pickup` إخفاء حقول العنوان تمامًا وعدم إرسال `address`.
- إظهار رسائل واضحة لأكواد `ORDER_CONTACT_EDIT_LOCKED` و`BLACKLIST_CONFLICT` و`COUPON_ALREADY_USED` و`COUPON_CONFLICT`.

---

## 10. مصفوفة ظهور الإجراءات في واجهة الإدارة (تُستكمل مع كل باقة)

| الإجراء في واجهة الطلب | المسار | من يراه / ينفّذه؟ | شروط حالة الطلب / الدفع | ملاحظات UI |
|---|---|---|---|---|
| **رد صافي المقبوض قبل التسليم** | `POST /orders/{id}/pre-delivery-refund` | `Finance.Disburse` + `Finance.ViewVaults` + `Step-Up` | `status ∈ {New, Confirmed, Preparing, Shipped}` و`paidAmount - refundedAmount > 0` | اختيار `moneyAccountId` نشط + سبب `5..500` + `idempotencyKey`؛ لا يُرسل `amount` |
| **إلغاء الطلب** | `POST /orders/{id}/status` (`Cancelled`) | `Sales.ApproveOrder` | `status ∉ {Completed, Cancelled}` و`paidAmount - refundedAmount == 0` | إذا كان `netPaid > 0` أظهر تنبيهًا بتنفيذ "رد صافي المقبوض" أولًا |
| **إعفاء المقدم (العربون)** | `POST /orders/{id}/deposit/waive` | دور **`Owner` فقط** (`me.roles.includes("Owner")`) + `Step-Up` | `depositAmount > 0` و`status ∉ {Completed, Cancelled}` و`paymentStatus ∉ {Paid, Waived, Refunded}` و`paidAmount <= upfrontAmount - depositAmount` | سبب `5..500`؛ يُبقي الشحن وإجمالي الدين كما هما |
| **إعفاء الدفع كاملًا** | `POST /orders/{id}/payment/waive` | دور **`Owner` فقط** (`me.roles.includes("Owner")`) + `Step-Up` | `paidAmount === 0` و`status ∉ {Completed, Cancelled}` و`paymentStatus ∉ {Paid, Waived, Refunded}` | سبب `5..500`؛ يرفض `409 PAYMENT_ALREADY_COLLECTED` عند وجود أي دفعة |
| **تحصيل كاش الاستلام (للموظف المفوَّض)** | `POST /orders/{id}/payments` + `GET /orders/pickup-cash-accounts` | `Sales.CollectPickupCash` (أو `Finance.VerifyPayment` لكامل النطاق) | لحامل `Sales.CollectPickupCash` فقط: `fulfillmentMethod === "Pickup"` و`remaining > 0` و`status ∉ {Completed, Cancelled}` و`paymentStatus ∉ {Paid, Waived, Refunded}` | تثبيت `method = "Cash"` وجلب الخزائن من `/orders/pickup-cash-accounts` بلا أرصدة؛ لا تمنح `ViewVaults`/`Waive`/`CompleteOrder` |
| **تصحيح بيانات/عنوان الطلب المفتوح** | `PUT /orders/{id}/customer-contact` | `Sales.ApproveOrder` **و** `Sales.ViewCustomerContact` (كلاهما معًا) | `status ∈ {New, Confirmed, Preparing}` فقط | المحافظة للعرض فقط (لا تُرسل)؛ إخفاء العنوان لـ `Pickup`؛ يعالج `ORDER_CONTACT_EDIT_LOCKED` و`BLACKLIST_CONFLICT` و`COUPON_ALREADY_USED` |
