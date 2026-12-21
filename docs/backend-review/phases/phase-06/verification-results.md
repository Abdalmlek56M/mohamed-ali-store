# نتائج التحقق النهائي — Phase 06 Verification Results

- **المرحلة:** Phase 06 — الطلبات الأونلاين، الحجز الذري والتحرير، الحالات والتنفيذ والصلاحيات، العربون والتحصيل والإلغاء، وتتبع الضيف والعميل وبريد الطلب
- **المنفّذ:** Neon Extra · **التاريخ:** 2026-12-19
- **الحالة النهائية للتسليم:** **`FIXED`** *(بانتظار التحقق المستقل من **Neon High** قبل أي حكم `VERIFIED`؛ **توقف تام قبل Phase 07**)*
- **بيئة الاختبار المعزولة:** Docker Desktop (`postgres:17-alpine` عبر `Testcontainers` لكل حزمة، معزولة بالكامل عن قاعدة المتجر `mohamedalistore-postgres-1` على `127.0.0.1:5543`) + مشغّل xUnit v2 داخل العملية في مجلد `scratch` خارج المستودع (لتجاوز قيد Windows `Win32Exception 5` في `testhost`) — **تم حذف المشغّل بالكامل بعد الانتهاء (`RUNNER_DIR_EXISTS=False`) ولا توجد أي حاويات اختبار متبقية.**
- **ضوابط الحدود الصارمة:** `0` تعديلات في `apps/web/`، `0` تعديلات في خطط أو خدمات Codex (`docs/delivery-checkpoint.md`, `docs/08-codex-neon-delivery-plan.md`)، `0` ترحيلات أو لمس لقاعدة المتجر `5543`، `0` إرسال بريد SMTP حقيقي (استخدام `InMemoryTestEmailProvider` و`ControllableEmailProvider`)، `0` اختبارات حمل، `0` `git commit` / `git push` / `deploy`.

---

## 1. ملخص الباقات الخمس وإثبات «فشل قبل التعديل → نجاح بعده»

| الباقة | العيوب المثبتة والمُصلَحة | الفشل المرصود قبل الإصلاح (Red Baseline على PG17) | الاختبار الدائم الجديد ونتيجته بعد آخر تعديل | الترحيل / العقد |
|---|---|---|---|---|
| **1. طلب الإنترنت ومنع التكرار** | `P06-BUG-01..05` | `1/5 PASS, 4/5 FAIL`: تزامن `/orders` بكوبون `OncePerCustomer` أعاد `400`، `/store/cart/evaluate` قبِل `Pickup` رغم تعطيله (`200`)، قبول بريد `bad@@example.com` (`200`)، وعدم تعليم طلب `New` عند حظر العنوان | `Phase06Package1OnlineCheckoutTests`: **`6/6 PASS`** *(شامل `M83→M84` و`HasPendingModelChanges() == false`)* | `M84_OrderCheckoutIdempotency` + تحديث `openapi.v1.json` / `schema.d.ts` (`§1`) |
| **2. الحجز الذري والتحرير ومهلة الحجز** | `P06-BUG-06..10` | `HTTP 500` deadlock `40P01` بين `[B1, B2]` و`[B2, B1]`، سرقة وحدة أُعيد بيعها في `ReleaseAsync` (`Available` بدل `Sold`)، وتكرار معالجة `ExpireDueReservationsAsync` (`Actual: 2`) | `Phase06Package2ReservationTests`: **`4/4 PASS`** *(6 جولات تجميعتين + 8 جولات صنفين + `DisplayOnly` + `Copies=2` + 6 سباقات مهلة)* | بلا ترحيل؛ بلا تغيير مخطط OpenAPI (`§2`) |
| **3. الحالات والتنفيذ والصلاحيات** | `P06-BUG-12..14` | إلغاء طلب `Delivered` به مرتجع أعاد `200 OK`، ملاحظات `2001` حرفًا على `/complete` أعادت `500`، و`GET /transfer-receipt` أعاد `403` لـ `Finance.VerifyPayment` | `Phase06Package3StatusesAndPermissionsTests`: **`4/4 PASS`** *(شامل التوصيل/الاستلام، السيريال، Legacy، `RowVersion`، و5 أدوار مخصصة)* | تحديث `openapi.v1.json` / `schema.d.ts` (`§3`) |
| **4. العربون والتحصيل والشحن والإلغاء** | `P06-BUG-15..19` + `P06-BUG-13` | تزامن الدفع بنفس `idempotencyKey` أعاد `409`، تسجيل `InstaPay` في خزنة `Cash` أعاد `200`، وسبب إعفاء `501` حرفًا أعاد `500` | `Phase06Package4PaymentsAndUpfrontTests`: **`5/5 PASS`** *(شامل `M84→M85` و`HasPendingModelChanges() == false`، حدود الخزنة/الداشبورد/التقرير/العمولة، و`Step-Up`)* | `M85_OrderPaymentIdempotency` + تحديث `openapi.v1.json` / `schema.d.ts` (`§4`) |
| **5. تتبع الضيف والعميل وبريد الطلب** | `P06-BUG-21, 22, 24, 25` + ترتيب `IdentityEmailOutbox` | غياب `no-store` على `transfer-receipt`/`rating`، سقوط `Cancelled` من `CustomerTimeline`، تناقض `OrderEmails.SummaryOf` (`Expected: 900, Actual: 1000.00`)، وعدم حتمية ترتيب Outbox على نفس الطابع الزمني | `Phase06Package5TrackingAndEmailsTests`: **`4/4 PASS`** *(شامل 90 يومًا عبر `TimeProvider`، فشل حذف الملف القديم، عزل الملكية و`ViewAs` و4 أدوار، دورة البريد كاملة + backoff → `DeadLetter`)* | بلا ترحيل؛ بلا تغيير مخطط OpenAPI (`§5`) |

---

## 2. الأوامر والنتائج النهائية المنفَّذة بعد آخر تعديل كود

### أ) البناء النظيف للحل كاملًا
- **الأمر:** `dotnet build HARDWARE_STORE.slnx --no-incremental -v:m`
- **النتيجة:** **PASS — `0 Warning(s)`, `0 Error(s)`** (`46.25s`).
- **اكتشاف xUnit:** **`1,590` حالة فريدة** (`1,567` خط أساس Phase 05 + `23` اختبار PG17+HTTP دائم جديد في Phase 06؛ `0` اختبارات محذوفة أو مُضعَفة).

### ب) الدفعة 1 — الوحدة والحراس وعقد OpenAPI (`10` فئات — بدون `UPDATE_API_CONTRACT`)
- **الأمر:** `XunitRunner HardwareStore.Api.Tests.dll --filter "ApiContractTests|ApiErrorCatalogTests|PermissionLiteralsTests|OrderRulesTests|OrderWhatsAppRulesTests|TrackingRulesTests|EmailLayoutTests|MoneyRulesTests|CommissionRulesTests|StoreChangesTests"`
- **النتيجة:** **`176 / 176 PASS`** (`0 Failed`, `0 Skipped`, `8.40s`):
  - `ApiContractTests`: `4/4` · `ApiErrorCatalogTests`: `6/6` · `PermissionLiteralsTests`: `1/1` · `OrderRulesTests`: `80/80` · `OrderWhatsAppRulesTests`: `3/3` · `TrackingRulesTests`: `8/8` · `EmailLayoutTests`: `18/18` · `MoneyRulesTests`: `18/18` · `CommissionRulesTests`: `11/11` · `StoreChangesTests`: `27/27`.

### ج) مزامنة العقد والعميل `@mas/api-client`
- **الأوامر:**
  1. `npm run generate -w @mas/api-client` + مقارنة `SHA-256` قبل/بعد التوليد لـ `packages/api-client/src/generated/schema.d.ts`
  2. `npx --prefix packages/api-client tsc -p packages/api-client/tsconfig.json --noEmit`
  3. `npm test -w @mas/api-client`
- **النتيجة:**
  - `schema.d.ts`: **`SHA-256 100% MATCH`** (`0C9A6B151106A28C687616983DD96877A867884AC7573CAFBEFF16A3F0E44E68` — صفر فرق بعد إعادة التوليد).
  - `tsc --noEmit`: **`exit 0`**.
  - `@mas/api-client` (`node --test`): **`5 / 5 PASS`** (`159.12ms`).

### د) الدفعة 2 — كامل نطاق Phase 06 على PostgreSQL 17 معزول (`5` فئات)
- **الأمر:** `XunitRunner HardwareStore.Api.Tests.dll --filter "Phase06Package1OnlineCheckoutTests|Phase06Package2ReservationTests|Phase06Package3StatusesAndPermissionsTests|Phase06Package4PaymentsAndUpfrontTests|Phase06Package5TrackingAndEmailsTests"`
- **النتيجة:** **`23 / 23 PASS`** (`0 Failed`, `0 Skipped`, `130.64s`):
  - `Phase06Package1OnlineCheckoutTests`: `6/6`
  - `Phase06Package2ReservationTests`: `4/4`
  - `Phase06Package3StatusesAndPermissionsTests`: `4/4`
  - `Phase06Package4PaymentsAndUpfrontTests`: `5/5`
  - `Phase06Package5TrackingAndEmailsTests`: `4/4`

### هـ) الدفعة 3 — الارتدادات المتأثرة على PostgreSQL 17 معزول (`14` فئة)
- **الأمر:** `XunitRunner HardwareStore.Api.Tests.dll --filter "FreeShippingPostgreSqlTests|IdentityEmailOutboxPostgreSqlTests|SalesPostgreSqlTests|RetailAuthorizationMatrixTests|CashierRoleTests|MoneyPostgreSqlTests|BusinessReconciliationPostgreSqlTests|Phase04SerialsAndInvoiceSnapshotTests|Phase05CartAndDec06Tests|Phase05RepairTests|PreviewInitializationPostgreSqlTests|CustomerAdminTests|FavouritesAndNotificationsTests|InvoicePostgreSqlTests"`
- **النتيجة:** **`144 / 144 PASS`** (`0 Failed`, `0 Skipped`, `541.43s`):
  - `SalesPostgreSqlTests`: `39/39` · `InvoicePostgreSqlTests`: `21/21` · `CustomerAdminTests`: `14/14` · `Phase05RepairTests`: `14/14` · `MoneyPostgreSqlTests`: `12/12` · `FavouritesAndNotificationsTests`: `8/8` · `RetailAuthorizationMatrixTests`: `8/8` · `BusinessReconciliationPostgreSqlTests`: `7/7` · `IdentityEmailOutboxPostgreSqlTests`: `5/5` · `Phase04SerialsAndInvoiceSnapshotTests`: `5/5` · `FreeShippingPostgreSqlTests`: `4/4` · `Phase05CartAndDec06Tests`: `3/3` · `CashierRoleTests`: `2/2` · `PreviewInitializationPostgreSqlTests`: `2/2`.

### و) الإجمالي بعد آخر تعديل وفحص الفروقات والنظافة
- **إجمالي اختبارات الخلفية الفريدة المنفَّذة بعد آخر تعديل:** **`343 / 343 UNIQUE PASS`** (`176 + 23 + 144`) عبر `29` فئة اختبار (`0 Failed`, `0 Skipped`) + **`5 / 5 PASS`** في `@mas/api-client`.
- **فحص الفروقات (`git diff --check -- src/ tests/ packages/ docs/backend-review/`):** **`exit 0`**.
- **تنظيف الموارد:** حُذف `scratch\XunitRunner` بالكامل (`RUNNER_DIR_EXISTS=False`)؛ `docker ps` يؤكد عدم وجود أي حاوية اختبار متبقية وبقاء `mohamedalistore-postgres-1` (`127.0.0.1:5543`) سليمة بلا مساس.

---

## 3. ما لم يُشغّل صراحةً والبنود المتبقية / القرارات المفتوحة

1. **ما لم يُشغّل (خارج نطاق Phase 06 والتزامًا بعدم تكرار حزم غير مرتبطة):**
   - حزم المراحل غير المرتبطة مثل الكتالوج والمشتريات والنسخ الاحتياطي والمحتوى والبانرات (`~1,247` حالة من إجمالي `1,590` مكتشَفة).
   - `WarrantyPostgreSqlTests`: لم يُعَد تشغيله لتفادي تكرار الفشل القديم الموثَّق سابقًا **`P08-TEST-01`** (`WarrantyTests.cs:173` — مؤجّل رسميًا لـ Phase 08).
   - اختبارات الواجهة الأمامية `apps/web/` وPlaywright E2E واختبارات الحمل (محظور لمس الواجهة أو تشغيل حمل في هذا التكليف).
2. **القرارات الجديدة المعلّقة للمالك (لم تُحسم بالافتراض — راجع [`02-decisions-p06.md`](02-decisions-p06.md)):**
   - **`P06-DEC-01`:** تعديل هاتف/بريد/عنوان طلب مفتوح قبل التسليم.
   - **`P06-DEC-02` *(أولوية عالية قبل التشغيل الواسع)*:** سياسة ردّ/مصادرة العربون أو رسوم الشحن عند إلغاء طلب قبل التسليم.
   - **`P06-DEC-03`:** حوكمة `WaivePayment` / `WaiveDeposit` عند وجود دفعة جزئية وصلاحية الإعفاء (`Finance.VerifyPayment` مقابل `OwnerOnly`).
   - **`P06-DEC-04`:** تمكين الكاشير من تحصيل كاش طلبات `Pickup` من عدمه.
3. **الخطوة التالية المطلوبة:**
   - **تحقق مستقل من Neon High** لكل ملفات التعديل والاختبار والعقد (`Re-review Required`) قبل إصدار أي حكم `VERIFIED`؛ و**توقف تام قبل Phase 07**.
   - **ربط Codex لاحقًا** بتحديثات العقد الاختيارية المسلَّمة مبكرًا في [`frontend-handoff.md`](frontend-handoff.md) (`idempotencyKey` على `/orders` و`/payments`، وعرض صورة الإيصال لأصحاب `Finance.VerifyPayment`/`Sales.ApproveOrder`).
