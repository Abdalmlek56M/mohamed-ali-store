# إعادة التحقق المستقل الثالثة بعد `repair-03` — Phase 05 Independent Re-Verification 03

- **المرحلة:** Phase 05 — التحقق المستقل النهائي بعد إصلاح `repair-03` (`P05-REVERIFY-03` ضمن `P05-FIN-03`)
- **المراجع المستقل:** Neon High *(محادثة مستقلة تمامًا عن جلسة `repair-03` التي نفّذها Codex بتكليف المالك)*
- **التاريخ:** 2026-12-19
- **الحكم النهائي:** **`VERIFIED` لنطاق الباك إند وعقد API و`@mas/api-client` في Phase 05** *(أُثبت مستقلًا إغلاق **`P05-REVERIFY-03`** بالكامل مع بقاء **`P05-REVERIFY-01`** و**`P05-REVERIFY-02`** وجميع بنود Phase 05 مغلقة دون أي مانع موثّق؛ **توقف تام قبل Phase 06 بانتظار إذن المالك الصريح**؛ لا يشمل هذا الحكم اعتماد الواجهة الأمامية `apps/web/` أو جاهزية النشر أو اختبارات الحمل)*

> **ملخص تنفيذي سريع:**
> - **إغلاق **`P05-REVERIFY-03`** (`VERIFIED`):** تم توحيد ترتيب الأقفال داخل `ReturnService.InspectReturnAsync` (`order_returns` → `store_orders` → `warranties` → `partners` → `commission_beneficiaries` → `item_commission_agreements` → `money_accounts`) ليتطابق مع `CommissionService.PayoutBeneficiaryAsync` (`commission_beneficiaries` → `money_accounts`) و`PartnerLedgerService.PayoutAsync` (`partners` → `money_accounts`) داخل نفس المعاملة، مع تراجع ذري كامل لكل الآثار عند عدم كفاية الرصيد (بما فيها ما يُفرَغ داخل المعاملة بواسطة `PartnerEarningsPosting.ReverseForReturnAsync`).
> - **التحقق المستقل المعزول (`Phase05IndependentReverification03Tests` — مؤقت بالنسخة المعزولة فقط، منفصل عن اختبار Codex):** **`6 / 6 PASS`** (`50.10s`, **`0`** `40P01`, **`0`** `deadlock detected`, **`0`** `HTTP 500`):
>   - إعادة إنتاج `IndepRV02_06` بلا بوابة اصطناعية عبر جلستين مستقلتين (`8` جولات متتالية): **`8 / 8` تداخل فعلي مُثبَت**، `0` deadlocks.
>   - إثبات السبق في الاتجاهين مع التحقق المباشر من طابور انتظار `pg_locks` (`money_accounts` + `commission_beneficiaries`) وبوجود ضمان + شريك + عمولة + مخزون وإعادة المحاولة: **`2 / 2 PASS`**.
>   - إثبات فشل الرد لعدم كفاية الرصيد (`409`) مع تراجع 100% للضمان ونصيب الشريك وتسوية الشريك (`PartnerAdjustment` المفرَّغة داخل المعاملة) والمخزون والطلب والمرتجع والعمولة والاتفاق، ثم إعادة المحاولة بعد تغذية الرصيد دون أي تكرار (في حالتَي بعد الصرف وقبل الصرف): **`PASS`**.
>   - إثبات حالة المرتجع بدون مبلغ استرداد (`refundAmount = 0`) منفردة مع رصيد خزنة `0` ومتزامنة مع صرف `50` (`5 / 5` تداخل فعلي): **`PASS`**.
>   - إثبات تزامن صرف الشريك (`80`) مع فحص المرتجع (`1000`) على نفس الخزنة (`4 / 4` تداخل فعلي، `0` deadlocks): **`PASS`**.
> - **اختبارات المستودع المُعاد تشغيلها في النسخة المعزولة (`19` فئة):**
>   - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s), 0 Error(s)`, `13.77s`)** · الاكتشاف: **`1,567` حالة فريدة** (`1,564` سابقة + `3` حالات `P05_REVERIFY_03` جديدة؛ `0` محذوف أو مُضعَف).
>   - `Phase05RepairTests.P05_REVERIFY_03` (اختبار Codex — تشغيل منفرد): **`3 / 3 PASS`** (`30.05s`, `0` `40P01` / `0` `500`).
>   - `18` فئة نطاق وارتدادات وعقد: **`295 / 295 UNIQUE PASS`** (`Batch 1: 182/182` شاملة `ApiContractTests 4/4` + `Batch 2: 36/36` شاملة `Phase05RepairTests 14/14` + `Batch 3: 77/77`).
>   - `WarrantyPostgreSqlTests`: **`18 / 19 PASS`**, فشل واحد مطابق تمامًا للبند القديم الموثّق **`P08-TEST-01`** (`WarrantyTests.cs:173` — تكرار السيريال `SN-SHARED-9` السابق من Phase 03 ومؤجّل لـ Phase 08).
>   - `@mas/api-client` (قراءة فقط، بلا تعديل): `schema.d.ts` `SHA-256` مطابق 100% (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) · `tsc --noEmit` (`exit 0`) · `node --test` (`5 / 5 PASS`, `166.62ms`).

---

## 1. خط الأساس، العزل التام، والالتزام بالقيود

| البند | القيمة الفعلية المرصودة |
|---|---|
| **الفرع و`HEAD`** | `codex/fix-store-delivery` · `HEAD = a0b2fe16adf78f002da0e19d2c29625e2c1a56cd` (مع تضمين كافة التعديلات المحلية والملفات غير المتتبعة في النسخة المعزولة). |
| **مطابقة `SHA-256` بين المستودع والنسخة المعزولة (`5/5`)** | `ReturnService.cs`: `29EB2F7ED85C3D7156B90F53BAFEEECF5DDA28D10FC064988A1479E4BB15F36B`<br>`CommissionService.cs`: `9C8DDDD296670F32A25731D9355EF868C49C4C19B757E2288CE12996FBE4E284`<br>`MoneyLedger.cs`: `A2A6DE7599833DF5D865C195DEA841B20B641E9705527628436654D1029DB717`<br>`Phase05RepairTests.cs`: `DCDC3F87AF95BCD4B811F3AAC58451AB1AB63AA0906F8B4BBCC9B5A9F237AA08`<br>`openapi.v1.json`: `EDAEEB9C1322A6492753DA9090305C7A6EE7ADBFA794ADA143B85DA3552BC7E0` |
| **نسخة العمل المؤقتة المعزولة** | نُسخت الشجرة المحلية الكاملة (`src/`, `tests/`, `packages/api-client/`, `brand/`, `docs/`, `.config/`, `HARDWARE_STORE.slnx`, `Directory.Build.props`, `.editorconfig` دون `.git`/`.env`/`apps/web`/`App_Data`/`bin`/`obj`) إلى `%TEMP%\neon-p05-reverify03\work`؛ أُضيفت حالات التحقق المستقل داخل النسخة المؤقتة وحدها ثم حُذفت قبل تشغيل حزم المستودع، ثم أُزيل مجلد `%TEMP%\neon-p05-reverify03` بالكامل بعد الانتهاء (`TempDirExists=False`). |
| **عزل PostgreSQL 17 والحاويات** | Docker Desktop `29.9.2` بحاويات `postgres:17-alpine` مؤقتة جديدة عبر `Testcontainers` تُحذَف تلقائيًا. قاعدة المتجر `mohamedalistore-postgres-1` (`127.0.0.1:5543`) لم تُلمس إطلاقًا (`0` استعلامات/ترحيلات/أوامر)، ولا توجد أي حاوية اختبار متبقية بعد التنظيف. |
| **الالتزام بالقيود المحظورة (`100%`)** | `0` تعديل في `src/`, `tests/`, `packages/`, `apps/web/`, `docs/delivery-checkpoint.md`, أو تقارير Phase 05 السابقة (`independent-qa.md`, `repair-01.md`, `independent-reverification.md`, `repair-02.md`, `independent-reverification-02.md`, `repair-03.md`) · `0` Commit / Push / Deploy / ترحيلات على المتجر · التعديلات الدائمة محصورة في `docs/backend-review/` فقط. |

---

## 2. مراجعة الكود وترتيب الأقفال داخل المعاملات (`Lock Ordering Audit`)

بمراجعة `git diff -- src/Modules/Retail/Features/Sales/ReturnService.cs` ومراجعة المسارات المتداخلة (`ReturnService.cs:224-291`, `CommissionService.cs:871-1084`, `PartnerEarningsPosting.cs:118-184`, `PartnerPayouts.cs:12-38`, `PartnerLedgerService.cs:56-77`, `PartnerCapitalService.cs:30-47`, `WarrantyRegistry.cs:46-50`, `MoneyLedger.cs:48-67`, `OrderStatusService.cs:315-346`):

1. **الترتيب العالمي الموحّد للأقفال بعد `repair-03`:**
   `order_returns` → `store_orders` → (`inventory_units` / `assemblies` / `warranties`) → `partners` *(مرتبة تصاعديًا بـ `id`)* → `commission_beneficiaries` *(مرتبة تصاعديًا بـ `id`)* → `item_commission_agreements` *(مرتبة تصاعديًا بـ `id`)* → `money_accounts`.
2. **اتساق جميع المسارات المتقاطعة مع الترتيب الموحّد (خلوّ تام من أي دورة AB / BA):**
   - `ReturnService.InspectReturnAsync` (فرع المرتجع المرتبط بطلب، سطور `233–277`): `order_returns` → `store_orders` → `WarrantyRegistry.VoidForUnitAsync` → `PartnerEarningsPosting.ReverseForReturnAsync` (`partners` تصاعديًا) → `CommissionService.ReverseSaleFixedForCustomerReturnInTxAsync` (`commission_beneficiaries` تصاعديًا ثم `item_commission_agreements` تصاعديًا) → `if (entity.RefundAmount > 0) MoneyLedger.PostOutAsync` (`money_accounts`).
   - `CommissionService.PayoutBeneficiaryAsync` (سطور `1014–1061`): `commission_beneficiaries` → `money_accounts`.
   - `PartnerLedgerService.PayoutAsync` (`PartnerPayouts.PayAsync` + `MoneyLedger.PostOutAsync`): `partners` → `money_accounts`.
   - `PartnerCapitalService.AddAsync`: `partners` → `money_accounts`.
   - `ExpensePosting.AddAsync`: إما `partners` أو `money_accounts` (أحدهما فقط).
   - `OrderStatusService.CompleteOrderAsync`: `store_orders` → `partners` (تصاعديًا) → قراءة/إدراج قيود العمولة (دون `money_accounts`).
   - `ReturnService.RejectReturnAsync`: `order_returns` → `store_orders` → استحقاق ذري عند `Completed` (دون `money_accounts`).
   - فرع المرتجع اليدوي في `InspectReturnAsync` (`else if (entity.RefundAmount > 0)`، سطور `279–284`): يقفل `order_returns` ثم `money_accounts` فقط دون لمس `partners` أو `commission_beneficiaries`.
3. **ذرية التراجع عند عدم كفاية الرصيد (نقطة حرجة مُحقَّقة):**
   - تستدعي `PartnerEarningsPosting.ReverseForReturnAsync` سطر `153` `await db.SaveChangesAsync()` لتفريغ تعديلات `PartnerEarnings` وإدراج `PartnerAdjustment` قبل تشغيل `ApplyRecoverableAsync`، وذلك داخل نفس معاملة PostgreSQL المفتوحة في `ReturnService.InspectReturnAsync` (سطر `230`).
   - عندما ترمي `MoneyLedger.PostOutAsync` (سطر `276` → `MoneyRules.EnsureCanPay`) استثناء `RetailException(409)` لعدم كفاية الرصيد، ينفّذ `catch { await transaction.RollbackQuietlyAsync(); throw; }` (سطر `290`) تراجعًا كاملاً للمعاملة، فيُلغى كل ما أُدرج أو عُدّل أو فُرّغ مسبقًا (المرتجع، الطلب، الوحدة، الضمان، نصيب الشريك، `PartnerAdjustment`، عكس العمولة، إلغاء الاتفاق، والخزنة) بلا أي خصم أو تسوية تلقائية.
4. **تقييم اختبار Codex الدائم (`Phase05RepairTests.cs:1634-1755`):**
   - اختبارات Codex الثلاثة (`P05_REVERIFY_03` بـ `[InlineData]` للاتجاهين وحالة العجز) دقيقة وسليمة وتستخدم قفل بوابة `money_accounts` + `pg_locks` دون تأخير اعتباطي، مع التحقق من إعادة المحاولة وكشف المستفيد والطلب والخزنة؛ لكنها لم تختبر وحدها التداخل غير المقيّد متعدد الجولات، ولا فرع `refundAmount = 0`، ولا تراجع الضمان ونصيب الشريك و`PartnerAdjustment` عند العجز، ولا تزامن صرف الشريك — ولذلك غطّينا كل تلك المحاور في التحقق المستقل أدناه.

---

## 3. نتائج التحقق المستقل الخاص بـ Neon High (`Phase05IndependentReverification03Tests` — مؤقت بالنسخة المعزولة فقط)

> نُفّذت عبر `dotnet test tests\HardwareStore.Api.Tests\HardwareStore.Api.Tests.csproj --no-build --filter 'FullyQualifiedName~Phase05IndependentReverification03Tests' --logger 'console;verbosity=detailed'` داخل النسخة المعزولة على PostgreSQL 17 مؤقت (`6 / 6 PASS` في `50.10s` · مسح السجل الكامل `2.8 MB`: **`0`** `40P01` فعلي، **`0`** `deadlock detected`، **`0`** `Unhandled request exception`، **`0`** `HTTP 500`).

| # | حالة التحقق المستقل | السيناريو وما تم إثباته فعليًا | المخرجات المرصودة | الحكم |
|---|---|---|---|---|
| **1** | `IndepRV03_01` *(تداخل غير مقيّد `IndepRV02_06` × 8 جولات)* | جلستان HTTP مستقلتان (`salesClient` + `payoutClient`) بـ `CountdownEvent` + `ManualResetEventSlim` لفحص مرتجع ورد `1000` وصرف `50` من نفس حساب `Cash` لـ `8` وحدات (مع ضمان `12m` + شريك `40%` + عمولة `50`)، مع قياس أوقات البداية والنهاية (`Stopwatch.GetTimestamp`) وفحص إعادة محاولة الفحص (`409`) وإعادة الصرف بنفس المفتاح وبمفتاح جديد (`400`). | `rounds=8, overlapped=8, inspectWon=0, payoutWon=8, deadlocks=0` · صفر `40P01` أو `500` · تطابق تام للخزنة (`-1050` لكل جولة) وكشف المستفيد (`Paid=50, PendingReview=50, Payable=0, Entries=2, Payouts=1`) والطلب (`RefundedAmount=1000, Refunded`) والوحدة (`Available, New`) والضمان (`Voided: Returned`) ونصيب الشريك (`Reversed`) والاتفاق (`Cancelled`) بعد العملية وبعد إعادة المحاولة. | **`PASS`** |
| **2** | `IndepRV03_02 (payoutFirst: False)` *(سبق الفحص مع إثبات `pg_locks`)* | فرض دخول `Inspect` أولًا إلى `commission_beneficiaries` ثم انتظاره على `money_accounts`، ودخول `Payout` وانتظاره على `commission_beneficiaries` خلف `Inspect` عبر فحص مباشر لـ `pg_stat_activity JOIN pg_locks WHERE NOT granted` قبل تحرير القفل، ثم إعادة محاولة الطلبين. | `Inspect=200`, `Payout=400` · إثبات `pg_locks` (`first waiting on money_accounts, second waiting on commission_beneficiaries`, `0 deadlock`) · الخزنة `500` (`1500 - 1000`) · كشف المستفيد (`Accrued=50, Paid=0, Reversed=50, PendingReview=0, Payable=0, Entries=2, Payouts=0`) · الضمان `Voided` · الشريك `Reversed` (`0` adjustments) · الوحدة `Available` · الاتفاق `Cancelled` · إعادة المحاولة `Inspect 409` و`Payout 400` بلا تكرار. | **`PASS`** |
| **3** | `IndepRV03_02 (payoutFirst: True)` *(سبق الصرف مع إثبات `pg_locks`)* | فرض دخول `Payout` أولًا إلى `commission_beneficiaries` ثم انتظاره على `money_accounts`، ودخول `Inspect` وانتظاره على `commission_beneficiaries` خلف `Payout` عبر `pg_locks`، ثم إعادة محاولة الفحص (`409`) وإعادة الصرف بنفس `IdempotencyKey` (`201` بنفس معرّف الصرف) وبمفتاح جديد (`400`). | `Payout=201`, `Inspect=200` · إثبات `pg_locks` (`0 deadlock`) · الخزنة `450` (`1500 - 50 - 1000`) · كشف المستفيد (`Accrued=50, Paid=50, Reversed=0, PendingReview=50, Payable=0, Entries=2, Payouts=1`) · الضمان `Voided` · الشريك `Reversed` · الوحدة `Available` · الاتفاق `Cancelled` · إعادة الصرف بنفس المفتاح أعادت نفس `Payout.Id` بلا قيد مكرر. | **`PASS`** |
| **4** | `IndepRV03_03` *(فشل العجز والتراجع الكامل ثم إعادة المحاولة)* | **حالة 3A (بعد صرف الشريك `80` وصرف العمولة `50` → رصيد `950 < 1000`):** فحص المرتجع يفشل بـ `409` رغم تفريغ `PartnerEarningsPosting.ReverseForReturnAsync` لـ `PartnerAdjustment(-80)` عبر `SaveChangesAsync()` داخل المعاملة ← التحقق من تراجع 100% للضمان (`VoidedAtUtc == null`) والشريك (`Paid`, `0` adjustments) والمخزون (`PendingInspection`) والطلب (`RefundedAmount=0, Paid`) والمرتجع (`PendingInspection`, نفس `RowVersion`) والعمولة (`PendingReview=0, Entries=1`) والاتفاق (`Active`) والخزنة (`950`) ← تغذية `+50` (رصيد `1000`) وإعادة الفحص → `200` وتطبيق كافة الآثار مرة واحدة فقط (رصيد `0` + `1` `PartnerAdjustment(-80)` + `PendingReview=50`).<br>**حالة 3B (عجز `900 < 1000` قبل صرف العمولة):** فشل الفحص `409` يحفظ `PayableBalance=50` وكامل الحالة ← تغذية `+100` وإعادة الفحص → `200` وعكس العمولة (`50`) ورفض الصرف اللاحق (`400`). | نجاح كامل للحالتين `3A` و`3B` (`5s`)، صفر آثار جزئية عند الفشل وصفر تكرار عند النجاح وإعادة المحاولة. | **`PASS`** |
| **5** | `IndepRV03_04` *(مرتجع بدون مبلغ استرداد `refundAmount = 0`)* | **حالة 4A (منفردة مع رصيد خزنة `0`):** فحص مرتجع `Scrap` بمبلغ `0` ينجح `200` دون لمس `MoneyLedger` (`0` حركات رد، الطلب يبقى `Paid` بـ `RefundedAmount=0`، الوحدة `Scrapped`، الضمان `Voided`، الشريك `Reversed`، العمولة `Reversed=50`، الاتفاق `Cancelled`).<br>**حالة 4B (متزامنة × 5 جولات مع صرف `50`):** `5/5` جولات تداخل حقيقي (`overlapped=5, deadlocks=0`) بنتائج متسقة للرصيد والكشف والضمان والشريك والمخزون. | `zero-refund 5 concurrent rounds passed, overlapped=5, deadlocks=0` (`6s`). | **`PASS`** |
| **6** | `IndepRV03_05` *(تحقق عابر إضافي: تزامن صرف الشريك مع فحص المرتجع)* | `4` جولات متزامنة بين `POST /partners/{id}/payouts` (`80` من `Cash` مع `Step-Up`) و`POST /returns/{id}/inspect` (`1000` من `Cash`) عبر جلستين مستقلتين. | `partner payout vs inspect 4 rounds passed, overlapped=4, partnerWon=4, inspectWon=0, deadlocks=0` (`5s`) · تطابق تام للخزنة و`PartnerAdjustment(-80)` وعكس نصيب الشريك. | **`PASS`** |

---

## 4. الأوامر الفعلية ونتائج البناء والعقد واختبارات المستودع (في النسخة المعزولة النقية)

بعد إزالة `Phase05IndependentReverification03Tests.cs` من النسخة المعزولة للتحقق من الشجرة النقية للمستودع، نُفّذت الأوامر التالية داخل `%TEMP%\neon-p05-reverify03\work`:

```powershell
# 1) بناء نظيف كامل
dotnet build HARDWARE_STORE.slnx --no-incremental -v:m

# 2) اختبار العقد واختبار Codex P05_REVERIFY_03 منفردًا
$proj = 'tests\HardwareStore.Api.Tests\HardwareStore.Api.Tests.csproj'
dotnet test $proj --no-build --filter 'FullyQualifiedName~ApiContractTests' --logger 'console;verbosity=normal'
dotnet test $proj --no-build --filter 'FullyQualifiedName~Phase05RepairTests.P05_REVERIFY_03' --logger 'console;verbosity=normal'

# 3) Batch 1: العقد وقواعد الوحدة والحراس (8 فئات)
dotnet test $proj --no-build --filter 'FullyQualifiedName~ApiContractTests|FullyQualifiedName~ApiErrorCatalogTests|FullyQualifiedName~PermissionLiteralsTests|FullyQualifiedName~CommissionRulesTests|FullyQualifiedName~MoneyRulesTests|FullyQualifiedName~OrderRulesTests|FullyQualifiedName~PartnerRulesTests|FullyQualifiedName~WarrantyRulesTests'

# 4) Batch 2: حزم Phase 05 والإصلاحات والعمولات والتحقق المستقل (5 فئات PG17)
$env:DOTNET_PROCESSOR_COUNT = '2'
dotnet test $proj --no-build --filter 'FullyQualifiedName~Phase05RepairTests|FullyQualifiedName~SupplierCreditPartnerAndCommissionTests|FullyQualifiedName~Phase05IndependentCoreQaTests|FullyQualifiedName~Phase05IndependentFlowAndDownstreamQaTests|FullyQualifiedName~Phase05AddendumPostgreSqlTests'

# 5) Batch 3: ارتدادات التأثير المشترك (5 فئات PG17)
dotnet test $proj --no-build --filter 'FullyQualifiedName~SalesPostgreSqlTests|FullyQualifiedName~MoneyPostgreSqlTests|FullyQualifiedName~PartnerPostgreSqlTests|FullyQualifiedName~BusinessReconciliationPostgreSqlTests|FullyQualifiedName~RetailAuthorizationMatrixTests'

# 6) Batch 4: فحص الضمان (للتحقق من عدم وجود انحدار وتوثيق P08-TEST-01)
dotnet test $proj --no-build --filter 'FullyQualifiedName~WarrantyPostgreSqlTests'

# 7) فحص عميل API للقراءة فقط (من جذر المستودع دون أي تعديل أو إعادة توليد)
npm run --workspace @mas/api-client test
npx --prefix packages/api-client tsc -p packages/api-client/tsconfig.json --noEmit
```

### ملخص الأعداد والمخرجات الفعلية

| الفحص / المجموعة | النطاق / الفئات | النتيجة الفعلية | المدة |
|---|---|---|---|
| **البناء النظيف المعزول** | `dotnet build HARDWARE_STORE.slnx --no-incremental` | **PASS (`0 Warning(s), 0 Error(s)`)** | `13.77s` |
| **اكتشاف xUnit** | `dotnet test --no-build --list-tests` | **`1,567` حالة فريدة** (`1,564` سابقة + `3` حالات `P05_REVERIFY_03`؛ `0` محذوف) | — |
| **عقد OpenAPI (`ApiContractTests`)** | تشغيل منفرد (بلا `UPDATE_API_CONTRACT`) | **`4 / 4 PASS`** (`0 Failed, 0 Skipped`) | `7.51s` |
| **اختبار Codex `P05_REVERIFY_03` (منفرد)** | `Phase05RepairTests.P05_REVERIFY_03` (`3` حالات `[InlineData]`) | **`3 / 3 PASS`** (`0` `40P01` / `0` `500`) | `30.05s` |
| **التحقق المستقل (`Phase05IndependentReverification03Tests` — مؤقت)** | `6` حالات PG17+HTTP (تداخل غير مقيّد ×8 + اتجاهين `pg_locks` + عجز وتراجع كامل + `refund=0` ×5 + تزامن صرف الشريك ×4) | **`6 / 6 PASS`** (`0` `40P01` / `0` `500`) | `50.10s` |
| **Batch 1 — العقد والوحدة والحراس (`8` فئات)** | `ApiContractTests (4)`, `ApiErrorCatalogTests (6)`, `PermissionLiteralsTests (1)`, `CommissionRulesTests (11)`, `MoneyRulesTests (18)`, `OrderRulesTests (80)`, `PartnerRulesTests (23)`, `WarrantyRulesTests (39)` | **`182 / 182 PASS`** (`0 Failed, 0 Skipped`) | `5s` |
| **Batch 2 — Phase 05 والعمولات والإصلاح (`5` فئات PG17)** | `Phase05RepairTests (14)`, `SupplierCreditPartnerAndCommissionTests (4)`, `Phase05IndependentCoreQaTests (7)`, `Phase05IndependentFlowAndDownstreamQaTests (5)`, `Phase05AddendumPostgreSqlTests (6)` | **`36 / 36 PASS`** (`0 Failed, 0 Skipped`) | `2m 13s` |
| **Batch 3 — ارتدادات التأثير المشترك (`5` فئات PG17)** | `SalesPostgreSqlTests (39)`, `MoneyPostgreSqlTests (12)`, `PartnerPostgreSqlTests (11)`, `BusinessReconciliationPostgreSqlTests (7)`, `RetailAuthorizationMatrixTests (8)` | **`77 / 77 PASS`** (`0 Failed, 0 Skipped`) | `2m 14s` |
| **إجمالي المستودع المُعاد تشغيله (دون `P08-TEST-01`)** | **`18` فئة** (`182` وحدة/عقد/حراس + `113` PG17 تكامل) | **`295 / 295 UNIQUE PASS`** (`0 Failed, 0 Skipped`) | — |
| **Batch 4 — `WarrantyPostgreSqlTests` (`1` فئة PG17)** | `19` حالة ضمان | **`18 / 19 PASS`, `1 FAIL`** — الفشل الوحيد هو البند القديم **`P08-TEST-01`** (`WarrantyTests.cs:173`: `Serial number 'SN-SHARED-9' is already registered on another unit.`) ولا علاقة له بـ `repair-03`. | `46s` |
| **عميل API (`@mas/api-client` — قراءة فقط)** | `schema.d.ts` `SHA-256` + `tsc --noEmit` + `node --test` | **`SHA-256 MATCH`** (`A1268A6A7C9F54AE25F552F85F0B1AC7A7D818DBDAA037A8A5CB06FBF67146C7`) · **`tsc exit 0`** · **`5 / 5 PASS`** | `166.62ms` |

---

## 5. ما اعتُمد من الأدلة السابقة وما لم يُعَد تشغيله (شفافية النطاق)

بما أن `repair-03` اقتصر كود الإنتاج فيه على إعادة ترتيب استدعاء `MoneyLedger.PostOutAsync` داخل `ReturnService.InspectReturnAsync` (6 أسطر في `src/Modules/Retail/Features/Sales/ReturnService.cs` بلا أي تغيير عقدي أو ترحيل أو مساس بموديولات أخرى):
1. **النطاق غير المتغير المُعتمد على أدلة صالحة سابقة (لم يُعَد تشغيله في هذه الجولة):**
   - `PC Builder`, `Offers`, `Coupons`, `StoreSettings`, `Catalog`, `Purchasing` (غير العمولات), `Identity/StepUp/Audit`, وحزم `Phase 04` (`Batch B/C/D` المتبقية) ← تعتمد على الأدلة الصالحة الموثقة في [`independent-reverification.md`](independent-reverification.md) و[`repair-02.md`](repair-02.md) (`582/582 UNIQUE PASS` عبر `44` فئة) و[`independent-reverification-02.md`](independent-reverification-02.md) (`443/443 UNIQUE PASS` عبر `27` فئة وإغلاق `P05-REVERIFY-01` و`02` بالكامل).
   - لم يُعَد تشغيل جميع حالات المستودع الـ `1,567` بالكامل ولا اختبارات الواجهة الأمامية `apps/web/` (التي تولّاها Codex ووثّقها في `docs/delivery-checkpoint.md#codex-repair-03`).
2. **القيود والملاحظات المؤجّلة خارج مانع Phase 05 (تبقى موثقة كما هي دون إغلاق):**
   - **`P08-TEST-01`** (`WarrantyTests.cs:173` — فشل اختبار ضمان قديم لاستخدام سيريال مكرر `SN-SHARED-9` مقابل قاعدة تفرد السيريال من Phase 03؛ يُراجع عند فتح Phase 08).
   - **`P05-FIN-01` (قيد موثّق):** عدم وجود حقل/كيان/سير عمل لتمثيل «اتفاق صريح مع الشريك على تحمّل خسارة عرض ترويجي».
   - **`P05-REV-OBS-01`** (مراجعة حارس التكلفة لمسودة POS غير المؤكدة `confirm: false` في Phase 07)، **`P05-QA-OBS-01`** (تداخل العروض المتعددة)، **`P05-COORD-01`** (`docs/p05-coord-01-receiving.md`)، والقرارات الفرعية الخمسة المفتوحة من Phase 03.

---

## 6. الحكم النهائي والخطوة التالية

- **الحكم المعتمد لـ Phase 05 (نطاق الباك إند وعقد API و`@mas/api-client`):** **`VERIFIED`**
  - **`P05-QA-01/01b`, `P05-QA-02` (Online), `P05-QA-03`, `P05-QA-04`, `P05-QA-OBS-02`:** `VERIFIED`
  - **`P05-FIN-01` (مع قيده الموثق), `P05-FIN-02`, `P05-FIN-03`:** `VERIFIED`
  - **`P05-REVERIFY-01`, `P05-REVERIFY-02`, `P05-REVERIFY-03`:** **`VERIFIED`** *(مغلقة بالكامل دون أي مانع متبقٍ)*
- **الخطوة التالية:**
  - **توقف تام قبل Phase 06 بانتظار إذن المالك الصريح.**
  - يُطابق Codex حكم `VERIFIED` هذا مع تقرير `repair-03.md` دون أي تعديل عقدي (`openapi.v1.json` و`schema.d.ts` بلا تغيير)، ولا يبدأ أي طرف في Phase 06 قبل موافقة المالك.
