# 02 — سجل المشكلات المؤكدة — Phase 03 Independent QA Findings

يسجّل هذا الملف كافة المشكلات المؤكدة أثناء المراجعة المستقلة للمرحلة Phase 03 (تشمل ملاحظات Codex الأربعة المؤكدة + 6 ثغرات حرجة ومتوسطة اكتُشفت بالفحص المستقل للشيفرة والتزامن والأداء).

---

## جدول الملخص السريع

| المرجع | العنوان المختصر | المصدر | التصنيف | الأولوية | الحالة النهائية |
|---|---|---|---|---|---|
| `P03-QA-01` | كسر ارتباط اتفاقات العمولة عند تعديل/إلغاء المسودة وغياب التحقق والتزامن عبر الموديولات | Codex #1 + QA | سلامة بيانات / تزامن | **Critical (P0)** | **FIXED & VERIFIED (Backend)** *(يتطلب تمرير `line.id` من Codex عند التعديل)* |
| `P03-QA-02` | خصم مزدوج دائم من الخزنة عند تزامن دفعتَي مورد بنفس `IdempotencyKey` | Independent QA | سلامة مالية / تزامن | **Critical (P0)** | **FIXED & VERIFIED** |
| `P03-QA-03` | تضخيم الخزنة بعد فشل وتعويض الدفعة الأولى في الاستلام + إرجاع `Items: []` عند تزامن نفس المفتاح | Independent QA | سلامة مالية / تزامن | **Critical (P0)** | **FIXED & VERIFIED** |
| `P03-QA-04` | بتر إجماليات كشف المستفيد بعد `Take(500)` وغياب الترقيم الخادمي و`PayableBalance` والمراجع المقروءة | Codex #2 | دقة محاسبية / أداء | **High (P1)** | **FIXED & VERIFIED (Backend)** *(الواجهة متوافقة وتستطيع الترقية للترقيم)* |
| `P03-QA-05` | تضخيم `PendingAfterPayoutReviewTotal` عند المرتجع بعد الصرف الجزئي + سباق TOCTOU بين الصرف والمرتجع | Codex #4 + QA | دقة محاسبية / تزامن | **High (P1)** | **FIXED & VERIFIED** |
| `P03-QA-06` | غياب `IdempotencyKey` على المستفيد/الاتفاق/الإلغاء وغياب كشف تعارض الحمولة + فيضان `varchar(128)` للرصيد الدائن | Codex #3 + QA | موثوقية مالية / عقد API | **High (P1)** | **FIXED & VERIFIED** |
| `P03-QA-07` | تزامن ربط `Seller ↔ Person` مع `CreateNewPerson=true` ينشئ سجلات `Person` يتيمة مكررة | Independent QA | سلامة بيانات / `DEC-15` | **High (P1)** | **FIXED & VERIFIED** |
| `P03-QA-08` | فيضان عمود `money_movements.reference` (`varchar(128)`) عند أسماء مستفيد/مورد طويلة (`129–160` حرفًا) | Independent QA | استقرار مالي (`500`) | **Medium (P2)** | **FIXED & VERIFIED** |
| `P03-QA-09` | غياب التحقق من `to < from` (`400`) وحساسية حالة الأحرف في فلاتر حالة العمولات | Independent QA | تحقق مدخلات | **Medium (P2)** | **FIXED & VERIFIED** |
| `P03-QA-10` | فجوات أداء وفهارس (`inventory_units.receipt_id` بلا فهرس، تحميل كل سطور الرصيد الدائن، تسريب وحدات مورد آخر في `/supplier-returns/units`، وتكرار في `RetailDbContextModelSnapshot`) | Codex + QA | أداء / عزل بيانات / صيانة | **Medium (P2)** | **FIXED & VERIFIED** |

---

## التفاصيل الكاملة لكل مشكلة

### `P03-QA-01` — ارتباط اتفاقات العمولة بسطور المشتريات وتزامن تعديل/إلغاء المسودة (`Critical / P0`)
- **الوظيفة المتأثرة:** تعديل وإلغاء مسودة أمر الشراء، إلغاء المتبقي، إنشاء وإلغاء اتفاق العمولة المباشرة، واستحقاق `PurchaseNetPercent` عند الاستلام.
- **الملفات والأسطر المرتبطة:**
  - `src/Modules/Purchasing/Features/Purchases/PurchaseService.cs` (`UpdateAsync` سابقًا كانت تحذف كافة `purchase_lines` وتعيد إنشاءها بـ GUIDs جديدة).
  - `src/Modules/Purchasing/Domain/PurchaseDraftRules.cs` و`Purchase.cs` و`PurchaseContracts.cs`.
  - `src/Modules/Retail/Features/Commissions/CommissionService.cs` (`CreateAgreementAsync` سابقًا لم تتحقق من وجود السطر أو ملكية الشراء، وكانت تتجاوز فحص `unit.PurchaseLineId == null`، ولا تمنع `PurchaseNetPercent` على وحدة مستلمة أو عمولة بيع على وحدة مباعة/مرتجعة/تالفة).
  - `src/Host/HardwareStore.Api/PurchasingEndpoints.cs` و`Retail/RetailEndpoints.Commissions.cs`.
- **السبب الجذري:**
  1. `PurchaseService.UpdateAsync` أعادت توليد `PurchaseLine.Id` في كل حفظ للمسودة مما أيتم كل اتفاق عمولة نشط مربوط بـ `PurchaseLineId` القديم.
  2. عدم وجود تنسيق مقفل بين `Purchasing` و`Retail`، فكان يمكن تعديل/حذف سطر أو إلغاء المسودة بالتوازي مع إنشاء اتفاق عمولة دون أي عزل.
  3. غياب التحقق العابر للموديولات في `CreateAgreementAsync` من وجود السطر/الفاتورة وحالتهما وكميتهما المتبقية.
- **الأثر التجاري والمالي:** ضياع عمولات الشراء المستحقة (`AccrueForPurchaseReceiptAsync` يستحق `0` لأن `PurchaseLineId` تغيّر)، أو بقاء اتفاقات نشطة على مسودات ملغاة، أو ربط اتفاق عمولة بقطعة من فاتورة أخرى أو قطعة مباعة/مرتجعة.
- **ما تم تغييره ولماذا:**
  - إضافة `Guid? Id = null` إلى `PurchaseLineRequest` وإعادة كتابة `PurchaseService.UpdateAsync` داخل معاملة `FOR UPDATE` للحفاظ على `PurchaseLine.Id` في موضعه، مع رفض المعرّفات الغريبة (`400`) والمكررة (`400`)، وحماية أي سطر مرتبط باتفاق عمولة نشط (`409 PURCHASE_LINE_LOCKED_BY_COMMISSION`) من الحذف أو الاستبدال أو تعديل الصنف/الكمية/التكلفة/الحالة قبل إلغاء الاتفاق.
  - إنشاء `PurchaseCommissionCoordinator` في Host مع أقفال PostgreSQL الاستشارية `AcquireCoordinationLockAsync(purchaseId)` لتسلسل `UpdateDraft`, `CancelDraft`, `CancelRemaining`, `Receive`, `CreateAgreement`, `CancelAgreement`.
  - إلغاء تلقائي لاتفاقات المسودة عند `CancelDraft`، وإلغاء تلقائي لاتفاقات السطور التي لم يُستلم منها شيء (`ReceivedQuantity == 0`) فقط عند `CancelRemaining` مع الإبقاء على اتفاقات السطور المستلمة جزئيًا للوحدات المستلمة.
  - التحقق الصارم في `CreateAgreementAsync` و`PurchaseCommissionCoordinator.CreateAgreementAsync` من تطابق `PurchaseId`/`PurchaseLineId`/`UnitId`، وحالة الشراء والكمية المتبقية وحالة الوحدة (رفض `Returned`/`Scrapped`/`Sold` ورفض `PurchaseNetPercent` على وحدة مستلمة بالفعل أو سطر بلا متبقي)، ودعم `PurchaseRowVersion` الاختياري.
- **الاختبار المثبِت:** `Phase03IndependentQaTests.Draft_edit_preserves_line_id_protects_locked_commission_lines_and_auto_cancels_on_draft_or_remaining_cancel` و`Agreement_creation_enforces_cross_module_ownership_state_guards_and_atomic_draft_concurrency`.
- **الحالة النهائية:** **`FIXED & VERIFIED` (Backend)** — متوافق خلفيًا مع الواجهة (إذا حُذِف `id` على سطر مقفل يرفض الخادم بأمان بـ `409 PURCHASE_LINE_LOCKED_BY_COMMISSION` بدل إيتام الاتفاق)؛ يُوصى بتمرير `line.id` من Codex عند تحرير المسودة (موثق في `frontend-handoff.md`).

---

### `P03-QA-02` — تآكل/خصم مزدوج دائم في الخزنة عند تزامن دفعتَي مورد بنفس `IdempotencyKey` (`Critical / P0`)
- **الوظيفة المتأثرة:** صرف دفعة لاحقة للمورد (`POST /api/v1/admin/purchasing/purchases/{id}/payments`).
- **الملفات والأسطر المرتبطة:** `src/Host/HardwareStore.Api/Purchasing/PurchasePaymentService.cs` (الأسطر 25–68 سابقًا)، `src/Modules/Retail/Features/Money/MoneyAccountService.cs`، `src/Modules/Purchasing/Features/Purchases/PurchaseService.cs`.
- **السبب الجذري:** عند وصول طلبين متزامنين بنفس `IdempotencyKey`، يمر كلاهما من فحص `HasPaymentIdempotencyKeyAsync` قبل التسجيل، ثم يولّد كل طلب `Guid.CreateVersion7()` مختلفًا ويخصم كلاهما من `MoneyAccountService.PaySellerAsync`؛ وعندما يصل الطلب الثاني إلى `PurchaseService.RecordPaymentAsync`، يجد المفتاح مسجّلًا فيعيد `200 OK` دون رمي استثناء، فلا يعمل بلوك `catch` ولا يُعكس الخصم الثاني من الخزنة أبدًا!
- **الأثر التجاري والمالي:** خسارة رصيد حقيقي في الخزنة/الحساب البنكي مقابل فاتورة سُدِّدت مرة واحدة فقط، ما يكسر مطابقة الخزنة ومديونية المورد نهائيًا.
- **ما تم تغييره ولماذا:** تطبيق دفاع ثلاثي الطبقات: (1) قفل `AcquireCoordinationLockAsync(purchaseId)` على مستوى الفاتورة، (2) توليد `paymentId` حتمي (`SHA-256`) من `(purchaseId, idempotencyKey)` فيضمن الفهرس الفريد `ux_money_movements_source` خصمًا واحدًا على مستوى قاعدة البيانات، (3) إضافة `MoneyAccountService.PaySellerTrackedAsync` و`PurchaseService.RecordPaymentTrackedAsync` لتعويض الخزنة فورًا إذا `postedNow && !recordedNow`، مع كشف تعارض الحمولة (`409 IDEMPOTENCY_KEY_CONFLICT`).
- **الاختبار المثبِت:** `Phase03IndependentQaTests.All_six_phase03_operations_enforce_idempotency_conflict_detection_and_allow_intentional_second_agreement` (البند 7: 3 طلبات متزامنة بـ `Task.WhenAll`).
- **الحالة النهائية:** **`FIXED & VERIFIED`**.

---

### `P03-QA-03` — تضخيم رصيد الخزنة عند إعادة الاستلام بعد تعويض دفعة أولى فاشلة + استجابة ناقصة عند تزامن الاستلام (`Critical / P0`)
- **الوظيفة المتأثرة:** استلام المشتريات مع دفعة مقدمة (`POST /api/v1/admin/purchasing/purchases/{id}/receive`) وتعويض `BuildPartPurchaseService`.
- **الملفات والأسطر المرتبطة:** `src/Host/HardwareStore.Api/Purchasing/PurchaseReceiptService.cs` (الأسطر 30–160 سابقًا)، `src/Host/HardwareStore.Api/Purchasing/BuildPartPurchaseService.cs` (السطر 63).
- **السبب الجذري:**
  1. تمرير `reserved.Purchase.Id` كـ `SourceId` لـ `PayPurchaseAsync`: إذا فشلت محاولة الاستلام الأولى بعد الخصم المالي وعوّضتها `CompensatePurchaseOutflowAsync` بحركة `PurchaseReversal`، فإن المحاولة الثانية كانت تصطدم بوجود حركة `Purchase` سابقة بنفس `purchase.Id` فتعود فورًا دون خصم النقدية مجددًا!
  2. قراءة `snapshot` بدون قفل عابر، ما كان يسمح لطلب إعادة متزامن بنفس `IdempotencyKey` بقراءة `GetReceiptResultAsync` قبل التزام الطلب الأول بإنشاء الوحدات في `Retail` وإرجاع `Items: []`، وتجاوز فحص تطابق الحمولة.
- **الأثر التجاري والمالي:** إثبات سداد مقدّم للمورد في الفاتورة دون خصم فعلي من الخزنة (تضخيم نقدية المتجر)، أو استجابات غير متسقة عند إعادة المحاولة المتزامنة.
- **ما تم تغييره ولماذا:** استخدام `reserved.Batch.Id` كمعرّف حركة الدفعة المقدمة ومفتاحها (`advance:{batchId:N}`) ومواءمة `BuildPartPurchaseService` معه، وإحاطة `ReceiveAsync` بـ `AcquireCoordinationLockAsync(purchaseId)` وإعادة قراءة مبالغ الدفعة المقدمة من الحالة المقفلة، وتمرير إعادة المفتاح عبر `ReserveReceiptBatchAsync` لفحص تطابق الحمولة (`409 IDEMPOTENCY_KEY_CONFLICT`).
- **الاختبار المثبِت:** `Phase03IndependentQaTests.All_six_phase03_operations_enforce_idempotency_conflict_detection_and_allow_intentional_second_agreement` (البندين 4 و8).
- **الحالة النهائية:** **`FIXED & VERIFIED`**.

---

### `P03-QA-04` — بتر إجماليات كشف العمولات بعد 500 قيد وغياب الترقيم والمراجع المقروءة (`High / P1`)
- **الوظيفة المتأثرة:** كشف مستفيد العمولة وقائمة الاتفاقات (`GET /commissions/beneficiaries/{id}/statement`, `GET /commissions/agreements`).
- **الملفات والأسطر المرتبطة:** `src/Modules/Retail/Features/Commissions/CommissionService.cs`, `src/Modules/Retail/Contracts/CommissionContracts.cs`, `src/Host/HardwareStore.Api/Retail/RetailEndpoints.Commissions.cs`, `src/Host/HardwareStore.Api/Retail/RetailEndpoints.cs`, `src/Host/HardwareStore.Api/Purchasing/PurchaseCommissionCoordinator.cs`.
- **السبب الجذري:** حساب `accruedTotal`, `paidTotal`, `reversedTotal`, `outstandingTotal`, `pendingAfterPayoutReviewTotal` في الذاكرة بعد `.Take(500)`، مع سقف 500 للاتفاقات والصرف، وعدم وجود `PayableBalance` مستقل عن الفلاتر، وعدم توفير مراجع مقروءة (`PurchaseCode`, `ItemCode`, `ItemName`, `AgreementReference`).
- **الأثر التجاري والمالي:** أرصدة وإجماليات خاطئة تمامًا لأي سمسار أو موظف نشط يتجاوز 500 قيد، مما يؤدي لقرارات صرف أو مراجعة مبنية على أرقام مبتورة.
- **ما تم تغييره ولماذا:**
  - استبدال الحساب في الذاكرة باستعلام SQL تجميعي واحد (`GroupBy(EntryType, Status)`) على كامل السجل المطابق + استعلام مستقل غير مفلتر لـ `PayableBalance` (مدعوم بفهرس جزئي `ix_commission_ledger_beneficiary_payable`) + إجمالي كامل للصرف (`PayoutsTotalAmount`).
  - ترقيم خادمي منفصل على `/statement` (`entriesPage/entriesPageSize`, `payoutsPage/payoutsPageSize` مع `EntriesTotalCount`, `EntriesHasMore`, `PayoutsTotalCount`, `PayoutsHasMore`, `TotalsComplete = true`) + 3 نقاط ترقيم مستقلة جديدة: `/commissions/agreements/paged`، `/commissions/beneficiaries/{id}/entries`، `/commissions/beneficiaries/{id}/payouts`.
  - إثراء دفعي بلا N+1 لـ `PurchaseCode`, `ItemCode`, `ItemName`, `AgreementReference` (`CA-XXXXXXXX`) مع المحافظة التامة على التوافق الخلفي لـ `apps/web` وإخفاء التكلفة/النسبة لمن يفتقر إلى `Inventory.ViewCosts`.
- **الاختبار المثبِت:** `Phase03IndependentQaTests.Commission_statement_and_agreements_exceeding_1000_entries_compute_full_sql_totals_and_paginate_separately` (**1,050 قيدًا + 60 صرفًا + 60 اتفاقًا**).
- **الحالة النهائية:** **`FIXED & VERIFIED`**.

---

### `P03-QA-05` — عدم فصل الجزء غير المصروف عن المصروف الفعلي بعد المرتجع في الصرف الجزئي + سباق TOCTOU (`High / P1`)
- **الوظيفة المتأثرة:** عكس عمولة `PurchaseNetPercent` عند مرتجع المورد (`CommissionService.ReversePurchaseCommissionsForSupplierReturnInTxAsync`) وكشف المستفيد.
- **الملفات والأسطر المرتبطة:** `src/Modules/Retail/Domain/CommissionEntities.cs`, `src/Modules/Retail/Features/Commissions/CommissionService.cs`, `src/Modules/Retail/Persistence/CommissionConfiguration.cs`, `Migrations/20261219120001_M80_CommissionHardeningAndPhase03Indexes.cs`.
- **السبب الجذري:**
  1. عند صرف جزء من الاستحقاق (مثلًا 400 من 1,000) ثم إرجاع الوحدة للمورد، كانت العملية تضع كامل الـ 1,000 في `PendingAfterPayoutReviewTotal` وتضع `0` في `ReversedTotal`، مما يوحي للمالك أن 1,000 ج.م صُرفت بالفعل بينما المصروف الفعلي 400 ج.م فقط والباقي 600 ج.م استحقاق غير مصروف أُلغي!
  2. تحميل `accruals` المتتبعة في EF Core كان يحدث **قبل** تنفيذ `SELECT 1 FROM commission_beneficiaries FOR UPDATE`، مما يفتح نافذة TOCTOU مع `PayoutBeneficiaryAsync` المتزامن فتقرأ عملية المرتجع `PaidAmount` قديمة من الهوية المخزنة.
- **الأثر التجاري والمالي:** تضليل المالك في مبالغ المراجعة بعد الصرف، أو تسجيل حالة عكس مناقضة للواقع المالي عند تزامن الصرف مع المرتجع.
- **ما تم تغييره ولماذا:**
  - إضافة عمود `reversed_paid_amount` (`numeric(18,2)`, check `>= 0`) في `commission_ledger_entries` مع ترحيل `M80` وBackfill SQL دقيق للسجلات القديمة من `M79`.
  - قفل `commission_beneficiaries FOR UPDATE` أولًا ثم قراءة `accruals` الطازجة، وحساب `paidPortion = Min(Amount, PaidAmount)` و`unpaidPortion = Amount - paidPortion`.
  - إظهار `ReversedPaidAmount` و`ReversedUnpaidAmount` على قيد العكس، وفصل `PendingAfterPayoutReviewTotal = SUM(ReversedPaidAmount)` عن `ReversedTotal = SUM(-Amount - ReversedPaidAmount)` مع إضافة `TotalReversedAccrual = SUM(-Amount)` لضمان الهويتين المحاسبيتين: `Paid + Outstanding + ReversedTotal == Accrued` و`ReversedTotal + PendingAfterPayoutReviewTotal == TotalReversedAccrual` — دون أي خصم من الرواتب أو إنشاء دين أو مقاصة تلقائية.
- **الاختبار المثبِت:** `Phase03IndependentQaTests.Commission_reversal_after_supplier_return_covers_all_six_scenarios_and_payout_concurrency` و`Migration_upgrade_M60_to_M61_and_M79_to_M80_has_no_pending_model_changes_and_backfills_legacy_partial_reversals`.
- **الحالة النهائية:** **`FIXED & VERIFIED`**.

---

### `P03-QA-06` — ثغرات Idempotency وكشف تعارض الحمولة وفيضان مفتاح الرصيد الدائن (`High / P1`)
- **الوظيفة المتأثرة:** إنشاء المستفيد، إنشاء الاتفاق، إلغاء الاتفاق، صرف العمولة، الاستلام الجزئي، استخدام الرصيد الدائن، دفع المورد.
- **الملفات والأسطر المرتبطة:** `CommissionService.cs`, `CommissionContracts.cs`, `CommissionConfiguration.cs`, `PurchaseService.cs`, `SupplierCreditService.cs`, `PurchasePaymentService.cs`, `RetailEndpoints.Commissions.cs`.
- **السبب الجذري:**
  1. غياب `IdempotencyKey` على إنشاء المستفيد وإنشاء الاتفاق وإلغاء الاتفاق (فيُحدث انقطاع الشبكة تكرارًا للمستفيد/الاتفاق أو `409` خاطئًا عند إعادة إلغاء اتفاق ارتفعت نسخته).
  2. غياب التحقق من تطابق الحمولة المالية عند إعادة استخدام `IdempotencyKey` في الصرف والاستلام الجزئي واستخدام الرصيد الدائن ودفع المورد.
  3. في `SupplierCreditService.cs` كان يُركَّب `$"credit:{idempotencyKey}"` في عمود `purchase_payments.idempotency_key` (`varchar(128)`) مما يسبب `500` (PG `22001`) للمفاتيح بين 122 و128 حرفًا.
- **الأثر التجاري والمالي:** إنشاء مستفيدين أو اتفاقات مكررة عن طريق الخطأ عند إعادة المحاولة، أو قبول حمولة مختلفة بصمت بمفتاح سابق، أو فشل `500` عند مفاتيح طويلة صالحة.
- **ما تم تغييره ولماذا:**
  - إضافة `idempotency_key` (بفهارس فريدة جزئية) على `commission_beneficiaries` و`item_commission_agreements` و`cancel_idempotency_key` على `item_commission_agreements` (مع السماح الكامل بإنشاء اتفاق مباشر ثانٍ متعمد لنفس المستفيد والقطعة عند استخدام مفتاح مختلف أو بدون مفتاح).
  - تطبيق تحقق تطابق الحمولة مع `409 IDEMPOTENCY_KEY_CONFLICT` على العمليات كافة.
  - إضافة `SupplierCreditService.BuildPaymentIdempotencyKey` بحيث لا يتجاوز 128 حرفًا أبدًا (تجزئة SHA-256 مختصرة عند الطول الزائد).
- **الاختبار المثبِت:** `Phase03IndependentQaTests.All_six_phase03_operations_enforce_idempotency_conflict_detection_and_allow_intentional_second_agreement`.
- **الحالة النهائية:** **`FIXED & VERIFIED`**.

---

### `P03-QA-07` — إنشاء `Person` يتيم مكرر عند تزامن ربط `Seller ↔ Person` (`High / P1`)
- **الوظيفة المتأثرة:** `POST /api/v1/admin/purchasing/sellers/{id}/link-person` (`CreateNewPerson = true`).
- **الملفات والأسطر المرتبطة:** `src/Host/HardwareStore.Api/Purchasing/SellerPersonLinkService.cs`, `src/Modules/Identity/PersonSupplierLinkService.cs`, `src/Modules/Purchasing/Features/Purchases/PurchaseService.cs`.
- **السبب الجذري:** إنشاء `Person` في موديول `Identity` قبل قفل صف `Seller` في `Purchasing`، دون قفل منسّق ودون تعويض عند فشل الربط.
- **الأثر التجاري والمالي:** تكرار سجلات الأشخاص لنفس المورد وتلوث دليل الأشخاص (`DEC-15`).
- **ما تم تغييره ولماذا:** تسلسل عمليات الربط والفصل عبر `AcquireSellerCoordinationLockAsync(sellerId)`، وإضافة تعويض `DeactivateOrphanSupplierPersonAsync` إذا فشل ربط المورد بعد إنشاء الشخص، وتعويض فصل المورد إذا فشل `MarkAsSupplierAsync`.
- **الاختبار المثبِت:** `Phase03IndependentQaTests.Phase03_cross_cutting_hardening_seller_person_concurrency_filters_long_names_and_data_reset` (البند 2: 3 طلبات متزامنة).
- **الحالة النهائية:** **`FIXED & VERIFIED`**.

---

### `P03-QA-08` — فيضان `money_movements.reference` (`varchar(128)`) بأسماء مستفيد أو مورد صالحة (`Medium / P2`)
- **الوظيفة المتأثرة:** صرف عمولة بلا `reference` صريح، ومرتجع مورد يدوي `RefundToAccount` بلا كود فاتورة أو كود قطعة.
- **الملفات والأسطر المرتبطة:** `src/Modules/Retail/Features/Commissions/CommissionService.cs`, `src/Modules/Retail/Features/Sales/SupplierReturnService.cs`.
- **السبب الجذري:** تمرير `beneficiary.Name` (حتى 160 حرفًا) أو `entity.SellerName` (حتى 160–200 حرف) مباشرةً إلى `MoneyMovement.Reference` (`varchar(128)`).
- **الأثر التجاري والمالي:** خطأ خادم غير معالج `500` (PG `22001`) يمنع الصرف أو تسجيل الاسترداد النقدي.
- **ما تم تغييره ولماذا:** قص القيمة الاحتياطية لـ `Reference` بأمان إلى 128 حرفًا كحد أقصى في الموضعين.
- **الاختبار المثبِت:** `Phase03IndependentQaTests.Phase03_cross_cutting_hardening_seller_person_concurrency_filters_long_names_and_data_reset` (البند 5).
- **الحالة النهائية:** **`FIXED & VERIFIED`**.

---

### `P03-QA-09` — غياب رفض `to < from` وحساسية حالة الأحرف في فلاتر العمولات (`Medium / P2`)
- **الوظيفة المتأثرة:** `GET /commissions/beneficiaries/{id}/statement`, `/entries`, `/payouts`, `/agreements`, `GET /supplier-returns/paged`.
- **الملفات والأسطر المرتبطة:** `CommissionService.cs`, `CommissionRules.cs`, `SupplierReturnService.cs`.
- **السبب الجذري:** لم يكن يُتحقق من `to < from` (فيعيد قائمة فارغة بدل `400`)، وكانت مقارنة `status` حساسة لحالة الأحرف (`accrued` يرفض بـ `400`).
- **الأثر التجاري والمالي:** تجربة غير واضحة للمستخدم عند إدخال نطاق تاريخ معكوس أو فلتر بأحرف صغيرة.
- **ما تم تغييره ولماذا:** رفض `to < from` بـ `400` واضح (ومترجم عربيًا في `ApiErrorMessages.cs`)، وتطبيع فلاتر حالة الاتفاق والقيد بدون حساسية لحالة الأحرف في `CommissionRules`.
- **الاختبار المثبِت:** `Phase03IndependentQaTests` (الاختباران 4 و7).
- **الحالة النهائية:** **`FIXED & VERIFIED`**.

---

### `P03-QA-10` — فجوات الأداء والفهارس وعزل الوحدات حسب المورد ونظافة اللقطة (`Medium / P2`)
- **الوظيفة المتأثرة:** استعلامات الوحدات المستلمة، كشف العمولات والاتفاقات، سجل الرصيد الدائن، ملف وقائمة الموردين، فحص مرشحي ربط الشخص، اختيار وحدات مرتجع المورد، تحويل طلب العميل، ولقطة EF Core.
- **الملفات والأسطر المرتبطة:** `RetailDbContext.cs`, `CommissionConfiguration.cs`, `SupplierCreditConfiguration.cs`, `SupplierCreditService.cs`, `SellerService.cs`, `SupplierReturnService.cs`, `RetailEndpoints.Sales.cs`, `SellerPersonLinkService.cs`, `PersonSupplierLinkService.cs`, `RequestPurchaseConversion.cs`, `RetailDbContextModelSnapshot.cs`.
- **السبب الجذري:**
  1. غياب فهرس على `inventory_units.receipt_id` (مسح كامل للجدول عند كل استلام أو عكس أو استرجاع وحدات) وغياب فهارس الترتيب المركبة والجزئية لجداول العمولات والرصيد الدائن ومرتجعات الموردين.
  2. تحميل جميع صفوف `supplier_credit_entries` في الذاكرة لحساب المجاميع في `GetLedgerAsync` و`SellerService.GetProfileAsync`، وتشغيل 3 استعلامات فرعية غير مستخدمة في `SellerService.ListSummaryAsync` عند `!includeCosts`.
  3. غياب فلتر `sellerId` على `GET /supplier-returns/units` (مما يتيح ظهور وحدات موردين آخرين في مربع البحث)، وغياب `sellerId`/`page`/`pageSize` على `GET /sellers/person-link-candidates`.
  4. عدم حماية التعويض في `RequestPurchaseConversion.ConvertAsync` بـ `try/catch` + `LogCritical`، ووجود كتلة مكررة لـ `ItemCommissionAgreement` في `RetailDbContextModelSnapshot.cs`.
- **الأثر التجاري والمالي:** تدهور أداء متسارع مع نمو المخزون وحركات العمولات، واحتمال اختيار وحدة مورد خاطئ في شاشة المرتجع.
- **ما تم تغييره ولماذا:** إضافة `M61` و`M80` بكافة الفهارس اللازمة، التجميع بـ SQL + الترقيم على `/sellers/{id}/credits`، تخطي الاستعلامات غير المستخدمة في `ListSummaryAsync`، إضافة فلتر `sellerId` على `/supplier-returns/units` و`/sellers/person-link-candidates` (مع استعلام مستهدف لشخص واحد)، وحماية تعويض `RequestPurchaseConversion`، وتنظيف `RetailDbContextModelSnapshot.cs` وإسقاط أعمدة غير لازمة في `GetCommissionReferencesAsync`.
- **الاختبار المثبِت:** `Phase03IndependentQaTests` (الاختبارات 1، 4، 7).
- **الحالة النهائية:** **`FIXED & VERIFIED`**.
