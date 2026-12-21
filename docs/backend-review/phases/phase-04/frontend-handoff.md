# متطلبات وملاحظات تسليم الواجهة الأمامية لـ Codex — Phase 04 Frontend Handoff

- **المرحلة:** Phase 04 — المخزون والوحدات والتجميعات الجاهزة وحد العرض والجرد وماسح الباركود + **مسار السيريال المشترك (أولوية `A10`)** + **ملحق قرارات المالك المعتمدة (`P04-DEC-01` → `P04-DEC-03`)**
- **تاريخ آخر تحديث:** 2026-12-19 *(تمت مزامنة `packages/api-client/openapi.v1.json` و`packages/api-client/src/generated/schema.d.ts` بعد التحقق المستقل وإغلاق `P04-QA-01..05` وتنفيذ `P04-DEC-01..03`؛ `npm run typecheck -w @mas/api-client` و`npm test -w @mas/api-client` (`5/5`) ناجحة، مع توافق خلفي كامل و`0` تعديلات في `apps/web/`)*
- **الجمهور المستهدف:** Codex (مسؤول `apps/web/` — أولوية فورية لدفعة السيريال `A10`: `SerialReview.tsx`, `serial-review-rules.ts`, `OrderStatusActions.tsx`, `PosSummary.tsx`/`PosSold.tsx`, `SalesSettings` في الإعدادات، و`invoice-lines.ts`، وبالتبعية `Assemblies`, `Stocktake`, `Scanner`, و`PC Builder`)

---

## 1. أولوية المسار المشترك مع Codex (`A10`) — السيريال على الطلبات وPOS والتسليم والفواتير

### المبادئ الحاكمة في العقد
1. **لا مسارات مكررة:** توسعة آمنة ومُتوافقة خلفيًا على العقود القائمة فقط (`GET /api/v1/admin/storefront/settings`, `PUT /api/v1/admin/storefront/settings/sales`, `GET /api/v1/admin/retail/orders/{id}`, `POST /api/v1/admin/retail/orders/{id}/status`, `PUT /api/v1/admin/retail/units/{id}/serial`, `POST /api/v1/admin/retail/pos/preview`, `GET /api/v1/invoices/{token}`, `GET /api/v1/admin/retail/orders/{id}/invoice`).
2. **صفر كشف للتكلفة أو السيريال لغير المخوّل (`P04-DEC-02`):** الكاشير (بدون `Inventory.ViewCosts` وبدون `Inventory.ViewSerials` وبدون `System.StoreSettings`) يرى الآن بدقة هل لكل وحدة سيريال أم لا، وعدد الوحدات الناقصة، وقيمة إعداد الإلزام الحالي، والتنبيه المبكر في معاينة POS — بدون كشف أي رقم تسلسلي فعلي ولا أي تكلفة أو ربح أو صلاحية إضافية.
3. **التمييز الصريح بين "محجوب بالصلاحية" و"ناقص فعليًا":** عبر حقل `serialState` ثلاثي القيم (`"Present"` | `"Redacted"` | `"Missing"`). **لا يجوز خلط `Redacted` مع `Missing` أبدًا.**
4. **لقطة سيريال مجمّدة وقت إصدار الفاتورة:** عند `Delivered` يقفل الخادم وحدات الطلب (`FOR UPDATE`) ويجمّد `SerialNumberSnapshot` و`SerialSnapshotCapturedAtUtc` لكل `OrderItemComponent` ذريًا مع إصدار الفاتورة والضمان. إعادة الطباعة تبقى مطابقة لما صدر للعميل حتى لو رُجعت الوحدة أو عُدّل سيريالها أو أُعيد بيعها لاحقًا.
5. **البيانات القديمة (قبل `M81`) بلا أرقام وهمية:** إذا كانت الفاتورة سابقة لـ `M81` (`SerialSnapshotCapturedAtUtc == null`)، يعرض الخادم سيريال الضمان وقت البيع ثم سيريال الوحدة الحالي إن وُجد، وإلا `null` — لا يولّد رقمًا وهميًا أبدًا.
6. **السبب الداخلي لا يخرج للعميل مطلقًا ومنفصل عن `notes`:** `missingSerialReason` و`missingSerialRecordedByUserAccountId` و`missingSerialRecordedAtUtc` تظهر للموظف فقط داخل `AdminOrderDetailView.units`، **وليست موجودة أصلًا** في `InvoiceView` / `InvoicePartView` أو `CustomerOrderView` أو `TrackingView`، كما لا يُعتد بحقل `notes` العام كبديل عن السبب المهيكل للوحدة.

---

### أ) إعداد الإلزام الاختياري في إعدادات المبيعات (`P04-DEC-01`)

- **المسارات:**
  - القراءة (للمالك / حاملي `System.StoreSettings`): `GET /api/v1/admin/storefront/settings` → `sales.requireSerialOrReasonOnDelivery`
  - التعديل (يتطلب `System.StoreSettings` + `X-Step-Up-Code`): `PUT /api/v1/admin/storefront/settings/sales`
- **الحقل الجديد في `SalesSettings`:**
  - `requireSerialOrReasonOnDelivery: boolean`
- **القيمة الافتراضية (اقتراح تقني للتوافق الخلفي — وليس قرارًا إضافيًا من المالك):**
  - افتراضيًا **`false`** (سلوك التنبيه غير المانع للمتاجر القائمة حتى يفعّله المالك صراحةً من شاشة الإعدادات)، حفاظًا على التوافق مع سلوك الخادم السابق (`Delivery_missing_serial_reasons_validation_and_backwards_compatibility`) وعدم تعطيل تسليم الطلبات القائمة فجأة قبل ربط الواجهة وتفعيل المالك.
- **مثال جسم `PUT /api/v1/admin/storefront/settings/sales`:**
  ```json
  {
    "value": {
      "reservationHours": 24,
      "reservationAutoRelease": false,
      "posMaxDiscountPercent": 10,
      "requireSerialOrReasonOnDelivery": true
    },
    "rowVersion": 1
  }
  ```

---

### ب) تفاصيل الطلب للموظف والكاشير (`GET /api/v1/admin/retail/orders/{id}`)

- **الصلاحية:** `Sales.ViewOrders` (يمتلكها `Cashier` بدون `Inventory.ViewSerials` وبدون `Inventory.ViewCosts` وبدون `System.StoreSettings`).
- **الإضافات على `AdminOrderDetailView.serialSummary: OrderSerialSummaryView | null`:**
  - `totalUnits: number` — إجمالي الوحدات المحجوزة/المباعة في الطلب (بما فيها وحدات التجميعات والقطع المكررة).
  - `withSerialCount: number` — الوحدات التي لها سيريال فعلي (حتى لو كانت مخفية عن الكاشير كـ `Redacted`).
  - `missingSerialCount: number` — الوحدات التي ليس لها سيريال فعليًا (`serialState === "Missing"`).
  - `documentedMissingCount: number` — الوحدات الناقصة المسجّل لها سبب داخلي (`missingSerialReason != null`).
  - `undocumentedMissingCount: number` — الوحدات الناقصة بدون سبب مسجّل بعد.
  - `hasMissingSerials: boolean` — `missingSerialCount > 0`.
  - **`requireSerialOrReasonOnDelivery: boolean`** *(`P04-DEC-01`)* — القيمة الحية الحالية لإعداد المتجر، تُمرَّر هنا حتى يعرفها الكاشير ويضبط بها سلوك زر التسليم (مانع/تنبيهي) **دون الحاجة لصلاحية `System.StoreSettings`**.
- **الإضافات على كل عنصر في `AdminOrderDetailView.units: AdminOrderUnitView[]`** (مرتّبة حتميًا حسب `(orderItemId, stockItemCode, componentId)`):
  - `serialState: "Present" | "Redacted" | "Missing"`:
    - `"Present"`: للوحدة سيريال والعارض يملك `Inventory.ViewSerials` → `serialNumber` يحتوي النص الفعلي و`hasSerial: true`.
    - `"Redacted"`: للوحدة سيريال فعلي لكن العارض **لا** يملك `Inventory.ViewSerials` (مثل الكاشير) → `serialNumber: null` و`hasSerial: true`. **يجب ألا تُعامل هذه الحالة على أنها "سيريال ناقص"!**
    - `"Missing"`: الوحدة **فعليًا بلا سيريال** → `serialNumber: null` و`hasSerial: false`.
  - `hasSerial: boolean` — `true` في حالتي `"Present"` و`"Redacted"`، و`false` في `"Missing"` فقط.
  - `serialEditable: boolean` — `true` **فقط** عندما يملك العارض `Inventory.StockAdjust` وتكون الوحدة ما زالت قابلة لتعديل السيريال (قبل التسليم/إصدار الفاتورة ولم تُرجَع ولم تُتلف ولم يُجمّد سيريالها).
  - `missingSerialReason?: string | null` — السبب الداخلي المسجّل وقت التسليم (إن وُجد).
  - `missingSerialRecordedByUserAccountId?: string | null` — معرّف الموظف الذي سجّل السبب.
  - `missingSerialRecordedAtUtc?: string | null` — التوقيت الفعلي UTC لتسجيل السبب.

> **تعديل مطلوب في `apps/web/src/features/admin/orders/serial-review-rules.ts`:**
> - استخدم `unit.serialState === "Missing"` (أو `!unit.hasSerial`) لاكتشاف السيريال الناقص، ولا تعتمد على `unit.serialNumber == null` وحدها (لأن `Redacted` تكون `serialNumber: null` مع `hasSerial: true`).
> - استخدم `unit.serialEditable` لإظهار/تفعيل زر تعديل السيريال (`Inventory.StockAdjust` فقط — لا يظهر للكاشير).
> - استخدم `detail.serialSummary?.requireSerialOrReasonOnDelivery` لتحديد هل الواجهة تُلزم إدخال سبب لكل وحدة `Missing` قبل إرسال `Delivered` أم تكتفي بالتنبيه غير المانع، مع معالجة رد الخادم `409` بكود `SERIAL_REASON_REQUIRED` في حالة تفعيل المالك للإعداد أثناء فتح الطلب.

---

### ج) تعديل السيريال قبل التسليم (`PUT /api/v1/admin/retail/units/{id}/serial` — `P04-DEC-02`)

- **الصلاحية المعتمدة نهائيًا (`P04-DEC-02`):** **مسؤول المخزون فقط عبر `Inventory.StockAdjust`**. الكاشير **لا** يملك هذه الصلاحية (`403 Forbidden`) ولم تُضف له أي صلاحية جديدة؛ دوره يقتصر على رؤية النقص وتوثيق سبب عدم وجود السيريال لكل وحدة عند التسليم أو طلب الإدخال من مسؤول المخزون.
- **الجسم:** `{ "serialNumber": "SN-RTX4060-001" }` (أو `null` للمسح قبل التسليم فقط).
- **السلوك والقواعد المؤكدة في Phase 04:**
  - مسموح للوحدات في حالة `Available` أو `InAssembly` أو `PendingInspection` **وكذلك الوحدات المحجوزة على طلب قبل التسليم** (`status === "Sold"` والطلب النشط غير المرجع ما زال `Confirmed` أو `Preparing` أو `Shipped` ولم تصدر له فاتورة ولم يُجمّد `SerialSnapshotCapturedAtUtc` — شاملًا الوحدات المعاد بيعها بعد مرتجع مفحوص).
  - **ممنوع بـ `409 Conflict`:** بعد تسليم الطلب (`Delivered` / `Completed`) أو إصدار فاتورة أو تجميد اللقطة أو عند المرتجع (`Returned`) أو الإتلاف (`Scrapped`).
  - **ممنوع بـ `400 Bad Request`:** إذا احتوى السيريال على أحرف تحكم غير صالحة أو تجاوز **`64` حرفًا** (`StockItemRules.MaxSerialLength = 64`). *(تنبيه: الحد `128` حرفًا خاص فقط بالرمز الممسوح في نقطة الجرد `POST /stocktakes/{id}/scan` وليس بطول السيريال).*
  - **ممنوع بـ `409 Conflict`:** عند تكرار سيريال مستخدم بالفعل على أي وحدة أخرى في المخزون (حماية بقفل استشاري `pg_advisory_xact_lock(74829107)` داخل معاملة + قفل صف `inventory_units FOR UPDATE` متزامن خطيًا مع التسليم).

---

### د) حفظ أسباب عدم وجود سيريال والتحقق الإلزامي الاختياري عند التسليم (`POST /api/v1/admin/retail/orders/{id}/status` — `P04-DEC-01`)

- **الصلاحية:** كما هي (`Sales.ApproveOrder` للجميع، أو `Sales.FulfillStorePickup` لطلبات `Pickup` فقط — يرفض `Delivery` بـ `403` للكاشير).
- **الجسم المرسل عند التسليم:**
  ```json
  {
    "status": "Delivered",
    "notes": "تم التسليم للعميل بالمحل",
    "rowVersion": 4,
    "missingSerialReasons": [
      {
        "unitId": "44444444-4444-4444-4444-444444444444",
        "reason": "كابل أصلي من الشركة المصنعة بدون رقم تسلسلي مطبوع على العبوة أو القطعة"
      }
    ]
  }
  ```
- **قواعد التحقق على الخادم (تُطبَّق على السياسة الحية وقت التسليم والوحدات الفعلية المخصصة للطلب في جميع المسارات: الاستلام `Pickup`، التوصيل `Delivery`، مبيعات `POS`، الوحدات المكررة `quantity > 1`، وتجميعات `Reserved` و`DisplayOnly`):**
  1. إذا أُرسلت `missingSerialReasons` مع حالة غير `"Delivered"` → **`400 Bad Request`** (`"Missing-serial reasons can only be recorded when delivering an order."`).
  2. إذا كان أي عنصر في القائمة `null` أو كان `reason` فارغًا/مسافات فقط أو أطول من `500` حرف → **`400 Bad Request`** (`"A missing-serial reason is required and must be at most 500 characters."`).
  3. إذا احتوى `reason` على محارف تحكم غير صالحة (مثل `\0` أو `\u0007`) → **`400 Bad Request`** (`"A missing-serial reason contains invalid control characters."`).
  4. إذا كان `unitId` غير تابع لهذا الطلب → **`400 Bad Request`** (`"A missing-serial reason refers to a unit outside this order."`).
  5. إذا تكرر نفس `unitId` في القائمة → **`400 Bad Request`** (`"Duplicate missing-serial reason for the same unit."`).
  6. إذا كانت الوحدة **تمتلك سيريالًا بالفعل** → **`409 Conflict`** (`"A missing-serial reason cannot be recorded for a unit that already has a serial number."`).
  7. **عند تفعيل `SalesSettings.requireSerialOrReasonOnDelivery == true` (`P04-DEC-01`):**
     - إذا وُجدت أي وحدة فعلية في الطلب بلا سيريال وبلا سبب واضح في `missingSerialReasons` (حتى عند إغفال `missingSerialReasons` أو إرسالها `[]` وحتى مع وجود نص في `notes`) → يرفض الخادم التسليم قبل إصدار أي فاتورة أو ضمان أو تغيير حالة، ويعيد **`409 Conflict`** مع ProblemDetails:
       ```json
       {
         "type": "about:blank",
         "title": "يجب إدخال سبب واضح لكل وحدة بدون رقم تسلسلي قبل التسليم.",
         "status": 409,
         "code": "SERIAL_REASON_REQUIRED",
         "missingUnitIds": [
           "44444444-4444-4444-4444-444444444444"
         ]
       }
       ```
       *(بالإنجليزي عند غياب `Accept-Language: ar`: `"Each unit without a serial number requires a clear reason before delivery."`؛ ويمكن للواجهة تمييز الوحدات الناقصة مباشرةً عبر `missingUnitIds` وإعادة المحاولة دون فقدان الحالة).*
  8. **عند إيقاف `SalesSettings.requireSerialOrReasonOnDelivery == false`:**
     - يسمح الخادم بالتسليم حتى مع إغفال `missingSerialReasons` (مع تنبيه الواجهة)، ويستمر في التحقق من أي أسباب مُرسلة وحفظها كاملةً مع الموظف والتوقيت.
  9. **ثبات الفواتير التاريخية:** تغيير الإعداد ON/OFF لا يمس الفواتير أو الطلبات المُسلَّمة سابقًا.

---

### هـ) التنبيه المبكر في معاينة الكاشير (`POST /api/v1/admin/retail/pos/preview` — `P04-DEC-03`)

- **الصلاحية:** `Sales.CreatePOS` (يمتلكها `Cashier` بدون `Inventory.ViewCosts` وبدون `Inventory.ViewSerials`).
- **الحقل الجديد في `PosPreview`:**
  - `hasMissingSerials: boolean` *(افتراضي `false`)*
- **كيف يُحسب:**
  - يحاكي الخادم ترتيب تخصيص الوحدات الفعلي لـ `OrderStockAllocator.ClaimAsync` بالضبط (التجميعات الكاملة `Reserved` و`DisplayOnly` ← أجزاء التفكيك `Split` المختارة فقط دون الأجزاء الراجعة للمخزون ← سطور المخزون بترتيب FIFO حتمي `(ReceivedAtUtc, Id)` مع تتبع الوحدات المتوقعة عبر السطور المكررة).
  - **قراءة فقط 100%:** لا يحجز أي وحدة، لا يأخذ أقفالًا، ولا يغيّر المخزون.
  - **صفر تسريب:** لا يضيف أي أرقام تسلسلية ولا يكشف أي تكاليف أو أرباح أو حصص شركاء (`costTotal`, `profit`, `partnerShares`, `lines[*].cost` تظل كلها `null` للكاشير)، ولا يغيّر مصفوفة `warnings` القائمة.
- **توثيق مهم لفرق المعاينة مقابل التسليم الفعلي (يجب مراعاته في الواجهة):**
  - لأن `PosPreview` لا يحجز الوحدات، قد تتغيّر الوحدة الفعلية المخصّصة للطلب أو حالة سيريالها بين لحظة المعاينة ولحظة تأكيد البيع أو التسليم (مثلًا: طلب آخر يحجز الوحدة الأقدم التي كانت بسيريال فيحصل طلب POS على الوحدة التالية التي بلا سيريال، أو يقوم مسؤول المخزون بإدخال السيريال قبل التسليم).
  - لذلك يظل `PosPreview.hasMissingSerials` **تنبيهًا مبكرًا إرشاديًا فقط** قبل تأكيد البيع، بينما **التحقق النهائي المُلزم** عند `Delivered` يعتمد دائمًا على الوحدات الفعلية المخصّصة للطلب (`AdminOrderDetailView.units` / `serialSummary`) وعلى القيمة الحية لـ `requireSerialOrReasonOnDelivery`.

---

### و) الفاتورة العامة وفاتورة الإدارة وإعادة الطباعة (`GET /api/v1/invoices/{token}` و`GET /api/v1/admin/retail/orders/{id}/invoice`)

- كل سطر فاتورة (`InvoiceLineView`) يحتوي `parts: InvoicePartView[]` — وحدة واحدة لكل قطعة مباعة (بما فيها كل قطع التجميعة الجاهزة سواء `Reserved` أو `DisplayOnly`، وكل قطعة في السطور المكررة `quantity > 1`) بترتيب حتمي `(code, componentId)`.
- **الحقل `serialState?: "Present" | "Redacted" | "Missing" | null` على `InvoicePartView`:**
  - في الفاتورة العامة `/api/v1/invoices/{token}` (تُظهر السيريال للعميل): تكون `"Present"` مع `serialNumber` المجمّد، أو `"Missing"` مع `serialNumber: null`.
  - في فاتورة الإدارة `/api/v1/admin/retail/orders/{id}/invoice`:
    - مع `Inventory.ViewSerials`: `"Present"` + السيريال المجمّد، أو `"Missing"` + `null`.
    - بدون `Inventory.ViewSerials` (مثل الكاشير): `"Redacted"` + `serialNumber: null` إذا كان للوحدة سيريال مجمّد، أو `"Missing"` + `serialNumber: null` إذا كانت فعلًا بلا سيريال؛ ويعود `accessToken: ""` لمنع تجاوز الحجب بالرابط العام.
- **لا يحتوي `InvoicePartView` ولا `InvoiceView` على أي سبب داخلي أو معرّف موظف أو تكلفة.**
- **إعادة الطباعة بعد المرتجع أو تعديل السيريال أو إعادة البيع:** تظل تعرض `SerialNumberSnapshot` المجمّد وقت إصدار الفاتورة الأصلية دون تأثر بأي تعديل لاحق على جدول `inventory_units`.

---

## 2. أمثلة JSON كاملة للحالات المرجعية (للاختبار وربط `A10`)

### مثال 1: كاشير (`Cashier`) يقرأ طلبًا قبل التسليم مع تفعيل الإلزام (`requireSerialOrReasonOnDelivery: true`)
`GET /api/v1/admin/retail/orders/{orderId}`
```json
{
  "order": {
    "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    "reference": "ORD-20261219-0001",
    "status": "Preparing",
    "fulfillmentMethod": "Pickup",
    "total": 15350.00,
    "rowVersion": 2
  },
  "units": [
    {
      "unitId": "11111111-1111-1111-1111-111111111111",
      "productId": "22222222-2222-2222-2222-222222222222",
      "name": "RTX 4060 8GB",
      "stockItemCode": "MA-0010",
      "condition": "New",
      "inspectionCondition": null,
      "serialNumber": null,
      "status": "Sold",
      "orderItemId": "33333333-3333-3333-3333-333333333333",
      "maxRefund": 15000.00,
      "hasReturn": false,
      "serialState": "Redacted",
      "hasSerial": true,
      "serialEditable": false,
      "missingSerialReason": null,
      "missingSerialRecordedByUserAccountId": null,
      "missingSerialRecordedAtUtc": null
    },
    {
      "unitId": "44444444-4444-4444-4444-444444444444",
      "productId": "55555555-5555-5555-5555-555555555555",
      "name": "DisplayPort 1.4 Cable",
      "stockItemCode": "MA-0042",
      "condition": "New",
      "inspectionCondition": null,
      "serialNumber": null,
      "status": "Sold",
      "orderItemId": "66666666-6666-6666-6666-666666666666",
      "maxRefund": 350.00,
      "hasReturn": false,
      "serialState": "Missing",
      "hasSerial": false,
      "serialEditable": false,
      "missingSerialReason": null,
      "missingSerialRecordedByUserAccountId": null,
      "missingSerialRecordedAtUtc": null
    }
  ],
  "serialSummary": {
    "totalUnits": 2,
    "withSerialCount": 1,
    "missingSerialCount": 1,
    "documentedMissingCount": 0,
    "undocumentedMissingCount": 1,
    "hasMissingSerials": true,
    "requireSerialOrReasonOnDelivery": true
  }
}
```
> لاحظ: الوحدة الأولى لها `serialNumber: null` لكن `serialState: "Redacted"` و`hasSerial: true` → لا تُحسب ناقصة؛ الوحدة الثانية لها `serialState: "Missing"` و`hasSerial: false` → مع `requireSerialOrReasonOnDelivery: true` يلزم إدخال سبب للوحدة الثانية (أو إدخال سيريالها بواسطة مسؤول المخزون) قبل التسليم.

### مثال 2: معاينة POS للكاشير مع وجود وحدة بلا سيريال (`POST /api/v1/admin/retail/pos/preview`)
```json
{
  "lines": [
    {
      "name": "DisplayPort 1.4 Cable",
      "code": "MA-0042",
      "quantity": 2,
      "shownPrice": 350.00,
      "salePrice": 350.00,
      "cost": null,
      "belowCost": false
    }
  ],
  "linesTotal": 700.00,
  "discount": 0.00,
  "subtotal": 700.00,
  "deliveryFee": 0.00,
  "total": 700.00,
  "costTotal": null,
  "profit": null,
  "warnings": [],
  "returningToStock": [],
  "partnerShares": null,
  "coupon": null,
  "customerBlacklisted": false,
  "hasMissingSerials": true
}
```
> لاحظ: `hasMissingSerials: true` ينبّه الكاشير مبكرًا قبل تأكيد البيع، بينما التكاليف (`cost`, `costTotal`, `profit`, `partnerShares`) كلها `null` ولا يظهر أي رقم تسلسلي.

### مثال 3: موظف يملك `Inventory.ViewSerials` + `Inventory.StockAdjust` يرى نفس الطلب بعد التسليم وتوثيق السبب
`GET /api/v1/admin/retail/orders/{orderId}`
```json
{
  "units": [
    {
      "unitId": "11111111-1111-1111-1111-111111111111",
      "name": "RTX 4060 8GB",
      "stockItemCode": "MA-0010",
      "serialNumber": "SN-RTX4060-9001",
      "serialState": "Present",
      "hasSerial": true,
      "serialEditable": false,
      "missingSerialReason": null,
      "missingSerialRecordedByUserAccountId": null,
      "missingSerialRecordedAtUtc": null
    },
    {
      "unitId": "44444444-4444-4444-4444-444444444444",
      "name": "DisplayPort 1.4 Cable",
      "stockItemCode": "MA-0042",
      "serialNumber": null,
      "serialState": "Missing",
      "hasSerial": false,
      "serialEditable": false,
      "missingSerialReason": "كابل إكسسوار بدون رقم تسلسلي من المصنع",
      "missingSerialRecordedByUserAccountId": "77777777-7777-7777-7777-777777777777",
      "missingSerialRecordedAtUtc": "2026-12-19T10:30:00Z"
    }
  ],
  "serialSummary": {
    "totalUnits": 2,
    "withSerialCount": 1,
    "missingSerialCount": 1,
    "documentedMissingCount": 1,
    "undocumentedMissingCount": 0,
    "hasMissingSerials": true,
    "requireSerialOrReasonOnDelivery": true
  }
}
```

### مثال 4: الفاتورة العامة للعميل (`GET /api/v1/invoices/{token}`) لطلب فيه تجميعة + قطعة مكررة (`quantity: 2`)
```json
{
  "number": "INV-20261219-0001",
  "status": "Issued",
  "lines": [
    {
      "code": "BLD-01",
      "name": "تجميعة ألعاب 1080p",
      "buildCode": "BLD-01",
      "quantity": 1,
      "unitPrice": 35000.00,
      "lineTotal": 35000.00,
      "discount": 0,
      "parts": [
        {
          "code": "MA-0001",
          "name": "Ryzen 5 5600",
          "condition": "New",
          "serialNumber": "SN-CPU-1001",
          "warrantyLabel": "3 سنوات",
          "warrantyEndsAtUtc": "2029-12-19T10:30:00Z",
          "warrantyStatus": "Active",
          "serialState": "Present"
        },
        {
          "code": "MA-0004",
          "name": "16GB DDR4 3200",
          "condition": "New",
          "serialNumber": "SN-RAM-A",
          "warrantyLabel": "3 سنوات",
          "warrantyEndsAtUtc": "2029-12-19T10:30:00Z",
          "warrantyStatus": "Active",
          "serialState": "Present"
        },
        {
          "code": "MA-0004",
          "name": "16GB DDR4 3200",
          "condition": "New",
          "serialNumber": "SN-RAM-B",
          "warrantyLabel": "3 سنوات",
          "warrantyEndsAtUtc": "2029-12-19T10:30:00Z",
          "warrantyStatus": "Active",
          "serialState": "Present"
        }
      ]
    },
    {
      "code": "MA-0042",
      "name": "DisplayPort 1.4 Cable",
      "buildCode": null,
      "quantity": 2,
      "unitPrice": 350.00,
      "lineTotal": 700.00,
      "discount": 0,
      "parts": [
        {
          "code": "MA-0042",
          "name": "DisplayPort 1.4 Cable",
          "condition": "New",
          "serialNumber": "SN-CBL-01",
          "warrantyLabel": null,
          "warrantyEndsAtUtc": null,
          "warrantyStatus": null,
          "serialState": "Present"
        },
        {
          "code": "MA-0042",
          "name": "DisplayPort 1.4 Cable",
          "condition": "New",
          "serialNumber": null,
          "warrantyLabel": null,
          "warrantyEndsAtUtc": null,
          "warrantyStatus": null,
          "serialState": "Missing"
        }
      ]
    }
  ]
}
```
> لاحظ: لا يوجد `missingSerialReason` ولا `missingSerialRecordedByUserAccountId` في الفاتورة مطلقًا؛ والقطع المكررة (`MA-0004` داخل التجميعة و`MA-0042` في السطر الثاني) تظهر كل وحدة منفصلة بسيريالها أو `null` بدون توليد رقم وهمي.

---

## 3. إصلاحات Phase 04 الأخرى ذات الأثر على الواجهة الأمامية

1. **إخفاء السيريال في نقاط التجميعة (`GET /api/v1/admin/retail/assemblies/{id}` وما يتبعها):**
   - الآن تحترم جميع نقاط التجميعة صلاحية `Inventory.ViewSerials` (تعود `serialNumber: null` لمن لا يملك الصلاحية بدل تسريبه سابقًا — `P04-BUG-04`).
2. **التجميعات من نوع `DisplayOnly` وعرض السعر (`POST /api/v1/store/quote`):**
   - باتت مدعومة بالكامل في `GET /api/v1/builder/from-build/{code}` (`BuilderItemService.MatchBuildAsync` — `P04-BUG-02`) وفي `POST /api/v1/store/quote` (`QuoteService` يعرض الآن مكونات `PlannedParts` كاملة بدل `parts: []` — `P04-QA-03`).
   - نسخ تجميعة (`POST .../copy`) يحافظ على `StockMode = DisplayOnly`.
   - محاولة إرفاق وحدات فعلية بتجميعة `DisplayOnly` أو تحويل `DisplayOnly → Reserved` وهي منشورة تعيد الآن `409 Conflict` مع رسالة عربية فصحى واضحة (`P04-BUG-02` / `P04-BUG-03`).
3. **ماسح الباركود (`POST /api/v1/scanner-sessions/{token}/push`):**
   - الكود غير الصالح أو الفارغ أو المحتوي على أحرف تحكم يعيد الآن **`400 Bad Request`** (بدل `404` سابقًا).
   - امتلاء سعة الجلسة (`200` مسحة) يعيد الآن **`409 Conflict`** (بدل `404` سابقًا).
   - الجلسة المغلقة/المنتهية/غير الموجودة تظل تعيد **`404 Not Found`** (`P04-BUG-06`).
4. **الجرد (`POST .../stocktakes/{id}/scan` و`GET .../export/stocktakes/{id}`):**
   - رفض الرمز الممسوح الأطول من **`128` حرفًا** بـ `400 Bad Request` *(منفصل عن حد السيريال `64` حرفًا)*.
   - تصدير الجرد يحذف عمود `serial` بالكامل عند غياب `Inventory.ViewSerials` (مثلما يحذف `cost` عند غياب `Inventory.ViewCosts` — `P04-BUG-05`).
5. **سبب ظهور قطع `BLD-01` غير متاحة محليًا في بيانات العرض (`P04-DATA-01`):**
   - تم التحقق المستقل: السبب من **بيانات العرض التجريبية فقط** وليس من قاعدة التوفر أو المطابقة (لم نُرخِ أي شرط نشر أو توفر):
     1. `PreviewDemoSeeder.Stock.cs` ينشئ كل الأصناف بـ `PhotoCount == 0`، وقاعدة النشر تشترط `PhotoCount >= 3` (`StockItemRules.PublishedFilter`).
     2. حتى بعد رفع 3 صور، القطعة `board-b550m` (`ASUS Prime B550M-A`) مزروعة بـ `quantity = 4` وجميع وحداتها الأربع مستهلكة (`BLD-01` + `BLD-03` + `demo4` + `demo8`) فتتبقى `0` وحدة حرة لـ `PC Builder` (`from-build/BLD-01`).

---

## 4. حالة قرارات المالك لـ Phase 04 ومتطلبات الربط في Codex (`A10`)

| المعرّف | القرار المعتمد من المالك | حالة الباك إند والعقد | المطلوب في Codex (`apps/web/`) |
|---|---|---|---|
| **`P04-DEC-01`** | إعداد اختياري `SalesSettings.requireSerialOrReasonOnDelivery` + إرجاعه في `serialSummary.requireSerialOrReasonOnDelivery` + رفض `409 SERIAL_REASON_REQUIRED` عند التفعيل *(الافتراضي `false` مقترح تقني للتوافق الخلفي)* | **مُنفَّذ ومُزامن في `openapi.v1.json` و`schema.d.ts`** | إضافة مفتاح الإعداد في شاشة إعدادات المبيعات + قراءة `serialSummary.requireSerialOrReasonOnDelivery` في `OrderStatusActions`/`SerialReview` + معالجة `409 SERIAL_REASON_REQUIRED` و`missingUnitIds` |
| **`P04-DEC-02`** | حصر إدخال وتعديل السيريال بمسؤول المخزون فقط (`Inventory.StockAdjust`) دون منح الكاشير صلاحية إضافية | **مُنفَّذ ومُتحقَّق منه (`403` للكاشير، `serialEditable` محصور في `Inventory.StockAdjust`)** | إظهار تحرير السيريال فقط عند `unit.serialEditable === true` وإبقاء الكاشير على التنبيه وتوثيق السبب بدون خلط `Redacted` و`Missing` |
| **`P04-DEC-03`** | إضافة `PosPreview.hasMissingSerials` كتنبيه مبكر قبل تأكيد البيع مع بقاء التحقق النهائي على الوحدات الفعلية عند التسليم | **مُنفَّذ ومُزامن في `openapi.v1.json` و`schema.d.ts`** | عرض تنبيه مبكر غير مانع في شاشة POS عند `preview.hasMissingSerials === true` مع مراعاة إمكانية تغيّر الوحدة الفعلية قبل التسليم |
| **أعمدة الفاتورة المطبوعة** | عرض `parts` و`serialState` في `apps/web/src/features/invoice/invoice-lines.ts` | **جاهز في `schema.d.ts`** | عدم إظهار `"غير محدد"` عند `Redacted` للموظف، وإظهار كل سيريال للعميل عند `Present` وفراغ نظيف بدون رقم وهمي عند `Missing` |
