# متطلبات وملاحظات تسليم الواجهة الأمامية لـ Codex — Phase 03 Frontend Handoff

- **المرحلة:** Phase 03 — الموردون والمشتريات والاستلام واستيراد Excel وتكلفة المخزون ومرتجعات الموردين
- **تاريخ التحديث:** 2026-12-19 *(بعد جولة **Independent QA** للمرحلة Phase 03 — معالجة ملاحظات Codex بتاريخ 19 ديسمبر 2026 بالكامل + إصلاح `P03-QA-01..10` + الترحيلين `M61`/`M80` + مزامنة `openapi.v1.json` و`schema.d.ts` + توافق خلفي كامل مع `apps/web/` دون أي تعديل عليها)*
- **الجمهور المستهدف:** Codex (مسؤول `apps/web/` — دفعات التنسيق `A04`, `A05`, `A10`, `A14`)

---

## 1. العقد الجديد المُسلَّم من الدفعة 2 (`DEC-13` + الحقول المحجوبة + الترقيم والإجماليات الكاملة)

### أ) عقد الحقول المحجوبة (`null` وليست `0` أبدًا) + `redactedFields`
أصبحت كافة حقول التكلفة والرصيد والمدفوعات ومبالغ المرتجعات قابلة للـ `null` (`number | null`) على الخادم عندما يفتقر المستخدم إلى `Inventory.ViewCosts`، وتُعاد `serialNumber: null` عندما يفتقر إلى `Inventory.ViewSerials`، مع مصفوفة `redactedFields: string[]` في كل عنصر:
- **`PurchaseView`:** `total`, `paidAmount`, `tradeInValue`, `remaining` (`null` بدون `Inventory.ViewCosts`) + `isBillPosted`, `billPostedAtUtc`, `billPostedByUserAccountId`, `moneyAccountId`, `requiresDisbursementOnReceipt` (`boolean` آمن لا يكشف المبلغ لتمكين الواجهة من توضيح حاجة الاستلام إلى `Finance.Disburse`) + `payments: PurchasePaymentView[]` (`amount: number | null`).
- **`PurchaseLineView`:** `unitCost`, `lineTotal` (`null` بدون `Inventory.ViewCosts`) + `serialNumber` (`null` بدون `Inventory.ViewSerials`) + `redactedFields`.
- **`PurchaseListItem`:** `total`, `remaining` (`null` بدون `Inventory.ViewCosts`) + `isBillPosted` + `redactedFields`.
- **`SellerListItem` & `SellerSummaryTotals` & `SellerProfileView`:**
  - `SellerListItem`: `totalPurchased`, `totalPaid`, `totalOwed` (`null` بدون `Inventory.ViewCosts`) + `redactedFields`. بدون `Inventory.ViewCosts` يرتّب الخادم حسب `Name` لا حسب المديونية لمنع التسريب الجانبي.
  - `SellerSummaryTotals`: `owedSellers`, `totalOwed` (`null` بدون `Inventory.ViewCosts`) + `redactedFields`.
  - `SellerProfileView`: `totalPurchased`, `totalPaid`, `totalOwed` (`null` بدون `Inventory.ViewCosts`) + **`returnTotals: SupplierReturnTotalsView`** (إجماليات كل تاريخ المورد مفصولة حسب التسوية، غير مقيدة بـ 300 سجل!) + `redactedFields`.
- **`SupplierReturnView`:** `refundAmount` (`null` بدون `Inventory.ViewCosts`) + `serialNumber` (`null` بدون `Inventory.ViewSerials`) + `redactedFields`.
- **`SupplierReturnUnitCandidate`:** `acquisitionCost` (`null` بدل `0` السابق بدون `Inventory.ViewCosts`) + `serialNumber` (`null` بدون `Inventory.ViewSerials`) + `redactedFields`.
- **التصدير (`GET /api/v1/admin/system/export/purchases` و`supplier-returns`):** تُحذف أعمدة التكلفة/الاسترداد تمامًا بدون `Inventory.ViewCosts` ويُحذف عمود `serial` تمامًا بدون `Inventory.ViewSerials`.

> **تنبيه TypeScript مهم لـ Codex (دون أي تعديل منا على `apps/web/`):** تحديث `openapi.v1.json` و`schema.d.ts` بجعل حقول التكلفة/الرصيد `number | null` قد يتطلب من Codex تحديث فحوصات الـ `null` في الشاشات التي لا تزال تفترض `number` غير فارغ (مثل `Purchases.tsx`, `SuppliersScreen.tsx`, `SupplierProfileScreen.tsx`, `SellerPaymentCard.tsx`, `Returns.tsx`, `purchase-rules.ts`). الشاشات التي أعدّها Codex بالفعل (`PurchaseSummary.tsx`, `PurchaseActions.tsx`, `SupplierReturnDialog.tsx`, `SupplierReturnHistory.tsx`) متوافقة مع `null` مسبقًا.

### ب) عقد الرفض المنظّم (`ProblemDetails` extensions — بديل فحص النص الإنجليزي)
كل رفض صلاحية أو حالة مالية يعيد حقولًا برمجية منظمة داخل جسم `ProblemDetails` (إلى جانب `title` المترجم حسب `Accept-Language`):
- **نقص صلاحية (`403`):** `code: "PERMISSION_REQUIRED"`, `action: string`, `requiredPermissions: string[]`, `missingPermissions: string[]`.
- **فاتورة غير معتمدة ماليًا عند محاولة الصرف (`403`):** `code: "BILL_POSTING_REQUIRED"`, `action: "purchase.post_bill"`, `requiredPermissions: ["Purchasing.PostBill"]`, `missingPermissions: ["Purchasing.PostBill"]`.
- **عدم كفاية رصيد الحساب المالي (`409`):** `code: "INSUFFICIENT_ACCOUNT_BALANCE"` (مع الإبقاء على `title: "The account balance is not enough."` للتوافق المرحلي حتى ينتقل `PurchaseActions.tsx` من regex النص الإنجليزي إلى فحص `problem.code === "INSUFFICIENT_ACCOUNT_BALANCE"`).
- **مكافحة التسريب الجانبي (`403`):** `GET /purchases/owed-summary` و`GET /purchases?owed=true` و`GET /sellers/summary?owed=true` ترفض بـ `403` (`PERMISSION_REQUIRED` → `Inventory.ViewCosts`) لمن لا يملك صلاحية التكلفة.

### ج) نقاط وصلاحيات الدفع والاعتماد والترقيم الخادمي الجديدة
1. **اعتماد الفاتورة ماليًا:** `POST /api/v1/admin/purchasing/purchases/{id}/post-bill` (الجسم: `{ rowVersion }`, الصلاحية: `Purchasing.PostBill`, متكرر الآمن/idempotent).
2. **صرف دفعة للمورد:** `POST /api/v1/admin/purchasing/purchases/{id}/payments` — الصلاحية أصبحت **`Finance.Disburse`** (فُصلت عن `Purchasing.ReceiveGoods`!). يدعم الآن `BankTransfer` إضافةً إلى `Cash`/`InstaPay`/`Wallet`، والحقول الاختيارية `moneyAccountId`, `reference`, `note`, `idempotencyKey`. إذا كانت الفاتورة غير معتمدة (`!isBillPosted`) يتطلب الإجراء المركب `Purchasing.PostBill` مع `Finance.Disburse` (وإلا `403 BILL_POSTING_REQUIRED`). تاريخ الحركة هو يوم العمل الفعلي (`OccurredOn`) مستقلًا عن `PurchaseDate`.
3. **استلام الشراء:** `POST /api/v1/admin/purchasing/purchases/{id}/receive` يتطلب `Purchasing.ReceiveGoods`، وإذا كانت `requiresDisbursementOnReceipt == true` يتطلب أيضًا `Finance.Disburse`.
4. **مرتجع المورد (`POST /api/v1/admin/retail/supplier-returns`):** صلاحية الإجراء المركب حسب الأثر الفعلي:
   - وحدة فعلية (`unitId != null`): `Purchasing.ReceiveGoods` (وإلا `Purchasing.View`).
   - `RefundToAccount` (وارد خزنة): **`Finance.VerifyPayment`** (مفصول تمامًا عن `Finance.Disburse` و`Purchasing.ReceiveGoods`).
   - `DeductFromOwed` أو `CreditNote`: **`Purchasing.PostBill`**.
5. **الترقيم الخادمي وإجماليات مرتجعات المورد الكاملة (بدون حد 300):**
   - نقطة جديدة: **`GET /api/v1/admin/retail/supplier-returns/paged`** (معاملات: `sellerId`, `purchaseId`, `category`, `settlement`, `from`, `to`, `page`, `pageSize`؛ الصلاحية `Purchasing.View`).
   - تعيد `SupplierReturnPageView`: `{ items, page, pageSize, total, totals: SupplierReturnTotalsView }` حيث `totals` يحسب إجمالي كل السجلات المطابقة في القاعدة مفصولًا بين `refundToAccount`, `deductFromOwed`, `creditNote` (دون سقف 300).
   - وتُرفق الإجماليات نفسها في `SellerProfileView.returnTotals` لحل فجوة ملف المورد (`P03-BUG-09`).
   - النقطة القديمة `GET /api/v1/admin/retail/supplier-returns` محفوظة للتوافق مع إخفاء `refundAmount` و`serialNumber`.

---

## 2. العقد الجديد المُسلَّم من الدفعة 3 (`DEC-15` ربط الشخص بالمورد + `DEC-12` الاستلام الجزئي على دفعات)

### أ) `DEC-15` — ربط اختياري `Seller ↔ Person` (دون دمج تلقائي أو مقاصة)
- **`SellerView`:** أُضيفت الحقول الاختيارية `personId`, `personLinkedAtUtc`, `personLinkedByUserAccountId`.
- **تقرير المرشحين للمراجعة اليدوية (قراءة فقط):**
  - `GET /api/v1/admin/purchasing/sellers/person-link-candidates?includeLinked=false` (الصلاحية: `Purchasing.ManageSuppliers`, `no-store`).
  - يعيد `SellerPersonLinkCandidatesReport` بالتصنيفات: `ExactPhoneSingleMatch`, `AmbiguousSharedPhone`, `NameOnlyCandidate`, `NoMatch`, `AlreadyLinked` — لا يدمج ولا يربط شيئًا تلقائيًا.
- **الربط والفصل الصريحان:**
  - `POST /api/v1/admin/purchasing/sellers/{id}/link-person` (`Purchasing.ManageSuppliers`) — الجسم: `{ personId?, createNewPerson?, rowVersion? }`. يفعّل `Person.IsSupplier = true` تراكميًا دون مساس بـ `IsCustomer`/`IsEmployee` ودون إنشاء حساب دخول أو دور، ومتكرر آمن (`idempotent`).
  - `POST /api/v1/admin/purchasing/sellers/{id}/unlink-person` (`Purchasing.ManageSuppliers`) — الجسم: `{ rowVersion }`. فصل قابل للرجوع يحفظ التاريخ ويفصل أرصدة البيع عن الشراء تمامًا بلا مقاصة.

### ب) `DEC-12` — الاستلام متعدد الدفعات وإلغاء المتبقي
- **حالات أمر الشراء (`PurchaseStatus`):** `Draft` · **`PartiallyReceived`** · `Received` · `Cancelled`.
- **نقطة الاستلام (`POST /api/v1/admin/purchasing/purchases/{id}/receive`):**
  - تقبل الآن جسمًا اختياريًا `PurchaseReceiveRequest` (`{ rowVersion?, idempotencyKey?, notes?, lines?: [{ purchaseLineId, quantity, serialNumbers? }] }`)، وتظل متوافقة تمامًا مع الاستدعاء بلا جسم (استلام كل المتبقي دفعة واحدة).
  - الدفعة المقدمة (`PaidAmount`) والمقايضة تُطبقان **مرة واحدة فقط في الدفعة الأولى** ولا تتكرران في الدفعات اللاحقة؛ وتُظهر `requiresDisbursementOnReceipt` الحاجة لصلاحية `Finance.Disburse` على الدفعة الأولى فقط.
  - إعادة إرسال نفس `idempotencyKey` تعيد نفس الدفعة دون إضافة مخزون أو حركة مالية.
  - التجميعة الكاملة (`KeepAsBuild = true`) تظل استلامًا كاملًا في دفعة واحدة (معلّق توزيع تكلفتها الجزئي للمالك).
- **إلغاء المتبقي:**
  - `POST /api/v1/admin/purchasing/purchases/{id}/cancel-remaining` (`Purchasing.CreateOrder`) — الجسم: `{ rowVersion }`. يغلق أمر الشراء `PartiallyReceived → Received` مع حفظ الدفعات والوحدات والسيريالات والمدفوعات السابقة؛ ويرفض بـ `409` (`code: "EXCESS_SETTLEMENT_ON_CANCEL_REMAINING"`) إذا تجاوز المدفوع/المقايضة قيمة `receivedTotal` (لا افتراض لقاعدة رد فائض العربون).
- **الحقول الجديدة على `PurchaseView` و`PurchaseLineView` و`PurchaseListItem`:**
  - `PurchaseLineView`: `receivedQuantity`, `cancelledQuantity`, `remainingQuantity`.
  - `PurchaseView`: `receivedTotal`, `cancelledTotal`, `returnDeductedAmount` (كلها `null` بدون `Inventory.ViewCosts`) + `cancelledRemainingAtUtc`, `cancelledRemainingByUserAccountId`, `receiptBatches: PurchaseReceiptBatchView[]` (`batchTotal`/`unitCost`/`lineTotal` `null` بدون `Inventory.ViewCosts` و`serialNumbers: []` بدون `Inventory.ViewSerials`).
  - `PurchaseListItem`: `receivedTotal` (`null` بدون `Inventory.ViewCosts`).

---

## 3. العقد الجديد المُسلَّم من الدفعة 4 (`DEC-14` رصيد الدائن وتسوية الشريك + `FUT-07` أساس عمولة القطعة المباشرة)

### أ) `DEC-14` — سجل الرصيد الدائن الفعلي للمورد (منفصل عن النقد ومديونية الفواتير)
- **`GET /api/v1/admin/purchasing/sellers/{id}/credits`** (`Purchasing.View`, `no-store`):
  - يعيد `SupplierCreditLedgerView`: `{ sellerId, availableCredit, issuedTotal, usedTotal, reversedTotal, entries: SupplierCreditEntryView[], redactedFields }`.
  - بدون `Inventory.ViewCosts`: تعود كافة المبالغ `null` (وليست `0` أبدًا) مع `redactedFields`.
- **`SellerProfileView`:** أُضيف الحقلاِن الاختياريان `availableCredit`, `usedCredit` (`null` بدون `Inventory.ViewCosts`, مُدرجان في `redactedFields`) — منفصلان تمامًا عن `totalOwed` وعن `returnTotals`.
- **`POST /api/v1/admin/purchasing/purchases/{id}/apply-credit`** (`Purchasing.PostBill`):
  - الجسم: `ApplySupplierCreditRequest` (`{ amount, rowVersion, idempotencyKey?, note? }`).
  - استخدام صريح يدوي لرصيد **نفس المورد فقط** ضد `remaining` لفاتورة مستلمة أو مستلمة جزئيًا؛ **لا خصم تلقائيًا ولا مشاركة بين موردين ولا حركة نقدية في الخزنة**.
  - يضيف على `PurchaseView`: `creditAppliedAmount` (`null` بدون `Inventory.ViewCosts`) وسجل دفع في `payments` بطريقة `CreditApplied` و`moneyAccountId: null`.
  - أخطاء منظمة: `409` مع `code: "INSUFFICIENT_SUPPLIER_CREDIT"` عند نقص الرصيد أو السباق المتزامن؛ `400` عند `amount <= 0` أو تجاوز `remaining`؛ `409` عند إعادة استخدام `idempotencyKey` على فاتورة أخرى.
- **مرتجع المورد `CreditNote` (`POST /api/v1/admin/retail/supplier-returns`):** يشترط الآن `refundAmount > 0` (`400`) ويدرج تلقائيًا حركة `Issued` في سجل الرصيد الدائن للمورد مع تعويض كامل عند الفشل، دون أي حركة نقدية.

### ب) `DEC-14` — تسوية مرتجع وحدة الشريك (تبقى واجهة الشركاء مخفية وفق `DEC-06`)
- **`GET /api/v1/admin/retail/partners/{id}/return-settlements`** (`Finance.ViewReports`, `no-store`):
  - يعيد قائمة `PartnerReturnSettlementView[]` تسجّل لكل وحدة مموّلة أُرجعت للمورد: `acquisitionCost`, `recoveredAmount`, `varianceAmount`, `settlementType`, `cashCollected` (`false` لـ `CreditNote` دائمًا!), `lossSharingEnabled`, `partnerDebtCreated` (`0` دائمًا دون قاعدة خسارة معتمدة), `priorSaleEarningReversed` (منع ازدواج عكس الربح بعد مرتجع العميل), `outcomeStatus` (`PendingCreditRealization` | `FinancingReversedPendingPayoutTiming` | `LossWithoutAgreementNoPartnerDebt` | `LossPendingOwnerSplitDecision`), `requiresOwnerDecision`.
  - يحفظ `unit.partnerId` كمرجع تاريخي دون مسحه، مع استبعاد الوحدة المرتجعة من الوحدات المموّلة غير المباعة.

### ج) `FUT-07` — أساس عمولة القطعة المباشرة والمستفيدين (الشراء نشط الآن؛ البيع والربح للـ Phases 07/09/11)
> **القواعد الحاكمة للواجهة (`A04`, `A05`, `A10`):** لا تُعرض العمولات أبدًا على المستند العام أو شاشة العميل؛ لا إنشاء تلقائي لاتفاقات؛ لا تحويل تلقائي من الاستحقاق إلى الصرف؛ إخفاء التكلفة (`!Inventory.ViewCosts`) يحجب أيضًا أساس ونسبة عمولات الشراء والربح (`basisAmount`, `ratePercent`) كـ `null` مع `redactedFields`.

- **المستفيدون (`Employee` أو `Broker` — لا ينشئون حساب دخول أو دورًا):**
  - `GET /api/v1/admin/retail/commissions/beneficiaries?includeInactive=false` (`Purchasing.View` أو `Finance.ViewReports`, `no-store`)
  - `POST /api/v1/admin/retail/commissions/beneficiaries` (`Purchasing.PostBill` أو `Finance.ManageExpenses`)
  - `PUT /api/v1/admin/retail/commissions/beneficiaries/{id}` (`Purchasing.PostBill` أو `Finance.ManageExpenses`)
- **الاتفاقات المباشرة والمعاينة قبل التأكيد (يُسمح بأكثر من اتفاق مباشر على نفس السطر/الوحدة):**
  - الأسس المعتمدة فقط (`4`): `PurchaseNetPercent` (`accrualTrigger: "OnUnitReceipt"` — نشط الآن في Phase 03 عند الاستلام الفعلي حتى لو لم يُسدّد للمورد) · `PurchaseProfitPercent` · `SaleFixedAmount` · `SaleNetPercent` (`accrualTrigger: "OnOrderCompletedAndPaid"` — تُحفظ وتُعاين الآن ويُفعَّل استحقاقها في Phases 07/09). يرفض الخادم `400` أي أساس غير معتمد.
  - `GET /api/v1/admin/retail/commissions/agreements?beneficiaryId&purchaseId&purchaseLineId&unitId&status` (`Purchasing.View` أو `Finance.ViewReports`, `no-store`)
  - `POST /api/v1/admin/retail/commissions/agreements/preview` (`Purchasing.PostBill` أو `Finance.ManageExpenses`, `no-store`) — يعيد كل الاتفاقات القائمة والمقترحة + **`totalEstimatedObligation`** لإظهار إجمالي الالتزام للمخوّل قبل التأكيد (مع حجب حقول التكلفة/الربح كـ `null` دون `Inventory.ViewCosts`).
  - `POST /api/v1/admin/retail/commissions/agreements` (`Purchasing.PostBill` أو `Finance.ManageExpenses`)
  - `POST /api/v1/admin/retail/commissions/agreements/{id}/cancel` (`Purchasing.PostBill` أو `Finance.ManageExpenses`) — الجسم: `{ rowVersion }`.
- **كشف المستفيد والصرف المالي المستقل:**
  - `GET /api/v1/admin/retail/commissions/beneficiaries/{id}/statement?agreementId&unitId&from&to&status` (`Purchasing.View` أو `Finance.ViewReports`, `no-store`) — يعيد `accruedTotal`, `paidTotal`, `reversedTotal`, `outstandingTotal`, `pendingAfterPayoutReviewTotal`, `entries[]`, `payouts[]` مع حجب `basisAmount`/`ratePercent` كـ `null` على أسس الشراء والربح بدون `Inventory.ViewCosts`.
  - `POST /api/v1/admin/retail/commissions/beneficiaries/{id}/payouts` (**`Finance.Disburse`** فقط!) — الجسم: `CommissionPayoutRequest` (`{ amount, method, moneyAccountId?, occurredOn?, reference?, note?, idempotencyKey? }`). يسجّل حركة خزنة بمصدر `CommissionPayout` ويوزّع FIFO على الاستحقاقات المفتوحة.
  - **مرتجع المورد:** يعكس تلقائيًا استحقاقات `PurchaseNetPercent` للوحدة المرتجعة فقط: قبل الصرف → `Reversed`؛ بعد الصرف → يبقي الصرف وحركة الخزنة سليمَين دون مساس بالرواتب ويسجّل قيد عكس مرتبط بحالة `ReversedAfterPayoutReview` لمراجعة المالك. مرتجع العميل لا يعكس عمولة الاستلام.

---

## 4. تحديثات Independent QA المطلوبة من Codex (19 ديسمبر 2026 — متوافقة خلفيًا بالكامل)

جميع التعديلات أدناه **متوافقة خلفيًا 100%** مع شاشات `apps/web/` الحالية (تنجح `typecheck` و`lint` و`1,089/1,089` اختبارًا و`next build` دون أي تعديل حالي في `apps/web/`). ومع ذلك، يُطلب من Codex ربط التحسينات التالية للاستفادة الكاملة من تحصين الخادم:

### أ) الحفاظ على معرّف سطور المسودة (`PurchaseLineRequest.id`) — أولوية عالية (`P03-QA-01`)
1. عند حفظ تعديل مسودة شراء (`PUT /api/v1/admin/purchasing/purchases/{id}`):
   - مرّر **`id: line.id`** لكل سطر قائم داخل مصفوفة `lines` (واترك `id` فارغًا/محذوفًا للسطور المضافة حديثًا فقط).
   - إذا حاول المستخدم حذف سطر أو تعديل (`modelName`, `condition`, `categoryId`, `productId`, `unitCost`, `quantity`) لسطر عليه اتفاق عمولة نشط، سيعيد الخادم الآن `409` مع **`code: "PURCHASE_LINE_LOCKED_BY_COMMISSION"`** وحقل **`purchaseLineId`** في `ProblemDetails`. اعرض رسالة واضحة للمستخدم (أو قيّد تعديل تلك الحقول قبل إلغاء الاتفاق).
2. عند إنشاء اتفاق عمولة من شاشة تفاصيل المسودة (`POST /api/v1/admin/retail/commissions/agreements`):
   - يُنصح بتمرير `purchaseRowVersion: purchase.rowVersion` الاختياري لضمان التزامن مع نسخة المسودة الظاهرة للمستخدم.

### ب) الترقيم الخادمي والإجماليات الكاملة والرصيد القابل للصرف في العمولات (`P03-QA-04`)
1. **`GET /api/v1/admin/retail/commissions/beneficiaries/{id}/statement`:**
   - يقبل الآن معاملات الترقيم المنفصلة: `entriesPage` (افتراضي `1`)، `entriesPageSize` (افتراضي `50`، أقصى `100`)، `payoutsPage` (افتراضي `1`)، `payoutsPageSize` (افتراضي `50`، أقصى `100`).
   - أصبحت كافة الإجماليات تُحسب من **كامل السجل على الخادم (SQL)** دون سقف 500، وأُضيفت الحقول الاختيارية التالية على `CommissionStatementView`:
     - `payableBalance`: **الرصيد الفعلي غير المفلتر القابل للصرف الآن** (استخدمه للتحقق من حد الصرف بدل `outstandingTotal` المفلتر عند تفعيل الفلاتر!).
     - `totalReversedAccrual`: إجمالي قيمة الاستحقاقات المعكوسة (`reversedTotal + pendingAfterPayoutReviewTotal`).
     - `payoutsTotalAmount`: إجمالي كل الصرف المطابق لنطاق التاريخ.
     - `entriesPage`, `entriesPageSize`, `entriesTotalCount`, `entriesHasMore`.
     - `payoutsPage`, `payoutsPageSize`, `payoutsTotalCount`, `payoutsHasMore`.
     - `totalsComplete: true` (يمكن إزالة تحذير سقف 500 في `CommissionStatement.tsx` واستبداله بأدوات الترقيم الحقيقية).
2. **ثلاث نقاط ترقيم مستقلة جديدة (تعيد `PagedResult<T>` مع `Cache-Control: no-store` وإخفاء التكلفة حسب `Inventory.ViewCosts`):**
   - `GET /api/v1/admin/retail/commissions/agreements/paged?beneficiaryId&purchaseId&purchaseLineId&unitId&status&page=1&pageSize=25`
   - `GET /api/v1/admin/retail/commissions/beneficiaries/{id}/entries?agreementId&unitId&from&to&status&page=1&pageSize=50`
   - `GET /api/v1/admin/retail/commissions/beneficiaries/{id}/payouts?from&to&page=1&pageSize=50`
   - *(النقطة القديمة `GET /commissions/agreements` محفوظة كما هي للتوافق المرحلي.)*
3. **مراجع مقروءة للقطعة والاتفاق (بدل عرض GUID خام):**
   - أُضيفت على كل من `ItemCommissionAgreementView` و`CommissionLedgerEntryView`:
     - `agreementReference` (مثل `CA-1A2B3C4D`)
     - `purchaseCode` (مثل `PO-0012`)
     - `itemCode` (عند ارتباط الوحدة بمخزون فعلي)
     - `itemName` (اسم الوحدة أو اسم موديل سطر الشراء)

### ج) فصل المصروف الفعلي عن الاستحقاق غير المصروف بعد المرتجع (`P03-QA-05`)
- على `CommissionLedgerEntryView` (لقيود `entryType === "Reversal"`):
  - `reversedPaidAmount`: الجزء المصروف فعليًا الذي يحتاج مراجعة المالك.
  - `reversedUnpaidAmount`: الجزء غير المصروف الذي أُلغي تلقائيًا.
- وعلى `CommissionStatementView`:
  - `pendingAfterPayoutReviewTotal` يعرض الآن **الجزء المصروف فعليًا فقط** (في الصرف الجزئي 400 من 1,000 يعرض `400` وليس `1,000`).
  - `reversedTotal` يعرض الجزء غير المصروف المعكوس (`600`)، و`totalReversedAccrual` يعرض الإجمالي (`1,000`).

### د) إرسال `idempotencyKey` من الواجهة ومعالجة `409 IDEMPOTENCY_KEY_CONFLICT` (`P03-QA-06`)
- أُضيف حقل `idempotencyKey?: string` الاختياري على:
  - `POST /commissions/beneficiaries` (`CommissionBeneficiaryRequest`)
  - `POST /commissions/agreements` (`ItemCommissionAgreementRequest`) — **مهم:** ولّد مفتاحًا جديدًا لكل محاولة إنشاء اتفاق جديد متعمّد (ولنفس المحاولة فقط عند إعادة الإرسال بسبب انقطاع الشبكة) حتى يتمكن المستخدم من إنشاء اتفاقين متعمدين لنفس القطعة والمستفيد!
  - `POST /commissions/agreements/{id}/cancel` (`CommissionCancelAgreementRequest`: `{ rowVersion, idempotencyKey? }`)
  - `POST /commissions/beneficiaries/{id}/payouts`, `POST /purchases/{id}/receive`, `POST /purchases/{id}/payments`, `POST /purchases/{id}/apply-credit`.
- عند إعادة استخدام مفتاح بمحتوى مختلف يعيد الخادم `409` مع `code: "IDEMPOTENCY_KEY_CONFLICT"`.

### هـ) تحسينات فلاتر الموردين والرصيد الدائن والمرتجعات (`P03-QA-10`)
- **`GET /api/v1/admin/retail/supplier-returns/units?sellerId=...&purchaseId=...&q=...`:** مرّر `sellerId` دائمًا في `SupplierReturnDialog.tsx` لمنع ظهور وحدات موردين آخرين.
- **`GET /api/v1/admin/purchasing/sellers/person-link-candidates?sellerId=...&includeLinked=...&page=...&pageSize=...`:** مرّر `sellerId` عند فتح ملف مورد واحد لتفادي مسح كافة الموردين والأشخاص.
- **`GET /api/v1/admin/purchasing/sellers/{id}/credits?page=1&pageSize=50`:** يدعم الآن الترقيم الخادمي ويعيد `page`, `pageSize`, `totalEntries` مع إجماليات كاملة (`availableCredit`, `issuedTotal`, `usedTotal`, `reversedTotal`).

---

## 5. حالة توافق `@mas/web` والقواعد المعلّقة وما ينتظر المراحل اللاحقة
- **تحقق القراءة فقط على `@mas/web` بعد Independent QA (دون أي تعديل في `apps/web/`):** `npm run typecheck -w @mas/web` (`0` أخطاء) · `npm run lint -w @mas/web` (`0` تحذيرات/أخطاء) · `npm test -w @mas/web` (**`1089/1089 PASSED`**) · `npm run build -w @mas/web` (ناجح — 125/125 صفحة).
- **قواعد فرعية معلّقة لقرار المالك (لم تُفترض برمجيًا — راجع `independent-qa/06-remaining-decisions.md`):**
  1. `DEC-12`: آلية تسوية فائض العربون/المقايضة عند `cancel-remaining` (`EXCESS_SETTLEMENT_ON_CANCEL_REMAINING`)، وتوزيع تكلفة أجزاء التجميعة عند الاستلام الجزئي (`KeepAsBuild`).
  2. `DEC-14`: معادلة تقاسم خسارة مرتجع الشريك عند `LossSharingEnabled = true` (`LossPendingOwnerSplitDecision`) وتوقيت رد رأس مال الوحدة المرتجعة للشريك (`FinancingReversedPendingPayoutTiming`).
  3. `FUT-07`: آلية تسوية/تحصيل العمولات المصروفة فعليًا بعد المرتجع (`ReversedAfterPayoutReview`)؛ لا خصم تلقائيًا من الراتب ولا مقاصة.
  4. `P03-QA-01`: تأكيد سياسة منع تعديل `UnitCost`/`Quantity` لسطر عليه اتفاق عمولة نشط قبل إلغاء الاتفاق.
- **ما ينتظر المراحل اللاحقة (خارج Phase 03):**
  - **Phase 07 & 09:** تفعيل استحقاق `PurchaseProfitPercent` و`SaleFixedAmount` و`SaleNetPercent` عند اكتمال الطلب + التحصيل الكامل معًا (مع منع الاستحقاق عند العربون/التحصيل الجزئي/الإعفاء)، وعكس عمولات البيع والربح عند مرتجع العميل، وربط `FUT-01` في بحث عملاء الكاشير وكشوف الطرفين.
  - **Phase 11:** تقارير الربحية الشاملة دون ازدواج حساب مصروف العمولة عند الاستحقاق ثم عند الصرف.
