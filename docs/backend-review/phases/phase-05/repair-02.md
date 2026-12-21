# سجل دفعة الإصلاح الثانية للمرحلة 05 (`repair-02`) — إغلاق `P05-REVERIFY-01` و`P05-REVERIFY-02` في `P05-FIN-03`

- **التاريخ:** 2026-12-19
- **الفرع و`HEAD`:** `codex/fix-store-delivery` · `HEAD = a0b2fe16adf78f002da0e19d2c29625e2c1a56cd`
- **المنفّذ:** Neon Extra *(بناءً على تكليف `docs/neon-phase05-repair-02.md` وتقرير إعادة التحقق المستقل `docs/backend-review/phases/phase-05/independent-reverification.md`)*
- **الحالة الحالية لـ Phase 05:** **`FIXED` (`NOT VERIFIED`)** — **لا يُمنَح `VERIFIED` ذاتيًا**؛ بانتظار **إعادة تحقق مستقل جديدة من Neon High** ثم موافقة المالك قبل أي بدء لـ **Phase 06** *(توقف تام قبل Phase 06؛ لا اعتماد للواجهة أو جاهزية النشر)*.
- **الالتزام بالعزل والقيود:**
  - نُفِّذ التطوير وإعادة إنتاج الفشل والبناء النظيف وكامل اختبارات التحقق داخل نسخة عمل مؤقتة معزولة (`%TEMP%\neon-p05-repair02\work`) مع مشغّل xUnit v2 داخل العملية (`%TEMP%\neon-p05-repair02\runner` / `.runner-bin`، تسلسلي `MaxParallelThreads=1`, `DisableParallelization=true`) وحاويات Testcontainers `postgres:17-alpine` جديدة معزولة لكل تشغيل عبر HTTP.
  - نُقلت إلى المستودع فقط الملفات المقصودة (`3` ملفات إنتاج داخل `src/Modules/Retail/` + `2` ملفان اختباريان داخل `tests/HardwareStore.Api.Tests/` + توثيق `docs/backend-review/` فقط).
  - **`0` تعديلات** في `apps/web/`, `packages/api-client/` (`openapi.v1.json`, `schema.d.ts`), `src/Host/`, خطط Codex, تقارير التحقق السابقة (`independent-qa.md`, `repair-01.md`, `independent-reverification.md`), أو `frontend-handoff.md`.
  - **`0` ترحيلات قاعدة بيانات جديدة**، **`0` لمس لقاعدة المتجر `mohamedalistore-postgres-1` (`127.0.0.1:5543`)**، **`0` Commit / Push / Deploy**.

---

## 1. إثبات الفشل قبل أي تعديل إنتاجي (Pre-Fix Reproduction Evidence)

قبل تعديل أي سطر في `src/`، أُضيفت `4` اختبارات تكامل PG17+HTTP دائمة إلى `tests/HardwareStore.Api.Tests/Phase05RepairTests.cs` داخل النسخة المؤقتة وشُغِّلت على PostgreSQL 17 معزول (`SELECTED=4 PASSED=0 FAILED=4 SKIPPED=0 ERRORS=0`, `35.52s`):

| الاختبار الدائم المضاف | الحالة قبل الإصلاح | المتوقع (الأرصدة وعدد القيود) | الفعلي قبل الإصلاح | ما أُثبت |
|---|---|---|---|---|
| `P05_REVERIFY_01_return_inspected_before_order_completion_accrues_only_unreturned_units_and_preserves_rejected_returns` | **`FAIL`** | `(Accrued=50, Outstanding=50, Payable=50, Reversed=0, Entries=1)` | `(100.00, 100.00, 100.00, 0, 2)` | استحقاق دائم غير معكوس (`+50.00`) لوحدة أُرجعت وفُحصت (`Inspected`) قبل `CompleteOrderAsync` (`P05-REVERIFY-01`). |
| `P05_REVERIFY_02_resold_returned_unit_never_renews_prior_agreement_across_pre_payout_post_payout_and_pre_completion_returns_while_allowing_new_explicit_agreement` | **`FAIL`** | `(Accrued=50, Reversed=50, Outstanding=0, Payable=0, Review=0, Entries=2)` | `(100.00, 50.00, 50.00, 50.00, 0, 3)` | تجديد تلقائي لنفس اتفاق `SaleFixedAmount` عند إعادة بيع الوحدة المرتجَعة وإنشاء قيد استحقاق ثالث (`+50.00`) (`P05-REVERIFY-02`). |
| `P05_REVERIFY_01_and_02_purchase_line_multi_unit_agreement_isolates_returned_unit_preserves_other_units_and_keeps_other_bases_untouched` | **`FAIL`** | `(Accrued=50, Outstanding=50, Reversed=0, Entries=1)` | `(100.00, 100.00, 0, 2)` | استحقاق اتفاق سطر الشراء (`PurchaseLineId`) للوحدة المرتجَعة قبل الإكمال بجانب الوحدة الباقية. |
| `P05_REVERIFY_interleaving_completion_inspection_rejection_collection_retries_and_atomicity` | **`FAIL`** | `HttpStatusCode.Conflict (409)` عند ربط اتفاق بوحدة حالتها `PendingInspection` | `HttpStatusCode.Created (201)` | ثغرة السماح بربط اتفاق بيع جديد بوحدة لم يُفحص مرتجعها بعد (`UnitStatus.PendingInspection`). |

---

## 2. السبب الجذري والإصلاح المنفَّذ

### 2.1 `P05-REVERIFY-01` — المرتجع المفحوص أو قيد الفحص قبل إتمام الطلب وحفظ أهلية المرتجع المرفوض (`Rejected`)

- **السبب الجذري:**
  - كانت `CommissionService.AccrueSaleFixedForCompletedOrderInTxAsync` (`src/Modules/Retail/Features/Commissions/CommissionService.cs`) تستحق عمولة `SaleFixedAmount` لكل `OrderItemComponent` في الطلب دون فحص جدول `order_returns` لنفس `order.Id`. وعندما يُفتح ويُفحص مرتجع جزئي (`ReturnStatus.Inspected`) على طلب `Delivered + Paid` قبل `CompleteOrderAsync`، لم يكن هناك قيد لعكسه وقت الفحص (`0` صفوف)، ثم عند استدعاء `CompleteOrderAsync` لاحقًا كانت الوحدة المرتجَعة تستحق `50.00` دائمةً وقابلةً للصرف بلا عكس أبدًا.
  - وبالمثل، إذا أُكمل الطلب بينما مرتجع إحدى الوحدات ما زال بحالة `PendingInspection`، كان استحقاقها الفوري يعرّض المتجر لصرف عمولة لوحدة متنازَع عليها في صندوق الفحص، أو إنشاء قيدَي استحقاق وعكس زائدين عند قبول المرتجع.

- **الإصلاح المنفَّذ:**
  1. **قاعدة المجال الموحّدة (`src/Modules/Retail/Domain/CommissionRules.cs`):** إضافة الدالة النقية `CommissionRules.IsSaleFixedAgreementEligibleForUnit(...)` لتجميع كامل شروط أهلية `(Agreement, Unit)` في مكان واحد داخل Domain.
  2. **استبعاد وحدات المرتجع غير المرفوض على الطلب الحالي (`src/Modules/Retail/Features/Commissions/CommissionService.cs`):** داخل `AccrueSaleFixedForCompletedOrderInTxAsync`، فحص `db.OrderReturns` لنفس `order.Id` واستبعاد أي `UnitId` لديه مرتجع حالته `Status != ReturnStatus.Rejected` (أي `Inspected` أو `PendingInspection`) مع دعم معامل اختياري `Guid? ignoredReturnId = null`.
     - **المرتجع المفحوص (`Inspected`):** يُستبعَد نهائيًا؛ لا ينشأ له استحقاق ولا ينشأ له عكس لعمولة لم تنشأ.
     - **المرتجع المرفوض (`Rejected`) قبل الإكمال:** لا يظهر في الاستبعاد فتبقى الوحدة مؤهلة بالكامل وتستحق عمولتها عند `CompleteOrderAsync`.
     - **المرتجع قيد الفحص (`PendingInspection`) وقت الإكمال:** تُؤجَّل الوحدة بأمان فلا يُستحق لها رصيد قابل للصرف أثناء وجودها في الفحص؛ فإذا فُحصت (`Inspected`) يبقى سجلها نظيفًا (`0` استحقاق و`0` عكس)، وإذا رُفض مرتجعها (`Rejected`) بعد الإكمال تتولى `ReturnService.RejectReturnAsync` استحقاقها ذريًا.
  3. **الاستحقاق الذري عند رفض مرتجع على طلب مكتمل (`src/Modules/Retail/Features/Sales/ReturnService.cs`):** في `RejectReturnAsync` تحميل الطلب عبر `.WithDetails()` تحت نفس قفل `LockOrderAsync` ومعاملة الرفض، وإذا كان `order.Status == OrderStatus.Completed` استدعاء `CommissionService.AccrueSaleFixedForCompletedOrderInTxAsync(db, order, actorId, now, cancellationToken, ignoredReturnId: entity.Id)` قبل `SaveChangesAsync` الوحيد — فتبقى المعاملة ذرية 100% وتستعيد الوحدة التي رُفض مرتجعها أهليتها فورًا دون ازدواج.

### 2.2 `P05-REVERIFY-02` — منع التجديد التلقائي لاتفاق العمولة عند إعادة بيع وحدة مرتجَعة (شاملةً تتابع `01 + 02` بلا قيد عمولة سابق)

- **السبب الجذري:**
  1. كان فحص منع التكرار في `AccrueSaleFixedForCompletedOrderInTxAsync` مقيّدًا بـ `e.SourceEventId == order.Id` فقط؛ ففي الطلب الثاني (`order2.Id != order1.Id`) كان نفس الاتفاق `(AgreementId, UnitId)` يبدو غير مستهلَك ويستحق عمولة جديدة تلقائيًا سواء عُكست العمولة قبل الصرف (`Reversed`) أو دخلت مراجعة بعده (`ReversedAfterPayoutReview`).
  2. في الحالة المركَّبة (`01 + 02`) حيث يقع المرتجع الأول قبل إتمام الطلب الأول فلا ينشأ قيد عمولة سابق في `commission_ledger_entries` أصلًا، لم يكن فحص قيود الدفتر وحده كافيًا؛ بل كان الاتفاق السابق (سواء على الوحدة أو على سطر الشراء `PurchaseLineId`) يُعاد استخدامه تلقائيًا عند إعادة بيع الوحدة في الطلب الثاني.
  3. لم تكن `CreateAgreementAsync` ترفض ربط اتفاق جديد بوحدة حالتها `UnitStatus.PendingInspection`.

- **الإصلاح المنفَّذ:**
  1. **فحص الاستحقاقات السابقة عبر جميع الطلبات (`CommissionService.AccrueSaleFixedForCompletedOrderInTxAsync`):** إزالة التقييد بـ `e.SourceEventId == order.Id` وفحص وجود أي قيد `EntryType == Accrual && SourceEventType == OrderCompleted` سابق لنفس `(AgreementId, UnitId)` على أي طلب.
  2. **إغلاق اتفاقات `SaleFixedAmount` الخاصة بالوحدة ذريًا عند فحص المرتجع (`CommissionService.ReverseSaleFixedForCustomerReturnInTxAsync` + `CloseUnitSaleFixedAgreementsOnCustomerReturnInTxAsync`):**
     - يُنفَّذ الإغلاق دائمًا داخل معاملة `ReturnService.InspectReturnAsync` **سواء وُجدت قيود استحقاق سابقة لعكسها أم لا** (فيغطي المرتجع بعد الإكمال والمرتجع قبل الإكمال على حد سواء، وبحتمية كاملة حتى لو تساوت الطوابع الزمنية في الساعة).
     - يقتصر الإغلاق حصريًا على الاتفاقات النشطة المربوطة مباشرةً بهذه الوحدة فقط وبأساس `SaleFixedAmount` (`a.UnitId == unitId && a.Basis == CommissionBasis.SaleFixedAmount && a.Status == CommissionAgreementStatus.Active`) مع قفل الصفوف `ORDER BY id FOR UPDATE` وحفظ سجلها التاريخي بحالة `Cancelled` وملاحظة توضيحية.
     - **لا يُغلق أبدًا** أي اتفاق على مستوى سطر الشراء (`a.UnitId == null`) كي تبقى الوحدات الأخرى على نفس سطر الشراء مؤهلة، **ولا يمس** أي أساس عمولة آخر (`PurchaseNetPercent`, `SaleNetPercent`, `PurchaseProfitPercent`).
  3. **فحص المرتجعات المفحوصة السابقة للوحدة على طلبات أخرى (`latestPriorReturnByUnit` + `CommissionRules.IsSaleFixedAgreementEligibleForUnit`):**
     - تحميل أحدث `OrderReturn` بحالة `ReturnStatus.Inspected` لنفس `UnitId` على أي طلب مختلف (`r.OrderId == null || r.OrderId != order.Id`).
     - إذا سبق إرجاع الوحدة من عميل وفحصها:
       - أي اتفاق على مستوى سطر الشراء (`agreement.UnitId == null`) **لا يُطبَّق تلقائيًا** على هذه الوحدة المرتجَعة عند إعادة بيعها، بينما يبقى فعّالًا بالكامل للوحدات الأخرى غير المرتجَعة على نفس السطر.
       - أي اتفاق على مستوى الوحدة أُنشئ قبل المرتجع (`agreement.CreatedAtUtc < latestPriorReturnAtUtc` — يغطي أيضًا البيانات التاريخية السابقة لـ `repair-02` التي لم تُغلق تلقائيًا) **لا يتجدد تلقائيًا**.
       - أي **اتفاق جديد صريح ومستقل على مستوى الوحدة (`UnitId = unit.Id`)** يُنشأ بعد عودة الوحدة إلى `Available` يبقى مؤهلًا بالكامل ويستحق على البيع الجديد (سواء لنفس المستفيد أو لمستفيد آخر أو بعدة اتفاقات مستقلة معًا)، ولا يتجدد تلقائيًا إذا أُرجعت الوحدة مرة أخرى.
  4. **تحصين إنشاء الاتفاق (`CommissionService.CreateAgreementAsync`):** منع ربط اتفاق بوحدة حالتها `UnitStatus.PendingInspection` برد `409 Conflict` باستخدام نفس الرسالة المترجمة المعتمدة للوحدة المباعة (`"Cannot attach a sale or profit commission agreement to a unit that has already been sold."`) دون كسر `ApiErrorCatalogTests` أو تعديل `src/Host/`.

### 2.3 ذرية المعاملات، ترتيب الأقفال، وعدم المساس بالسياسات الأخرى

- **ترتيب الأقفال (`Deadlock-Free`):**
  - `OrderStatusService.CompleteOrderAsync`: `store_orders` (`LockOrderAsync`) ← `partners` ← قراءة `order_returns`/`inventory_units`/`item_commission_agreements`/`commission_ledger_entries` وإدراج الاستحقاقات.
  - `ReturnService.InspectReturnAsync`: `order_returns` (`FOR UPDATE`) ← `store_orders` (`LockOrderAsync`) ← `partners` ← `commission_beneficiaries` (`ORDER BY id FOR UPDATE`) ← `item_commission_agreements` (`ORDER BY id FOR UPDATE`).
  - `ReturnService.RejectReturnAsync`: `order_returns` (`FOR UPDATE`) ← `store_orders` (`LockOrderAsync`) ← `AccrueSaleFixedForCompletedOrderInTxAsync` (نفس معاملة الرفض بـ `SaveChangesAsync` واحد).
  - `CommissionService.PayoutBeneficiaryAsync`: `commission_beneficiaries` (`FOR UPDATE`) فقط (لا يقفل `store_orders` أو `order_returns`).
  - لا توجد أي دورة أقفال متعاكسة، وأُثبتت الذرية والتزامن (`Task.WhenAll`) في `P05_REVERIFY_interleaving_*`.
- **عدم المساس بالسياسات الأخرى:** لم تُعدَّل أي قاعدة في `PurchaseNetPercent`, `SaleNetPercent`, `PurchaseProfitPercent`, `PartnerRules`/`PartnerEarningsPosting` (`P05-FIN-01`), أو سقف رد صافي الوحدة (`P05-FIN-02`)، وأُثبت ذلك اختباريًا.

---

## 3. القيود، القواعد الموثَّقة، وأثر البيانات السابقة

1. **تمييز الاتفاق الجديد على وحدة مرتجَعة (اتفاق سطر الشراء مقابل اتفاق الوحدة الصريح):**
   - اتفاق سطر الشراء (`UnitId == null, PurchaseLineId != null`) يخص دفعة الشراء الأصلية للوحدات غير المرتجَعة؛ وبمجرد إرجاع وحدة محددة من عميل (`ReturnStatus.Inspected`) لا يُعاد تطبيق اتفاق سطر الشراء تلقائيًا عليها عند إعادة بيعها. إذا أراد المتجر منح عمولة بيع ثابتة على إعادة بيع تلك الوحدة المرتجَعة، يُنشئ لها **اتفاقًا مباشرًا صريحًا مرتبطًا بالوحدة نفسها (`UnitId`)** بعد عودتها إلى حالة `Available`.
   - هذا الاختيار يلتزم بحرفية `docs/09-purchasing-commissions.md:63` («لا تفترض تجديد الاتفاق تلقائيًا في البيع الجديد») ولا يفترض أي تجديد ضمني.
2. **الأثر المحتمل على بيانات سابقة (قبل `repair-02`) واقتراح مراجعة للمالك (بلا تصحيح رجعي):**
   - **لم نعدّل أو نحذف أي قيد مالي أو اتفاق تاريخي بأثر رجعي.**
   - إذا كانت هناك بيئة تشغيلية سبق فيها تفعيل `repair-01` قبل تطبيق `repair-02`، يُقترح أن ينفّذ المالك/المحاسب مراجعة قراءة-فقط للتحقق من وجود أي حالتين سابقتين فقط:
     1. قيود `commission_ledger_entries` من نوع `Accrual` وبأساس `SaleFixedAmount` لوحدة لها سجل `order_returns` بحالة `Inspected` على نفس `order_id` ولا يقابلها قيد `Reversal` (أثر محتمل لـ `P05-REVERIFY-01`).
     2. أكثر من قيد `Accrual` من مصدر `OrderCompleted` لنفس `(agreement_id, unit_id)`، أو قيد `Accrual` لطلب ثانٍ على وحدة لها `order_returns` مفحوص على طلب أقدم مع اتفاق سابق للمرتجع (أثر محتمل لـ `P05-REVERIFY-02`).
   - في بيئة المتجر المحلية الحالية لم تُطبَّق ترحيلات/تعديلات `Phase 05` على قاعدة المتجر `5543`، وتظل أي تسوية تاريخية إن وُجدت قرارًا يدويًا للمالك فقط.
3. **ما يلزم للواجهة الأمامية (`Codex`):**
   - **لا يوجد أي تغيير في عقد OpenAPI أو DTOs أو نقاط النهاية** (`ApiContractTests 4/4 PASS` بلا `UPDATE_API_CONTRACT` وتطابق `SHA-256 100%` لـ `packages/api-client/src/generated/schema.d.ts`).
   - **ملاحظتان سلوكيتان مفيدتان فقط (لا تتطلبان تعديل عقد):**
     1. عند فحص مرتجع عميل (`Inspected`) لوحدة عليها اتفاق `SaleFixedAmount` مباشر على الوحدة، يتحول الاتفاق تلقائيًا إلى `Cancelled` مع ملاحظة توضيحية، فتُظهر قائمة الاتفاقات ومعاينة الالتزام (`preview`) صفر التزام نشط تلقائيًا على الوحدة المعادة للمخزون؛ ولإقرار عمولة على إعادة البيع يُنشئ المخوّل اتفاقًا جديدًا صريحًا على الوحدة.
     2. محاولة ربط اتفاق عمولة بوحدة في حالة `PendingInspection` تعيد `409 Conflict` بنفس الرسالة المترجمة المعتمدة للوحدة المباعة.

---

## 4. جرد الملفات المُعدَّلة والمُنشأة في `repair-02`

- **إنتاج `src/Modules/Retail/` (`3` ملفات فقط — `0` ملفات في `src/Host/`, `0` ترحيلات):**
  1. `src/Modules/Retail/Domain/CommissionRules.cs` *(إضافة `IsSaleFixedAgreementEligibleForUnit`)*
  2. `src/Modules/Retail/Features/Commissions/CommissionService.cs` *(تحديث `AccrueSaleFixedForCompletedOrderInTxAsync`، وتحديث `ReverseSaleFixedForCustomerReturnInTxAsync` + `CloseUnitSaleFixedAgreementsOnCustomerReturnInTxAsync`، ومنع `UnitStatus.PendingInspection` في `CreateAgreementAsync`)*
  3. `src/Modules/Retail/Features/Sales/ReturnService.cs` *(تحميل `.WithDetails()` والاستحقاق الذري في `RejectReturnAsync` عند `order.Status == OrderStatus.Completed`)*
- **اختبارات `tests/HardwareStore.Api.Tests/` (`2` ملفان — `+5` حالات دائمة جديدة، `0` اختبارات محذوفة أو مُضعَفة):**
  1. `tests/HardwareStore.Api.Tests/CommissionRulesTests.cs` *(`+1` اختبار وحدة نقي `10 → 11`)*
  2. `tests/HardwareStore.Api.Tests/Phase05RepairTests.cs` *(`+4` اختبارات تكامل PG17+HTTP `7 → 11`)*
- **توثيق المراجعة `docs/backend-review/` (`6` ملفات — التقارير السابقة `independent-qa.md`, `repair-01.md`, `independent-reverification.md` بلا مساس):**
  - إنشاء `docs/backend-review/phases/phase-05/repair-02.md` *(هذا الملف)*
  - تحديث `docs/backend-review/{05-review-progress,07-test-coverage,08-change-log,09-resume-point,10-pre-delivery-followup}.md`

---

## 5. نتائج التحقق النهائي بعد آخر تعديل (Post-Edit Verification)

> **تصريح شفافية التغطية:** النتائج أدناه هي **جولات محددة النطاق داخل نسخة عمل مؤقتة معزولة متطابقة بالبصمة (`SHA-256 100%` على الملفات الخمسة) مع المستودع**، تغطي نفس الـ **`44` فئة** المعتمدة في خط الأساس و`independent-reverification.md` (**`577` حالة سابقة + `5` حالات جديدة في `repair-02` = `582` حالة فريدة**)، **وليست** تشغيلًا كاملًا لجميع حالات المشروع المكتشَفة (`1,564` حالة / `157` فئة؛ تبقى `113` فئة خارج هذا النطاق). كما أن الحالات السبع المؤقتة التي أضافها Neon High داخل نسخته المعزولة فقط في `independent-reverification.md` (`Phase05ReverificationTests`) غير موجودة في المستودع ومفصولة صراحةً أدناه.

### 5.1 الأوامر المنفَّذة بعد آخر تعديل

```powershell
# البناء النظيف في النسخة المعزولة
dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore -v m

# اكتشاف الاختبارات وتشغيل الحزم المحددة عبر مشغّل xUnit v2 داخل العملية (تسلسلي MaxParallelThreads=1)
XunitInProcRunner.exe HardwareStore.Api.Tests.dll --list
XunitInProcRunner.exe HardwareStore.Api.Tests.dll --class ApiContractTests
XunitInProcRunner.exe HardwareStore.Api.Tests.dll --class <BatchA: 17 classes>
XunitInProcRunner.exe HardwareStore.Api.Tests.dll --class <BatchB: 5 classes>
XunitInProcRunner.exe HardwareStore.Api.Tests.dll --class <BatchC: 9 classes>
XunitInProcRunner.exe HardwareStore.Api.Tests.dll --class <BatchD: 9 classes>
XunitInProcRunner.exe HardwareStore.Api.Tests.dll --class Phase05IndependentCoreQaTests,Phase05IndependentFlowAndDownstreamQaTests
XunitInProcRunner.exe HardwareStore.Api.Tests.dll --class Phase05RepairTests

# فحص عقد OpenAPI و@mas/api-client (قراءة فقط ضد المستودع دون إعادة توليد داخل المستودع)
npx --no-install openapi-typescript packages/api-client/openapi.v1.json -o %TEMP%\neon-p05-repair02\temp-schema.d.ts
npx --no-install tsc --noEmit -p packages/api-client/tsconfig.json
node --test "packages/api-client/src/**/*.test.ts"

# فحص الفروقات في المستودع
git diff --check -- src/Modules/Retail/ tests/HardwareStore.Api.Tests/ docs/backend-review/
```

### 5.2 جدول النتائج المفصَّل (مع الفصل الصريح بين الـ `577` السابقة والـ `5` الجديدة والحالات الـ `7` المؤقتة)

| المجموعة / الفحص | الفئات / النطاق | العدد السابق | الجديد (`repair-02`) | النتيجة بعد آخر تعديل | المدة |
|---|---|---:|---:|---|---:|
| **البناء النظيف** | `HARDWARE_STORE.slnx --no-incremental --no-restore` | — | — | **PASS (`0 Warning(s), 0 Error(s)`)** | `35.14s` |
| **اكتشاف xUnit** | `HardwareStore.Api.Tests.dll --list` | `1,559` (`157` فئة) | `+5` (`0` محذوف) | **`1,564` حالة فريدة (`157` فئة)** | — |
| **عقد OpenAPI (فئة 1)** | `ApiContractTests` (بدون `UPDATE_API_CONTRACT`) | `4` | `0` | **`4 / 4 PASS`** (`0 Failed, 0 Skipped`) | `6.15s` |
| **Batch A — وحدة وحراس (17 فئة)** | نفس الـ `17` فئة + `+1` جديد في `CommissionRulesTests` | `340` | `+1` | **`341 / 341 PASS`** (`0 Failed, 0 Skipped`) | `1.21s` |
| **Batch B — Phase 05 PG17 (5 فئات)** | `Phase05Addendum`, `PricingAndOffers`, `Coupons`, `CartAndDec06`, `PcBuilder` | `22` | `0` | **`22 / 22 PASS`** (`0 Failed, 0 Skipped`) | `126.05s` |
| **Batch C — Retail/Storefront/Builder PG17 (9 فئات)** | `BuilderMigration`, `BuilderTests`, `Coupon`, `Invoice`, `PriceOption`, `ReviewsAndOffers`, `Sales`, `StockItem`, `StoreSettings` | `134` | `0` | **`134 / 134 PASS`** (`0 Failed, 0 Skipped`) | `456.25s` |
| **Batch D — Auth/Audit/Dashboard/Partners/Commissions/Phase04 PG17 (9 فئات)** | `Dashboard`, `IdentityAdmin`, `Partner`, `Phase04QA`, `Phase04Serials`, `RetailAuthMatrix`, `SecurityAuditQuery`, `StepUp`, `SupplierCreditPartnerAndCommission` | `58` | `0` | **`58 / 58 PASS`** (`0 Failed, 0 Skipped`) | `213.75s` |
| **مجموعة التحقق المستقل (2 فئتان PG17)** | `Phase05IndependentCoreQaTests (7)` + `Phase05IndependentFlowAndDownstreamQaTests (5)` | `12` | `0` | **`12 / 12 PASS`** (`0 Failed, 0 Skipped`) | `79.46s` |
| **مجموعة الإصلاح (1 فئة PG17)** | `Phase05RepairTests`: `7` (`repair-01`) + `4` (`repair-02`) | `7` | `+4` | **`11 / 11 PASS`** (`0 Failed, 0 Skipped`) | `78.53s` |
| **إجمالي الخلفية المُنفَّذ (`44` فئة)** | **`577` سابقة** (`573` وظيفي + `4` عقد) + **`5` جديدة (`repair-02`)** | **`577`** | **`+5`** | **`582 / 582 UNIQUE PASS`** (`0 Failed, 0 Skipped, 0 Errors`) | — |
| **حالات التحقق المؤقتة السبع لـ High (`Phase05ReverificationTests`)** | أُنشئت مؤقتًا في نسخة High فقط ولم تُضمَّن بالمستودع (`Reverify_01..05 PASS`, `06a/06b FAIL`) | `7` *(خارج المستودع)* | مُغطّى دائمًا ضمن الـ `+5` أعلاه | غير مُحتسَبة ضمن الـ `582`؛ وأُثبت إغلاق `06a`/`06b` وتوابعهما بالكامل في `Phase05RepairTests` | — |
| **عميل API (`@mas/api-client` — مفصول عن الخلفية)** | `openapi-typescript` (مؤقت) + `SHA-256` + `tsc --noEmit` + `node --test` | `5` | `0` | **`SCHEMA_MATCH=True`** (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) · **`tsc exit 0`** · **`5 / 5 PASS`** (`153.97ms`) | — |
| **نظافة الفروقات والعزل** | `git diff --check` + إزالة `%TEMP%\neon-p05-repair02` + `docker ps` | — | — | **`exit 0`** · `TempDirExists=False` · `0` حاويات اختبار متبقية · قاعدة المتجر `5543` غير ملموسة | — |

---

## 6. الحكم النهائي والتسليم

- **الحكم المعتمد بعد `repair-02`:** **`FIXED` (`NOT VERIFIED`)** — أُغلقت المشكلتان الماليتان **`P05-REVERIFY-01`** و**`P05-REVERIFY-02`** مع كامل السيناريوهات المتداخلة والمحاسبية في `src/Modules/Retail/` وأُثبت ذلك قبل وبعد الإصلاح (`0/4 FAIL → 4/4 PASS` + `1/1` وحدة + عدم انحدار كامل على الـ `577` السابقة = `582 / 582 UNIQUE PASS`).
- **الخطوة التالية الإلزامية:** جولة **إعادة تحقق مستقل جديدة من Neon High** لاعتماد `VERIFIED` لنطاق الباك إند في Phase 05، **ثم انتظار موافقة المالك قبل أي بدء لـ Phase 06**.
