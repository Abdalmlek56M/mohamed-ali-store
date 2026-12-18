# المرحلة 8 — سلامة البيانات والصلاحيات والتشغيل

تاريخ التنفيذ: 18 ديسمبر 2026 · الفرع المحلي: `codex/fix-store-delivery`.

> **حدود التقرير:** ما ورد في هذا المستند هو **مراجعة دفاعية للكود وتشغيل اختبارات الضوابط وتجربة النسخ الاحتياطي والاستعادة على بيئة PostgreSQL 17 محلية مستقلة**. أي **اختبار اختراق مستقل (Independent Penetration Test)** أو فحص أمني لخادم الإنتاج الفعلي يُنفّذ ويُوثّق بشكل منفصل تمامًا ولا تغني عنه هذه الاختبارات.

## نطاق المرحلة (وفق `docs/07-delivery-plan.md`)
1. مراجعة دفاعية لضوابط الصلاحيات، والتأكيد الإضافي (`X-Step-Up-Code`)، وحماية CSRF، وخصوصية البيانات، والسجلات الملحقة فقط (`append-only`).
2. تشغيل اختبارات الضوابط الموجودة بالكامل والتحقق من صلاحيات الميزات المضافة في المراحل 3–7 (محرر المتجر، البانرات، الجرد، الرواتب، مرتجعات الموردين، شارات الإدارة).
3. التحقق العملي من النسخ الاحتياطي والاستعادة (`RestoreDrill`) في قاعدة PostgreSQL 17 مستقلة مؤقتة وتأكيد سلامة التصفير الانتقائي (`DataReset`).
4. توثيق خطة الرجوع (`Rollback Plan`) ومراقبة الفشل (`Failure Monitoring`).

## الملاحظات والإصلاحات المنفّذة

### 1. تصحيح ترتيب مفاتيح الربط في تصفير البيانات (`RetailDataReset`) وتنظيف المراجع المعلّقة
- **الدليل:** عند تصفير قسم `finance` في [`RetailDataReset.cs`](../src/Modules/Retail/Features/Reset/RetailDataReset.cs)، كان الجدول `retail_expenses` يُحذف قبل `partner_settlements` رغم وجود قيد مفتاح أجنبي `DeleteBehavior.Restrict` من `partner_settlements.expense_id → retail_expenses.id`. وجود أي مصروف مدفوع من شريك كان يُسقط عملية `DataReset` في منتصفها بخطأ PostgreSQL `23503`. كما أن حذف `recurring_expenses` كان يترك مراجع يتيمة في `staff_salaries.recurring_expense_id`.
- **التعديل:** إعادة ترتيب `FinanceTables` عكس اتجاه المفاتيح الأجنبية (`money_movements → staff_payroll_payments → partner_adjustments → partner_settlements → partner_earnings → partner_capital_entries → retail_expenses → recurring_expenses`) مع تصفير `staff_salaries.recurring_expense_id = NULL` مع الإبقاء على قوالب رواتب الموظفين سليمة، وبقاء جداول سجل النشاط (`audit_entries`, `audit_days`, `security_audit_events`) وسجل إصدارات المحرر (`storefront_layout_revisions`) محمية بالكامل ولا تُمسّ.

### 2. إلزام المصادقة الصريحة على شارات الإدارة (`/api/v1/admin/badges`)
- **الدليل:** كان المسار `GET /api/v1/admin/badges` في [`AdminBadgeEndpoints.cs`](../src/Host/HardwareStore.Api/AdminBadgeEndpoints.cs) يعتمد على فحص الصلاحية داخل الدالة بدون `.RequireAuthorization()`؛ مما كان يرجع `403` لغير المسجّلين بدل `401 Unauthorized` القياسي ولم يُظهر قفل الأمان في عقد OpenAPI.
- **التعديل:** إضافة `.RequireAuthorization()` ومزامنة [`packages/api-client/openapi.v1.json`](../packages/api-client/openapi.v1.json) و`schema.d.ts` (مجهّز بـ `Cache-Control: no-store` ويعيد `401` للمجهول و`403` لغير المصرح له، ويُخفي عداد الطلبات أو الصندوق غير المصرح به بـ `null`).

### 3. إغلاق نظيف لـ `BuildViewFlushJob` دون ضوضاء أخطاء زائفة في Sentry
- **الدليل:** عند إيقاف الحاوية/الخادم، كان `BuildViewFlushJob.StopAsync` يستدعي `scopeFactory.CreateScope()` بعد بدء تفكيك الحاوية أحيانًا فيسجل خطأ `[ERR] ObjectDisposedException` زائفًا في السجلات وSentry.
- **التعديل:** معالجة `ObjectDisposedException` بهدوء أثناء الإيقاف في [`BuildViewFlushJob.cs`](../src/Host/HardwareStore.Api/Builder/BuildViewFlushJob.cs) مع الإبقاء على تسجيل أي فشل حقيقي أثناء التشغيل.

### 4. تأكيد مراجعة الضوابط القائمة
- **التأكيد الإضافي (`X-Step-Up-Code`):** مفروض على تنزيل وحذف النسخ الاحتياطية، وتصفير البيانات، واستعادة سجل التدقيق، وتعديل إعدادات الدفع/المبيعات/التحكم/النسخ الاحتياطي، وتصدير العملاء.
- **عزل الصلاحيات والخصوصية:**
  - معاينة مسودة المحرر (`/api/v1/storefront/layout/preview`) محمية بـ `System.StoreSettings` أو `Storefront.PreviewMaintenance` فقط (`Cache-Control: no-store`)، بينما التعديل والنشر والرجوع تتطلب `System.StoreSettings`.
  - دور `Tester` محصور في القراءة والمعاينة فقط؛ دور `Cashier` محصور في البيع والاستلام والبحث والمرتجع بدون `Inventory.ViewCosts` أو `System.StoreSettings`.
  - السجلات الملحقة فقط (`audit_entries`, `audit_days`, `security_audit_events`, `storefront_layout_revisions`) لا تملك أي مسار حذف ولا تدخل في `Trash` ولا تُمسّ عند `DataReset`.

## اختبارات الضوابط وتجربة النسخ والاستعادة (PostgreSQL 17)
تمت إضافة ملف الاختبارات [`Phase8SecurityOperationsTests.cs`](../tests/HardwareStore.Api.Tests/Phase8SecurityOperationsTests.cs) بجانب تشغيل جميع اختبارات الأمان الموجودة:
1. **`DataReset` مع مصروف مدفوع من شريك + قالب راتب + تجربة استعادة (`RestoreDrill`):**
   - إثبات نجاح `DataReset` بدون خطأ مفاتيح أجنبية `23503` وتنظيف `staff_salaries.recurring_expense_id` وبقاء `security_audit_events` و`storefront_layout_revisions` كاملة.
   - تنفيذ `POST /api/v1/admin/system/backups/{backupRunId}/verify` على النسخة المأخوذة قبل التصفير (`BeforeReset`): التحقق من SHA-256، الاستعادة الفعلية داخل قاعدة PostgreSQL 17 مؤقتة (`mas_restore_check_*`)، التحقق من الجداول والصفوف (`VerifyPassed = true, VerifyTables > 0, VerifyRows > 0`)، ثم التأكد من حذف القاعدة المؤقتة تلقائيًا (`0` قواعد مؤقتة متبقية).
2. **مصفوفة صلاحيات الميزات الجديدة:** اختبار المجهول (`401`)، العميل (`403`)، المختبر `Tester` (`200` للمعاينة فقط، `403` للمحرر والبانرات والشارات)، الكاشير (`200` لشارة الطلبات مع إخفاء شارة الصندوق، `403` للمعاينة والمحرر والبانرات)، والمالك (`200`).

### ملخص نتائج الاختبارات
- `dotnet build`: **0 أخطاء، 0 تحذيرات**.
- **13 مجموعة اختبار أمان ونسخ وتصفير وتدقيق** (`SecurityHardeningPostgreSqlTests`, `PermissionAuthorizationTests`, `RetailAuthorizationMatrixTests`, `CsrfProtectionTests`, `StepUpTests`, `CashierRoleTests`, `AuditLogTests`, `AuditInterceptorTests`, `AuditDaysTests`, `SecurityAuditQueryTests`, `BackupTests`, `DataResetTests`, `TrashTests`): **83 / 83 PASS**.
- **اختبارات المرحلة 8 الجديدة + التحقق الشامل** (`Phase8SecurityOperationsTests`, `DataResetTests`, `BackupTests`, `SecurityHardeningPostgreSqlTests`, `ApiContractTests`): **27 / 27 PASS** (بما فيها `ApiContractTests` 4/4 بعد مزامنة `openapi.v1.json`).
- `@mas/api-client`: توليد `schema.d.ts` بنجاح + **5 / 5 PASS**.
- `@mas/web`: `typecheck` (**0 أخطاء**) + اختبارات الأمان والمصادقة الأمامية (**10 / 10 PASS**).

## دليل التشغيل: خطة الرجوع (`Rollback Plan`) ومراقبة الفشل (`Failure Monitoring`)

### 1. خطة الرجوع عند تحديث التطبيق أو قاعدة البيانات
1. **قبل أي نشر إنتاجي:** أخذ نسخة احتياطية يدوية (`POST /api/v1/admin/system/backups`) وتشغيل فحص الاستعادة (`POST /verify`) للتأكد من `VerifyPassed = true` وتطابق SHA-256 على كل الوجهات (`DestinationsWritten == count`).
2. **رجوع الواجهة فقط (محرر المتجر):** من `/admin/customizer` استخدام **استعادة إصدار سابق (`Rollback`)** مباشرةً دون أي توقف للخادم (مُسجّل في `storefront_layout_revisions` و`security_audit_events`).
3. **رجوع الكود بدون تغيير بيانات مدمّر (تحديثات متوافقة خلفيًا مثل `M75`/`M76`/`M77`):** إيقاف حاوية الإصدار الجديد وإعادة تشغيل وسم الصورة السابق (Docker image tag) مع الاحتفاظ ببيانات قاعدة البيانات لأن الترحيلات الحالية إضافية أو أقل تقييدًا (`M77` فهرس جزئي).
4. **استعادة كاملة من نسخة احتياطية عند حادث بيانات:**
   - إيقاف حاوية الـ API لمنع الكتابة المتزامنة.
   - فحص `manifest.json` والتحقق من `databaseDumpSha256` قبل الاستعادة.
   - إنشاء قاعدة جديدة واستعادة `database.dump` بـ `pg_restore --clean --if-exists --no-owner` ومزامنة مجلد `media/` من الأرشيف.
   - التحقق من عدد الجداول وآخر سجل في `store_orders` و`money_movements` و`audit_entries`، ثم تبديل الاتصال وإعادة تشغيل الـ API والتحقق من `/health/ready`.

### 2. مراقبة الفشل (`Failure Monitoring`)
- **فحوصات الصحة:**
  - `/health/live` (نبض العملية) و`/health/ready` (فحص اتصال PostgreSQL الفعلي).
- **تتبع الأخطاء (Sentry + Serilog):**
  - أخطاء الأعمال المتوقعة (`AppException` → `4xx`) لا تُرسل إلى Sentry (مفلترة في `Program.cs` عبر `SetBeforeSend`)، وتصل فقط الأعطال الحقيقية (`5xx` والاستثناءات غير المتوقعة) مع `SendDefaultPii = false` لحماية بيانات العملاء.
- **مراقبة المهام الخلفية (Background Jobs):**
  - `BackupJob`: كل محاولة ناجحة أو فاشلة تُسجّل في `backup_runs` و`security_audit_events`؛ أي نسخة تفشل في إحدى الوجهات تُعلَّم `Failed` وتظهر في `/admin/system`.
  - `RecurringExpenseJob`: المصروف الذي يفشل بسبب عدم كفاية الرصيد يظل مستحقًا ويظهر عداده في بطاقة مهام الداشبورد (`RecurringExpensesDue`) ويُعاد تلقائيًا بمجرد توفر الرصيد.
  - `ReservationExpiryJob` و`ScheduledChangesJob` و`BackInStockJob` و`TrashPurgeJob`: تعمل داخل حلقات محمية بـ `try/catch` مع تسجيل منظم في Serilog دون إسقاط العملية.

## ملاحظات مفتوحة للمالك
- جميع اختبارات الاستعادة والأمان هنا تمت محليًا على Docker PostgreSQL 17. اختبار النسخة المنشورة الفعلية + فحص الوجهات السحابية/الخارجية للنسخ الاحتياطي وتأكيد وصول تنبيهات Sentry يتم عند الإطلاق في المرحلة 10.
- جاهزون لاعتماد المالك والانتقال إلى **المرحلة 9 (تجهيز أساس قابل للنسخ والتخصيص لمتاجر أخرى تحت RiGX Development)**.
