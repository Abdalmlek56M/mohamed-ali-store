# سجل تغييرات المراجعة النهائية — Review Change Log

20 ديسمبر 2026 · **التحقق المستقل من ملحق Phase 06 (`FIXED / NOT VERIFIED` — Neon High — توقف قبل Phase 07 وتسليم ملاحظتين حرجتين وفجوتَي عقد إلى Neon Extra)** · أتمّ Neon High التحقق المستقل من ملحق Phase 06 ([`phases/phase-06/independent-addendum-verification.md`](phases/phase-06/independent-addendum-verification.md)) على نسخة عمل معزولة (`%TEMP%\p06-addendum-verify-worktree`, مطابقة `38/38 SHA-256` قبل وبعد، `TEMP_DIR_EXISTS=False`, `HASH_FILE_EXISTS=False`) مع حاويات PostgreSQL 17 مؤقتة:
- **الحكم:** يظل نطاق Phase 06 الأساسي **`VERIFIED`** (19 ديسمبر 2026)، بينما يبقى ملحق Phase 06 بحالة **`FIXED / NOT VERIFIED`** لحين إغلاق عيبين مثبَتين عمليًا وفجوتَي عقد لربط الواجهة (`0` تعديلات في `src/`, `tests/`, `packages/`, `apps/web/`, خطط Codex أو قاعدة المتجر `5543`؛ بلا Commit/Push/Deploy).
- **العيوب المثبتة المسلَّمة إلى Neon Extra (`2 / 7 FAIL` في `IndepAdd_01..06`):**
  1. **`P06-ADD-VERIFY-01` (`IndepAdd_05`):** الملاحظة الحرّة `note` المكتوبة في `PUT /orders/{id}/customer-contact` تُخزّن داخل `order_events.notes` لحدث `Contact:Updated` وتُعاد بلا تنقيح إلى أصحاب `Sales.ViewOrders` بدون `Sales.ViewCustomerContact` (`OrderMapping.cs:26,75`).
  2. **`P06-ADD-VERIFY-02` (`IndepAdd_03`):** `DashboardBreakdowns.cs` (`BySourceAsync`, `ByComponentAsync`, `BuildSalesAsync`) لا يصفّر مساهمة الطلب المعفى المكتمل (`PaymentStatus.Waived`)، فأعاد مبيعات `2100`/`2000` وهامشًا `+800` بدل `0`/`-1200` المتطابق مع `BusinessReport` و`Dashboard.Current`.
- **نتائج فحص ملاحظتَي عقد ربط الواجهة (`docs/delivery-checkpoint.md#p06-refund`) ونطاق الخزائن:**
  - **`P06-ADD-CONTRACT-01` (`IndepAdd_06`):** تأكيد غياب `canReject`/`orderStatus` في `ReturnView` رغم منع الخادم رفض مرتجع الشحنة الملغاة بـ `409` مقابل قبول مرتجع `NotReceived` لطلب مُسلَّم بـ `200`.
  - **`P06-ADD-CONTRACT-02` (`IndepAdd_06`):** تأكيد أن حامل `Finance.Disburse` دون `Finance.ViewVaults` يحصل على `403` من `/money/accounts` و`/orders/pickup-cash-accounts` ولا يملك حاليًا مسارًا لاختيار حساب نشط بلا أرصدة (يتطلب حسمًا بين نقطة خيارات حسابات نشطة بلا أرصدة أو تثبيت اشتراط `Finance.ViewVaults` تشغيليًا).
  - **`P06-ADD-SCOPE-01`:** توثيق أن `Sales.CollectPickupCash` تفوّض التحصيل في جميع خزائن `Cash` النشطة دون ربط خزنة بموظف بعينه في مخطط البيانات الحالي.
- **أدلة الاختبارات المستقلة وحزم المستودع المُعاد تشغيلها:** `5 / 7 PASS` و`2 / 7 FAIL` (للعيبين أعلاه) في `IndepAdd_01..06` · بناء نظيف `0/0` (`34.46s`, اكتشاف `1,609` حالة) · **`333 / 333 UNIQUE PASS`** عبر `31` فئة مستودع (`Batch 1: 185/185` شاملة `ApiContractTests 4/4` + `Batch 2: 38/38` + `Batch 3: 110/110`) · `@mas/api-client` (`SHA-256 100% MATCH`, `tsc 0`, `5/5 PASS`).

---

20 ديسمبر 2026 · **اكتمال تنفيذ واختبار ملحق Phase 06 المعتمد من المالك (`P06-DEC-01..04`: ب، ب، أ، ب — `FIXED` — Neon Extra — بانتظار التحقق المستقل من Neon High)** · نُفّذت الباقات الأربع بالترتيب المعتمد على نسخة معزولة (`%TEMP%\p06-addendum-worktree`) وPostgreSQL 17 مؤقت:
- **الحالة:** **`FIXED`** لنطاق الملحق *(يظل حكم `VERIFIED` السابق بتاريخ 19 ديسمبر 2026 خاصًا بنطاق Phase 06 الأساسي قبل الملحق؛ بانتظار **تحقق مستقل من Neon High**؛ توقف تام قبل Phase 07؛ `0` تعديلات في `apps/web/` أو خطط Codex أو قاعدة المتجر `5543`؛ بلا Commit/Push/Deploy)*.
- **الباقات المنجَزة:**
  1. **`P06-DEC-02` (ب) — رد كامل صافي المقبوض قبل التسليم + حارس إلغاء المشحون:** ترحيل `20261220060001_M86_OrderPreDeliveryRefunds` (`order_pre_delivery_refunds`) + `POST /api/v1/admin/retail/orders/{id}/pre-delivery-refund` (`Finance.Disburse` + `Step-Up` + `moneyAccountId` نشط + سبب `5..500` + `IdempotencyKey`؛ حساب خادمي `PaidAmount - RefundedAmount` شامل الشحن المحصّل) + `OrderView.preDeliveryRefunds` + `HoldShippedUnitsForReturnAsync` (`Shipped → Cancelled` ينقل الوحدات إلى `PendingInspection` ويفتح `OrderReturn(NotReceived, 0)` دون إعادتها للمتاح قبل الفحص الفعلي، مع استبعادها من تقارير المبيعات وعكس العمولات وبريد المرتجع) + `Phase06AddendumPackage1PreDeliveryRefundTests` (`6/6`).
  2. **`P06-DEC-03` (أ) — حصر الإعفاءات في المالك فقط + منع إعفاء الدفع بعد أي دفعة:** `RequireOwner()` + `OpenApiSetup` (`Role: Owner.`) + حصر `/deposit/waive` و`/payment/waive` على دور `Owner` فقط + `Step-Up` + `OrderRules.EnsurePaymentWaivable` (`409 PAYMENT_ALREADY_COLLECTED` عند `PaidAmount > 0`) + توحيد أثر الطلب المعفى `Waived` في `BusinessReportRules`, `DashboardService`, `ExpenseService` (`0` مبيعات، `-COGS` خسارة تكلفة فعلية) + `Phase06AddendumPackage2WaiversTests` (`3/3`).
  3. **`P06-DEC-04` (ب) — صلاحية تحصيل كاش الاستلام المستقلة `Sales.CollectPickupCash`:** إضافتها لـ `PermissionCatalog.All` (قابلة للتفويض وخارج `OwnerOnly`) + ترحيل Identity `20261220070001_M72_CollectPickupCashPermission` (تُمنح لـ `Owner` فقط، دون `Cashier`) + `GET /api/v1/admin/retail/orders/pickup-cash-accounts` (`CashAccountOptionView`, `no-store`, بلا أرصدة أو غير النقدية) + تحديث `POST /orders/{id}/payments` (لـ `Pickup + Cash` فقط لحاملي `Sales.CollectPickupCash` مع إبقاء `Finance.VerifyPayment` كاملًا) + `Phase06AddendumPackage3PickupCashTests` (`3/3`).
  4. **`P06-DEC-01` (ب) — تصحيح تواصل وعنوان الطلب المفتوح:** `PUT /api/v1/admin/retail/orders/{id}/customer-contact` (`OrderCustomerContactUpdateRequest` + `OrderAddressDetails` بلا `Governorate`) بصلاحيتي `Sales.ApproveOrder` **و** `Sales.ViewCustomerContact` معًا للحالات `New`/`Confirmed`/`Preparing` فقط + تطبيع الهاتف/واتساب/البريد الاختياري + حفظ المحافظة/الرسوم/الحجز/الأصناف/`UserAccount`/`Person` + إعادة فحص القائمة السوداء (`409 BLACKLIST_CONFLICT`) والكوبون (`coupons FOR UPDATE`؛ `409 COUPON_ALREADY_USED`/`COUPON_CONFLICT`) + تدقيق `audit_entries` وحدث `Contact:Updated` بلا PII + `Phase06AddendumPackage4CustomerContactTests` (`3/3`).
- **ملاحظات التوثيق:** أُغلقت `P06-OBS-01` و`P06-OBS-02` في `phases/phase-06/frontend-handoff.md` وأُبقيت `P06-OBS-03` كمتابعة منفصلة؛ وحُدّث `frontend-handoff.md` (`§6`–`§10`) بعد كل باقة بالكامل لربط Codex.
- **أدلة التحقق النهائي بعد آخر تعديل كود:** بناء `--no-incremental` نظيف `0/0` (`12.55s`) · اكتشاف `1,609` حالة (`+19`, `0` محذوف) · **`414 / 414 UNIQUE PASS`** عبر `39` فئة (`Batch 1: 185/185` + `Batch 2: 38/38` + `Batch 3A: 123/123` + `Batch 3B: 68/68`) · `@mas/api-client` (`SHA-256 100% MATCH`: `EA2D9F8E816D1C40FDFA9C476AC755B75184B16E517BC10E133A8F361E9D38D3`, `tsc 0`, `5/5 PASS`) · `git diff --check exit 0` · تنظيف كامل (`TEMP_DIR_EXISTS=False`, `RUNNER_DIR_EXISTS=False`). راجع [`phases/phase-06/04-addendum-map-and-log.md`](phases/phase-06/04-addendum-map-and-log.md).

---

19 ديسمبر 2026 · **التحقق المستقل واعتماد Phase 06 (`VERIFIED` — Neon High)** · أتمّ Neon High التحقق المستقل الكامل لحزمة Phase 06 على نسخة عمل مؤقتة معزولة (`%TEMP%\p06-verify-worktree`, مطابقة `33/33 SHA-256` قبل وبعد، `TEMP_DIR_EXISTS=False`) مع حاويات PostgreSQL 17 مؤقتة وصندوق بريد اختبار في الذاكرة فقط.
- **الحكم:** **`VERIFIED`** لنطاق الباك إند وعقد API (`openapi.v1.json`) و`@mas/api-client` في Phase 06 *(تقرير الحكم الكامل: [`phases/phase-06/independent-verification.md`](phases/phase-06/independent-verification.md)؛ `0` موانع `P06-VERIFY-xx`؛ `0` تعديلات في `src/`, `tests/`, `packages/`, `apps/web/`, خطط Codex، أو قاعدة المتجر `5543`؛ بلا Commit/Push/Deploy؛ توقف تام قبل Phase 07)*.
- **أدلة التحقق المستقل:** بناء نظيف `0/0` (`44.77s`, اكتشاف `1,590` حالة) · **`6 / 6 PASS`** حالات تحقق مستقل جديدة (`Indep_01..06`: ترحيلات `M83→M84→M85` + `Down/Up`، فقد الرد للطلب والدفعة، تزامن جلستين بحاجز فعلي، تغيير الدور الحيّ `RbacRevision`، وضعا السيريال، التراجع الذري والعمولة، وانقطاع SMTP حتى `DeadLetter`؛ `0` `40P01` و`0` `500`) · **`341 / 341 UNIQUE PASS`** عبر `28` فئة مستودع (`176/176` وحدة/حراس/عقد + `23/23` Phase 06 + `142/142` ارتدادات متأثرة) · `@mas/api-client` (`schema.d.ts SHA-256 100% MATCH`, `tsc 0`, `5/5 PASS`).
- **القرارات والملاحظات غير المانعة:** تبقى `P06-DEC-01..04` معلّقة للمالك (`NEEDS DECISION` دون حسم)، وسُجّلت `3` ملاحظات غير مانعة (`P06-OBS-01..03`: صياغة نصّين في `frontend-handoff.md §4.1`، وصف `default ProblemDetails` في `§3`، وهشاشة توقيت اختبارية قديمة في `TestSignIn.LatestCodeAsync`).

---

19 ديسمبر 2026 · **اكتمال تنفيذ واختبار Phase 06 (`FIXED` — Neon Extra — بانتظار تحقق مستقل من Neon High)** · أُنجزت جميع الباقات الخمس لـ Phase 06 بالترتيب (الطلبات الأونلاين ومنع التكرار + الحجز الذري والتحرير + الحالات والتنفيذ والصلاحيات + العربون والتحصيل والإلغاء + التتبع وبريد الطلب).
- **الحالة:** **`FIXED`** *(بانتظار **تحقق مستقل من Neon High** قبل أي حكم `VERIFIED`؛ توقف تام قبل Phase 07؛ `0` تعديلات في `apps/web/` أو خطط Codex أو قاعدة المتجر `5543`؛ بلا Commit/Push/Deploy)*.
- **الملفات المُعدَّلة والمُنشأة:**
  - **إنتاج `src/` (`24` ملفًا — `20` معدّلًا + `4` ترحيلات جديدة):** `Modules/Retail/Domain/{SalesEntities,OrderRules}.cs`، `Modules/Retail/Contracts/{SalesContracts,CartContracts}.cs`، `Modules/Retail/Persistence/RetailDbContext.cs`، `Migrations/{20261219220001_M84_OrderCheckoutIdempotency,20261219223001_M85_OrderPaymentIdempotency}.{cs,Designer.cs}`، `RetailDbContextModelSnapshot.cs`، `Modules/Retail/Features/Sales/{OrderDrafting,OrderService,CartEvaluationService,BlacklistService,OrderStockAllocator,OrderFulfillmentService,OrderStatusService,OrderPaymentService,OrderTrackingService,OrderMapping}.cs`، `Modules/Identity/IdentityEmailOutbox.cs`، `Host/HardwareStore.Api/Retail/{RetailEndpoints,RetailEndpoints.Sales,ReservationExpiryJob,OrderEmails}.cs`، و`Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`.
  - **العقد والعميل (`packages/api-client/`):** `openapi.v1.json` و`src/generated/schema.d.ts` (إضافات متوافقة خلفيًا 100%: `CheckoutRequest.idempotencyKey`, `OrderPaymentRequest.idempotencyKey`, وتصريح `403` على `GET /transfer-receipt`).
  - **اختبارات (`tests/HardwareStore.Api.Tests/` — `+5` ملفات، `+23` اختبار PG17+HTTP):** `Phase06Package{1OnlineCheckout,2Reservation,3StatusesAndPermissions,4PaymentsAndUpfront,5TrackingAndEmails}Tests.cs`.
  - **توثيق المراجعة (`docs/backend-review/`):** إنشاء `phases/phase-06/{01-rules-and-traceability,02-decisions-p06,03-package-reports,frontend-handoff,verification-results}.md` + تحديث `{05-review-progress,06-decisions-required,07-test-coverage,08-change-log,09-resume-point,10-pre-delivery-followup}.md`.
- **العيوب المعالَجة والمثبتة باختبار فشل قبل الإصلاح ثم نجاح بعده:** `P06-BUG-01..10`, `P06-BUG-12..19`, `P06-BUG-21, 22, 24, 25` + حتمية ترتيب إرسال `IdentityEmailOutboxProcessor` (`ORDER BY created_at_utc, id`).
- **دليل الاختبار النهائي بعد آخر تعديل:** `dotnet build HARDWARE_STORE.slnx --no-incremental` (`0 Warning(s), 0 Error(s)`, `46.25s`) · اكتشاف `1,590` حالة (`+23`, `0` محذوف) · **`343 / 343 UNIQUE PASS`** (`Batch 1: 176/176` + `Batch 2 Phase 06: 23/23` + `Batch 3 Regressions: 144/144`) · `@mas/api-client` (`SHA-256 100% MATCH`, `tsc 0`, `5/5 PASS`) · `git diff --check exit 0` · تنظيف كامل (`RUNNER_DIR_EXISTS=False`, صفر حاويات اختبار متبقية).
- **القرارات الجديدة المعلّقة للمالك:** `P06-DEC-01..04` في [`phases/phase-06/02-decisions-p06.md`](phases/phase-06/02-decisions-p06.md) (دون اختراع أي قاعدة مفقودة أو المساس بقرارات Phase 03 المعلّقة).

---

19 ديسمبر 2026 · **بدء Phase 06 (`IN PROGRESS` — Neon Extra)** · بإذن المالك بعد اعتماد High النهائي (`VERIFIED`) لـ Phase 05، بدأت مراجعة وتنفيذ Phase 06 (الطلبات الأونلاين، الحجز الذري، الحالات والتنفيذ، العربون والتحصيل والإلغاء، التتبع وبريد الطلب). أُنشئت خريطة القواعد والتتبع (`phases/phase-06/01-rules-and-traceability.md`) وقائمة القرارات (`phases/phase-06/02-decisions-p06.md`: `P06-DEC-01..04`) وسجل الباقات وتسليم الواجهة دون لمس `apps/web/` أو قاعدة المتجر `5543` أو Commit/Push/Deploy.

19 ديسمبر 2026 · [P05-REVERIFY-03](phases/phase-05/repair-03.md) · وحّد Codex ترتيب حجز المستفيد والخزنة في فحص المرتجع مع ترتيب الصرف وأضاف اختبارًا دائمًا للاتجاهين والعجز وإعادة المحاولة. لا تغيير للعقد أو السياسة. أتمّ Neon High التحقق المستقل ([independent-reverification-03.md](phases/phase-05/independent-reverification-03.md)) وأصدر حكم **`VERIFIED`** لـ Phase 05 (توقف قبل 06 بانتظار إذن المالك).

> يوثّق هذا الملف كل تغيير يُجرى خلال جولة المراجعة النهائية قبل التسليم، مع الفصل التام بين أعمال التوثيق وأي تعديلات كود مستقبلية.

---

## 2026-12-18 — Phase 00 (الجرد الهندسي والتوثيق المرجعي الشامل)
- **الحالة:** `REVIEWED` (توثيق ساكن فقط — 0 تعديلات كود، 0 تعديلات قاعدة بيانات، 0 تغييرات على Git، 0 تشغيل اختبارات على بيئة التشغيل).
- **خط الأساس المحفوظ (Git Baseline):**
  - الفرع: `codex/fix-store-delivery`
  - آخر Commit: `a0b2fe1` (*Phase 8: harden DataReset FK order, admin badges auth, restore drill & ops runbook*)
  - التعديلات المحلية السابقة من Codex وNeon (`57` ملفًا معدّلًا + `12` مسارًا غير متعقَّب) **محفوظة بالكامل ولم تُمس**.
- **الملفات المُنشأة (`docs/backend-review/`):**
  1. `00-master-plan.md` — الخطة الرئيسية للمراجعة (Phases 00–12) ومصفوفة تغطية 29 مجالًا وظيفيًا بالوضع الفعلي.
  2. `01-project-inventory.md` — الجرد الشامل للهيكل والموديولات وإحصائيات الملفات والأسطر (مع فصل اليدوي عن المولّد والمكتبات والترحيلات والوسائط).
  3. `02-business-workflows.md` — استخلاص جميع دورات العمل المعتمدة (12 مجموعة دورات).
  4. `03-module-dependencies.md` — خريطة الاعتماديات الفعلية (`.csproj`، `using`، الـ 8 `DbContext`، منسّقات `Host`، والـ 9 مهام خلفية).
  5. `04-business-rules.md` — مرجع قواعد الأعمال والقيود الحاكمة من التوثيق المعتمد.
  6. `05-review-progress.md` — متابعة التقدم بالحالات القياسية للمراحل والموديولات.
  7. `06-decisions-required.md` — توثيق 7 قرارات وتناقضات مكتشفة فعليًا (`DEC-01` إلى `DEC-07`).
  8. `07-test-coverage.md` — الجرد الساكن لـ 296 ملف اختبار (~2,050 حالة) وفجوات التغطية المبدئية.
  9. `08-change-log.md` — هذا الملف.
  10. `09-resume-point.md` — نقطة الاستئناف الموحدة للانتقال إلى Phase 01.

---

## 2026-12-18 — Phase 01 (الخريطة الوظيفية التفصيلية ومصفوفة القواعد والضوابط الدفاعية والاختبارات)
- **الحالة:** `REVIEWED` (توثيق ومراجعة ساكنة فقط — `0` تعديلات كود، `0` تعديلات قاعدة بيانات، `0` تغييرات Git/Commit/Push/Deploy، `0` تشغيل اختبارات؛ كامل تعديلات Codex/Neon محفوظة).
- **الملفات المُنشأة والمُحدَّثة:**
  - إنشاء مجلد `docs/backend-review/phases/phase-01/`:
    1. `01-functional-map.md` — خريطة وظيفية تفصيلية لـ `13` عملية تجارية (`P01-01` إلى `P01-13`) بجميع المحاور الـ `14` المطلوبة.
    2. `02-rules-and-traceability.md` — مصفوفة ربط `28` قاعدة تجارية بالتنفيذ والاختبارات مع التمييز الصريح (قاعدة موثقة / سلوك تنفيذي / قرار غير محدد / اقتراح تحسين)، وجرد 49 صلاحية و5 `OwnerOnly` و34 مسار `Step-Up` و10 كيانات استرجاع و18 سياسة Rate Limit.
    3. `03-handoff-neon-extra.md` — ملخص تسليم مركّز لـ Neon Extra.
  - تحديث `05-review-progress.md`، `06-decisions-required.md` (إضافة `DEC-08`–`DEC-10` مع إبقاء `DEC-01`–`DEC-07` معلقة)، `08-change-log.md`، و`09-resume-point.md`.
- **العيوب والفجوات المكتشفة ساكنًا (موثَّقة فقط ولم تُعدَّل بعد):**
  - `P01-BUG-01` (عالية): `GoogleSignInService.cs:49` يستخدم `.ToLowerInvariant()` لمقارنة `NormalizedEmail` المخزن بـ `ToUpperInvariant()` مما يعطل فحص `IsActive`/`AccountRestrictions` قبل ربط `ExternalLogin`.
  - `P01-BUG-02` (متوسطة): `SecurityAuditQueryService.AllowedMetadataKeys` يحجب 14 مفتاح metadata غير حساس تكتبها خدمات `Identity`.
  - `P01-BUG-03` إلى `P01-BUG-08`: عدم استدعاء `PersonClassificationPolicy` في `AssignRolesAsync` (`DEC-09`)، عدم منع إعادة تفعيل حساب مدموج في `UpdateUserAsync`، غياب `LikePattern` في `BuildUserQuery`، `DateTimeOffset.UtcNow` و`RetryAfter` لـ `CustomerRequest` في `IdentityRateLimiting`، عدم توحيد `NormalizeEmail` وإلغاء أكواد الإيميل القديم في `IdentityEmailChangeService`، و`Ban + ExpiresAtUtc` وطول `ReinstatementReason` في `AccountRestrictionService`.
  - `P01-DOC-01`: لا يوجد جدول `audit_days` فعليًا (حسابات في الذاكرة عبر `AuditDays.cs`).
  - `P01-GAP-01`: 0 اختبارات backend مباشرة لـ `AccountRestrictionService`، `IdentityEmailChangeService`، `IdentityProfileService.UpdateAsync`، `IdentityRateLimiting`، وحالة دخول Google لحساب معطّل/مقيّد.
- **دليل الاختبار:** لم تُشغَّل اختبارات في هذه الخطوة التزامًا بعدم تعديل الكود أو التشغيل؛ تبقى Phase 01 في حالة `REVIEWED` ولا تُرفع إلى `VERIFIED` إلا بعد التنفيذ والاختبار الفعلي عبر Neon Extra.
- **القرارات المفتوحة:** `DEC-01` إلى `DEC-07` معلقة كما هي، بالإضافة إلى `DEC-08`، `DEC-09`، `DEC-10` الجديدة.

---

## 2026-12-18 — Phase 01 (المراجعة الهندسية المستقلة وأدلة التحقق وخطة الإصلاح — Neon Extra)
- **الحالة:** `REVIEWED` (**ليست `VERIFIED`** — `0` تعديلات كود، `0` تعديلات قاعدة بيانات، `0` تغييرات Git/Commit/Push/Deploy، كامل تعديلات Codex وNeon محفوظة دون مساس).
- **الملفات المُنشأة والمُحدَّثة (توثيق المراجعة فقط تحت `docs/backend-review/`):**
  1. إنشاء `docs/backend-review/phases/phase-01/04-independent-review-and-fix-plan.md` — التحقق المستقل من مخرجات Neon High، سجل العيوب الإضافية (`P01-BUG-09`–`P01-BUG-15`)، التدقيق الشامل لميتاداتا سجل الأمان عبر كل الموديولات، تقييم جودة الاختبارات القائمة، أدلة البناء والاختبار المرصودة، سجل `Re-review Required`، وخطة الإصلاح المفصلة (`WP-1`–`WP-5`).
  2. تحديث `05-review-progress.md`، `07-test-coverage.md`، `08-change-log.md`، و`09-resume-point.md`. *(بقي `06-decisions-required.md` دون تغيير؛ `DEC-01`–`DEC-10` معلقة).*
- **ملخص نتائج التحقق المستقل:**
  - تأكيد كامل لـ `P01-BUG-01`–`P01-BUG-08` مع ترقية `P01-BUG-07` إلى متوسطة (خطر قفل الحساب بعد تغيير البريد) وتوسيع `P01-BUG-02` (التناقض الذاتي لـ `emailKind`/`emailQueued` وحجب ميتاداتا Backup/DataReset/Export/Merge/Storefront) وتوسيع `P01-BUG-04` ليشمل `AssignRolesAsync` و`AccountRestrictionService`.
  - تصحيح `3` أخطاء في وثائق Neon High (`GetAuthorsAsync` تُستدعى في `ReviewEndpoints` لا `PcBuilder`؛ المسارات الفعلية لـ Step-Up هي `/api/v1/admin/storefront/settings/{payment,controls,sales,backup}` و`/api/v1/admin/system/export/{...}`؛ وتوحيد العدد على `34` مسارًا).
  - اكتشاف `7` عيوب إضافية مستقلة (`P01-BUG-09`–`P01-BUG-15`): تسريب بريد المراجعين في `GetAuthorsAsync` (`عالية`)، ثغرة حماية آخر مالك نشط ضد المقيّد/غير الموثّق (`عالية`)، إظهار الجلسات الميتة بعد `RbacRevision++` (`متوسطة`)، تأكيد تغيير الإيميل لحساب مقيّد وسباق `23505` (`متوسطة`)، ذرية أوديت Google وتزامن `IdentityAccountProvisioner` وإرسال OTP لمقيّد (`متوسطة`)، الأدوار المحجوزة بحالة الأحرف (`منخفضة–متوسطة`)، وحزمة ضوابط دفاعية ومعيارية (`منخفضة`).
- **دليل الاختبار (مفصول عن المراجعة الساكنة):**
  - بناء `HardwareStore.Api.Tests.csproj` ومشاريع `src/`: نجح (`0` تحذيرات، `0` أخطاء).
  - تشغيل `dotnet test` / `dotnet vstest` (اختبار وحدة نقي `BusinessDayTests`): تعذّر داخل `testhost` على بيئة Windows الحالية بخطأ `Win32Exception (5): Access is denied` في `OpenProcess`.
- **سجل `Re-review Required`:** فارغ حاليًا (`0` ملفات معدّلة) ومجهّز بقائمة الـ `22` ملفًا المستهدفة عند بدء التنفيذ.
- **القرارات المفتوحة:** `DEC-01` إلى `DEC-10` معلقة بالكامل دون أي بتّ.

---

## 2026-12-18 — Phase 01 (تنفيذ وإثبات حزم الإصلاح `WP-1`–`WP-5` المستقلة عن قرارات المالك)
- **الحالة:** `VERIFIED` للإصلاحات المستقلة الـ `15` وفجوات الاختبار `P01-GAP-01` (بلا Commit/Push/Deploy؛ `0` تعديلات على الواجهة/التصميم/PC Builder/Migrations/OpenAPI؛ كامل تعديلات Codex وNeon محفوظة دون مساس؛ `P01-BUG-03` محجوب تحت `DEC-09`؛ `36` ملفًا مسجّلة ضمن `Re-review Required`).
- **الملفات المُعدَّلة والمُنشأة:**
  - **إنتاج (`24` ملفًا في `src/`):** `AuditRules.cs`, `DbContextAuditRestoreTarget.cs`, `AccountGovernanceEndpoints.cs`, `ApiErrorMessages.cs`, `AuditLogService.cs`, `AuditEndpoints.cs`, `GoogleSignInEndpoints.cs`, `IdentityRateLimiting.cs`, `SecurityAuditPersistence.cs`, `SecurityAuditQueryService.cs`, `AccountRestrictionService.cs`, `DatabaseTicketStore.cs`, `EmailCodeSignInService.cs`, `GoogleSignInService.cs`, `IdentityAccountProvisioner.cs`, `IdentitySessionService.cs`, `StepUpService.cs`, `CustomerAdminService.cs`, `IdentityAdministrationSupport.cs`, `IdentityEmailChangeService.cs`, `IdentityProfileService.cs`, `IdentityRoleAdministrationService.cs`, `IdentityUserAdministrationService.cs`, `IdentityStaffAccountService.cs`.
  - **اختبارات (`12` ملفًا في `tests/HardwareStore.Api.Tests/`):** إنشاء `AccountRestrictionTests.cs`, `IdentityEmailChangeTests.cs`, `IdentityRateLimitingTests.cs`, `TesterRoleTests.cs` + توسيع `AuthenticationSessionTests.cs`, `EmailCodeSignInTests.cs`, `GoogleSignInTests.cs`, `IdentityAdministrationTests.cs`, `IdentityEmailOutboxTests.cs`, `SecurityAuditQueryTests.cs`, `StaffProfileTests.cs`, `StepUpTests.cs`.
  - **توثيق المرحلة (`docs/backend-review/`):** إنشاء `phases/phase-01/implementation-log.md` و`phases/phase-01/verification-results.md` + تحديث `04-independent-review-and-fix-plan.md`, `05-review-progress.md`, `07-test-coverage.md`, `08-change-log.md`, و`09-resume-point.md`.
- **العيوب المعالجة والمثبتة اختباريًا:**
  - `WP-1`: `P01-BUG-01`, `P01-BUG-09`, `P01-BUG-10`.
  - `WP-2`: `P01-BUG-07`, `P01-BUG-08`, `P01-BUG-12`, `P01-BUG-13`.
  - `WP-3`: `P01-BUG-04`, `P01-BUG-05`, `P01-BUG-11`, `P01-BUG-14`.
  - `WP-4`: `P01-BUG-02` *(شامل اكتشاف وحل تعارض `ownershipProof` مع `"ip"`)*, `P01-BUG-06`, `P01-BUG-15` (أ–و), `P01-BUG-16` *(13 رسالة خطأ عربية مفقودة مسبقًا في `ApiErrorMessages.cs`)*.
  - `WP-5`: إغلاق فجوات الاختبارات `P01-GAP-01`.
- **دليل الاختبار (مفصول عن المراجعة الساكنة):**
  - إثبات الفشل قبل الإصلاح لكل حزمة (`WP-1: 0/4`, `WP-2: 0/6`, `WP-3: 0/5`, `WP-4: 0/5 + ApiErrorCatalogTests`).
  - بعد الإصلاح: `dotnet build HARDWARE_STORE.slnx` (`0` Errors, `0` Warnings) + **`276/276 PASSED`** خلفي (Batch A `115/115` + Batch B `64/64` + Batch C `95/95` + `ReviewsAndOffers` `2/2` على Docker PostgreSQL 17 معزول) + `ApiContractTests 4/4` (`0` تغييرات في `openapi.v1.json`) + `ApiErrorCatalogTests 6/6` + `PermissionLiteralsTests 1/1` + `@mas/api-client 5/5` + `@mas/web` (`typecheck` / `lint` / `1050/1050` unit).
- **المخاطر الباقية / القرارات المفتوحة:** `P01-BUG-03` (`DEC-09`) وكافة `DEC-01`–`DEC-10` تبقى معلقة بانتظار المالك؛ والـ `36` ملفًا المعدَّلة تتطلب جولة `Re-review` مستقلة.

---

## 2026-12-18 — Phase 01 (التحقق المستقل وضمان الجودة — Independent QA)
- **الحالة:** `VERIFIED` *(التحقق المستقل مكتمل لكامل قائمة `Re-review Required` الـ `36` ملفًا؛ `14` عيبًا + `P01-GAP-01` بتصنيف `VERIFIED`، و`P01-BUG-15` بتصنيف `PARTIALLY VERIFIED` بسبب عدم وجود اختبار سباق متوازٍ فقط للبند الفرعي `15ج`، و`P01-BUG-03` يبقى `NEEDS DECISION` / `DEC-09`)* — **`0` تعديلات كود، `0` Commit/Push/Deploy، `DEC-01`–`DEC-10` معلقة كما هي**.
- **الملفات المُنشأة والمُحدَّثة (توثيق QA فقط تحت `docs/backend-review/`):**
  1. إنشاء `docs/backend-review/phases/phase-01/independent-verification.md` — تقييم المعايير الـ `9`، تصنيف كل عيب وبند، مراجعة الـ `24` ملف إنتاج والـ `12` ملف اختبار عبر `git diff`، أدلة التشغيل المستقل المعزول، والملاحظات غير الحاجزة (`P01-QA-OBS-01`..`03`).
  2. تحديث `05-review-progress.md`، `07-test-coverage.md`، `08-change-log.md`، و`09-resume-point.md` (مع إغلاق فجوات اتساق جداول الملخص).
- **دليل الاختبار المستقل (مفصول عن تقرير الموديل السابق):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **`0 Warning(s)`, `0 Error(s)`**.
  - تشغيل معزول عبر `QaXunitRunner` المستقل + Docker PostgreSQL 17: **`300 / 300 PASSED`** (`Batch A: 115/115` + `Batch B: 64/64` + `Batch C + Reviews: 97/97` + `Batch D Backup/DataReset/Export/Trash: 24/24`).
  - التوافق والانحدار: `openapi.v1.json` (`0` diff)، `git diff --check -- src/ tests/` (`exit 0`)، `@mas/api-client` (`5/5`)، `@mas/web` (`typecheck 0`, `lint 0`, `1050/1050` unit).
- **المخاطر الباقية / القرارات المفتوحة:** `P01-BUG-03` (`DEC-09`) وكافة `DEC-01`–`DEC-10` معلقة؛ و`3` ملاحظات هندسية غير حاجزة (`P01-QA-OBS-01`..`03`). Phase 01 **جاهزة للانتقال إلى Phase 02**.

---

## 2026-12-18 — Phase 02 Mapping (الكتالوج والأقسام والمواصفات والمنتجات والصور والعلامة المائية + سجل المتابعة قبل التسليم)
- **الحالة:** `REVIEWED` *(توثيق ومراجعة ساكنة فقط — `0` تعديلات كود، `0` تعديلات قاعدة بيانات، `0` Commit/Push/Deploy؛ `DEC-01` إلى `DEC-11` معلقة؛ `Modules/Inventory` محفوظ بلا مساس؛ كامل أعمال Codex وNeon محفوظة)*.
- **الملفات المُنشأة والمُحدَّثة:**
  1. إنشاء سجل المتابعة قبل التسليم `docs/backend-review/10-pre-delivery-followup.md` وتوثيق بنود Phase 01 المفتوحة (`P01-QA-OBS-01`, `P01-QA-OBS-02`, `P01-QA-OBS-03`, `P01-BUG-15ج` غير المغلق كليًا، `P01-BUG-03`).
  2. إنشاء ملفات Phase 02 Mapping داخل `docs/backend-review/phases/phase-02/`:
     - `01-functional-map.md` (`10` عمليات تجارية `P02-01`–`P02-10` بالمحاور الـ `14`).
     - `02-rules-and-traceability.md` (`18` قاعدة تجارية + `8` عيوب `P02-BUG-01`–`08` + `P02-GAP-01`).
     - `03-handoff-neon-extra.md` (ملخص التسليم الفني لـ Neon Extra).
     - `frontend-handoff.md` (متطلبات وقيود الواجهة لـ Codex).
  3. تحديث `05-review-progress.md`، `06-decisions-required.md` (+ `DEC-11` مع إبقاء `DEC-01`–`DEC-10` معلقة)، `07-test-coverage.md`، `08-change-log.md`، و`09-resume-point.md`.
- **أبرز العيوب المكتشفة ساكنًا في Phase 02:**
  - **`P02-BUG-01` [حرج — فقدان بيانات]:** `CatalogMediaMaintenanceService.CleanupOrphansAsync` يحذف صور البانرات (`banners/`) والأفاتارات (`avatars/`) وملفات `.original` لقطع المخزون والتجميعات وصور الطلبات التاريخية (`order_lines.thumbnail_storage_key_snapshot`)؛ كما أن `AuditAsync` لا يستدعي حراس المراجع.
  - **`P02-BUG-02` [عالية]:** `ContentMediaService` يرمي `400` بدل `409` لتعارض `RowVersion`، ويستبدل الملف فوق نفس `StorageKey` مع كاش `immutable` ودون إعادة فحص `RowVersion`، ولا ينظف الملف عند فشل `UploadAsync`.
  - **`P02-BUG-03`–`08`:** غياب `StoreChanges.Publish(Area.Catalog)` بعد `WatermarkReapplyJob`؛ استعلامات `ILike` خام بلا `LikePattern` في `ProductSearchService`/`ContentMediaService`؛ عدم تطابق حد `Slug` (`200` مقابل `160` → `409` بدل `400`)؛ فقدان خصائص `StockItemPhoto` في `StockPhotoCopyService` وحذف صورة مرجعية في الطلبات؛ نقص `WithEnglishName` في `GetEffectiveSpecsAsync` و`IconKey`/`PriceLabels` في `CatalogAuditRestore`؛ وثغرات تزامن وإدخال في `ProductImageService`/`ProductManagementService`/`TaxonomyService`.
- **دليل الاختبار:** لم تُشغَّل اختبارات في خطوة Mapping التزامًا بالمنهجية؛ تبقى Phase 02 بحالة `REVIEWED` ولا تُرفع إلى `VERIFIED` إلا بعد التنفيذ والاختبار الفعلي والتحقق المستقل.

---

## 2026-12-18 — Phase 02 (المراجعة المستقلة وتنفيذ إصلاحات سلامة البيانات والصور والكتالوج والاختبار المعزول)
- **الحالة:** `FIXED` *(بانتظار **Independent QA** قبل رفع Phase 02 إلى `VERIFIED` وقبل الانتقال إلى Phase 03 — `0` Commit/Push/Deploy، `0` تعديلات على `apps/web/`، `0` تعديلات على `src/Modules/Inventory/`، `0` تعديلات على `openapi.v1.json`، `0` عمليات تنظيف أو حذف على بيانات المتجر الأصلية، `DEC-01`–`DEC-11` معلقة كما هي، وكافة تعديلات Codex/Neon وPhase 01 محفوظة بالكامل)*.
- **الملفات المُعدَّلة والمُنشأة (`36` ملفًا في سجل `Re-review Required` + تحديث وثائق المراجعة):**
  - **إنتاج `Host` (`13` ملفًا — `10` معدّلة + `3` جديدة):** `Media/StorefrontMediaReferenceGuard.cs` *(جديد)*, `Media/IdentityMediaReferenceGuard.cs` *(جديد)*, `Media/MediaReferenceDeletion.cs` *(جديد)*, `RetailMediaReferenceGuard.cs`, `Program.cs`, `CatalogEndpoints.Products.cs`, `Media/StockPhotoCopy.cs`, `Media/WatermarkReapply.cs`, `Retail/StoreChanges.cs`, `Retail/RetailEndpoints.StockItems.cs`, `Retail/RetailEndpoints.Assemblies.cs`, `ProfileAvatarEndpoints.cs`, `ApiErrors/ApiErrorMessages.cs`.
  - **إنتاج `Modules/Catalog` (`16` ملفًا):** `WatermarkPlacement.cs`, `CatalogMediaReferenceGuard.cs`, `CatalogMediaMaintenanceService.cs`, `CatalogMediaStorage.cs`, `CatalogValidation.cs`, `CatalogAuditRestore.cs`, `ContentMediaService.cs`, `ContentMediaTrashSource.cs`, `Features/Taxonomy/{TaxonomyService,TaxonomyImageService,TaxonomyOrderService,CategorySpecService,CategoryPriceRules}.cs`, `Features/Products/{ProductSearchService,ProductManagementService,ProductImageService}.cs`.
  - **اختبارات (`7` ملفات في `tests/HardwareStore.Api.Tests/`):** إنشاء `CatalogMediaSafetyTests.cs` (`6` اختبارات PG17) + توسيع `CatalogTests.cs`, `CatalogPostgreSqlTests.cs`, `ContentMediaTests.cs`, `CategorySpecTests.cs`, `CategoryPriceRulesTests.cs`, `StoreChangesTests.cs`.
  - **التوثيق (`docs/backend-review/`):** إنشاء `phases/phase-02/{04-independent-review-and-fix-plan,implementation-log,verification-results}.md` + تحديث `phases/phase-02/frontend-handoff.md`, `05-review-progress.md`, `07-test-coverage.md`, `08-change-log.md`, `09-resume-point.md`, `10-pre-delivery-followup.md`.
- **العيوب المكتشفة والمعالجة (`9` عيوب + إغلاق `P02-GAP-01`):**
  - **`P02-BUG-01` [حرج — مُوَسَّع ومُصلَح]:** حماية البانرات (مكتبي+هاتف)، المقالات (شاملةً السلة)، الأفاتارات، الشعارات، `.original` للمخزون والتجميعات، و`order_items.thumbnail_storage_key_snapshot` في `AuditAsync` و`CleanupOrphansAsync` + تسجيل `Catalog.MediaCleanup` في `security_audit_events`.
  - **`P02-BUG-09` [جديد — عالٍ — مُصلَح]:** تصحيح إزاحات تدوير EXIF (`RightTop`/`RightBottom`/`LeftBottom`) للصور المستطيلة + خطأ `+1 byte` في `ReadBoundedAsync` وتطبيع `RootPath` في `CatalogMediaStorage`.
  - **`P02-BUG-06` [متوسطة — مُصلَح مع تصحيح قاعدة العمل]:** حفظ `AltText`/`ContentHash`/`Width`/`Height` في `StockPhotoCopyService` مع تصفير `IsRealConditionPhoto = false` (`docs/01-business.md §3`)، وتنظيف القرص في `catch` عند فشل الرفع، وحماية صور الطلبات التاريخية عند حذف صور المخزون/التجميعات عبر `MediaReferenceDeletion`.
  - **`P02-BUG-02` [عالية — مُصلَح]:** `409 Conflict` لتعارض `RowVersion`، وتوليد مفتاح تخزين جديد (`immutable`) في `ReplaceImageAsync`، وتنظيف فشل `UploadAsync`، وفحص `ThumbnailStorageKey` و`ContentMediaTrashSource`.
  - **`P02-BUG-03` [متوسطة — مُوَسَّع ومُصلَح]:** بث `StoreChanges.Area.Catalog` بعد `WatermarkReapplyJob` + تصحيح `StoreChanges.AffectsCatalogSettings` لـ `"/controls"` و`"/language"`.
  - **`P02-BUG-04`, `05`, `07`, `08` [مُصلَحة]:** `LikePattern`، حد `Slug` `160` بعد `FormKC`، `WithEnglishName`، `CatalogAuditRestore` (`IconKey` + `PriceLabels`)، حارس دورات `CategoryPriceRules`، `409` لتعارض التزامن، قفل `FOR UPDATE` وإصلاح الفهرس الفريد ومنع الصفر-رئيسية في `ProductImageService`، و`Enum.IsDefined`، ورفض `private/`/`settings/` في `TaxonomyService`/`TaxonomyImageService`، و`MediaText.Tags`.
- **دليل الاختبار المعزول (مفصول عن المراجعة الساكنة):**
  - `dotnet build HARDWARE_STORE.slnx`: **PASS (`0` Errors, `0` Warnings)**.
  - **`258 / 258 PASSED` (`0 Failed`, `0 Skipped`)** خلفي على Docker PG17 معزول (`Batch 1: 108/108` + `Batch 2: 50/50` + `Batch 3A: 44/44` + `Batch 3B: 56/56`).
  - `openapi.v1.json`: `0` diff (`ApiContractTests 4/4`) · `@mas/api-client`: `5/5` · `@mas/web`: `typecheck 0`, `lint 0`, `1060/1060` unit · `git diff --check -- src/ tests/`: `exit 0`.
- **المخاطر الباقية / القرارات المفتوحة:** Phase 02 بانتظار **Independent QA** قبل الانتقال إلى Phase 03؛ القرارات `DEC-01`–`DEC-11` معلقة؛ بنود `docs/neon-review.md` (`A03-CAT-01`, `A03-CAT-02`, `A01-QA-01`) موثّقة في `10-pre-delivery-followup.md` و`frontend-handoff.md` دون تعديل بيانات المتجر الأصلية.

---

## 2026-12-18 — Phase 02 (اعتماد المالك الرسمي لـ `DEC-01`–`DEC-11` وتطبيق بنود Phase 02 + تخطيط المتطلبات المستقبلية `FUT-01`–`FUT-06`)
- **الحالة:** `FIXED` *(بانتظار **Independent QA** قبل `VERIFIED` وقبل Phase 03 — `0` Commit/Push/Deploy، `0` تعديلات في `apps/web/`، `0` حذف جداول أو بيانات، حفظ كامل تعديلات Codex وPhase 01)*.
- **تحديث السجلات والقرارات:** تحديث `06-decisions-required.md` (اعتماد `DEC-01`–`DEC-11` وإضافة `FUT-01`–`FUT-06`)، `00-master-plan.md`، `05-review-progress.md`، `07-test-coverage.md`، `08-change-log.md`، `09-resume-point.md`، `10-pre-delivery-followup.md` (شامل إعادة `P01-BUG-03`/`DEC-09` لمتابعة Phase 01 دون إغلاق أي بند بمجرد الاعتماد)، و`phases/phase-02/{04-independent-review-and-fix-plan,implementation-log,verification-results,frontend-handoff}.md`.
- **الإصلاحات والتعديلات الإضافية في Phase 02 (`+6` ملفات → إجمالي `42` ملفًا في `Re-review Required`):**
  - **`DEC-01`:** تعطيل `/api/v1/admin/inventory/warehouses*` خلف `Features:LegacyWarehousesEnabled = false` (`appsettings.json`, `Program.cs`, `InventoryEndpoints.cs` → `404` بالعربية والإنجليزية) دون حذف جداول/بيانات، وتحصين `WarehouseDirectoryService.cs` بـ `LikePattern`.
  - **`DEC-11`:** إضافة نقطة البحث والترقيم الخادمي `GET /api/v1/admin/catalog/products/paged` (`ProductManagementService.GetProductsPageAsync`) مع حفظ `/products` لعدم كسر `Offers.tsx`؛ تطبيق وإعادة تطبيق العلامة المائية على صور `CatalogProduct` (`CatalogEndpoints.Products.cs`, `ProductImageService.cs`, `WatermarkReapply.cs`)؛ وتقييد `POST /api/v1/admin/catalog/media-audit/cleanup` بـ `System.Purge` (`OwnerOnly`) + `RequireStepUp` + `PreviewToken` (في `CatalogMediaAuditView`) + تعليق افتراضي `Catalog:Media:OrphanCleanupEnabled = false` (`409`).
  - **`FUT-05` (تهيئة معمارية فقط دون نقل لـ R2 الآن):** إضافة `CatalogMediaCategory` و`CatalogMediaKeys.Classify`/`IsProductMedia`/`IsPublicWebp` في `WatermarkPlacement.cs` و`Catalog:Media:Provider = "Local"` في `CatalogMediaStorage.cs`/`CatalogModuleRegistration.cs`.
  - **مزامنة العقد والترجمة:** تحديث `packages/api-client/openapi.v1.json` (إضافات غير كاسرة) و`ApiErrorMessages.cs` (+4 رسائل وحقل `previewToken`).
- **دليل الاختبار المعزول بعد آخر تعديل:**
  - `dotnet build HARDWARE_STORE.slnx`: **PASS (`0` Errors, `0` Warnings)**.
  - **`208 / 208 PASSED` (`0 Failed`, `0 Skipped`)** خلفي على Docker PG17 معزول (`Batch 1: 104/104` + `Batch 2: 53/53` + `Batch 3: 51/51`)؛ و`ApiContractTests 4/4`؛ وتوليد واختبار `@mas/api-client` (`0` errors, `5/5`)؛ وعدم انحدار `@mas/web` (`typecheck 0`, `lint 0`, `1060/1060` unit).
- **المخاطر الباقية:** Phase 02 جاهزة الآن لجولة **Independent QA** قبل الانتقال لـ Phase 03؛ و`FUT-03` (كلمات المرور) مسجّل كطلب تغيير مستقل يتعارض مع `AGENTS.md` الحالي دون أي تعديل مصادقة في Phase 02.

---

## 2026-12-18 — Phase 02 (التحقق المستقل وضمان الجودة — Independent QA)
- **الحالة:** `VERIFIED` *(التحقق المستقل مكتمل لكامل قائمة `Re-review Required` الـ `42` ملفًا — `0` بنود `FAILED`؛ توصية **GO** للانتقال إلى Phase 03 عند توجيه المالك، مع إبقاء بندين فرعيين تحت `PARTIALLY VERIFIED` هما فرع `ContentMediaTrashSource.BeforePurgeAsync` في `P02-BUG-02` وأفرع `DbUpdateConcurrencyException` الأربعة في `P02-BUG-07` ضمن `10-pre-delivery-followup.md`، وإبقاء `Catalog:Media:OrphanCleanupEnabled = false`)* — **`0` تعديلات على الكود الإنتاجي أو الاختبارات أو العقد أو الواجهة، `0` Commit/Push/Deploy، لم تبدأ Phase 03**.
- **الملفات المُنشأة والمُحدَّثة (توثيق QA فقط تحت `docs/backend-review/`):**
  1. إنشاء `docs/backend-review/phases/phase-02/independent-verification.md` — تصنيف جميع البنود والقرارات (`VERIFIED` / `PARTIALLY VERIFIED` / `FAILED` / `NEEDS DECISION`)، مراجعة الـ `42` ملفًا، تحليل فرق الاختبارات `258 vs 208`، أدلة التشغيل المستقل المعزول (`299/299`)، والملاحظات الهندسية غير الحاجزة (`P02-QA-OBS-01..06`) وملاحظة تكرار الفقرة `10` في `implementation-log.md`.
  2. تحديث `05-review-progress.md`، `07-test-coverage.md`، `08-change-log.md`، `09-resume-point.md`، و`10-pre-delivery-followup.md`.
- **دليل الاختبار المستقل (معزول بالكامل — `127.0.0.1:5432` متوقف `PORT_5432_OPEN=False`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **`0 Warning(s)`, `0 Error(s)`** (`38.31s`).
  - اكتشاف `QaXunitRunner --list`: **`1,442` حالة عبر `137` فئة** (`0` اختبارات محذوفة أو مُضعَفة).
  - تشغيل معزول على Docker PG17 عبر `QaXunitRunner` المستقل: **`299 / 299 PASSED`** (`QA Batch 1: 146/146` + `QA Batch 2: 53/53` + `QA Batch 3A: 51/51` + `QA Batch 3B: 49/49` شاملة كافة الفئات التسع غير المعاد تشغيلها في الجولة الثانية).
  - التوافق والانحدار: `ApiContractTests 4/4` · `@mas/api-client` (`generate + tsc 0 + 5/5`) · `@mas/web` (`tsc 0`, `eslint --max-warnings 0` `0`, `1060/1060` unit, `next build 123/123`) · `git diff --check`: `exit 0`.
- **المخاطر الباقية / القرارات المفتوحة:** إبقاء `Catalog:Media:OrphanCleanupEnabled = false` حتى إذن المالك وتنسيق Codex (`A06`/`A07`)؛ متابعة `P02-QA-OBS-01..06` و`P02-DATA-01`/`SPEC-01`/`QA-01`/`ARCH-01` في `10-pre-delivery-followup.md`؛ وبقاء `FUT-03` ومدد `DEC-10`/`FUT-06` وحدود `DEC-08` تحت `NEEDS DECISION`. Phase 02 **معتمدة وجاهزة للانتقال إلى Phase 03**.

---

## 2026-12-18 — Phase 03 Mapping (الموردون والمشتريات والاستلام واستيراد Excel وتكلفة المخزون ومرتجعات الموردين)
- **الحالة:** `REVIEWED` *(توثيق ومراجعة ساكنة لمرحلة Mapping فقط بعد اعتماد المالك لنتائج Independent QA للمرحلة الثانية — `0` تعديلات على كود الإنتاج أو الاختبارات، `0` تعديلات في `apps/web/`، `0` تعديلات قاعدة بيانات، `0` Commit/Push/Deploy، لم تبدأ Phase 04؛ كافة بنود Phase 01 وPhase 02 المفتوحة محفوظة دون إغلاق أي بند)*.
- **الملفات المُنشأة والمُحدَّثة:**
  1. إنشاء ملفات Phase 03 Mapping داخل `docs/backend-review/phases/phase-03/`:
     - `01-functional-map.md` (`10` عمليات تجارية `P03-01`–`P03-10` تغطي كامل نطاق المرحلة الثالثة بجميع المحاور).
     - `02-rules-and-traceability.md` (`14` قاعدة تجارية + `9` عيوب `P03-BUG-01`–`09` + `P03-DEC-06` + `P03-ARCH-01` + `P03-GAP-01` + `4` قرارات `DEC-12`–`15`).
     - `03-handoff-neon-extra.md` (ملخص التسليم المركّز لـ Neon Extra للمراجعة المستقلة والإصلاحات).
     - `frontend-handoff.md` (متطلبات وملاحظات التوافق للواجهة الأمامية لـ Codex).
  2. تحديث `05-review-progress.md`، `06-decisions-required.md` (+ `DEC-12`–`15` مع الحفاظ على `DEC-01`–`11` و`FUT-01`–`06`)، `07-test-coverage.md`، `08-change-log.md`، `09-resume-point.md`، و`10-pre-delivery-followup.md`.
- **أبرز العيوب والفجوات المكتشفة ساكنًا في Phase 03:**
  - **`P03-BUG-01` [حرجة]:** سباق تزامن في `PurchaseReceiptService.ReceiveAsync` قد يرمي `500` (`23505`) أو يجعل الطلب الخاسر يستدعي `RollbackUnreceivedReceiptAsync` ويحذف مخزون ووحدات وإذن استلام فاتورة نجح الطلب الفائز في وسمها `Received` وخصم قيمتها من الخزنة؛ مع تشغيل `CopyPhotosAsync` خارج `try/catch` وغياب `RowVersion` على `/receive`.
  - **`P03-BUG-02` [عالية]:** `BuildPartPurchaseService.AddAsync` بلا تعويض عند فشل `ReceiveAsync` (مسودة يتيمة) أو فشل `parts.AddPartAsync` (فاتورة مستلمة وفلوس مخصومة ووحدة يتيمة).
  - **`P03-BUG-03` [عالية]:** ثغرات `SupplierReturnCoordinator`/`SupplierReturnService` (تجاوز ملكية المورد وترك `PurchaseCode = null` عند `PurchaseId = null`، قبول `DeductFromOwed` بمبلغ `0`، و`Reason > 500` يرمي `500`).
  - **`P03-BUG-04` [عالية]:** انكشاف التكلفة والسيريال في `PurchaseView`/`SellerProfile`/تصدير `purchases` وتناقض مباشر داخل استجابة `ReceivePurchaseAsync`.
  - **`P03-BUG-05` [عالية]:** `supplier_returns` موضوع في `OrderTables` بدل `StockTables` في `RetailDataReset.cs:16`.
  - **`P03-BUG-06`–`09` [متوسطة–عالية]:** غياب فحص تفرد السيريال عبر المخزون في الاستلام والاستيراد وتضارب الطول `64` مقابل `128`؛ غياب معالجة `DbUpdateConcurrencyException`/`23505` (`500` بدل `409`)؛ قبول أقسام/ماركات غير نشطة في Excel + خلل `XlsxImportReader.SheetPath` + رسائل عربية صلبة؛ فجوات التقريب والـ `PartnerPercent` وملف المورد بعد المرتجعات.
  - **`P03-DEC-06` (معتمد وجاهز للتنفيذ):** تأكد خلو `Purchasing.csproj` من أي استخدام لـ `Identity`/`Auditing` وخلو `Common.Application` من أي كود أو مراجع.
  - **`P03-ARCH-01` (`DEC-09` + `FUT-01`):** `Seller` منفصل عن `Identity.Person` و`Person.IsSupplier` غير مستخدم، بينما فصل الحسابات ومنع المقاصة التلقائية متحققان؛ رُفع توقيت ترحيل `sellers.person_id` في `DEC-15`.
- **دليل الاختبار:** لم تُشغَّل اختبارات في خطوة Mapping التزامًا بالمنهجية؛ تبقى Phase 03 بحالة `REVIEWED` ولا تُرفع إلى `VERIFIED` إلا بعد التنفيذ والاختبار الفعلي عبر Neon Extra ثم التحقق المستقل.
- **القرارات الجديدة المفتوحة:** `DEC-12` (الاستلام الجزئي غير المبني)، `DEC-13` (طرق وصلاحيات دفع المورد وإخفاء التكلفة)، `DEC-14` (`CreditNote` ووحدة الشريك)، و`DEC-15` (توقيت ربط `Seller ↔ Person` لـ `FUT-01`).

---

## 2026-12-18 — Phase 03 (التنفيذ الكامل على 4 دفعات عبر Neon Extra وفق `DEC-12`–`15` و`FUT-07` المعتمدة)
- **الحالة:** `FIXED` *(بانتظار **Independent QA** قبل رفع Phase 03 إلى `VERIFIED` وقبل بدء Phase 04 — `0` تعديلات في `apps/web/`، `0` Commit/Push/Deploy، `0` ترحيل على قاعدة البيانات الحية `127.0.0.1:5543`، وكافة تعديلات Codex وPhase 01 وPhase 02 محفوظة بالكامل)*.
- **الدفعات المُنجَزة (`phases/phase-03/{04-independent-review-and-fix-plan,implementation-log,verification-results,frontend-handoff}.md`):**
  1. **الدفعة 1:** تنظيف `P03-DEC-06` (إزالة `Common.Application` والمراجع الميتة في `Purchasing.csproj` و`Common.Infrastructure.csproj`) وإصلاح `P03-BUG-01, 02, 03 (+03ب), 05, 06, 07, 08, 09` (سلامة وتزامن الاستلام، تعويض `BuildPartPurchaseService`، ملكية الوحدة والمرتجع، نقل `supplier_returns` في `RetailDataReset`، تفرد السيريال `64`، `409` لتعارضات التزامن، `XlsxImportReader` و`StockImport`).
  2. **الدفعة 2 (`DEC-13` + `P03-BUG-04`):** فصل صلاحيات العرض والاستلام واعتماد الفاتورة والصرف ووارد مرتجع المورد؛ حجب التكلفة والرصيد والسيريال كـ `null` (لا `0`) مع `redactedFields` في كل الردود والتصدير وإغلاق التسريب الجانبي (`owed=true`/الفرز)؛ `BankTransfer` واختيار الحساب وتاريخ الدفع الفعلي و`purchase_payments` (ترحيل `M58`)؛ والترقيم الخادمي `/supplier-returns/paged` وإجماليات المرتجعات الكاملة (`ReturnTotals`) بدون سقف 300.
  3. **الدفعة 3 (`DEC-15` + `DEC-12`):** ربط اختياري `Seller ↔ Person` + تقرير مرشحين قراءة فقط + `Person.IsSupplier` بلا دمج تلقائي أو مقاصة؛ والاستلام متعدد الدفعات (`PartiallyReceived`, `ReceivedQuantity`, `CancelledQuantity`, `RemainingQuantity`, `/cancel-remaining`, حراس العربون والتجميعة، `idempotencyKey` لكل دفعة، وترحيلتا `M59` و`M78` مع اختبار ترقية PG17 للطلبات المستلمة القديمة).
  4. **الدفعة 4 (`DEC-14` + `FUT-07`):** سجل الرصيد الدائن الفعلي للمورد (`/sellers/{id}/credits`, `/purchases/{id}/apply-credit`, ترحيل `M60`) بلا خصم تلقائي أو حركة خزنة وبأقفال `FOR UPDATE`؛ تسوية مرتجع وحدة الشريك (`/partners/{id}/return-settlements`, ترحيل `M79`) دون ازدواج عكس الربح أو اعتبار `CreditNote` نقدًا أو اختراع مديونية؛ وأساس عمولة القطعة المباشرة (`CommissionRules`, المستفيدون بلا دخول/أدوار، الاتفاقات المتعددة والمعاينة قبل التأكيد، استحقاق `PurchaseNetPercent` عند الاستلام حتى بلا سداد للمورد، عكس مرتجع المورد قبل وبعد الصرف دون مساس بالصرف أو الرواتب، صرف `Finance.Disburse` بمصدر `CommissionPayout`، وكشف المستفيد مع إخفاء التكلفة/الربح).
- **دليل الاختبار المعزول (مفصول عن المراجعة الساكنة):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s)`, `0 Error(s)`)**.
  - جولة عدم الانحدار الشاملة على Docker PG17 معزول (`21` فئة اختبار، بدون `UPDATE_API_CONTRACT`): **`149 / 149 PASSED` (`0 Failed`, `0 Skipped`)**؛ اكتشاف xUnit الكلي **`1,476` حالة عبر `142` فئة** (`+34` حالة، `0` محذوفات).
  - مزامنة العقد والعميل والواجهة (قراءة فقط): `packages/api-client/openapi.v1.json` متزامن (`ApiContractTests 4/4`) · `@mas/api-client` (`generate + tsc 0 + 5/5`) · `@mas/web` (`1079/1079` unit, `tsc 0`, `lint 0`، `0` ملفات معدلة في `apps/web/`) · `git diff --check`: `exit 0`.
- **المخاطر الباقية / القواعد المعلّقة / المؤجل للمراحل اللاحقة:**
  - بانتظار **Independent QA** لـ Phase 03 واختبارات Playwright E2E بعد ربط Codex.
  - قواعد فرعية معلّقة لقرار المالك (دون افتراض): تسوية فائض العربون عند `cancel-remaining` وتوزيع تكلفة التجميعة الجزئي (`DEC-12`)، معادلة تقاسم خسارة مرتجع الشريك وتوقيت رد رأس المال (`DEC-14`)، وآلية تسوية العمولات المعكوسة بعد الصرف (`FUT-07`).
  - مؤجل رسميًا لـ Phases `07/09/11`: استحقاق عمولات البيع والربح (`PurchaseProfitPercent`, `SaleFixedAmount`, `SaleNetPercent`) عند الاكتمال+التحصيل الكامل، عكسها عند مرتجع العميل، تقارير الربحية بلا ازدواج، وربط `FUT-01` في POS والكشوف.

---

## 2026-12-19 — Phase 04 (المخزون والوحدات والتجميعات وحد العرض والجرد وماسح الباركود + مسار السيريال المشترك `A10` — Neon High)
- **الحالة:** `FIXED` *(بعد اعتماد المالك انتقال Phase 03 إلى Phase 04 فقط مع إبقاء القرارات الفرعية المفتوحة من Phase 03 معلّقة — بانتظار **Independent QA** قبل أي انتقال إلى Phase 05؛ `0` تعديلات في `apps/web/` أو ملفات Codex، `0` Commit/Push/Deploy، `0` ترحيل على قاعدة البيانات الحية `127.0.0.1:5543`)*.
- **الملفات المُنشأة والمُعدَّلة:**
  - **توثيق Phase 04:** إنشاء `docs/backend-review/phases/phase-04/{01-functional-map,02-rules-and-traceability,frontend-handoff,implementation-log,verification-results}.md` + تحديث `05-review-progress.md`, `06-decisions-required.md`, `07-test-coverage.md`, `08-change-log.md`, `09-resume-point.md`, `10-pre-delivery-followup.md`.
  - **إنتاج `Modules/Retail` + `Host` + ترحيل `M81`:** `RetailStatuses.cs`, `SalesEntities.cs`, `SalesContracts.cs`, `InvoiceContracts.cs`, `RetailDbContext.cs`, `20261219150001_M81_OrderComponentSerialSnapshots.{cs,Designer.cs}`, `RetailDbContextModelSnapshot.cs`, `OrderService.cs`, `OrderStatusService.cs`, `InvoiceService.cs`, `StockItemAdminService.cs`, `StoreItemService.cs`, `BuilderItemService.cs`, `StockModelLookupService.cs`, `AssemblyService.cs`, `AssemblyPartService.cs`, `AssemblyCopyService.cs`, `StocktakeService.cs`, `RetailAuditRestore.cs`, `InvoiceDocuments.cs`, `RetailEndpoints.{Sales,StockItems,Assemblies}.cs`, `BuildPartPurchaseService.cs`, `ScannerBridgeService.cs`, `ScannerBridgeEndpoints.cs`, `ApiErrorMessages.cs`.
  - **العقد والعميل:** مزامنة `packages/api-client/openapi.v1.json` وإعادة توليد `packages/api-client/src/generated/schema.d.ts` (توافق خلفي 100%).
  - **الاختبارات (`+3` ملفات جديدة / `+16` اختبارًا + توافق اختبارين قديمين):** `Phase04SerialsAndInvoiceSnapshotTests.cs`, `Phase04InventoryStocktakeAndAssembliesTests.cs`, `ScannerBridgeTests.cs`, وتحديث حالتين متأثرتين بـ Phase 03 في `StockItemTests.cs`.
- **العيوب والمسارات المُعالَجة:** `P04-SERIAL-01..04` (فصل `Redacted`/`Missing`/`Present` للكاشير بلا كشف تكلفة أو سيريال، تعديل السيريال قبل التسليم ومنعه بعده، أسباب عدم السيريال لكل وحدة مع الموظف والتوقيت، ولقطة الفاتورة المجمّدة وإعادة الطباعة والبيانات القديمة)، `P04-BUG-01..07` (نوافذ الجدولة الزمنية، `DisplayOnly` و`MatchBuildAsync` والنسخ وثوابت `Published`، إخفاء السيريال بالتجميعات، `Stocktake` وتصديره، `ScannerBridge` `SnapshotOrWait` و`400`/`409`/`404`، ومزامنة `StockUnit.Name`/`RestockAsync`/`RetailAuditRestore`)، تأكيد `DEC-01`، وتشخيص `BLD-01` في بيانات العرض (`P04-DATA-01`) دون ترخية قواعد التوفر.
- **دليل الاختبار المعزول (مفصول عن المراجعة الساكنة):** `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore` (`0 Warning(s)`, `0 Error(s)`) · **`384 / 385 PASS`** على Docker PG17 معزول (`16/16` جديدة شاملة ترقية `M80 → M81` و`HasPendingModelChanges() == false` + `146/146` وحدة وعقد وأخطاء + `85/85` Batch 1 + `137/138` Batch 2؛ الفشل الوحيد في `WarrantyTests.cs:173` سابق من Phase 03 وموثّق لـ Phase 08) · `@mas/api-client` (`generate + tsc 0 + 5/5`) · `@mas/web` قراءة فقط (`tsc 0`, `eslint 0`, `1,092/1,092` unit) · `git diff --check` (`exit 0`).
- **القرارات المفتوحة والتبعيات:** `P04-DEC-01..03` معلّقة للمالك (`06-decisions-required.md §5`)؛ القرارات الفرعية المفتوحة من Phase 03 تبقى معلّقة كما هي؛ وتم التوقف قبل Phase 05 بانتظار Independent QA.

---

## 2026-12-19 — Phase 04 (التحقق المستقل لخط الأساس + إصلاح `P04-QA-01..05` + ملحق قرارات المالك `P04-DEC-01..03` — Neon Extra)
- **الحالة:** **`VERIFIED`** *(للباك إند وعقد API و`@mas/api-client` — جاهز فورًا للربط مع Codex `A10`؛ `0` تعديلات في `apps/web/` أو ملفات خطة Codex أو قاعدة المتجر `5543`، لم تُشغَّل عمليات بناء الواجهة، قرارات Phase 03 الفرعية المعلّقة لم تُمس، `0` Commit/Push/Deploy، وتوقف تام قبل Phase 05)*.
- **المرحلة 1 (تقييم خط الأساس قبل أي تعديل):** `dotnet build --no-incremental` (`0/0`) + **`436 / 437 PASS`** على PG17 معزول (`207/207` Batch 1 + `229/230` Batch 2 مع الفشل القديم الوحيد `WarrantyTests.cs:173` / `P08-TEST-01`) + اكتشاف `5` عيوب مؤكدة في تسليم High (`P04-QA-01..05`) موثّقة منفصلًا في `phases/phase-04/independent-qa/01-baseline-qa.md`.
- **المرحلة 2 (إصلاح `P04-QA-01..05` + ملحق `P04-DEC-01..03`):**
  - **إنتاج (`12` ملفًا):** `SimpleSettings.cs`, `SalesContracts.cs`, `PosContracts.cs`, `OrderService.cs`, `OrderStatusService.cs`, `WarrantyRegistry.cs`, `StockItemAdminService.cs`, `OrderStockAllocator.cs`, `PosService.cs`, `QuoteService.cs`, `RetailEndpoints.Sales.cs`, `ApiErrorMessages.cs`.
  - **العقد والعميل (`2` ملفان):** مزامنة `packages/api-client/openapi.v1.json` وتوليد `packages/api-client/src/generated/schema.d.ts` (`SalesSettings.requireSerialOrReasonOnDelivery`, `OrderSerialSummaryView.requireSerialOrReasonOnDelivery`, `PosPreview.hasMissingSerials`).
  - **الاختبارات (`2` ملفان — `+6` حالات PG17+HTTP → `1,505` حالة عبر `148` فئة):** إنشاء `Phase04IndependentQaAndOwnerAddendumTests.cs` + توسيع `StoreSettingsRulesTests.cs`.
  - **التوثيق:** إنشاء `phases/phase-04/independent-qa/{01-baseline-qa,02-addendum-p04-dec-01-to-03,03-verification-and-verdict}.md` + تحديث `frontend-handoff.md` (مع تصحيح حد السيريال من `120` إلى `64` مقابل `128` للجرد وتوثيق فرق المعاينة والتسليم والافتراضي التقني `false`) + تحديث `implementation-log.md`, `verification-results.md`, `05-review-progress.md`, `06-decisions-required.md`, `07-test-coverage.md`, `08-change-log.md`, `09-resume-point.md`, `10-pre-delivery-followup.md`.
- **دليل إعادة التحقق بعد آخر تعديل (مفصول عن خط الأساس):** `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore` (`0 Warning(s), 0 Error(s)`, `42.52s`) · **`448 / 448 PASSED` (`0 Failed`, `0 Skipped`)** عبر `27` فئة اختبار (`Batch 1: 22/22` + `Batch 2: 271/271` شاملة `ApiContractTests 4/4` و`ApiErrorCatalogTests 6/6` و`PermissionLiteralsTests 1/1` + `Batch 3A: 86/86` + `Batch 3B: 69/69`) · `@mas/api-client` (`generate + tsc 0 + 5/5`) · `git diff --check`: `exit 0`.
- **ما تبقى:** ربط الواجهة في Codex (`A10`) وتشغيل بناء الواجهة وPlaywright E2E؛ قرار المالك بتفعيل `requireSerialOrReasonOnDelivery` من الإعدادات (أو تغيير الافتراضي التقني `false`)؛ القرارات الفرعية المفتوحة من Phase 03؛ وبدء Phase 05 بعد الاعتماد.

---

## 2026-12-19 — Phase 05 (التسعير والعروض `DEC-02`، الكوبونات، عقد السلة `DEC-06`، وPC Builder — Neon Extra)
- **الحالة:** **`FIXED`** *(بانتظار **Independent QA** قبل رفع Phase 05 إلى `VERIFIED` — Phase 04 تبقى **`VERIFIED`** دون إعادة فتح أو تغيير سياسة، وقرارات Phase 03 الفرعية المعلّقة بلا حسم؛ العمل انحصر في `src/`, `tests/`, `packages/api-client/`, `docs/backend-review/` فقط وعلى حاويات PostgreSQL 17 مؤقتة معزولة دون لمس قاعدة المتجر `5543` أو حاويات/ملفات Codex أو `apps/web/`، وبلا بناء للواجهة أو اختبار حمل أو Commit/Push/Deploy؛ توقف تام قبل Phase 06)*.
- **الملفات المُنشأة والمُعدَّلة:**
  - **إنتاج `src/` (`41` ملفًا):**
    - `Modules/Retail` (`21`): `SalesEntities.cs`, `RetailDbContext.cs`, `20261219180001_M82_OrderItemOfferSnapshots.{cs,Designer.cs}` *(جديدان)*, `RetailDbContextModelSnapshot.cs`, `SalesContracts.cs`, `InvoiceContracts.cs`, `StockItemContracts.cs`, `CartContracts.cs` *(جديد)*, `CouponRules.cs`, `OrderRules.cs`, `CouponService.cs`, `DashboardBreakdowns.cs`, `InvoiceService.cs`, `QuoteService.cs`, `CartEvaluationService.cs` *(جديد)*, `OrderDrafting.cs`, `OrderMapping.cs`, `OrderService.cs`, `BuilderItemService.cs`, `RetailModule.cs`.
    - `Modules/Storefront` (`1`): `Offers.cs`.
    - `Modules/PcBuilder` (`6`): `BuilderRules.cs`, `BuildModeration.cs`, `BuildVisibility.cs`, `BuildReactionStore.cs`, `CommunityBuildStore.cs`, `SavedBuildStore.cs`.
    - `Host/HardwareStore.Api` (`13`): `ApiErrorMessages.cs`, `OfferEndpoints.cs`, `RetailEndpoints.{cs,Sales,Coupons,Invoicing,StockItems}.cs`, `Builder/{BuilderCatalog,BuilderContracts,BuilderService,SavedBuildService,CommunityBuildService,CommunityBuildEndpoints}.cs`.
  - **العقد والعميل (`2` ملفان):** مزامنة `packages/api-client/openapi.v1.json` وإعادة توليد `packages/api-client/src/generated/schema.d.ts` (توافق خلفي 100%).
  - **الاختبارات (`4` ملفات جديدة / `+16` اختبار PG17+HTTP → `1,521` حالة مكتشَفة):** `Phase05PricingAndOffersTests.cs` (`4`), `Phase05CouponsTests.cs` (`5`), `Phase05CartAndDec06Tests.cs` (`3`), `Phase05PcBuilderTests.cs` (`4`).
  - **التوثيق (`docs/backend-review/`):** إنشاء `phases/phase-05/{01-rules-and-traceability,02-decisions-p05,03-package-reports,frontend-handoff,verification-results}.md` + تحديث `05-review-progress.md`, `06-decisions-required.md`, `07-test-coverage.md`, `08-change-log.md`, `09-resume-point.md`, `10-pre-delivery-followup.md`.
- **العيوب والقرارات المنفّذة (كل عيب باختبار انحدار):**
  - **الباقة 1 (`DEC-02` + `Decision 49` + `P05-BUG-01..06, 12`):** ترحيل `M82_OrderItemOfferSnapshots` (7 أعمدة nullable على `order_items` بلا اختراع تاريخ للطلبات القديمة) وتجميد لقطة العرض عبر Checkout/Invoice/Returns/Analytics؛ توثيق نص تصحيح تعارض `Decision 49` في `phases/phase-05/03-package-reports.md`؛ إصلاح `DashboardBreakdowns` (`LineTotal - DiscountAmount`)، نافذة العرض نصف المفتوحة `EndsAtUtc > now`، إخفاء الأهداف المخفية/المجدولة وحراس النشر وتزامن التعديل وكاسر التعادل، إصلاح `P05-BUG-05` الحرج في عروض التجميعات (`"AssemblyId"`/`"UnitId"` على `assembly_units`)، نقل كاش `/content/offers` إلى `public-catalog` (`P05-BUG-06`)، ربط `QuoteService` بالعروض و`PriceOptions`، وإصلاح `BuilderCatalogLoader.BuildPriceRuleForAsync` (`P05-BUG-12`).
  - **الباقة 2 (`P05-BUG-07..10` + تزامن PG17):** إعادة بناء `OrderDrafting.ApplyOrderDiscount` لمنع السطر السالب، قفل `FOR UPDATE` ومعالجة `409`/`400` في `CouponService`، تمرير `Finance.ViewReports` و`no-store` على `Create`/`Update`، حراس `MaxMoney` ضد `OverflowException`، وإثبات التزامن المتوازي لآخر استخدام وتكرار الطلب والتراجع والإلغاء على PG17.
  - **الباقة 3 (`DEC-06` بلا سلة خادمية دائمة):** إضافة `POST /api/v1/store/cart/evaluate` غير الحافظ للحالة (`CartEvaluationService`) بإعادة التسعير الفوري عند فقد شرط الباقة (`CPU+BOARD`) وأسباب التغيير المهيكلة وعدم تسريب المخفي، مع كود `400 BUNDLE_CONDITION_LOST` وحارس `expectedSubtotal -> 409 PRICE_CHANGED` في `POST /api/v1/orders`.
  - **الباقة 4 (`P05-BUG-14, 15, 17, 18, 19`):** توحيد العروض النشطة في `BuilderService` دون كشف `MinCost`، إضافة تعارض `RequiresBuild` لقطع `Alone = false` بلا باقة، إصلاح المواصفات الفارغة وPSU `0W`، تقييد تكرار الموديلات في `/from-build` بسقف `Available`، مرونة الأقسام المزالة في التجميعات المحفوظة والمعرض وطابور المراجعة (`allowStaleSlots`)، فحص `Enum.IsDefined` وتزامن `409` و`no-store`، وإثبات عزل الخاص وصلاحيات المراجعة المخصصة.
- **دليل الاختبار المعزول (بعد آخر تعديل — جولات محددة النطاق وليست تشغيلًا كاملًا لجميع الـ `1,521` حالة):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `49.16s`)**.
  - **Final Batch A (`12` فئة، بدون `UPDATE_API_CONTRACT`):** **`207 / 207 PASSED`** (`ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`, ...).
  - **Final Batch B (PG17 — `8` فئات):** **`32 / 32 PASSED`** (`Phase05* 16/16`, `Coupon 6/6`, `PriceOption 2/2`, `ReviewsAndOffers 2/2`, `Phase04IndependentQa 6/6`).
  - انحدار إضافي على PG17: `BuilderTests + BuilderMigrationTests` (`36 / 36 PASSED`) · `Sales + Invoice + Dashboard + Phase05Pricing` (`72 / 72 PASSED`).
  - `@mas/api-client`: `typecheck` (`generate + tsc 0`) + `5 / 5 PASS` · `git diff --check`: `exit 0`.
- **القرارات المفتوحة والتبعيات:** `P05-DEC-01..05` معلّقة للمالك (`phases/phase-05/02-decisions-p05.md`)؛ تحديث `Decision 49` في `docs/02-architecture.md` عند المزامنة؛ ربط Codex لعقود Phase 05 عبر `phases/phase-05/frontend-handoff.md`؛ وبانتظار **Independent QA** قبل `VERIFIED` وقبل أي بدء لـ Phase 06.

---

## 2026-12-19 — Phase 05 Addendum (ملحق القرارات التجارية المعتمدة `P05-DEC-01 .. P05-DEC-05` — Neon Extra)
- **الحالة:** **`FIXED`** *(بانتظار **Independent QA** قبل `VERIFIED` — عمل حصري في `src/`, `tests/`, `packages/api-client/`, `docs/backend-review/` فقط وعلى Docker PG17 معزول دون لمس `apps/web/` أو ملفات Codex أو قاعدة المتجر `5543`؛ بلا Commit/Push/Deploy؛ توقف تام قبل Phase 06)*.
- **الملفات المُنشأة والمُعدَّلة:**
  - **ترحيلات جديدة (`3` — مع `HasPendingModelChanges() == false`):** `Identity` `20261219200000_M71_ApproveBelowCostOfferPermission` (`Sales.ApproveBelowCostOffer` `OwnerOnly`), `Storefront` `20261219200001_M77_OfferBelowCostApprovals`, و`Retail` `20261219200002_M83_CouponOfferStackingAndStockItemPriceLabels` (`coupons.allow_with_offers DEFAULT FALSE` + `stock_items.price_labels`).
  - **إنتاج `src/`:** `Common.Domain/{OfferPriceFloor,PriceTierLabels}`, `Identity/PermissionCatalog`, `Auditing/SecurityAuditQueryService`, `Storefront/{Domain/StorefrontException,Offers}`, `Retail` (`AllocationMath`, `CouponRules`, `OrderRules`, `StockEntities`, `StockItemRules`, `CouponConfiguration`, `StockItemConfiguration`, `RetailAuditRestore`, `Contracts/*`, `Features/Coupons/*`, `Features/Sales/*`, `Features/StockItems/*`), و`Host/HardwareStore.Api` (`Program`, `OfferEndpoints`, `ApiErrorMessages`, `Builder/*`, `Retail/*`).
  - **العقد والعميل (`2`):** مزامنة `packages/api-client/openapi.v1.json` وإعادة توليد `packages/api-client/src/generated/schema.d.ts` + تحديث مبكر لـ `phases/phase-05/frontend-handoff.md §5`.
  - **الاختبارات (`+2` ملفان جديدان / `+19` حالة + مواءمة `4` ملفات قديمة للقرارات):** `Phase05AddendumUnitTests.cs` (`13`), `Phase05AddendumPostgreSqlTests.cs` (`6`), وتحديث `SalesTests.cs`, `PriceOptionTests.cs`, `Phase05CouponsTests.cs`, `Phase05CartAndDec06Tests.cs`.
- **الإصلاحات والقرارات المنفّذة:** `P05-DEC-01` (عروض POS + استثناء سقف الموظف + تجميد الفاتورة + `409 PRICE_CHANGED`)، `P05-DEC-02` (تثبيت نطاق المنتجات/التجميعات الزمنية وتوثيق المؤجل)، `P05-DEC-03` (أفضل سعر + عدم رفع `InBuild`/`WithBoard` + منع التداخل افتراضيًا + حماية تكلفة كل قطعة + عروض المالك بخسارة مع `OwnerOnly` وStep-Up وتدقيق وعزل صارم + إخفاء التكلفة)، `P05-DEC-04` (الضيف ببريد اختياري + توحيد الهاتف المصري + `OncePerCustomer` بالهاتف والحساب أونلاين وعزل الكاشير + إبطال معاينة الكوبون عند تغيّر الهاتف)، `P05-DEC-05` (`WithBoard` 1:1 + تسميات التسعير الهرمية وفصل خيارات المنتج عن القسم)، بالإضافة لإصلاح العيوب **`P05-ADD-BUG-01`** (`AllocateEqual`), **`P05-ADD-BUG-02`** (تسريب التكلفة في `PosPreview`/`PosSell`), و**`P05-ADD-BUG-03`** (تخطي العرض بخسارة عند نفاد الوحدات المعتمدة بدل قصّه لـ `minCost`).
- **دليل الاختبار المعزول (بعد آخر تعديل — جولات محددة النطاق وليست تشغيلًا كاملًا لـ `1,540` حالة):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `43.88s`)**.
  - **Batch A (`18` فئة وحدة/عقد/أخطاء/صلاحيات بدون `UPDATE_API_CONTRACT`):** **`344 / 344 PASSED`** (`ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`).
  - **Batch B (`5` فئات Phase 05 Base + Addendum PG17):** **`22 / 22 PASSED`**.
  - **Batch C (`8` فئات Retail/Storefront/Builder PG17):** **`100 / 100 PASSED`**.
  - **Batch D (`9` فئات Auth/StepUp/Audit/Dashboard/Partners/Commissions/Phase04 PG17):** **`58 / 58 PASSED`**.
  - **إجمالي الجولات بعد آخر تعديل:** **`524 / 524 PASSED`** (`40` فئة) + `@mas/api-client` (`typecheck PASS` + `5/5 PASS`) + `git diff --check` (`0`) + إزالة `%TEMP%\mas-p05-xunit-runner` (`Test-Path == False`).
- **السياسات المرفوعة للمالك والتنسيق:** `P05-FIN-01..03` (خسارة عرض المالك على وحدة شريك، المرتجع الجزئي وتأثير شروط الكوبون/الباقة، وعمولة `SaleFixedAmount` على بيعة بخسارة) + `P05-COORD-01` (تكرار `StockItem` عبر فواتير شراء منفصلة خارج Phase 05). بانتظار **Independent QA** قبل `VERIFIED` وقبل Phase 06.

---

## 2026-12-19 — Phase 05 Independent QA (التحقق المستقل لـ Phase 05 الأساسية وملحق `P05-DEC-01..05` — Neon Extra)
- **الحالة:** **`FIXED` (`NOT VERIFIED` — محجوزة بسبب مانعَين جوهريين `P05-QA-01` و`P05-QA-02` + عيبين آخرين `P05-QA-03` و`P05-QA-04`؛ `NO-GO` لـ Phase 06 حاليًا)** *(`0` تعديلات في `src/` أو `apps/web/` أو `packages/` أو ملفات Codex أو الاختبارات القديمة أو قاعدة المتجر `5543`؛ `0` Commit/Push/Deploy؛ توقف تام قبل Phase 06)*.
- **الملفات المُنشأة والمُحدَّثة (ضمن الحدود المسموحة فقط):**
  - **اختبارات مستقلة جديدة (`+2` ملفان / `+12` حالة تكامل PG17+HTTP → اكتشاف `1,552` حالة عبر `156` فئة):** `tests/HardwareStore.Api.Tests/Phase05IndependentCoreQaTests.cs` (`7`), `tests/HardwareStore.Api.Tests/Phase05IndependentFlowAndDownstreamQaTests.cs` (`5`).
  - **توثيق المراجعة (`docs/backend-review/`):** إنشاء `phases/phase-05/independent-qa.md` وتحديث `05-review-progress.md`, `07-test-coverage.md`, `08-change-log.md`, `09-resume-point.md`, `10-pre-delivery-followup.md`.
- **العيوب المكتشفة والمُثبتة بالتنفيذ الفعلي على PG17 معزول:**
  - **`P05-QA-01` [`HIGH / BLOCKER` — `Offers.cs:666-670, 814-847, 893-906`]:** `ComputeDefinitionScopeHash` لا تشمل تكلفة الوحدات أو المخزون أو تمويل الشريك وتتخطى الفحص عند إغفال `scopeHash` (`200` بدل `409` بعد Restock 3 وحدات شريك وارتفاع التعرض `100→1900`)، و`POST /publish` يسمح بالنشر بعد ارتفاع تكلفة وحدة معتمدة (`1000→1400` → `200`).
  - **`P05-QA-02` [`HIGH / BLOCKER` — `OrderStatusService.cs:33-40`]:** تأكيد الطلب الأونلاين (`New → Confirmed`) يسحب أقدم وحدة `Available` بلا فحص لـ `approved_unit_ids` أو حد تكلفة الوحدة، فطلب أونلاين ثانٍ يسحب وحدة Restock غير معتمدة بخسارة `-200` (`200` بدل `409`).
  - **`P05-QA-03` [`MEDIUM` — `BuilderService.cs:147-155`]:** `/builder/check` يفحص `MinCost` فقط فيعرض `1800` لـ `qty=2` بتكاليف `[800, 950]` بينما يعرض `/builder/quote` و`/store/cart/evaluate` `2400`.
  - **`P05-QA-04` [`LOW-MEDIUM` — `CartEvaluationService.cs:354-386`]:** فقدان `QuantityReduced` ومجموع `RequestedQuantity` الأصلي عند اجتماع قص المخزون مع انقسام جزئي لـ `WithBoard`.
  - **ملاحظات غير حاجزة:** `P05-QA-OBS-01..05` (منها تأكيد تحديث `Decision 49` في `docs/02-architecture.md:163` لدى Codex وسد فجوة اختبار `audit_entries`).
- **دليل الاختبار المستقل (معزول تمامًا — `PORT_5432_OPEN=False`، `TempRunnerExists=False`، `0` حاويات متبقية):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0/0`, `39.08s`)**؛ وإعادة البناء بعد الاختبارات الجديدة: **PASS (`0/0`, `15.44s`)**.
  - إعادة تشغيل خط الأساس الموثق (`41` فئة): **`558 / 558 UNIQUE PASSED`** (`Batch A 344/344`, `Batch B 22/22`, `Batch C 134/134` شاملة `BuilderTests 34/34`, `Batch D 58/58`).
  - الاختبارات المستقلة الجديدة (`2` فئتان / `12` PG17): **`7 PASS`** + **`5 FAIL`** (إعادة إنتاج `P05-QA-01`, `P05-QA-01b`, `P05-QA-02`, `P05-QA-03`, `P05-QA-04`).
  - `@mas/api-client`: `ApiContractTests 4/4` + `SHA-256 100%` (نسخة مؤقتة) + `tsc --noEmit 0` + `5/5 PASS`.
- **القرارات المفتوحة وفصل الحدود:** `P05-FIN-01..03` وقرارات Phase 03 الفرعية بقيت معلّقة للمالك بلا اختراع؛ `P05-COORD-01` منفصل خارج 05؛ ولا يُنتقل إلى Phase 06 قبل إصلاح `P05-QA-01..02` (و`03..04` الموصى بها) وإعادة التحقق المستقل.

---

## 2026-12-19 — Phase 05 Repair (`repair-01` — إغلاق `P05-QA-01..04` + `OBS-02` وتنفيذ `P05-FIN-01..03` — Neon Extra)
- **الحالة:** **`FIXED`** *(بانتظار **إعادة التحقق المستقل** قبل أي `VERIFIED` وقبل بدء Phase 06؛ عمل حصري داخل `src/`, `tests/`, `packages/api-client/`, `docs/backend-review/` فقط وعلى حاويات PostgreSQL 17 مؤقتة معزولة دون لمس `apps/web/` أو ملفات Codex أو `independent-qa.md` أو قاعدة المتجر `5543`؛ بلا Commit/Push/Deploy/بناء للواجهة/اختبار حمل؛ توقف تام قبل Phase 06)*.
- **الملفات المُعدَّلة والمُنشأة:**
  - **إنتاج `src/` (`17` ملفًا — بلا ترحيلات جديدة):**
    - `Modules/Storefront/Offers.cs`
    - `Modules/Retail/Contracts/{SalesContracts,CartContracts,StockItemContracts}.cs`
    - `Modules/Retail/Domain/PartnerRules.cs`
    - `Modules/Retail/Features/Sales/{OrderStatusService,OrderDrafting,CartEvaluationService,PosService,ReturnService}.cs`
    - `Modules/Retail/Features/StockItems/BuilderItemService.cs`
    - `Modules/Retail/Features/Partners/PartnerEarningsPosting.cs`
    - `Modules/Retail/Features/Commissions/CommissionService.cs`
    - `Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
    - `Host/HardwareStore.Api/Retail/{RetailEndpoints.Sales,RetailEndpoints.Invoicing}.cs`
    - `Host/HardwareStore.Api/Builder/BuilderService.cs`
  - **الاختبارات (`2` ملفان → اكتشاف `1,559` حالة عبر `157` فئة):** إنشاء `tests/HardwareStore.Api.Tests/Phase05RepairTests.cs` (`+7` اختبارات PG17+HTTP) + تحديث توقّع سياسة ما قبل القرار فقط في `Phase05IndependentCoreQaTests.cs` (`Independent_Pkg2`, الأسطر `723–731` لمطابقة `P05-FIN-01` مع إبقاء اختبارات العيوب الخمسة بلا أي تعديل).
  - **العقد والعميل (`2`):** مزامنة `packages/api-client/openapi.v1.json` (إلزام `"scopeHash"` في `OfferBelowCostApprovalRequest.required`) وإعادة توليد `packages/api-client/src/generated/schema.d.ts`.
  - **التوثيق (`docs/backend-review/` — `9` ملفات؛ `independent-qa.md` بلا مساس):** إنشاء `phases/phase-05/repair-01.md`، تحديث `phases/phase-05/{frontend-handoff,02-decisions-p05}.md`، وتحديث `{05-review-progress,06-decisions-required,07-test-coverage,08-change-log,09-resume-point,10-pre-delivery-followup}.md`.
- **الإصلاحات والسياسات المنفّذة:**
  - **`P05-QA-01` & `P05-QA-01b` (BLOCKER):** إلزام `scopeHash` (`400 BELOW_COST_PREVIEW_REQUIRED`)، ربط بصمة المعاينة والنطاق بالمسودة `rowVersion` + كل وحدة `(Id, AcquisitionCost, PartnerId)` + أرقام التعرض وتمويل الشركاء، تجميد لقطة كل وحدة في `OfferItem.ApprovedUnitIdsJson` بتوافق خلفي مع `Guid[]` القديم، وإعادة الفحص تحت أقفال `FOR UPDATE`/`FOR SHARE` عند الاعتماد والنشر (`409 BELOW_COST_SCOPE_CHANGED`).
  - **`P05-QA-02` (BLOCKER):** إضافة `OfferService.GetBelowCostScopesAsync` وحارس `VerifyOnlineConfirmationCostFloorAsync` داخل معاملة `New → Confirmed` بعد `OrderStockAllocator.ClaimAsync` لطلبات الأونلاين (`409 ORDER_CONFIRMATION_COST_CONFLICT` + تراجع كامل بلا رفع سعر صامت أو تسريب تكلفة أو استهلاك كوبون إضافي).
  - **`P05-QA-03` (MEDIUM):** تحميل وحدات FIFO المتاحة في `BuilderItemService.GetPricingMetaAsync` وتوحيد `BuilderService.WithActiveOffer` لفحص أول `Quantity` وحدة FIFO ضد `OfferPrice` و`ApprovedUnitIds`/`ApprovedUnitMaxCosts` (تطابق تام مع `/builder/quote` والسلة: `[800, 950]` → `2400` و`[700, 850]` → `1800`).
  - **`P05-QA-04` (LOW-MEDIUM) + `OBS-02`:** حفظ `CartChangeReason.QuantityReduced` ومجموع `RequestedQuantity` الأصلي عند اجتماع قص المخزون مع انقسام جزئي لـ `WithBoard` بلا مضاعفة للكمية أو الخصم؛ ومنع ضبط `withBoardConditionLost = true` عند حذف `RemovedBundleOnly` لفقد `InBuild` وحده (وإبقاء `OBS-01` للتنسيق).
  - **`P05-FIN-01..03` (السياسات المالية المعتمدة):** `P05-FIN-01` (`PartnerRules.ShareForSale` + `PartnerEarningsPosting` + `PosService`: المتجر يتحمّل 100% من الخسارة الترويجية على وحدة الشريك مع بقاء الخسارة العادية وفق `LossSharingEnabled`؛ ورفع تنبيه صريح للمالك بغياب نموذج تمثيل للاتفاق الصريح دون اختراع)؛ `P05-FIN-02` (إثبات تطابق `ReturnService` 100% للشروط الثلاثة `MinOrderTotal`/`WithBoard`/`InBuild` بلا إعادة تسعير أو استرداد عكسي أو ازدواج)؛ `P05-FIN-03` (استحقاق `SaleFixedAmount` عند `Completed + Paid` معًا حتى على عرض بخسارة وعكسه في `InspectReturnAsync` قبل/بعد الصرف بلا ترحيل جديد ودون المساس بباقي أسس العمولات).
- **دليل الاختبار المعزول بعد آخر تعديل (`phases/phase-05/repair-01.md` — جولات محددة النطاق وليست تشغيلًا كاملًا لـ `1,559` حالة):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore`: **PASS (`0 Warning(s), 0 Error(s)`, `38.20s`)**.
  - خط الأساس (`41` فئة): **`558 / 558 UNIQUE PASS`** (`Batch A 344/344`, `Batch B 22/22`, `Batch C 134/134`, `Batch D 58/58`).
  - التحقق المستقل (`2` فئتان): **`12 / 12 UNIQUE PASS`** (`79.62s` — مقابل `7 PASS, 5 FAIL` قبل الإصلاح).
  - اختبارات الإصلاح (`1` فئة): **`7 / 7 UNIQUE PASS`** (`51.46s`).
  - الإجمالي المنفّذ (`44` فئة): **`577 / 577 UNIQUE PASS`** (`0 Failed, 0 Skipped, 0 Errors`) + `ApiContractTests 4/4` (بلا `UPDATE_API_CONTRACT`) + `@mas/api-client` (`generate` + `tsc 0` + `5/5 PASS`) + `git diff --check` (`0`) + `TempRunnerExists=False`.
- **الخطوة التالية:** إعادة التحقق المستقل (`Independent Re-Verification`) في محادثة منفصلة قبل منح `VERIFIED` وقبل أي بدء لـ **Phase 06**؛ واستكمال ربط Codex لتحديثات `frontend-handoff.md §6`.

---

## 2026-12-19 — Phase 05 Independent Re-Verification (إعادة التحقق المستقل بعد `repair-01` — Neon High)
- **الحالة:** **`FIXED` (`NOT VERIFIED` — إيقاف الاعتماد وتسليم دليل خللَين ماليَّين مُثبَتَين في `P05-FIN-03` إلى Neon Extra في جلسة إصلاح منفصلة `repair-02`؛ `NO-GO` لـ Phase 06؛ لا اعتماد للواجهة أو جاهزية النشر)** *(`0` تعديلات في `src/`, `tests/`, `packages/`, `apps/web/`, خطط Codex، `independent-qa.md`, `repair-01.md`، أو قاعدة المتجر `5543`؛ `0` Commit/Push/Deploy؛ توقف تام قبل Phase 06)*.
- **الملفات المُنشأة والمُحدَّثة (توثيق إعادة التحقق وسجلات الخلفية فقط تحت `docs/backend-review/`):**
  - إنشاء `docs/backend-review/phases/phase-05/independent-reverification.md`.
  - تحديث `docs/backend-review/{05-review-progress,07-test-coverage,08-change-log,09-resume-point,10-pre-delivery-followup}.md`.
- **ما أُثبت إغلاقه مستقلًا:** `P05-QA-01`/`01b` (بما فيها البيانات القديمة `Guid[]`/v1 hash والأدوار المخصصة)، `P05-QA-02` (لنطاق الطلبات الأونلاين مع ملاحظة غير حاجزة `P05-REV-OBS-01` لـ POS `confirm: false` في Phase 07)، `P05-QA-03`، `P05-QA-04` + `OBS-02`، `P05-FIN-01` (مع مثال الخسارة المختلطة المستقل وتسجيل قيد غياب حقل الاتفاق الصريح)، و`P05-FIN-02` (مع مثال المرتجع الجزئي المتكرر غير القابل للقسمة الصحيحة `[966.67, 966.67, 966.66]`). وتأكيد سلامة تعديل توقّع `Independent_Pkg2:723-731` وبقاء اختبارات العيوب الخمسة بلا تخفيف.
- **الخللان الماليان المكتشفان والمُثبَتان في `P05-FIN-03` (سبب إيقاف الاعتماد):**
  1. **`P05-REVERIFY-01` [`HIGH / FINANCIAL BLOCKER` — `CommissionService.cs:737-818`]:** مرتجع جزئي مفحوص (`Inspected`) لوحدة على طلب مدفوع بحالة `Delivered` قبل `CompleteOrderAsync` يؤدي إلى استحقاق `SaleFixedAmount` دائم غير معكوس للوحدة المرتجَعة (`Expected: 50`, `Actual: 100.00`).
  2. **`P05-REVERIFY-02` [`HIGH / FINANCIAL BLOCKER` — `CommissionService.cs:758-788`]:** إعادة بيع وحدة مرتجَعة في طلب جديد (`Completed + Paid`) يُجدّد تلقائيًا نفس اتفاق `SaleFixedAmount` ويستحق `50.00` ثانية (`Expected: 0`, `Actual: 50.00`) بالمخالفة لـ `docs/09-purchasing-commissions.md:63`.
- **دليل الاختبار المستقل (داخل نسخة عمل مؤقتة معزولة وPG17 معزول — `TempDirExists=False`, `PORT_5432_OPEN=False`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s), 0 Error(s)`, `31.04s`)** · الاكتشاف: `1,559` حالة (`157` فئة).
  - العقد والعميل (مفصولان، قراءة فقط داخل مجلد العمل): `ApiContractTests 4/4 PASS` · `schema.d.ts` `SHA-256 100% MATCH` · `tsc --noEmit exit 0` · `@mas/api-client 5/5 PASS`.
  - حزم المستودع (`44` فئة = `573` وظيفي + `4` عقد = `577` فريد): خط الأساس `558/558 PASS` + التحقق المستقل `12/12 PASS` + الإصلاح `7/7 PASS` *(جولات محددة النطاق وليست تشغيلًا كاملًا لـ `1,559` حالة)*.
  - حالات التحقق الإضافية المستقلة المؤقتة (`7` PG17+HTTP في النسخة المعزولة): **`5 PASS, 2 FAIL`** (`Reverify_01..05 PASS`; `Reverify_06a` و`Reverify_06b FAIL` لإثبات `P05-REVERIFY-01` و`02`).
- **الخطوة التالية:** تسليم الدليل إلى Neon Extra لإصلاح `P05-REVERIFY-01` و`P05-REVERIFY-02` في جلسة منفصلة (`repair-02`) ثم إعادة التحقق المستقل قبل أي `VERIFIED` وقبل موافقة المالك على Phase 06.

---

## 2026-12-19 — Phase 05 Repair 02 (`repair-02` — إغلاق `P05-REVERIFY-01` و`P05-REVERIFY-02` في `P05-FIN-03` — Neon Extra)
- **الحالة:** **`FIXED` (`NOT VERIFIED` — بانتظار إعادة تحقق مستقل جديدة من Neon High قبل أي `VERIFIED` وقبل موافقة المالك على Phase 06؛ `0` تعديلات في `apps/web/` أو `packages/api-client/` أو `src/Host/` أو خطط Codex أو التقارير السابقة أو قاعدة المتجر `5543`؛ `0` ترحيلات جديدة؛ `0` Commit/Push/Deploy؛ توقف تام قبل Phase 06)**.
- **الملفات المُعدَّلة والمُنشأة:**
  - **إنتاج `src/Modules/Retail/` (`3` ملفات فقط):** `Domain/CommissionRules.cs` (`IsSaleFixedAgreementEligibleForUnit`), `Features/Commissions/CommissionService.cs` (`AccrueSaleFixedForCompletedOrderInTxAsync`, `ReverseSaleFixedForCustomerReturnInTxAsync` + `CloseUnitSaleFixedAgreementsOnCustomerReturnInTxAsync`, ومنع `UnitStatus.PendingInspection` في `CreateAgreementAsync`), `Features/Sales/ReturnService.cs` (`.WithDetails()` والاستحقاق الذري في `RejectReturnAsync` عند `order.Status == OrderStatus.Completed`).
  - **اختبارات `tests/HardwareStore.Api.Tests/` (`2` ملفان — `+5` حالات دائمة → اكتشاف `1,564` عبر `157` فئة؛ `0` محذوف/مُضعَف):** `CommissionRulesTests.cs` (`+1` وحدة) و`Phase05RepairTests.cs` (`+4` PG17+HTTP).
  - **توثيق المراجعة `docs/backend-review/` (`6` ملفات — `independent-qa.md`/`repair-01.md`/`independent-reverification.md` بلا مساس):** إنشاء `phases/phase-05/repair-02.md` وتحديث `{05-review-progress,07-test-coverage,08-change-log,09-resume-point,10-pre-delivery-followup}.md`.
- **العيوب المعالَجة:**
  - **`P05-REVERIFY-01`:** استبعاد أي وحدة لها مرتجع غير مرفوض (`Inspected` أو `PendingInspection`) على نفس الطلب داخل `AccrueSaleFixedForCompletedOrderInTxAsync`، وحفظ أهلية المرتجع المرفوض (`Rejected`) قبل الإكمال وبعده (عبر الاستحقاق الذري في `RejectReturnAsync`)، دون إنشاء عكس لعمولة لم تنشأ.
  - **`P05-REVERIFY-02`:** منع التجديد التلقائي لنفس اتفاق `SaleFixedAmount` عند إعادة بيع وحدة مرتجَعة عبر فحص استحقاقات `OrderCompleted` عبر جميع الطلبات + إغلاق اتفاقات `SaleFixedAmount` الخاصة بالوحدة (`UnitId != null`) ذريًا عند فحص المرتجع (حتى لو حدث قبل الإكمال بلا قيود سابقة أو بنفس الطابع الزمني) + فحص أحدث مرتجع مفحوص سابق لمنع إعادة تطبيق اتفاقات سطر الشراء (`UnitId == null`) أو الاتفاقات التاريخية السابقة للمرتجع، مع الإبقاء التام على أهلية الاتفاقات الجديدة الصريحة المستقلة والوحدات الأخرى على نفس سطر الشراء والطلبات الملغاة، ورفض ربط اتفاق بوحدة `PendingInspection` (`409`).
- **دليل الاختبار المعزول (في نسخة عمل مؤقتة معزولة متطابقة بـ `SHA-256` وPG17 معزول — `TempDirExists=False`):**
  - **قبل الإصلاح:** `0 / 4 PASS` (`4 FAIL` في `35.52s` — إثبات عملي لـ `P05-REVERIFY-01` [`50` vs `100.00`]، `P05-REVERIFY-02` [`0` vs `50.00`]، سطر الشراء [`50` vs `100.00`]، و`PendingInspection` [`409` vs `201`]).
  - **بعد آخر تعديل (نطاق محدد `44` فئة، وليس تشغيلًا كاملًا لـ `1,564` حالة):** `dotnet build --no-incremental --no-restore` (`0 Warning(s), 0 Error(s)`, `35.14s`) · اكتشاف `1,564` حالة (`157` فئة) · **`582 / 582 UNIQUE PASS`** (**`577` سابقة** [`ApiContractTests 4/4`, `Batch A 340`, `Batch B 22`, `Batch C 134`, `Batch D 58`, `Independent QA 12`, `repair-01 7`] + **`5` جديدة `repair-02`** [`1` وحدة `CommissionRulesTests` + `4` PG17+HTTP `Phase05RepairTests`]؛ مفصولة صراحةً عن حالات High المؤقتة الـ `7`) · `@mas/api-client` (`SHA-256 100% MATCH`, `tsc 0`, `5 / 5 PASS`) · `git diff --check`: `exit 0`.
- **أثر البيانات السابقة والواجهة:** لا تغيير عقدي للواجهة؛ لا تصحيح رجعي للقيود التاريخية مع توثيق مقترح مراجعة قراءة-فقط للمالك لأي بيانات سابقة لـ `repair-02` في `phases/phase-05/repair-02.md §3`.
- **الخطوة التالية:** إعادة تحقق مستقل جديدة من **Neon High** ثم موافقة المالك قبل Phase 06.

---

## 2026-12-19 — Phase 05 Independent Re-Verification 02 (إعادة التحقق المستقل الثانية بعد `repair-02` — Neon High)
- **الحالة:** **`FIXED` (`NOT VERIFIED` — تأكيد الإغلاق المستقل لـ `P05-REVERIFY-01` و`P05-REVERIFY-02`، وإيقاف `VERIFIED` لوجود مانع تزامن مالي واحد مُثبَت `P05-REVERIFY-03` [`40P01: deadlock detected → HTTP 500`] يُسلَّم إلى Neon Extra لدفعة `repair-03` قصيرة؛ `NO-GO` لـ Phase 06؛ `0` تعديلات في `src/`, `tests/`, `packages/`, `apps/web/`, خطط Codex، التقارير السابقة، أو قاعدة المتجر `5543`؛ `0` Commit/Push/Deploy)**.
- **الملفات المُنشأة والمُحدَّثة (توثيق إعادة التحقق وسجلات الخلفية فقط تحت `docs/backend-review/`):**
  - إنشاء `docs/backend-review/phases/phase-05/independent-reverification-02.md`.
  - تحديث `docs/backend-review/{05-review-progress,07-test-coverage,08-change-log,09-resume-point,10-pre-delivery-followup}.md`.
- **نتائج التحقق المستقل:**
  - **`P05-REVERIFY-01` (`VERIFIED`)** و**`P05-REVERIFY-02` (`VERIFIED`)**: أُثبت إغلاقهما مستقلًا عبر المحاور 1–7 و9–10 (`IndepRV02_01..05 PASS`).
  - **`P05-REVERIFY-03` [`OPEN / HIGH FINANCIAL CONCURRENCY BLOCKER`]:** دورة أقفال AB / BA متعاكسة بين `ReturnService.InspectReturnAsync` (`money_accounts` سطر `271` ثم `commission_beneficiaries` سطر `275`) و`CommissionService.PayoutBeneficiaryAsync` (`commission_beneficiaries` سطر `1014` ثم `money_accounts` سطر `1058`) تسبّب **`40P01: deadlock detected`** و**`HTTP 500 InternalServerError`** في `4/4` جولات (`IndepRV02_06`).
- **دليل الاختبار المستقل المعزول (`TempDirExists=False`, `GIT_DIFF_CHECK_EXIT=0`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s), 0 Error(s)`, `44.19s`)** · الاكتشاف: `1,564` (`157` فئة).
  - العقد والعميل: `ApiContractTests 4/4 PASS` · `schema.d.ts` `SHA-256 100% MATCH` · `tsc --noEmit exit 0` · `@mas/api-client 5/5 PASS`.
  - حزم المستودع المُعاد تشغيلها (`27` فئة): **`443 / 443 UNIQUE PASS`** (`ApiContractTests 4/4` + `Batch A 341/341` + `Phase05Repair + SupplierCredit 15/15` + `Independent QA 12/12` + `Sales/Partner/BusinessReconciliation/RetailAuthMatrix/Phase05Addendum 71/71`).
  - حالات التحقق المستقل المؤقتة (`Phase05IndependentReverification02Tests`): **`5 PASS, 1 FAIL`** (`IndepRV02_01..05 PASS`; `IndepRV02_06 FAIL` لإثبات `P05-REVERIFY-03`).
- **الخطوة التالية:** دفعة إصلاح قصيرة جدًا (`repair-03`) من **Neon Extra** لنقل `MoneyLedger.PostOutAsync` داخل `ReturnService.InspectReturnAsync` إلى ما بعد `PartnerEarningsPosting.ReverseForReturnAsync` و`CommissionService.ReverseSaleFixedForCustomerReturnInTxAsync` + اختبار تزامن PG17 متكرر في `Phase05RepairTests.cs`، يليها تحقق مستقل سريع لإصدار `VERIFIED` ثم انتظار موافقة المالك قبل Phase 06.

---

## 2026-12-19 — Phase 05 Independent Re-Verification 03 (إعادة التحقق المستقل الثالثة بعد `repair-03` — Neon High)
- **الحالة:** **`VERIFIED` لنطاق الباك إند وعقد API و`@mas/api-client` في Phase 05** *(إغلاق **`P05-REVERIFY-03`** بالكامل دون أي مانع متبقٍ؛ توقف تام قبل Phase 06 بانتظار إذن المالك؛ `0` تعديلات في `src/`, `tests/`, `packages/`, `apps/web/`, `docs/delivery-checkpoint.md`, التقارير السابقة، أو قاعدة المتجر `5543`؛ `0` Commit/Push/Deploy)*.
- **الملفات المُنشأة والمُحدَّثة (توثيق المراجعة فقط تحت `docs/backend-review/`):**
  - إنشاء `docs/backend-review/phases/phase-05/independent-reverification-03.md`.
  - تحديث `docs/backend-review/{05-review-progress,07-test-coverage,08-change-log,09-resume-point,10-pre-delivery-followup}.md`.
- **نتائج التحقق المستقل:**
  - تأكيد اتساق ترتيب الأقفال العالمي (`order_returns` → `store_orders` → `warranties` → `partners` → `commission_beneficiaries` → `item_commission_agreements` → `money_accounts`) داخل `ReturnService.InspectReturnAsync` ومطابقته مع `CommissionService.PayoutBeneficiaryAsync` و`PartnerLedgerService.PayoutAsync`، وتأكيد ذرية التراجع عند عدم كفاية الرصيد بما يشمل `PartnerAdjustment` المفرَّغ داخل المعاملة.
  - **`P05-REVERIFY-03` (`VERIFIED`):** نجاح `6/6` حالات تحقق مستقل مؤقتة (`Phase05IndependentReverification03Tests` في `50.10s`, `0` `40P01`, `0` `500`: `8/8` تداخل غير مقيّد لـ `IndepRV02_06`, السبق في الاتجاهين مع `pg_locks`, العجز والتراجع الكامل وإعادة المحاولة مع ضمان+شريك+`PartnerAdjustment`+مخزون+عمولة, `refund=0` منفردًا برصيد `0` ومتزامنًا ×5, وتزامن صرف الشريك ×4).
- **دليل الاختبار المستقل المعزول (`TempDirExists=False`):**
  - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s), 0 Error(s)`, `13.77s`)** · الاكتشاف: **`1,567`** (`+3` من `repair-03`، `0` محذوف).
  - العقد والعميل: `ApiContractTests 4/4 PASS` (`7.51s`) · `schema.d.ts` `SHA-256 100% MATCH` · `tsc --noEmit exit 0` · `@mas/api-client 5/5 PASS` (`166.62ms`).
  - اختبار Codex `Phase05RepairTests.P05_REVERIFY_03`: **`3 / 3 PASS`** (`30.05s`).
  - حزم المستودع المُعاد تشغيلها (`18` فئة): **`295 / 295 UNIQUE PASS`** (`Batch 1: 182/182` + `Batch 2: 36/36` + `Batch 3: 77/77`) + `WarrantyPostgreSqlTests 18/19` (الفشل الوحيد هو البند القديم الموثّق `P08-TEST-01` في `WarrantyTests.cs:173`).
- **الخطوة التالية:** التوقف الكامل عند اعتماد Phase 05 (`VERIFIED`) وانتظار إذن المالك الصريح قبل بدء Phase 06.

---

### قالب التسجيل للمراحل القادمة (Phase 01+)
```markdown
## YYYY-MM-DD — Phase XX (<العنوان>)
- **الحالة:** REVIEWED | FIXED | VERIFIED | NEEDS DECISION | BLOCKED
- **الملفات المراجعة / المعدلة:** ...
- **العيوب المكتشفة والمعالجة:** ...
- **دليل الاختبار (مفصول عن المراجعة الساكنة):** ...
- **المخاطر الباقية / القرارات المفتوحة:** ...
```
