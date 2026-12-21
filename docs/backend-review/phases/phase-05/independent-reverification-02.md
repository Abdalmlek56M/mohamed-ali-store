# إعادة التحقق المستقل الثانية بعد `repair-02` — Phase 05 Independent Re-Verification 02

- **المرحلة:** Phase 05 — التحقق المستقل النهائي بعد دفعة الإصلاح الثانية `repair-02` (`P05-REVERIFY-01` و`P05-REVERIFY-02` ضمن `P05-FIN-03`)
- **المراجع المستقل:** Neon High *(محادثة مستقلة تمامًا عن جلسة `repair-02`)*
- **التاريخ:** 2026-12-19
- **الحكم النهائي:** **`FIXED` (`NOT VERIFIED` — تأكيد الإغلاق المستقل الكامل لـ `P05-REVERIFY-01` و`P05-REVERIFY-02`، وإيقاف `VERIFIED` بسبب اكتشاف وإثبات مانع تزامن مالي واحد `P05-REVERIFY-03` [`40P01: deadlock detected → HTTP 500`] بين `ReturnService.InspectReturnAsync` و`CommissionService.PayoutBeneficiaryAsync`؛ تسليم دليل جراحي محدد إلى Neon Extra لدفعة `repair-03`؛ `NO-GO` لـ Phase 06 وبانتظار موافقة المالك؛ لا اعتماد للواجهة أو جاهزية النشر)**

> **ملخص تنفيذي سريع:**
> - **مُغلَقان ومُتحقَّق منهما مستقلًا (`VERIFIED`):**
>   1. **`P05-REVERIFY-01` (`PASS`):** المرتجع الجزئي والكامل واليدوي (بما فيه `refund = 0`) قبل إكمال الطلب، المرتجع المرفوض (`Rejected`) قبل وبعد الإكمال، تأجيل `PendingInspection` وقت الإكمال واستحقاقه الذري عند الرفض، والطلب المعفى (`Waived`).
>   2. **`P05-REVERIFY-02` (`PASS`):** منع التجديد التلقائي لاتفاق `SaleFixedAmount` عند إعادة البيع قبل الصرف وبعد الصرف الكامل والجزئي وبعد المرتجع قبل الإكمال وبعد الطلب المعفى، تعدد الوحدات ودفعات الاستلام (`DEC-12`) على سطر شراء واحد، الاتفاقات الجديدة الصريحة والمستقلة (لنفس المستفيد ومستفيدين مختلفين)، تساوي التوقيتات على ساعة مجمّدة، ترتيب إكمال الطلبات المتقاطعة، البيانات التاريخية السابقة لـ `repair-02`، وصحة الأرصدة والعمولات الأخرى والسياسات `P05-FIN-01` و`P05-FIN-02`.
> - **المانع المالي الوحيد المكتشَف والمُثبَت عمليًا على PostgreSQL 17 (يُوقف `VERIFIED`):**
>   - **`P05-REVERIFY-03` [`HIGH / FINANCIAL CONCURRENCY BLOCKER — 40P01 Deadlock → HTTP 500`]:** دورة أقفال AB / BA متعاكسة غير مرصودة في `repair-02.md §2.3` بين `ReturnService.InspectReturnAsync` (`money_accounts` عبر `MoneyLedger.PostOutAsync` ثم `commission_beneficiaries` عبر `ReverseSaleFixedForCustomerReturnInTxAsync`) و`CommissionService.PayoutBeneficiaryAsync` (`commission_beneficiaries` ثم `money_accounts` عبر `MoneyLedger.PostOutAsync`) عند تزامن فحص مرتجع عميل مع صرف عمولة للمستفيد من نفس الحساب النقدي (`Cash`). تكرر الاستثناء **`Npgsql.PostgresException: 40P01: deadlock detected`** (`HTTP 500 InternalServerError`) عمليًا في **`4 / 4`** جولات تشغيل مستقلة.

---

## 1. خط الأساس، العزل التام، والالتزام بالقيود

| البند | القيمة الفعلية المرصودة |
|---|---|
| **الفرع و`HEAD`** | `codex/fix-store-delivery` · `HEAD = a0b2fe16adf78f002da0e19d2c29625e2c1a56cd` |
| **التحقق من ملفات `repair-02`** | مطابقة `SHA-256 100%` (`5/5`) بين المستودع والنسخة المؤقتة لملفات `CommissionRules.cs`, `CommissionService.cs`, `ReturnService.cs`, `CommissionRulesTests.cs`, `Phase05RepairTests.cs`، ومراجعة `git diff -- src/Modules/Retail/Features/Sales/ReturnService.cs` (`GIT_DIFF_CHECK_EXIT = 0`). |
| **نسخة العمل المؤقتة المعزولة** | نُسخت الملفات الحالية (`src/`, `tests/`, `packages/api-client/`, `brand/` وملفات الجذر دون `.env` أو `.git` أو `apps/web/`) إلى `%TEMP%\neon-p05-reverify02\work`؛ أُضيفت حالات التحقق المستقل الجديدة داخل النسخة المؤقتة فقط، ثم أُزيلت بالكامل (`TempDirExists=False`). |
| **عزل PostgreSQL 17 والحاويات** | Docker Desktop `29.9.2` بحاويات `postgres:17-alpine` مؤقتة جديدة لكل تشغيل عبر `Testcontainers` وتُحذَف تلقائيًا. قاعدة المتجر `mohamedalistore-postgres-1` (`127.0.0.1:5543`) وحاوية Codex المحلية (`codex-mas-commission-02-1912` على `15741`) لم تُلمسا إطلاقًا (`0` استعلامات/ترحيلات/أوامر عليهما)، و`0` حاويات اختبار متبقية بعد التنظيف. |
| **العمليات المحظورة (التزام 100%)** | `0` تعديل في `src/` أو `tests/` أو `packages/` أو `apps/web/` أو ملفات Codex أو تقارير Phase 05 السابقة (`independent-qa.md`, `repair-01.md`, `independent-reverification.md`, `repair-02.md`) · `0` Commit / Push / Deploy · `0` لمس لقاعدة المتجر `5543`. |

---

## 2. مصفوفة التحقق المستقل للمحاور العشرة المطلوبة

| # | المحور المطلوب التحقق منه | دليل التنفيذ المستقل (`Phase05IndependentReverification02Tests` + مراجعة الكود) | الحكم |
|---|---|---|---|
| **1** | **المرتجع الجزئي والكامل قبل إكمال الطلب** | `IndepRV02_01`: إعادة إنتاج مستقلة لـ `P05-REVERIFY-01` (`Reverify_06a` → `50.00` للوحدة الباقية فقط، `0` للوحدة المرتجَعة، `0` عكس) + مرتجع يدوي كامل مرتبط بالطلب بـ `refund = 0` يُبقي `PaymentStatus = Paid` (`Complete 200` → `0` استحقاق، `0` عكس) + تأكيد `Phase05RepairTests` للمرتجع الكلي بـ `Refunded (409)` وبطلب توصيل (`DeliveryFee > 0` → `0`). | **`PASS`** |
| **2** | **المرتجع المرفوض وأهلية العمولة** | `IndepRV02_01` + `IndepRV02_04`: طلب مختلط (`U1 Inspected` + `U2 PendingInspection` ← إكمال `0` ← رفض `U2` بعد الإكمال ← استحقاق `50` لـ `U2` ذريًا و`0` لـ `U1`) + تتابع مرتجعَين على نفس الوحدة (`Ret1 Rejected` قبل الإكمال + `Ret2 PendingInspection` قبل الإكمال ← رفض بعد الإكمال ← استحقاق واحد `50` بلا تكرار) + طلب معفى (`Waived`) مع `PendingInspection` ← رفض بعد الإكمال ← يبقى `0` + رفض مرتجع على إعادة بيع باتفاق صريح جديد ← استحقاق `45`. | **`PASS`** |
| **3** | **إعادة البيع قبل وبعد صرف العمولة السابقة** | `IndepRV02_02` + `Phase05RepairTests`: إعادة إنتاج مستقلة لـ `P05-REVERIFY-02` (`Reverify_06b`: قبل الصرف → `0` استحقاق جديد وتأكيد تحوّل الاتفاق الأصلي إلى `Cancelled` عبر API) + بعد **الصرف الكامل** (`50/50` → `Paid=50, PendingReview=50, Reversed=0, Payable=0` والخزنة تخصم رد العميل `1000` فقط بلا مساس بصرف الـ `50` → إعادة البيع `0` جديد) + بعد **الصرف الجزئي** (`30/75` → `Reversed=45, PendingReview=30, Payable=0` → إعادة البيع `0` جديد). | **`PASS`** |
| **4** | **إعادة بيع وحدة أُرجعت قبل نشوء استحقاق سابق** | `IndepRV02_02` + `IndepRV02_04`: مرتجع قبل إكمال الطلب (`0` قيود عمولة سابقة) ثم إعادة بيع → `0` + مرتجع بعد طلب مكتمل معفى (`Completed + Waived`, `0` قيود عمولة سابقة) على اتفاق وحدة **واتفاق سطر شراء معًا** ثم إعادة بيع بطلب مدفوع ومكتمل → `0` لكليهما! | **`PASS`** |
| **5** | **الاتفاق الجديد الصريح والاتفاقات المستقلة** | `IndepRV02_03`: بعد إرجاع `U1` إنشاء **ثلاثة** اتفاقات وحدة جديدة صريحة ومستقلة (`40` و`15` لنفس المستفيد `rep1`، و`25` لمستفيد ثانٍ `rep2`) → تستحق الثلاثة بالكامل (`55` بقيدَين + `25` بقيد) دون أي استحقاق لاتفاقَي سطر الشراء، ثم عند مرتجع ثالث تُعكس وتُغلق الثلاثة (`Cancelled`) ولا يتجدد أيٌّ منها في البيع الرابع (`0`). | **`PASS`** |
| **6** | **تعدد الوحدات داخل سطر شراء واحد** | `IndepRV02_03` + `Phase05RepairTests`: سطر شراء واحد بـ `4` وحدات واستلام جزئي على **دفعتَين `DEC-12`** (`2` ثم `2`) مع اتفاقَي سطر شراء (`50` قبل المرتجع و`60` أُضيف **بعد** مرتجع `U1`) → إرجاع `U1` يُبقي اتفاق سطر الشراء نشطًا للوحدات الأخرى، وعند بيع `U1 + U3` معًا تحصل `U3` غير المرتجَعة على `50 + 60 = 110` بينما تحصل `U1` المرتجَعة على `0` من كلا اتفاقَي سطر الشراء. | **`PASS`** |
| **7** | **ترتيب الأحداث وتساوي التوقيتات وتأثيرها على أهلية الاتفاق الجديد** | `IndepRV02_04`: (أ) **تساوي التوقيتات على ساعة مجمّدة `T`:** `A_old (50)` ← فحص `Ret1` عند `T` (`A_old` يُغلق `Cancelled`) ← إنشاء `A_new (40)` عند نفس `T` (`CreatedAtUtc == InspectedAtUtc`) ← إعادة بيع عند `T` ← يستحق `A_new (40)` فقط و`0` لـ `A_old`. (ب) **تقاطع ترتيب إكمال الطلبات:** `Order1 (U1+U2)` غير مكتمل ← إرجاع `U1` ← اتفاق جديد `A_new (45)` ← إعادة بيع `U1` في `Order2` وإكمال `Order2` **أولًا** (`45`) ← إكمال `Order1` **ثانيًا** ← `Order1` يستبعد `U1` ويستحق `U2 (50)` فقط. | **`PASS`** |
| **8** | **تزامن الإتمام والتحصيل والفحص وإعادة المحاولة** | **نجح جزئيًا (`Complete+Inspect`, `Complete+Reject`, `Inspect+Reject`, `Complete×2`, وتداخل التحصيل الجزئي في `IndepRV02_05` و`Phase05RepairTests`):** ذرية تامة وصفر تكرار. **وأخفق في تزامن الفحص مع الصرف (`IndepRV02_06`):** دورة أقفال حتمية **`40P01: deadlock detected → HTTP 500`** بين `ReturnService.InspectReturnAsync` و`CommissionService.PayoutBeneficiaryAsync` (انظر المانع **`P05-REVERIFY-03`** أدناه). | **`FAIL (BLOCKER: P05-REVERIFY-03)`** |
| **9** | **صحة الرصيد والصرف والتسويات وعدم تكرار القيود** | `IndepRV02_01..05`: فحص المتطابقات المحاسبية في كل حالة: `AccruedTotal == PaidTotal + OutstandingTotal + ReversedTotal`، `PaidTotal == PayoutsTotalAmount`، `OutstandingTotal == PayableBalance`، `TotalReversedAccrual == ReversedTotal + PendingAfterPayoutReviewTotal`، عزل `PendingAfterPayoutReview (30)` دون مقاصة تلقائية من اتفاق جديد (`40`)، وتكرار الصرف بنفس `IdempotencyKey` (`15`) دون سحب نقدي مزدوج. | **`PASS`** |
| **10** | **عدم تأثر العمولات الأخرى والسياسات المالية المعتمدة والبيانات التاريخية** | `IndepRV02_04` + `IndepRV02_05`: (أ) محاكاة صفوف تاريخية سابقة لـ `repair-02` (اتفاق وحدة قديم بقي `Active` بـ `CreatedAtUtc < InspectedAtUtc` مع قيد دفتر تاريخي سابق) → الاتفاق القديم محجوب (`0`) والقيد التاريخي محفوظ بلا مساس. (ب) طلب مشترك يجمع `P05-FIN-01` (شريك `40%` على عرض بخسارة `900 < 1000` → نصيب الشريك `0` و`0` تسويات) + `P05-FIN-02` (رفض رد `901` بـ `400` وقبول `900`) + `SaleFixedAmount (50 → -50)` + `PurchaseNetPercent (20` بلا عكس عند مرتجع العميل) + بقاء `SaleNetPercent` و`PurchaseProfitPercent` عند `0`. | **`PASS`** |

---

## 3. توثيق المانع المالي المُثبَت (`P05-REVERIFY-03`)

### **`P05-REVERIFY-03` [`HIGH / FINANCIAL CONCURRENCY BLOCKER — Deadlock 40P01 → HTTP 500`]**

- **الموضع الدقيق في الكود:**
  - `src/Modules/Retail/Features/Sales/ReturnService.cs:270-275` (`InspectReturnAsync`)
  - `src/Modules/Retail/Features/Commissions/CommissionService.cs:1014-1061` (`PayoutBeneficiaryAsync`)
  - بالتفاعل مع `src/Modules/Retail/Features/Money/MoneyLedger.cs:52, 66` (`PostOutAsync` ← `SELECT 1 FROM money_accounts WHERE id = {0} FOR UPDATE`)
- **الادعاء المخالَف في `repair-02.md §2.3`:** نصّ `repair-02.md §2.3` على أن `PayoutBeneficiaryAsync` تقفل `commission_beneficiaries` فقط وأن «لا توجد أي دورة أقفال متعاكسة»، لكنه أغفل أن `MoneyLedger.PostOutAsync` يقفل صف `money_accounts` بـ `FOR UPDATE`.
- **السبب الجذري (دورة أقفال AB / BA حتمية):**
  1. **المعاملة 1 — `ReturnService.InspectReturnAsync`** (عند `entity.RefundAmount > 0`):
     - `order_returns FOR UPDATE` (سطر `233`)
     - `store_orders FOR UPDATE` (سطر `245`)
     - **`money_accounts FOR UPDATE`** عبر `MoneyLedger.PostOutAsync` (**سطر `271`** — الافتراضي `Cash`)
     - `partners FOR UPDATE` عبر `PartnerEarningsPosting.ReverseForReturnAsync` (سطر `274`)
     - **`commission_beneficiaries FOR UPDATE`** عبر `CommissionService.ReverseSaleFixedForCustomerReturnInTxAsync` (**سطر `275`** ← `CommissionService.cs:889`)
     - `item_commission_agreements FOR UPDATE` (سطر `979`)
  2. **المعاملة 2 — `CommissionService.PayoutBeneficiaryAsync`**:
     - **`commission_beneficiaries FOR UPDATE`** (**سطر `1014`**)
     - **`money_accounts FOR UPDATE`** عبر `MoneyLedger.PostOutAsync` (**سطر `1058`** — نفس حساب `Cash`)
- **خطوات إعادة الإنتاج والأدلة المرصودة (`IndepRV02_06` على PostgreSQL 17 معزول):**
  1. وحدة `U1` عليها اتفاق `SaleFixedAmount = 50` لمستفيد `B1`، بيع وتحصيل وإكمال (`Completed + Paid`) ← رصيد مستحق `50`.
  2. فتح مرتجع عميل `Ret1` بقيمة استرداد `1000` (على حساب `Cash` الافتراضي).
  3. إطلاق طلبين متزامنَين عبر `Task.WhenAll`:
     - `POST /api/v1/admin/retail/commissions/beneficiaries/{B1}/payouts` بمبلغ `50` من نفس حساب `Cash`.
     - `POST /api/v1/admin/retail/returns/{Ret1}/inspect` (`Condition = New`, يسترد `1000` من نفس حساب `Cash`).
  4. **النتيجة الفعلية المرصودة (تكررت في `4 / 4` جولات، وتُصيب إما `InspectReturn` أو `PayoutBeneficiary`):**
     ```text
     [ERR] Unhandled request exception.
     Npgsql.PostgresException (0x80004005): 40P01: deadlock detected
       SqlState: 40P01 | MessageText: deadlock detected | File: deadlock.c | Routine: DeadLockReport
     HTTP 500 InternalServerError
     ```
- **الإصلاح الجراحي المطلوب (لـ Neon Extra في دفعة `repair-03` قصيرة ومحصورة):**
  1. في `src/Modules/Retail/Features/Sales/ReturnService.cs` داخل `InspectReturnAsync`: نقل استدعاء `if (entity.RefundAmount > 0) await MoneyLedger.PostOutAsync(...)` إلى **ما بعد** `PartnerEarningsPosting.ReverseForReturnAsync` و`CommissionService.ReverseSaleFixedForCustomerReturnInTxAsync` (مباشرة قبل `await db.SaveChangesAsync(...)`).
     - بذلك يصبح ترتيب الأقفال العام موحّدًا وخاليًا من أي دورة عبر كامل المعاملات:
       `order_returns` → `store_orders` → `partners` → `commission_beneficiaries` → `item_commission_agreements` → `money_accounts`.
     - كما يغلق هذا النقل في الخطوة ذاتها أي دورة أقفال محتملة بين `partners` و`money_accounts` عند تزامن فحص المرتجع مع صرف شريك.
  2. إضافة اختبار تزامن PG17+HTTP دائم في `tests/HardwareStore.Api.Tests/Phase05RepairTests.cs` (`Task.WhenAll(PayoutBeneficiaryAsync, InspectReturnAsync)` على نفس الحساب النقدي `Cash` عبر عدة تكرارات متتالية، مثل `5–8` دورات) يتحقق من:
     - `0` حالات `500 InternalServerError` و`0` أخطاء `40P01`.
     - تطابق المتطابقات المحاسبية والرصيد النقدي في كلتا النتيجتين (`Payout 201 + ReversedAfterPayoutReview` أو `Inspect 200 + Payout 400`).

---

## 4. نتائج البناء والعقد والانحدار والتحقق المستقل (معزول تمامًا)

> **تصريح شفافية النطاق:** جولة التحقق هذه استندت إلى الأدلة السابقة لـ `independent-reverification.md` و`repair-02.md` للأجزاء غير المتأثرة بتعديلات `repair-02` (`PC Builder`, `Offers`, `Coupons`, `StoreSettings`, `Identity`, `Phase 04`)، وأعادت تنفيذ البناء النظيف والعقد والعميل وجميع حزم الوحدة والحراس (`Batch A`) وحزم Phase 05 والانحدار المشترك (`27` فئة مستودع = **`443 / 443 UNIQUE PASS`**) بالإضافة إلى **`6` اختبارات تحقق مستقل جديدة** داخل النسخة المؤقتة (`5 PASS, 1 FAIL` لإثبات `P05-REVERIFY-03`).

| الفحص / المجموعة | النطاق / الفئات | النتيجة الفعلية | المدة |
|---|---|---|---|
| **البناء النظيف المعزول** | `dotnet build HARDWARE_STORE.slnx --no-incremental` داخل `%TEMP%\neon-p05-reverify02\work` | **PASS (`0 Warning(s), 0 Error(s)`)** | `44.19s` |
| **اكتشاف xUnit** | `HardwareStore.Api.Tests.dll --list` (قبل إضافة حالات التحقق المؤقتة) | **`1,564` حالة فريدة (`157` فئة؛ `+5` من `repair-02`، `0` محذوف)** | — |
| **عقد OpenAPI (`ApiContractTests`)** | `1` فئة (بلا `UPDATE_API_CONTRACT`) | **`4 / 4 PASS`** (`0 Failed, 0 Skipped`) | `5.94s` |
| **عميل API (`@mas/api-client` — قراءة فقط، مفصول)** | `openapi-typescript 7.13.0` (مؤقت) + `SHA-256` + `tsc --noEmit` + `node --test` | **`SCHEMA_MATCH=True`** (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) · **`tsc exit 0`** · **`5 / 5 PASS`** | `231.38ms` |
| **Batch A — وحدة وحراس** | `17` فئة (تضم `CommissionRulesTests 11/11`, `OrderRulesTests 80/80`, `PartnerRulesTests 23/23`, `ApiErrorCatalogTests 6/6`, ...) | **`341 / 341 PASS`** (`0 Failed, 0 Skipped`) | `1.42s` |
| **حزم الإصلاح والعمولات المباشرة (PG17)** | `Phase05RepairTests (11)` + `SupplierCreditPartnerAndCommissionTests (4)` | **`15 / 15 PASS`** (`0 Failed, 0 Skipped`) | `101.26s` |
| **حزم التحقق المستقل السابقة (PG17)** | `Phase05IndependentCoreQaTests (7)` + `Phase05IndependentFlowAndDownstreamQaTests (5)` | **`12 / 12 PASS`** (`0 Failed, 0 Skipped`) | `81.88s` |
| **انحدار التأثير المشترك (PG17)** | `5` فئات: `SalesPostgreSqlTests (39)`, `PartnerPostgreSqlTests (11)`, `BusinessReconciliationPostgreSqlTests (7)`, `RetailAuthorizationMatrixTests (8)`, `Phase05AddendumPostgreSqlTests (6)` | **`71 / 71 PASS`** (`0 Failed, 0 Skipped`) | `232.81s` |
| **إجمالي حزم المستودع المُعاد تشغيلها** | **`27` فئة** (`4` عقد + `341` وحدة/حراس + `98` PG17 تكامل) | **`443 / 443 UNIQUE PASS`** (`0 Failed, 0 Skipped, 0 Errors`) | — |
| **حالات التحقق المستقل الجديدة (مؤقتة بالنسخة المعزولة فقط)** | `Phase05IndependentReverification02Tests` (`6` حالات PG17+HTTP شاملة للمحاور الـ 10) | **`5 PASS, 1 FAIL`** (`IndepRV02_01..05 PASS`; **`IndepRV02_06 FAIL`** — إثبات `P05-REVERIFY-03`: `40P01: deadlock detected → HTTP 500`) | `59.46s` |
| **نظافة التنظيف والعزل** | حذف `%TEMP%\neon-p05-reverify02` + `git diff --check` + `docker ps` | **`TempDirExists=False`** · **`GIT_DIFF_CHECK_EXIT=0`** · `0` حاويات اختبار متبقية · قاعدة المتجر `5543` غير ملموسة | — |

---

## 5. ما استند إلى الأدلة السابقة وما بقي خارج النطاق

1. **الفئات غير المتأثرة بتعديلات `repair-02` (`CommissionRules`/`CommissionService`/`ReturnService`):** اعتمدت على الأدلة الكاملة الموثقة في `independent-reverification.md` و`repair-02.md` (`582/582 UNIQUE PASS` عبر `44` فئة) لكل من `PC Builder` و`Offers` و`Coupons` و`StoreSettings` و`Identity/StepUp/Audit` و`Phase 04`.
2. **الواجهة الأمامية (`apps/web/`), جاهزية النشر, واختبارات الحمل:** خارج النطاق ومحظور لمسها هنا (**لا اعتماد للواجهة أو جاهزية النشر**).
3. **القيود والملاحظات المؤجلة السابقة:** تبقى كما هي بلا تغيير (`P05-FIN-01` غياب نموذج الاتفاق الصريح، `P05-REV-OBS-01`، `P05-QA-OBS-01`، `P05-COORD-01`، `P08-TEST-01`، وقرارات Phase 03 الفرعية المفتوحة).

---

## 6. الحكم النهائي والخطوة التالية

- **الحكم المعتمد لـ Phase 05 بعد `repair-02`:** **`FIXED` (`NOT VERIFIED` — `NO-GO` لـ Phase 06).**
  - **`P05-REVERIFY-01`:** **`VERIFIED` (مُغلَق بالكامل).**
  - **`P05-REVERIFY-02`:** **`VERIFIED` (مُغلَق بالكامل).**
  - **`P05-REVERIFY-03`:** **`OPEN / BLOCKER`** — دورة أقفال `40P01 → 500` بين `ReturnService.InspectReturnAsync` و`CommissionService.PayoutBeneficiaryAsync` على `money_accounts`.
- **الخطوة التالية الإلزامية:**
  1. دفعة إصلاح قصيرة جدًا (`repair-03`) من **Neon Extra** لنقل `MoneyLedger.PostOutAsync` داخل `ReturnService.InspectReturnAsync` إلى ما بعد `PartnerEarningsPosting.ReverseForReturnAsync` و`CommissionService.ReverseSaleFixedForCustomerReturnInTxAsync` + إضافة اختبار تزامن PG17 متكرر لـ `PayoutBeneficiaryAsync` ↔ `InspectReturnAsync`.
  2. جولة تحقق مستقل سريعة ومحدّدة لإغلاق `P05-REVERIFY-03` وإصدار **`VERIFIED`** لـ Phase 05، **ثم انتظار موافقة المالك الصريحة قبل أي بدء لـ Phase 06**.
