# تقارير الباقات ونقاط التوقف — Phase 06 Package Reports

- **المرحلة:** Phase 06 — الطلبات الأونلاين والحجز الذري والشحن والعربون والحالات والإلغاء والتتبع وبريد الطلب
- **المنفّذ:** Neon Extra · **التاريخ:** 2026-12-19
- **خط الأساس عند البدء:**
  - الفرع: `codex/fix-store-delivery` (`HEAD = a0b2fe16adf78f002da0e19d2c29625e2c1a56cd` + كافة تعديلات Codex وPhases 01–05 المحلية محفوظة بالكامل).
  - Phase 05 معتمدة بحكم `VERIFIED` من Neon High (`independent-reverification-03.md`).
  - قاعدة المتجر المحلية `mohamedalistore-postgres-1` (`127.0.0.1:5543`) محظور لمسها تمامًا؛ كل الاختبارات على حاويات PostgreSQL 17 مؤقتة عبر `Testcontainers` ومشغّل xUnit داخل العملية خارج المستودع.
  - عدد حالات xUnit المكتشَفة عند البدء: `1,567` حالة.

---

## حالة الباقات

| الباقة | النطاق | الحالة | ملفات الاختبار / التعديل | ملخص النتيجة |
|---|---|---|---|---|
| **الباقة 1** | طلب الإنترنت من المعاينة إلى الإنشاء وإعادة المحاولة | **`FIXED`** *(بانتظار تحقق مستقل)* | `Phase06Package1OnlineCheckoutTests.cs`, `M84_OrderCheckoutIdempotency`, `OrderService.cs`, `OrderRules.cs`, `OrderDrafting.cs`, `CartEvaluationService.cs`, `BlacklistService.cs`, `RetailEndpoints.Sales.cs`, `ApiErrorMessages.cs`, `packages/api-client/*` | أُثبتت العيوب `P06-BUG-01..05` بفشل فعلي قبل الإصلاح (`1/5 PASS, 4/5 FAIL`) ثم أُصلحت بالكامل (`6/6 PASS` شاملة ترقية `M83→M84` و`HasPendingModelChanges() == false` + `OrderRulesTests`, `ApiErrorCatalogTests`, `FreeShippingTests`, `Phase05CartAndDec06Tests`, `ApiContractTests 4/4`, `@mas/api-client 5/5`). |
| **الباقة 2** | الحجز الذري والتحرير ومهلة الحجز | **`FIXED`** *(بانتظار تحقق مستقل)* | `Phase06Package2ReservationTests.cs`, `OrderStockAllocator.cs`, `OrderFulfillmentService.cs`, `OrderStatusService.cs`, `ReservationExpiryJob.cs` | أُثبتت العيوب `P06-BUG-06..10` بفشل فعلي قبل الإصلاح (`HTTP 500` deadlock `40P01`, سرقة وحدة مُعاد بيعها `Available` بدل `Sold`, تكرار `ReservationExpired` `Actual: 2`) ثم أُصلحت بالكامل (`Phase06Package2ReservationTests 4/4 PASS` + `SalesPostgreSqlTests 39/39 PASS` + `ApiErrorCatalogTests 6/6 PASS`). |
| **الباقة 3** | الحالات والتنفيذ والصلاحيات الفعلية | **`FIXED`** *(بانتظار تحقق مستقل)* | `Phase06Package3StatusesAndPermissionsTests.cs`, `OrderStatusService.cs`, `RetailEndpoints.cs`, `RetailEndpoints.Sales.cs`, `ApiErrorMessages.cs`, `packages/api-client/*` | أُثبتت العيوب `P06-BUG-12..14` بفشل فعلي قبل الإصلاح (إلغاء طلب مُسلَّم به مرتجع أعاد `200 OK`, ملاحظة 2001 حرف على `/complete` أعادت `500`, عرض الإيصال بـ `Finance.VerifyPayment` أعاد `403`) ثم أُصلحت بالكامل (`4/4 PASS` + `RetailAuthorizationMatrixTests` + `CashierRoleTests` + `Phase04SerialsAndInvoiceSnapshotTests` + `ApiContractTests 4/4` + `@mas/api-client 5/5`). |
| **الباقة 4** | العربون والتحصيل والشحن والإلغاء | **`FIXED`** *(بانتظار تحقق مستقل)* | `Phase06Package4PaymentsAndUpfrontTests.cs`, `M85_OrderPaymentIdempotency`, `OrderPaymentService.cs`, `OrderTrackingService.cs`, `SalesEntities.cs`, `SalesContracts.cs`, `RetailDbContext.cs`, `RetailEndpoints.Sales.cs`, `ApiErrorMessages.cs`, `packages/api-client/*` | أُثبتت العيوب `P06-BUG-15..19` (+ طول الملاحظات/السبب `P06-BUG-13`) بفشل فعلي قبل الإصلاح (تزامن الدفع أعاد `409`, `InstaPay` في خزنة `Cash` أعاد `200`, سبب 501 حرف أعاد `500`) ثم أُصلحت بالكامل (`5/5 PASS` شاملة ترقية `M84→M85` و`HasPendingModelChanges() == false` + `MoneyPostgreSqlTests 12/12` + `BusinessReconciliationPostgreSqlTests 7/7` + `Phase05RepairTests 14/14` + `ApiErrorCatalogTests 6/6` + `ApiContractTests 4/4` + `@mas/api-client 5/5`). |
| **الباقة 5** | تتبع الضيف والعميل وبريد الطلب | **`FIXED`** *(بانتظار تحقق مستقل)* | `Phase06Package5TrackingAndEmailsTests.cs`, `OrderTrackingService.cs`, `OrderMapping.cs`, `OrderEmails.cs`, `RetailEndpoints.Sales.cs`, `ApiErrorMessages.cs` | أُثبتت العيوب `P06-BUG-21, 22, 24, 25` بفشل فعلي قبل الإصلاح (غياب `no-store` على `transfer-receipt`/`rating`, سقوط خطوة `Cancelled` من `CustomerTimeline`, وتناقض `OrderEmails.SummaryOf` `Expected: 900, Actual: 1000.00`) ثم أُصلحت بالكامل (`4/4 PASS` + `CustomerAdminTests 14/14` + `FavouritesAndNotificationsTests 8/8` + `InvoicePostgreSqlTests 21/21` + `EmailLayoutTests 18/18` + `TrackingRulesTests 8/8` + `IdentityEmailOutboxPostgreSqlTests 5/5` + `ApiErrorCatalogTests 6/6` + `ApiContractTests 4/4`). |

---

## الباقة 1 — طلب الإنترنت من المعاينة إلى الإنشاء وإعادة المحاولة (`FIXED`)

- **الأدلة قبل الإصلاح (Red Baseline — `Phase06Package1OnlineCheckoutTests` على PG17):**
  - `P06_BUG_01`: فشل السباق المتزامن + إعادة المحاولة مع كوبون `OncePerCustomer` (`Expected: OK, Actual: BadRequest` — محاولة إنشاء طلب ثانٍ ورفض الكوبون).
  - `P06_BUG_02_and_03`: `POST /api/v1/store/cart/evaluate` أعاد `200 OK` لـ `Pickup` رغم `PickupEnabled = false` (`Expected: BadRequest, Actual: OK`).
  - `P06_BUG_04`: `POST /api/v1/orders` قبِل بريدًا فاسدًا `bad@@example.com` (`Expected 400, got 200`).
  - `P06_BUG_05`: إضافة عنوان فقط للقائمة السوداء لم تُعلِّم الطلب القائم في حالة `New` (`Expected: True, Actual: False`).
  - `Preview_to_checkout_parity`: نجح (`PASS`) مؤكدًا تطابق الأسعار والعروض والكوبون والشحن والمقدم وحواجز `409 PRICE_CHANGED` و`400 BUNDLE_CONDITION_LOST` و`400 WITH_BOARD_CONDITION_LOST`.
- **الإصلاحات المنفَّذة:**
  - **`P06-BUG-01` (`M84_OrderCheckoutIdempotency` + `OrderService` + `OrderDrafting` + `RetailEndpoints.Sales`):** إضافة `checkout_idempotency_key` و`checkout_request_hash` بفهرس فريد جزئي `ux_store_orders_checkout_idempotency`، قفل استشاري `pg_advisory_xact_lock(hashtextextended(...))` داخل المعاملة، دعم `body.idempotencyKey` وترويسة `Idempotency-Key`، إعادة نفس الطلب دون تكرار الكوبون أو البريد (`WasReplayed`), `409 IDEMPOTENCY_KEY_CONFLICT` عند تغيّر الحمولة أو الحساب دون تسريب بيانات، وإعادة محاولة savepoint عند تصادم `ux_store_orders_reference`.
  - **`P06-BUG-02` (`CartContracts` + `CartEvaluationService` + `RetailEndpoints.Sales`):** تمرير `PickupEnabled` ورفض `Pickup` بـ `400` عند التعطيل.
  - **`P06-BUG-03` (`RetailEndpoints.Sales`):** التحقق من `OrderRules.Fulfillment` قبل `PickupEnabled` والتحقق من `OrderRules.Address` قبل `ShippingRateOf`.
  - **`P06-BUG-04` (`OrderRules.Email`):** تدقيق `MailAddress.TryCreate` + منع محارف التحكم والنطاق بلا نقطة أو نقطتين متتاليتين.
  - **`P06-BUG-05` (`BlacklistService.AddAsync`):** لف العملية في معاملة واحدة، مطابقة `AddressKey` للطلبات القائمة في حالة `New` مع قفلها بترتيب حتمي (`ORDER BY id`) وتعليمها `IsBlacklisted = true`.
- **الأدلة بعد الإصلاح (Green Verification):**
  - `Phase06Package1OnlineCheckoutTests`: **`6/6 PASS`** (شامل `M83 → M84` على صف legacy و`HasPendingModelChanges() == false`).
  - الانحدارات: `OrderRulesTests` + `ApiErrorCatalogTests` + `FreeShippingTests` + `Phase05CartAndDec06Tests`: **`PASS` (`0` فشل)**؛ `ApiContractTests`: **`4/4 PASS`**؛ `@mas/api-client`: `generate` + `tsc --noEmit 0` + **`5/5 PASS`**.
- **تسليم العقد المبكر لـ Codex:** مُوثَّق في `phases/phase-06/frontend-handoff.md §1`.

---

## الباقة 2 — الحجز الذري والتحرير ومهلة الحجز (`FIXED`)

- **الأدلة قبل الإصلاح (Red Baseline — `Phase06Package2ReservationTests` على PG17):**
  - `P06_BUG_06`: تأكيد طلبين متزامنين من جلستي HTTP متوازيتين بترتيب معكوس لتجميعات (`[B1, B2]` مقابل `[B2, B1]`) تسبّب فعليًا في **`HTTP 500 InternalServerError`** (deadlock `40P01`).
  - `P06_BUG_07`: إلغاء طلب قديم يحتوي على وحدة أُعيد بيعها لاحقًا على طلب نشط جديد سرق الوحدة من الطلب الجديد وأرجعها إلى `Available` (`Expected: "Sold", Actual: "Available"`).
  - `P06_BUG_08..10`: تشغيل دورتين متزامنتين لانتهاء الحجز (`ExpireDueReservationsAsync`) على طلب إشعار فقط أدار الطلب مرتين (`Expected: 1, Actual: 2` + حدث `ReservationExpired` مكرر)، ولم يُمسح `ReservationExpiredAtUtc` عند `Shipped` ولم يُعَد تنشيط الانتهاء عند تفعيل `AutoRelease` بعد انتهاء المهلة.
- **الإصلاحات المنفَّذة:**
  - **`P06-BUG-06` (`OrderStockAllocator.ClaimAsync`):** قفل حتمي مسبق لكل `assemblies` ثم `stock_items` (بما فيها أجزاء `DisplayOnly` ونسخ `Copies > 1`) بترتيب `ORDER BY id FOR UPDATE` قبل حجز `inventory_units` — صفر deadlocks `40P01` وصفر false-`409` livelocks.
  - **`P06-BUG-07` (`OrderStockAllocator.ReleaseAsync`):** قفل حتمي مطابق للترتيب العام (`assemblies` → `stock_items` → `inventory_units`) مع التحقق من عدم ملكية الوحدة لأي طلب نشط آخر غير ملغى (وليس عليه مرتجع غير مرفوض)، وإعادة نشر التجميعة فقط عندما تعود جميع وحداتها إلى `InAssembly`.
  - **`P06-BUG-08` (`OrderFulfillmentService` + `ReservationExpiryJob`):** التحقق من `order.ReservationExpiredAtUtc is not null` داخل `LockOrderAsync` وإحصاء الطلبات المعالَجة فعليًا فقط؛ نشر `StoreChanges.Area.Orders` حتى لحالات الإشعار فقط، وعزل أخطاء إرسال الإشعارات/الإيميلات لكل طلب في `RunOnceAsync`.
  - **`P06-BUG-09` (`OrderFulfillmentService`):** إحاطة `SetShippingAsync` و`SetReservationAsync` و`MarkCustomerUnreachableAsync` بمعاملة + `LockOrderAsync` لتحويل أي تعارض إلى `409` بدل `500`، وتصفير `ReservationExpiredAtUtc` عند تحويل طلب منتهي الإشعار إلى `AutoRelease = true` دون تحديد ساعات جديدة.
  - **`P06-BUG-10` (`OrderStatusService.UpdateStatusAsync`):** تصفير `ReservationExpiredAtUtc = null` مع `ReservedUntilUtc = null` عند الخروج من الحالات الحاجزة (`Shipped`/`Delivered`/`Cancelled`) ليختفي الطلب فورًا من مهام لوحة المتابعة (`DashboardTodo.ExpiredReservations`).
- **الأدلة بعد الإصلاح (Green Verification):**
  - `Phase06Package2ReservationTests`: **`4/4 PASS`** (شامل 6 دورات `[B1, B2]` vs `[B2, B1]`, 8 دورات `[S1, S2]` vs `[S2, S1]`, `DisplayOnly`, `Copies = 2` refill/Draft، و6 سباقات بين `ExpireDueReservationsAsync` و`Preparing`/`Cancelled`/`SetReservation`: `0` `500` و`0` livelock).
  - الانحدارات: `SalesPostgreSqlTests` (شامل `Adding_from_an_order_copies_the_customer_and_flags_the_new_orders_of_that_customer` بعد تضييق الربط الرجعي للعنوان الصريح في `BlacklistService.AddAsync` مع بقاء `P06_BUG_05` أخضر `PASS`) + `ApiErrorCatalogTests`: **`0` فشل**.
- **تأثير العقد على Codex:** لا تغيير في مخطط OpenAPI في الباقة 2؛ أُضيفت ملاحظة سلوك `409` وبث `StoreChanges.Area.Orders` في `phases/phase-06/frontend-handoff.md §2`.

---

## الباقة 3 — الحالات والتنفيذ والصلاحيات الفعلية (`FIXED`)

- **الأدلة قبل الإصلاح (Red Baseline — `Phase06Package3StatusesAndPermissionsTests` على PG17):**
  - `P06_BUG_12`: `POST /orders/{id}/status -> Cancelled` على طلب `Delivered` مرتبط بسجل مرتجع (`PendingInspection` أو `Inspected`) أعاد **`200 OK`** بدل `409 Conflict`.
  - `P06_BUG_13`: تمرير ملاحظات بطول `2001` حرفًا إلى `POST /orders/{id}/complete` تسبّب في **`500 InternalServerError`** (تجاوز `varchar(2000)`) بدل `400 BadRequest`.
  - `P06_BUG_14`: دور مخصص بصلاحية `Finance.VerifyPayment` فقط (أو `Sales.ApproveOrder` فقط) تلقّى **`403 Forbidden`** على `GET /orders/{id}/transfer-receipt` رغم امتلاكه صلاحية مراجعة الإيصال نفسها!
- **الإصلاحات المنفَّذة:**
  - **`P06-BUG-12` (`OrderStatusService.UpdateStatusAsync` + `ApiErrorMessages`):** منع إلغاء أي طلب يرتبط بسجل مرتجع غير مرفوض (`Status != Rejected`) برمز `409` (`"An order with a return record cannot be cancelled."` / `"لا يمكن إلغاء طلب مرتبط بسجل مرتجع."`)، مع إبقاء إلغاء الطلبات المسلمة غير المدفوعة والخالية من المرتجعات عاملًا (إلغاء الضمان + تحرير الوحدة + فاتورة `Void`).
  - **`P06-BUG-13` (`OrderStatusService.CompleteOrderAsync`):** التحقق من الحد الأقصى للملاحظات عبر `OrderRules.Optional(request.Notes, 2000, "Notes")` لرد `400` نظيف بدل `500`.
  - **`P06-BUG-14` (`RetailEndpoints.cs` + `RetailEndpoints.Sales.cs`):** فتح `GET /api/v1/admin/retail/orders/{id}/transfer-receipt` لصلاحية أيٍّ من `Sales.ViewOrders` أو `Finance.VerifyPayment` أو `Sales.ApproveOrder` ومنع غيرهم بـ `403`.
- **الأدلة بعد الإصلاح (Green Verification):**
  - `Phase06Package3StatusesAndPermissionsTests`: **`4/4 PASS`** (شامل مسار التوصيل مقابل الاستلام، سياسة السيريال `P04-DEC-01..02` والتعديل قبل التسليم والرفض بعده، الطلبات القديمة قبل `M81/M82`، `RowVersion` وتكرار الأمر، إلغاء العميل لطلبه، ومصفوفة 5 أدوار مخصصة منفصلة).
  - الانحدارات: `RetailAuthorizationMatrixTests` + `CashierRoleTests` + `Phase04SerialsAndInvoiceSnapshotTests` + `ApiErrorCatalogTests` + `ApiContractTests 4/4` + `@mas/api-client` (`generate + tsc 0 + 5/5`): **`0` فشل**.
- **تسليم العقد المبكر لـ Codex:** مُحدَّث في `phases/phase-06/frontend-handoff.md §3` مع تحديث `openapi.v1.json` و`schema.d.ts`.

---

## الباقة 4 — العربون والتحصيل والشحن والإلغاء (`FIXED`)

- **الأدلة قبل الإصلاح (Red Baseline — `Phase06Package4PaymentsAndUpfrontTests` على PG17):**
  - `P06_BUG_15`: إرسال دفعتين متزامنتين بنفس `idempotencyKey` من جلستي HTTP أدى لرفض إحدى المحاولتين بـ `409 Conflict` بدل إعادة نفس النتيجة (`Expected: OK, Actual: Conflict`).
  - `P06_BUG_16`: تسجيل دفعة `InstaPay` داخل خزنة `Cash` نجح فعليًا (`Expected: BadRequest, Actual: OK`)!
  - `P06_BUG_17..19` + `P06_BUG_13`: تمرير سبب إعفاء بطول `501` حرفًا إلى `/deposit/waive` تسبّب في **`500 InternalServerError`** بدل `400 BadRequest` (كما سُمِح قبل الإصلاح بإعفاء `Refunded`/`Waived` وتعديل دفع `Completed`/`Refunded` ومراجعة إيصال طلب مغلق).
- **الإصلاحات المنفَّذة:**
  - **`P06-BUG-15` (`M85_OrderPaymentIdempotency` + `OrderPaymentService` + `SalesContracts` + `RetailEndpoints.Sales` + `ApiErrorMessages`):** إضافة `idempotency_key` على `order_payments` بفهرس فريد جزئي `ux_order_payments_order_idempotency (order_id, idempotency_key) WHERE idempotency_key IS NOT NULL`، دعم `body.idempotencyKey` وترويسة `Idempotency-Key` (مع رفض التضارب بـ `400`)، فحص التكرار داخل `LockOrderAsync` قبل فحص `RowVersion` وإعادة `OrderView` بـ `200 OK` عند تطابق `(method, amount, moneyAccountId)` أو `409 IDEMPOTENCY_KEY_CONFLICT` عند اختلاف التفاصيل، مع الحفاظ الصريح على فهرس `e.HasIndex(x => x.OrderId)` لثبات `IX_order_payments_order_id`.
  - **`P06-BUG-16` (`OrderPaymentService.RecordAsync`):** تمرير `requireKindMatch: true` إلى `MoneyLedger.PostInAsync` لرفض أي عدم تطابق بين طريقة الدفع ونوع الخزنة بـ `400` دون أثر جزئي.
  - **`P06-BUG-17` (`OrderPaymentService.WaivePaymentAsync`):** رفض إعفاء طلب بحالة `Waived` أو `Refunded` بـ `409 Conflict`.
  - **`P06-BUG-18` (`OrderTrackingService.ReviewTransferReceiptAsync`):** رفض مراجعة إيصال التحويل لطلب `Cancelled` أو `Completed` بـ `409 Conflict`.
  - **`P06-BUG-19` (`OrderPaymentService.UpdatePaymentAsync`):** رفض تعديل حالة الدفع لطلب `Completed` أو `Refunded` بـ `409 Conflict`.
  - **`P06-BUG-13` (`OrderPaymentService`):** التحقق من طول سبب الإعفاء (`<= 500`) والملاحظات (`<= 2000`) لرد `400` نظيف بدل `500`.
- **الأدلة بعد الإصلاح (Green Verification):**
  - `Phase06Package4PaymentsAndUpfrontTests`: **`5/5 PASS`** (شامل `M84 → M85` على صف دفعة legacy و`HasPendingModelChanges() == false` + التزامن على الدفع + مطابقة الخزنة + حدود الخزنة والداشبورد وتقرير الأعمال والعمولة + `Step-Up` على الإعفاء + منع الإلغاء مع `netPaid > 0` + تزامن `CompleteOrder` بلا ازدواج استحقاق عمولة/شريك).
  - الانحدارات: `MoneyPostgreSqlTests` (**`12/12 PASS`**) + `BusinessReconciliationPostgreSqlTests` (**`7/7 PASS`**) + `Phase05RepairTests` (**`14/14 PASS`**) + `ApiErrorCatalogTests` (**`6/6 PASS`**) + `ApiContractTests` (**`4/4 PASS`**) + `@mas/api-client` (`generate + tsc 0 + 5/5 PASS`).
- **تسليم العقد المبكر لـ Codex:** مُحدَّث في `phases/phase-06/frontend-handoff.md §4` مع تحديث `openapi.v1.json` و`schema.d.ts` (قرارا `P06-DEC-02` و`P06-DEC-03` يبقيان مفتوحين للمالك دون افتراض).

---

## الباقة 5 — تتبع الضيف والعميل وبريد الطلب (`FIXED`)

- **الأدلة قبل الإصلاح (Red Baseline — `Phase06Package5TrackingAndEmailsTests` على PG17):**
  - `P06_BUG_21_and_24`: فشل فحص `Cache-Control: no-store` على `POST /track/{token}/transfer-receipt` (`String: "", Not found: "no-store"`)، ولم يحمِ حذف الملف القديم بـ `try/catch`، ولم يمنع `OrderTrackingService.RateAsync` التقييم بعد انتهاء نافذة `90` يومًا (`DetailsExpired`).
  - `P06_BUG_22`: `OrderMapping.CustomerTimeline` أسقط خطوة `Cancelled` عند إلغاء العميل لطلبه (`Collection: [TrackingStep { Status = New }]`) وعند الإلغاء التلقائي بانتهاء الحجز (`ReservationExpired:Released`).
  - `P06_BUG_25`: `OrderEmails.SummaryOf` مرّر `item.LineTotal` الخام (`1000.00` قبل خصم العرض `100`) و`order.Subtotal` (`850.00` بعد الكوبون `50`) بجانب `CouponDiscount = 50` ففشل التطابق الحسابي (`Expected: 900, Actual: 1000.00`).
- **الإصلاحات المنفَّذة:**
  - **`P06-BUG-21` (`OrderTrackingService.RateAsync` + `ApiErrorMessages`):** فحص `TrackingRules.DetailsExpired(deliveredAt, now, TrackingRules.DetailsVisibleDays)` داخل القفل `LockOrderAsync` ورفض التقييم بعد انتهاء النافذة بـ `409 Conflict` (`"The rating window for this order has expired."` / `"انتهت مهلة تقييم هذا الطلب."`).
  - **`P06-BUG-22` (`OrderMapping.CustomerTimeline`):** تحويل حدثَي `"CustomerCancelled"` و`"ReservationExpired:Released"` إلى `TrackingStep(OrderStatus.Cancelled, entry.CreatedAtUtc)` في الجدول الزمني للضيف والعميل مع إبقاء `Completed` مخفيًا (`D14`).
  - **`P06-BUG-24` (`RetailEndpoints.Sales.cs`):** إضافة `Cache-Control: no-store` على `RateOrderAsync` و`UploadOrderTransferReceiptAsync`، وحماية حذف ملف الإيصال القديم/البديل بـ `try/catch` مسجّل بـ `LogWarning` حتى لا يفشل طلب التزم فعليًا في قاعدة البيانات.
  - **`P06-BUG-25` (`OrderEmails.SummaryOf`):** احتساب إجمالي كل سطر بقيمته بعد العرض وقبل الكوبون، واحتساب `Subtotal = decimal.Round(order.Subtotal + order.CouponDiscount, 2)` بحيث يتحقق دائمًا `Subtotal - CouponDiscount + DeliveryFee == Total` وتطابق العرض بالعربية والإنجليزية في `EmailLayout.Order`.
- **الأدلة بعد الإصلاح (Green Verification):**
  - `Phase06Package5TrackingAndEmailsTests`: **`4/4 PASS`** (شامل تقنيع الهاتف وإخفاء الاسم/البريد/العنوان التفصيلي/التكلفة/السيريال/القائمة السوداء والـ `TrackingToken`، انتهاء نافذة `90` يومًا عبر `TimeProvider` ورفض التقييم بـ `409`، بقاء `200 OK` عند فشل حذف الإيصال السابق، `Cache-Control: no-store`، `CustomerTimeline` لإلغاء العميل وللإلغاء التلقائي عبر `ReservationExpiryJob.RunOnceAsync`، عزل ملكية العميل `404` للغير وللضيف، `ViewAs` بلا `TrackingToken` أو `Invoice.AccessToken`، مصفوفة التعتيم لـ `4` أدوار مخصصة، تطابق `SummaryOf` وتوقيت كل رسائل الطلب ومنع التكرار وغياب البريد و`no-reply@` وصمت `Completed`، ودورة فشل/تراجع أُسّي/استعادة/`DeadLetter` بعد 5 محاولات في صندوق اختبار معزول بلا أي إرسال SMTP حقيقي).
  - الانحدارات: `CustomerAdminTests` (**`14/14 PASS`**) + `FavouritesAndNotificationsTests` (**`8/8 PASS`**) + `InvoicePostgreSqlTests` (**`21/21 PASS`**) + `EmailLayoutTests` (**`18/18 PASS`**) + `TrackingRulesTests` (**`8/8 PASS`**) + `IdentityEmailOutboxPostgreSqlTests` (**`5/5 PASS`**) + `ApiErrorCatalogTests` (**`6/6 PASS`**) + `ApiContractTests` (**`4/4 PASS`**).
- **تأثير العقد على Codex:** لا تغيير في مخطط OpenAPI في الباقة 5؛ أُضيفت ملاحظات السلوك في `phases/phase-06/frontend-handoff.md §5`.
