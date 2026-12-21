# التحقق المستقل من ملحق المرحلة السادسة — Phase 06 Addendum Independent Verification

- **المرحلة والنطاق:** ملحق Phase 06 المعتمد من المالك في 20 ديسمبر 2026 (`P06-DEC-01..04` بالترتيب: **ب، ب، أ، ب**) والبنود المتأثرة به فقط (`M86_OrderPreDeliveryRefunds`, `M72_CollectPickupCashPermission`, رد صافي المقبوض قبل التسليم وإلغاء المشحون، حوكمة الإعفاءين، صلاحية `Sales.CollectPickupCash`، تصحيح بيانات التواصل والعنوان للطلب المفتوح، وملاحظتا ربط واجهة Codex في `docs/delivery-checkpoint.md#p06-refund`).
- **المراجع المستقل:** Neon High *(محادثة مستقلة بعد تسليم Neon Extra للملحق بحالة `FIXED` وبعد ربط Codex للعقود الأربعة بالواجهة)*
- **التاريخ:** 2026-12-20
- **الحكم النهائي:** **`FIXED / NOT VERIFIED` لملحق Phase 06 — معلّق لحين إغلاق عيبين مثبتين عمليًا على PostgreSQL 17 (`P06-ADD-VERIFY-01` و`P06-ADD-VERIFY-02`) وحسم فجوتَي عقد ربط الواجهة (`P06-ADD-CONTRACT-01` و`P06-ADD-CONTRACT-02`)** *(يظل حكم **`VERIFIED`** السابق بتاريخ 19 ديسمبر 2026 في [`independent-verification.md`](independent-verification.md) ساريًا لنطاق Phase 06 الأساسي قبل الملحق؛ **توقف تام قبل Phase 07**؛ `0` تعديلات في `src/`, `tests/`, `packages/`, `apps/web/`, خطط Codex أو قاعدة المتجر `5543`؛ بلا Commit/Push/Deploy)*.

> **ملخص تنفيذي سريع:**
> - **عزل البيئة وسلامة النسخة (`100%`):** نُسخت شجرة العمل الحالية (متضمنةً جميع تعديلات Extra وCodex والملفات غير المتتبعة، وبلا أسرار أو `App_Data` أو `apps/web`) إلى `%TEMP%\p06-addendum-verify-worktree` مع مطابقة **`38 / 38` بصمة `SHA-256`** قبل وبعد التحقق (`MISMATCHES=0`). نُفّذت كل الاختبارات ضد حاويات `postgres:17-alpine` مؤقتة عبر Testcontainers (`npipe://./pipe/dockerDesktopLinuxEngine`). حُذفت البيئة المؤقتة بالكامل بعد الانتهاء (`TEMP_DIR_EXISTS=False`, `HASH_FILE_EXISTS=False`, وصفر حاويات Testcontainers متبقية؛ وبقيت حاوية المتجر `mohamedalistore-postgres-1` على `127.0.0.1:5543` دون أي مساس).
> - **الاختبارات المستقلة الإضافية (`IndepAdd_01..06` — `7` حالات PG17+HTTP مؤقتة في النسخة المعزولة وحدها):**
>   - **`5 / 7 PASS`:** الترقية من `M85`/`M71` إلى `M86`/`M72` ومطابقة مخطط قاعدة جديدة 100% + حفظ البيانات + التفويض والسحب الحيّ (`IndepAdd_01`) · رد صافي المقبوض مع الشحن ورد سابق + التراجع عند عجز الرصيد + إعادة المحاولة بعد فقد الرد بنفس المفتاح ورمز Step-Up جديد + إلغاء الشحنة وانتظار الفحص (`IndepAdd_02a`) · التزامن بحواجز فعلية `CountdownEvent` ضد الدفع والإلغاء والتسليم (`IndepAdd_02b`) · دور مخصص لـ `Sales.CollectPickupCash` بدفعة جزئية ومكملة وإعادة وخزنة غير نشطة وتزامن وعزل صلاحيات (`IndepAdd_04`) · والتحقق العملي من ملاحظتَي Codex العقديتين (`IndepAdd_06`).
>   - **`2 / 7 FAIL` — عيبان حقيقيان مثبَتان عمليًا على PostgreSQL 17:**
>     1. **`P06-ADD-VERIFY-01` (`IndepAdd_05` — خصوصية ملاحظات حدث `Contact:Updated`):** النص الحرّ الذي يكتبه الموظف في حقل `note` عند `PUT /orders/{id}/customer-contact` يُحفظ في `order_events.notes` ويُعاد **دون تنقيح** داخل `OrderView.Events` لأدوار تملك `Sales.ViewOrders` **دون** `Sales.ViewCustomerContact`.
>     2. **`P06-ADD-VERIFY-02` (`IndepAdd_03` — مطابقة تقارير الطلب المعفى `Waived` في تفصيلات لوحة المتابعة):** `DashboardBreakdowns` (`LeadSources`, `Usages`, `NewVsUsed`, `TopCategories`, `BuildSales`) ما زالت تحسب كامل `order.Total` و`RevenueAmount` وهامشًا موجبًا وهميًا (`+800`) للطلب المعفى المكتمل بينما `Dashboard.Current` و`BusinessReport` يعرضان `0` مبيعات و`-1200` صافي خسارة.
> - **إعادة تشغيل حزم المستودع على النسخة المعزولة النقية (بعد حذف ملف التحقق المؤقت):**
>   - `dotnet build HARDWARE_STORE.slnx --no-incremental -v:m`: **`PASS` (`0 Warning(s), 0 Error(s)`, `34.46s`)** · اكتشاف **`1,609`** حالة فريدة (`+19` عن خط الأساس `1,590`، `0` محذوف).
>   - **Batch 1 (وحدة + حراس + عقد OpenAPI بلا `UPDATE_API_CONTRACT` — `11` فئة):** **`185 / 185 PASS`** (`5s`).
>   - **Batch 2 (باقات ملحق Phase 06 الأربع + باقات Phase 06 الأساسية الخمس — PG17 — `9` فئات):** **`38 / 38 PASS`** (`1m 20s`).
>   - **Batch 3 (الارتدادات المتأثرة مباشرة: مبيعات/مالية/RBAC/هوية/تدقيق/تصفير — PG17 — `11` فئة):** **`110 / 110 PASS`** (`2m 15s`).
>   - **إجمالي اختبارات المستودع المُعاد تشغيلها مستقلًا:** **`333 / 333 UNIQUE PASS`** عبر `31` فئة (`0 Failed, 0 Skipped`) + **`@mas/api-client`** (`schema.d.ts SHA-256 100% MATCH`: `EA2D9F8E816D1C40FDFA9C476AC755B75184B16E517BC10E133A8F361E9D38D3`, `tsc --noEmit 0`, **`5 / 5 PASS`**).

---

## 1. هوية النسخة المعزولة والالتزام بحدود المهمة

| البند | القيمة الفعلية المرصودة |
|---|---|
| **الفرع و`HEAD`** | `codex/fix-store-delivery` · مع حفظ كامل تعديلات Extra وCodex والملفات غير المتتبعة. |
| **مطابقة `SHA-256` قبل وبعد التحقق (`38 / 38` ملفًا)** | `FINAL_SOURCE_HASH_COUNT=38 MISMATCHES=0`. أبرز البصمات المرجعية:<br>• `packages/api-client/openapi.v1.json`: `EADDC2D2146D36989181A835FFC9FC7E4F5AB61214F622359573AAD2FFC2CE68`<br>• `packages/api-client/src/generated/schema.d.ts`: `EA2D9F8E816D1C40FDFA9C476AC755B75184B16E517BC10E133A8F361E9D38D3` (مطابقة 100% لإعادة التوليد عبر `openapi-typescript 7.13.0`) |
| **بيئة الاختبار المعزولة والتنظيف** | `%TEMP%\p06-addendum-verify-worktree` (مع استبعاد `apps/web/`, `App_Data/`, `.git/`, `bin/`, `obj/`, `node_modules/`, `.next/`, وأي أسرار أو إعدادات محلية) + Docker Desktop `29.9.2` وحاويات `postgres:17-alpine` مؤقتة. بعد التنظيف: `TEMP_DIR_EXISTS=False`, `HASH_FILE_EXISTS=False`, صفر حاويات اختبار متبقية، وبقاء `mohamedalistore-postgres-1` (`127.0.0.1:5543`) وحيدةً بلا أي مساس. |
| **حدود التعديل (`100%`)** | `0` تعديلات في `src/`, `tests/`, `packages/api-client/`, `apps/web/`, أو `docs/delivery-checkpoint.md` وملفات Codex؛ التعديلات محصورة في `docs/backend-review/` فقط؛ بلا Commit / Push / Deploy؛ توقف تام قبل Phase 07. |

---

## 2. العيوب المؤكدة المثبتة عمليًا (تسليم للإصلاح إلى Neon Extra — مانعة لـ `VERIFIED`)

### العيب 1 — `P06-ADD-VERIFY-01`: تسرب الملاحظة الحرّة لحدث `Contact:Updated` إلى الأدوار المحجوب عنها `Sales.ViewCustomerContact`

- **الخطورة:** متوسطة-عالية (ضابط خصوصية PII على مستوى الخادم في `P06-DEC-01 ب`).
- **الموضع في الكود:**
  - `src/Modules/Retail/Features/Sales/OrderFulfillmentService.cs:193-195` (`var eventNotes = note is null ? eventSummary : $"{eventSummary} · {note}"; Touch(order, "Contact:Updated", eventNotes, actorId);`).
  - `src/Modules/Retail/Features/Sales/OrderMapping.cs:26` و`OrderMapping.Redact` (`lines 75-100`): تُعاد `order.Events` كما هي دون تنقيح `Notes` عند `includeContact == false`.
- **المتوقع:** عند قراءة طلب (`GET /api/v1/admin/retail/orders/{id}` أو `GET /orders`) بدور محدود يملك `Sales.ViewOrders` **دون** `Sales.ViewCustomerContact`، يجب ألا يرى أي نص حرّ كتبه الموظف في ملاحظة تصحيح بيانات الاتصال (إذ قد يكتب الموظف رقم الهاتف أو العنوان أو سببًا يحوي بيانات اتصال رغم تنبيه الواجهة `noteHint`).
- **الفعلي المرصود (`IndepAdd_05`):**
  - تم تنفيذ `PUT /api/v1/admin/retail/orders/{id}/customer-contact` مع `note: "Customer called from 01099887766 to update flat 14B"`.
  - عند استدعاء `GET /api/v1/admin/retail/orders/{id}` بحساب يملك `Sales.ViewOrders` فقط (بلا `Sales.ViewCustomerContact`):
    - حُجبت الحقول المباشرة (`PhoneNumber` مقنّع، `WhatsAppNumber = null`, `CustomerEmail = null`, `Address = null`).
    - **لكن** حدث `Contact:Updated` في `Order.Events` أعاد حرفيًا:
      `LIMITED_ROLE_CONTACT_EVENT_NOTES=Updated: phone, whatsapp, email, address · Customer called from 01099887766 to update flat 14B`.
- **خطوات إعادة الإنتاج:**
  1. أنشئ طلب توصيل مفتوحًا وحسابين: محررًا يحمل `Sales.ViewOrders + Sales.ApproveOrder + Sales.ViewCustomerContact`، ومشاهدًا يحمل `Sales.ViewOrders` فقط.
  2. أرسل `PUT /api/v1/admin/retail/orders/{id}/customer-contact` بالمحرر مع حقل `note` يتضمن نصًا تعريفيًا (مثل رقم هاتف أو عنوان).
  3. استدعِ `GET /api/v1/admin/retail/orders/{id}` بحساب المشاهد وافحص `order.events` حيث `eventType == "Contact:Updated"`.
- **اقتراح الإصلاح لـ Extra:**
  - في `OrderMapping.ToView` و`OrderMapping.Redact`، عند `includeContact == false`: تنقيح `entry.Notes` لأحداث `entry.EventType == "Contact:Updated"` بحيث يُقتصر على الجزء غير الحساس قبل الفاصل `" · "` (أي `"Updated: phone, whatsapp, email, address"` فقط دون النص الحرّ `note`)، أو الاحتفاظ بنص `note` لأصحاب `Sales.ViewCustomerContact` وداخل `audit_entries` فقط.
  - إضافة تأكيد دائم في `Phase06AddendumPackage4CustomerContactTests` يمرر `note` حقيقيًا ويثبت عدم ظهوره للمشاهد بدون `Sales.ViewCustomerContact`.

---

### العيب 2 — `P06-ADD-VERIFY-02`: تضخيم مبيعات وهامش الطلب المعفى (`PaymentStatus.Waived`) داخل تفصيلات لوحة المتابعة (`DashboardBreakdowns`)

- **الخطورة:** متوسطة-عالية (عدم تطابق التقارير المالية للطلبات المعفاة في `P06-DEC-03 أ`).
- **الموضع في الكود:** `src/Modules/Retail/Features/Dashboard/DashboardBreakdowns.cs`:
  - `BySourceAsync` (`line 64`): `Sales = group.Sum(order => order.Total)` (لا يصفّر الطلب المعفى `PaymentStatus.Waived`).
  - `ByComponentAsync` (`line 77`): `component.RevenueAmount - component.DiscountAmount` (لا يصفّر الطلب المعفى فتظهر مبيعات وهامش موجب وهمي في `TopCategories` و`NewVsUsed`).
  - `BuildSalesAsync` (`line 93`): `Sales = group.Sum(item => item.LineTotal - item.DiscountAmount)` (لا يصفّر الطلب المعفى).
- **المتوقع:** عند اكتمال طلب معفى من الدفع (`PaymentStatus == Waived`، مثال: `Subtotal = 2000`, `DeliveryFee = 100`, `Total = 2100`, `Cost = 1200`)، يجب أن تتطابق جميع أجزاء `GET /api/v1/admin/dashboard` مع `BusinessReport` و`Dashboard.Current` و`Dashboard.Days` بحيث تكون المبيعات المحققة = `0` والهامش = `-1200` (التكلفة الفعلية فقط)، دون تضخيم المبيعات.
- **الفعلي المرصود (`IndepAdd_03`):**
  - في نفس اليوم ونفس الاستجابة من `GET /api/v1/admin/dashboard`:
    - `BusinessReport.GrossSales = 0`, `CostOfGoods = 1200`, `NetItemProfit = -1200`, `StoreNetResult = -1200` (صحيح).
    - `ExpenseSummary.GrossSales = 0` (صحيح).
    - `Dashboard.Current.GrossSales = 0`, `NetProfit = -1200`, `Dashboard.Days[today] = (0, -1200)` (صحيح).
    - **لكن** تفصيلات `Dashboard` أعادت:
      `WAIVED_DASHBOARD_BREAKDOWNS: LeadSourceSales=2100.00, UsageSales=2100.00, NewVsUsedSales=2000.00, NewVsUsedMargin=800.00, TopCategorySales=2000.00, SingleItemsSales=2000.00`!
- **خطوات إعادة الإنتاج:**
  1. أنشئ طلب توصيل لصنف بتكلفة `1200` وسعر `2000` وشحن `100` (`Total = 2100`) مع `leadSource` و`usage`.
  2. نفّذ `POST /orders/{id}/payment/waive` بحساب `Owner` مع `Step-Up` وسبب صالح، ثم أتمّ الطلب عبر `Confirmed → Preparing → Shipped → Delivered → Complete`.
  3. استدعِ `GET /api/v1/admin/dashboard?from={today}&to={today}` وقارن `current.grossSales` (`0`) مع `leadSources[].sales` (`2100`) و`usages[].sales` (`2100`) و`newVsUsed[].sales/margin` (`2000 / +800`) و`topCategories[].sales` (`2000`) و`buildSales.singleItemsSales` (`2000`).
- **اقتراح الإصلاح لـ Extra:**
  - تحديث `DashboardBreakdowns.cs` لتصفير مساهمة الطلبات ذات `PaymentStatus == PaymentStatus.Waived` في الاستعلامات الثلاثة (`BySourceAsync`, `ByComponentAsync`, `BuildSalesAsync`) بحيث تعكس مبيعات `0` وهامشًا سالبًا بقيمة التكلفة (`-Cost`) في `TopCategories` و`NewVsUsed` بما يطابق `BusinessReportRules.Summarize` و`DashboardService.DailySeriesAsync`.
  - إضافة تأكيدات على هذه الحقول في `Phase06AddendumPackage2WaiversTests`.

---

## 3. فحص ملاحظتَي ربط واجهة Codex (`docs/delivery-checkpoint.md#p06-refund`) وتوثيق نطاق تفويض الخزائن

### 3.1 ملاحظة Codex الأولى (`P06-ADD-CONTRACT-01`) — تمييز مرتجع الطلب الملغى في `ReturnView` لإظهار/إخفاء زر الرفض بدقة

- **التحقق العملي (`IndepAdd_06`):**
  - `ReturnService.RejectReturnAsync` (`ReturnService.cs:313-314`) يحظر خادميًا رفض أي مرتجع مرتبط بطلب `Cancelled` ويعيد `409 Conflict` (`"A return for a cancelled shipment cannot be rejected; inspect it to restock or scrap the unit."`).
  - **لكن** عقد `ReturnView` (`SalesContracts.cs:183-186`) المُعاد من `GET /api/v1/admin/retail/returns` لا يحمل `canReject` ولا `orderStatus` (`hasCanReject=False, hasOrderStatus=False`).
  - أثبت الاختبار الحيّ أن مرتجع الشحنة الملغاة (`Order.Status == Cancelled`) ومرتجع طلب مُسلَّم بتصنيف `NotReceived` و`RefundAmount = 0` يتطابقان تمامًا في حقول `ReturnView` (`category = "NotReceived"`, `refundAmount = 0`, `status = "PendingInspection"`), بينما ينتهي `POST /returns/{id}/reject` على الأول بـ `409` وعلى الثاني بـ `200`.
- **ما يدعمه العقد فعليًا مقابل ما يحتاج تغييرًا قبل التسليم:**
  - **المدعوم حاليًا:** الحماية الخادمية (`409`) قائمة ولا توجد ثغرة بيانات.
  - **المطلوب قبل التسليم:** إضافة حقل متوافق خلفيًا محسوب بالخادم إلى `ReturnView` (مثل `bool CanReject = true` أو `string? OrderStatus = null` عبر join واحد في `ReturnService.ListReturnsAsync` و`CreateReturnAsync`/`InspectReturnAsync`/`RejectReturnAsync`)، مع مزامنة `openapi.v1.json` و`schema.d.ts` وتحديث `Returns.tsx` لإخفاء زر الرفض عندما `canReject === false` دون استدعاء N+1 للطلبات.

### 3.2 ملاحظة Codex الثانية (`P06-ADD-CONTRACT-02`) — اختيار خزنة نشطة لصاحب `Finance.Disburse` بدون `Finance.ViewVaults`

- **التحقق العملي (`IndepAdd_06`):**
  - `POST /api/v1/admin/retail/orders/{id}/pre-delivery-refund` يتطلب `Finance.Disburse` + `Step-Up` ويلزم تمرير `moneyAccountId` صريحًا غير فارغ (`Guid.Empty → 400 BadRequest`)، ويقبل أي حساب مالي نشط (`Cash` / `InstaPay` / `Wallet` / `BankTransfer`).
  - أثبت الاختبار الحيّ أن حسابًا يحمل `Sales.ViewOrders + Finance.Disburse` (بدون `Finance.ViewVaults`) يحصل على:
    - `GET /api/v1/admin/retail/money/accounts` → **`403 Forbidden`** (يشترط `Finance.ViewVaults`).
    - `GET /api/v1/admin/retail/orders/pickup-cash-accounts` → **`403 Forbidden`** (يقبل `Sales.CollectPickupCash | Finance.VerifyPayment | Finance.ViewVaults` فقط، كما أنه يعيد خزائن `Cash` وحدها).
    - `POST /orders/{id}/pre-delivery-refund` بـ `moneyAccountId = Guid.Empty` → **`400 BadRequest`**.
    - `POST /orders/{id}/pre-delivery-refund` بـ `moneyAccountId` معلوم → **`200 OK`**.
  - بالتالي لا توجد حاليًا نقطة نهاية تتيح للواجهة عرض قائمة الحسابات النشطة (دون أرصدة) لصاحب `Finance.Disburse` وحده (`PreDeliveryRefund.tsx:37, 87` يضطر حاليًا لمنع فتح الحوار عند غياب `Finance.ViewVaults`).
- **ما يحتاج حسمًا/تغييرًا قبل التسليم (دون اختراع صلاحية أو سياسة جديدة):**
  - يحتاج قرارًا صريحًا بين مسارين (يُنسّق بين المالك وExtra وCodex):
    1. **مسار (أ) — نقطة خيارات حسابات نشطة بلا أرصدة لـ `Finance.Disburse`:** إضافة مسار خفيف مماثل لنمط `pickup-cash-accounts` (مثل `GET /api/v1/admin/retail/money/account-options` بصلاحية `Finance.Disburse` أو `Finance.ViewVaults` مع `no-store`) يعيد `{ id, name, kind, sortOrder }` للحسابات النشطة فقط بلا أرصدة، دون استحداث أي صلاحية جديدة.
    2. **مسار (ب) — إبقاء الاشتراط التشغيلي لـ `Finance.ViewVaults` مع `Finance.Disburse`:** إذا أراد المالك أن يرى الموظف المصرح له بالصرف رصيد الخزنة قبل اختيارها لتجنّب `409 INSUFFICIENT_ACCOUNT_BALANCE`، يُثبَّت ذلك صراحةً في `frontend-handoff.md` كمتطلب تشغيلي للأدوار دون تغيير العقد.

### 3.3 توثيق نطاق تفويض الخزائن في `Sales.CollectPickupCash` (`P06-ADD-SCOPE-01` — البند 4)

- **الواقع المثبت في الكود والمخطط (`MoneyEntities.cs`, `MoneyAccountService.cs`, `OrderPaymentService.cs`):**
  - لا يوجد حاليًا في مخطط البيانات أي ربط بين الموظف (`UserAccount`) وخزنة/درج محدد (`MoneyAccount` يحتوي فقط على `Id, Name, Kind, OpeningBalance, OpeningDate, IsActive, SortOrder, CreatedAtUtc, RowVersion`).
  - بناءً عليه، صلاحية `Sales.CollectPickupCash` تفوّض الموظف لتحصيل النقد في **جميع خزائن `Cash` النشطة** المعروضة في `GET /orders/pickup-cash-accounts` (أو الخزنة النقدية النشطة الأولى حسب `SortOrder` عند إهمال `moneyAccountId`)، **ولا توجد قيود على خزنة موظف بعينها** في التنفيذ الحالي.
  - أي تقييد مستقبلي لخزنة محددة لكل موظف/وردية يتطلب قرارًا تجاريًا وموديل تخصيص مستقلًا (خارج نطاق ملحق Phase 06، ويُنظر فيه ضمن Phase 07/09 إن طلبه المالك).

---

## 4. سجل نتائج الاختبارات المستقلة (`IndepAdd_01..06` — `7` حالات PG17+HTTP)

> **خطوات إعادة الإنتاج:** استنساخ شجرة العمل الحالية إلى مجلد مؤقت خارج المستودع (`%TEMP%\p06-addendum-verify-worktree`)، إضافة ملف اختبار xUnit مؤقت ينفذ الحالات السبع أدناه ضد `OwnerBootstrapPostgreSqlFixture` (حاويات `postgres:17-alpine` عبر `DOCKER_HOST=npipe://./pipe/dockerDesktopLinuxEngine`)، تشغيل `dotnet test --filter "FullyQualifiedName~Phase06AddendumIndependentVerifyTests"`، ثم حذف الملف المؤقت والمجلد المؤقت بالكامل.

| # | الحالة المستقلة | المحور المُتحقَّق منه | الدليل والنتيجة المرصودة | الحكم |
|---|---|---|---|---|
| **1** | `IndepAdd_01` | ترقية `M85→M86` و`M71→M72` مقابل قاعدة جديدة + بيانات وأدوار قديمة + `Down`/`Up` + تفويض وسحب حيّ | مقارنة `information_schema.columns` (`8` أعمدة)، `pg_indexes` (`4` فهارس بينها الفهرس الفريد الجزئي `WHERE (idempotency_key IS NOT NULL)`)، و`pg_constraint` (`4` قيود) متطابقة 100% بين القاعدة المرقّاة والجديدة؛ بقاء الطلب والدفع القديمين؛ `HasPendingModelChanges() == false`؛ منح `Sales.CollectPickupCash` لـ `Owner` وحده (دون `Cashier` أو `LegacySales`)؛ نجاح `Down/Up`؛ نجاح تفويض الصلاحية حيًا (`401` ثم `200`) وسحبها حيًا (`401` ثم `403`) (`9s`). | **`PASS`** |
| **2a** | `IndepAdd_02a` | رد صافي المقبوض (شامل الشحن ورد سابق `1600 - 350 = 1250`) + تراجع العجز + إعادة المحاولة بعد فقد الرد برمز Step-Up جديد + إلغاء الشحنة وانتظار الفحص | عجز الرصيد (`500 < 1250`) أعاد `409 INSUFFICIENT_ACCOUNT_BALANCE` وتراجع كاملًا دون حرق `idempotencyKey`؛ بعد التمويل صُرف `1250` فقط (تجاهل `amount: 9999` من العميل)؛ فصل الإلغاء عن الرد؛ إعادة المحاولة بعد الإلغاء بنفس `idempotencyKey` ورمز Step-Up جديد أعادت `200 OK` بلا خروج مكرر؛ إلغاء `Shipped` نقل الوحدة إلى `PendingInspection` مع `OrderReturn(NotReceived, 0)` ومنع الرفض (`409`) وتكرار الرد (`409`)، وأعاد الفحص الوحدة إلى `Available` بـ `0` حركة خزنة و`0` عمولة و`0` قيد شريك و`0` بريد مرتجع مع بقاء اتفاق العمولة نشطًا (`7s`). | **`PASS`** |
| **2b** | `IndepAdd_02b` | تزامن فعلي بحواجز `CountdownEvent` لـ `PreDeliveryRefund` ضد `AddPayment` وضد `Cancel` وضد `Deliver` على طلب `Shipped` | سباق الرد ضد الدفع: `1×200 + 1×409`؛ سباق الرد ضد الإلغاء: الرد `200` والإلغاء `409`؛ سباق الرد ضد التسليم على `Shipped`: `1×200 + 1×409` (ومنع الإجراء الخاسر حتى بالنسخة المحدّثة بـ `409` / `POST_DELIVERY_USE_RETURNS`)؛ صفر `40P01` وصفر `HTTP 500` (`21s`). | **`PASS`** |
| **3** | `IndepAdd_03` | إعفاء العربون وإعفاء الدفع (`Owner` مقابل موظف مالي) + سبب وStep-Up + لا تسليم تلقائي + سباق دفعة متزامنة + مطابقة كافة التقارير | `FinanceStaff + Step-Up → 403` على الإعفاءين؛ `reason < 5 → 400`؛ بدون Step-Up `→ 403`؛ ثبات `Status == New` بعد الإعفاءين (لا تسليم تلقائي)؛ سباق الدفع ضد الإعفاء بحاجز: `1×200 + 1×409`؛ تطابق `BusinessReport` و`ExpenseSummary` و`Dashboard.Current`/`Days` (`0 / -1200`)؛ **فشل في تفصيلات `DashboardBreakdowns`**: أعادت `LeadSourceSales=2100.00, UsageSales=2100.00, NewVsUsedSales=2000.00, NewVsUsedMargin=800.00, TopCategorySales=2000.00, SingleItemsSales=2000.00` (**عيب `P06-ADD-VERIFY-02`**) (`5s`). | **`FAIL` (`P06-ADD-VERIFY-02`)** |
| **4** | `IndepAdd_04` | دور مخصص لـ `Sales.CollectPickupCash` فقط: دفعة جزئية + مكملة + إعادة + خزنة غير نشطة + سباق تزامن + قائمة مختصرة + عزل الصلاحيات | قائمة `/orders/pickup-cash-accounts` أعادت الخزنتين النشطتين فقط بمفاتيح `{id, name, sortOrder}` بالضبط و`no-store` بلا أرصدة؛ `403` على تغيير الحالة (`Confirm`/`Deliver`) والتحويلات والإعفاءين وإكمال الطلب و`/money/accounts`؛ `409` على خزنة غير نشطة؛ دفعة `800` + إعادة بنفس المفتاح (`200` بلا تكرار) + دفعة مكملة `1200` (`Paid`)؛ سباق جلستين بمفتاحين مختلفين لـ `1500` على طلب `2000`: `1×200 + 1×409` دون تجاوز المتبقي (`12s`). | **`PASS`** |
| **5** | `IndepAdd_05` | تعديل بيانات الطلب بصلاحيتين معًا وبكل منفردة + `MaxUses` (`COUPON_CONFLICT`) والتراجع الذري + التطبيع + فحص تسرب `note` في الحدث لدور محدود | كل صلاحية منفردة `→ 403`؛ تجاوز `MaxUses` أعاد `409 COUPON_CONFLICT` وتراجع ذريًا عن الهاتف والبريد و`RowVersion`؛ حجب الحقول الخام عن المشاهد بدون `Sales.ViewCustomerContact` نجح؛ **فشل فحص خصوصية الملاحظة**: حدث `Contact:Updated` أعاد نص الملاحظة الحرّة كاملًا (`... · Customer called from 01099887766 to update flat 14B`) للدور المحدود (**عيب `P06-ADD-VERIFY-01`**) (`5s`). | **`FAIL` (`P06-ADD-VERIFY-01`)** |
| **6** | `IndepAdd_06` | فحص ملاحظتَي ربط الواجهة (`ReturnView` للرفض + `Finance.Disburse` بدون `Finance.ViewVaults`) | أثبت غياب `canReject`/`orderStatus` في `ReturnView` مع تطابق `NotReceived`/`0` واختلاف نتيجة الرفض (`409` مقابل `200`)، وأثبت أن حامل `Finance.Disburse` بدون `Finance.ViewVaults` يتلقى `403` من `/money/accounts` و`/orders/pickup-cash-accounts` و`400` عند `Guid.Empty` مقابل `200` عند معرفة المعرّف (`5s`). | **`PASS` (تأكيد الفجوتين)** |

---

## 5. نتائج إعادة تشغيل البناء والعقد والعميل وحزم المستودع (على النسخة المعزولة النقية)

بعد حذف ملف التحقق المؤقت من النسخة المعزولة:

| الأمر / الدفعة | النطاق | النتيجة الفعلية |
|---|---|---|
| `dotnet build HARDWARE_STORE.slnx --no-incremental -v:m` | كامل الحل بالنسخة المعزولة | **`PASS`** (`0 Warning(s), 0 Error(s)`, `34.46s`) |
| `dotnet test --no-build --list-tests` | إجمالي الاختبارات المكتشفة | **`1,609`** حالة فريدة (`+19` من ملحق Phase 06، `0` محذوف) |
| **Batch 1 — الوحدة والحراس وعقد OpenAPI** *(بلا `UPDATE_API_CONTRACT` — `11` فئة)* | `ApiContractTests (4)`, `ApiErrorCatalogTests`, `PermissionLiteralsTests`, `OrderRulesTests`, `OrderWhatsAppRulesTests`, `TrackingRulesTests`, `EmailLayoutTests`, `MoneyRulesTests`, `CommissionRulesTests`, `BusinessReportRulesTests`, `StoreChangesTests` | **`185 / 185 PASS`** (`5s`, `0 Failed, 0 Skipped`) |
| **Batch 2 — ملحق Phase 06 + أساس Phase 06** *(PG17+HTTP — `9` فئات)* | `Phase06AddendumPackage1PreDeliveryRefundTests (6)`, `Phase06AddendumPackage2WaiversTests (3)`, `Phase06AddendumPackage3PickupCashTests (3)`, `Phase06AddendumPackage4CustomerContactTests (3)`, `Phase06Package1..5 (23)` | **`38 / 38 PASS`** (`1m 20s`, `0 Failed, 0 Skipped`) |
| **Batch 3 — الارتدادات المتأثرة مباشرة** *(PG17 — `11` فئة)* | `SalesPostgreSqlTests`, `RetailAuthorizationMatrixTests`, `CashierRoleTests`, `MoneyPostgreSqlTests`, `BusinessReconciliationPostgreSqlTests`, `Phase05RepairTests`, `DataResetTests`, `AuditLogTests`, `PostgreSqlIdentityPersistenceTests`, `OwnerBootstrapTests`, `IdentityAdministrationTests` | **`110 / 110 PASS`** (`2m 15s`, `0 Failed, 0 Skipped`) |
| **عميل API (`@mas/api-client`)** | `openapi-typescript` → ملف مؤقت + مقارنة `SHA-256` + `npm run typecheck -w @mas/api-client` + `npm test -w @mas/api-client` | `schema.d.ts` **`SHA-256 100% MATCH`** (`EA2D9F8E...38D3`) · `tsc exit 0` · **`5 / 5 PASS`** (`435ms`) |
| **النطاق غير المُنفَّذ في هذه الجولة** | اختبارات الواجهة الأمامية `apps/web/` (Playwright / Vitest — مُنفّذة من Codex وموثّقة في `docs/delivery-checkpoint.md#p06-refund`، خارج تعديل Neon High) · وحزم المراحل غير المتأثرة (الكتالوج، المشتريات، الجرد، PC Builder، الضمان `P08-TEST-01`، والنسخ الاحتياطي) · واختبارات الحمل أو قاعدة المتجر `5543` | غير منفذة هنا التزامًا بعزل النطاق المتأثر فقط |

---

## 6. الخطوة التالية الإلزامية (التوقف قبل Phase 07)

1. **إعادة ملحق Phase 06 إلى Neon Extra (دون فتح Phase 07)** لمعالجة:
   - **`P06-ADD-VERIFY-01`** (حجب ملاحظة `Contact:Updated` الحرّة عن الأدوار بدون `Sales.ViewCustomerContact` في `OrderMapping`).
   - **`P06-ADD-VERIFY-02`** (تصفير مبيعات الطلب المعفى `Waived` داخل `DashboardBreakdowns.cs`).
   - **`P06-ADD-CONTRACT-01`** (إضافة حقل محسوب خادميًا مثل `canReject` في `ReturnView` لتمكين `Returns.tsx` من إخفاء زر الرفض لمرتجع الشحنة الملغاة بدقة).
   - **`P06-ADD-CONTRACT-02`** (حسم مسار اختيار خزنة نشطة لصاحب `Finance.Disburse` دون `Finance.ViewVaults` بالتنسيق مع المالك وCodex).
2. بعد تسليم Extra للإصلاح، تُنفَّذ **إعادة تحقق مستقلة مركّزة من Neon High** على البنود المعدّلة والارتدادات المتأثرة قبل منح ملحق Phase 06 حالة **`VERIFIED`**.
3. **لا يبدأ Phase 07** قبل إغلاق ملحق Phase 06 بحكم `VERIFIED` وإذن المالك الصريح.
