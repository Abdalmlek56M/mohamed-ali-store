# المراجعة الهندسية المستقلة وأدلة التحقق وخطة الإصلاح — Phase 01

- **المُراجع:** Neon Extra (تحقق هندسي مستقل — دون الاعتماد التلقائي على مخرجات Neon High).
- **تاريخ المراجعة:** 2026-12-18
- **الحالة المعتمدة:** `REVIEWED` (**ليست `VERIFIED`** — لم يُعدَّل أي كود، لم تُعدَّل قاعدة البيانات، لم يُنفَّذ أي Commit/Push/Deploy، ولم يُشغَّل جناح اختبارات Phase 01 التنفيذي بعد).
- **نطاق التحقق المستقل:** قراءة وفحص مباشر لكامل ملفات الكود الفعلي في `src/Common/*`، `src/Modules/Identity/*`، `src/Modules/Auditing/*`، وطبقة الأمن والأسس في `src/Host/HardwareStore.Api/*`، إضافةً إلى فحص جودة `18` ملف اختبار خلفي رئيسي في `tests/HardwareStore.Api.Tests/*`.
- **المرجع الحاكم:** `AGENTS.md`، `docs/01-business.md`، `docs/02-architecture.md`، `docs/03-security.md`، `docs/04-engineering-standards.md`.
- **حالة القرارات المعلقة:** **`DEC-01` إلى `DEC-10` تظل معلقة (`NEEDS DECISION`) دون أي افتراض أو تعديل.**

---

## 1. الخلاصة التنفيذية للتحقق المستقل

1. **مخرجات Neon High صالحة كنقطة بداية لكنها لم تكن مكتملة:** تم التحقق المستقل من كافة العيوب الثمانية التي رصدها Neon High (`P01-BUG-01` إلى `P01-BUG-08`) وتأكيدها جميعًا بالكود الفعلي، مع **ترقية خطورة `P01-BUG-07`** (خطر قفل الحساب نهائيًا بعد تغيير البريد)، و**توسيع نطاق `P01-BUG-02` و`P01-BUG-04`**، و**تصحيح `3` أخطاء وصفية في وثائق Neon High** نفسها.
2. **تم اكتشاف `7` عيوب هندسية وأمنية إضافية (`P01-BUG-09` إلى `P01-BUG-15`) لم يرصدها Neon High**، أبرزها:
   - **`P01-BUG-09` [عالية — تسريب PII]:** `IdentityProfileService.GetAuthorsAsync` تُرجِع `account.Username` (وهو **البريد الإلكتروني الشخصي للعميل** في كل حسابات OTP وGoogle!)، وتُستهلك مباشرةً في نقاط التقييمات العامة المجهولة `ReviewEndpoints.cs` (`AllowAnonymous`, `Cache-Control: public, max-age=60`) — وهو ما نسبه Neon High خطأً إلى `PcBuilder`.
   - **`P01-BUG-10` [عالية — خطر قفل النظام/حوكمة]:** `EnsureNotLastOwnerAsync` و`EnsureAdministrativeAccessAsync` تعتمدان على `IsActive == true` فقط وتتجاهلان التقييدات النشطة (`AccountRestrictions` تُبقي `IsActive = true`) وحالة `IsEmailVerified == false`، بينما يسمح `AssignRolesAsync` بترقية حساب محظور/موقوف إلى `Owner` — ما قد يُخرج آخر مالك فعلي قابل للدخول.
   - **`P01-BUG-11` [متوسطة — جلسات]:** `IdentitySessionService.ListAsync` و`IdentityStaffAccountService.GetAsync` و`CustomerAdminService` لا تصفّي الجلسات بـ `AuthorizationVersion` ولا `RbacRevision`؛ فتظهر الجلسات الميتة بعد تعديل أي دور كـ«جلسات نشطة» لأسابيع.
   - **`P01-BUG-12` [متوسطة — أمن وتزامن تغيير الإيميل]:** `IdentityEmailChangeService.ConfirmAsync` لا يفحص `AccountRestrictions` (فيستطيع حساب محظور تغيير بريده برمز لم ينتهِ بعد)، ويحتوي سباق `23505` (`500` بدل `409`)، كما يفتقر `RequestAsync` إلى قفل صف الحساب.
   - **`P01-BUG-13` [متوسطة — ذرية وتزامن المصادقة]:** كتابة أوديت `Google.Linked`/`Unlinked` خارج المعاملة، غياب قفل العنوان في `IdentityAccountProvisioner` (سباق `23505` → `500`) وتفعيل `IsEmailVerified = true` لحساب معطّل/مقيّد، وإرسال أكواد OTP لحسابات مقيّدة في `EmailCodeSignInService.RequestAsync`.
3. **الضوابط الدفاعية الأساسية قوية مع ثغرات محددة قابلة للإصلاح النظيف:** `FallbackPolicy` (`Fail-Closed`)، `PermissionCatalog` (`49` صلاحية و`5` `OwnerOnly`)، `34` نقطة `RequireStepUp`، ترويسات الأمان، `CsrfProtectionMiddleware` مع التعريب الفوري عبر `CustomizeProblemDetails`، وتريجر `audit_entries` الملحق فقط — كلها مُتحقَّق منها بالكود الفعلي.
4. **أدلة التحقق البيئية (مفصولة عن المراجعة الساكنة):**
   - بناء `.NET` لمشروع الاختبارات وكامل مشاريع `src/` نجح بـ **`0` تحذيرات و`0` أخطاء**.
   - تشغيل `dotnet test` و`dotnet vstest` تعذّر في بيئة Windows الحالية داخل `testhost` بخطأ `Win32Exception (5): Access is denied` في `ProcessHelper.SetExitCallback -> OpenProcess` (نفس القيد البيئي الموثق في `docs/delivery-checkpoint.md:10`).
   - بقيت شجرة Git (`codex/fix-store-delivery`) **مطابقة تمامًا بدون أي تعديل في الكود أو قاعدة البيانات**.

---

## 2. التحقق المستقل من ملاحظات Neon High وتصحيحاتها

### أ. جدول التحقق من عيوب Neon High (`P01-BUG-01` إلى `P01-BUG-08`)

| المعرّف | تقييم Neon High | نتيجة التحقق المستقل (Neon Extra) | الدليل الفعلي من الكود | التعديل على التصنيف/النطاق |
|---|---|---|---|---|
| **`P01-BUG-01`** | عالية | **مؤكد 100%** | `GoogleSignInService.cs:49` يستخدم `.ToLowerInvariant()` بينما `IdentityLoginService.NormalizeIdentifier:61` يخزّن `ToUpperInvariant()` + `FormC`. مقارنة PostgreSQL حساسة لحالة الأحرف فتعود `existingAccount = null` دائمًا وتُعطَّل فحوص `IsActive`/`AccountRestrictions` (السطور 54–64). | **توسيع:** `IdentityAccountProvisioner.FindOrCreateVerifiedAsync:29-30` أيضًا يفعّل `IsEmailVerified = true` لحساب معطّل/مقيّد عند استدعائه من `EmailCodeSignInService` أو `GoogleSignInService` (مرتبط بـ `P01-BUG-13`). |
| **`P01-BUG-02`** | متوسطة (14 مفتاحًا في `Identity`) | **مؤكد ومُوسَّع بصورة كبيرة** | `SecurityAuditQueryService.cs:38-50` + جرد كامل لجميع استدعاءات `SafeMetadata` في `src/`. | **توسيع جوهري:** (1) تناقض داخلي في `SecurityAuditQueryService`: أُدرج `"emailKind"` (سطر 40) و`"emailQueued"` (سطر 44) في `AllowedMetadataKeys` بينما يحجبهما `"email"` في `SensitiveKeyFragments` (سطر 49)! (2) فاته `4` مفاتيح إضافية في `Identity` (`changed`, `source`, `ownershipProof`, `emailVerifiedByOperator`) و**كامل ميتاداتا** `BackupAuditor`, `DataResetService`, `CustomerMergeService` وأغلب `ExportRunner`, `TrashAuditor`, `StorefrontCustomizerService`, `StoreSettingsService` (انظر القسم 4). |
| **`P01-BUG-03`** | متوسطة (`DEC-09`) | **مؤكد 100%** | `IdentityUserAdministrationService.AssignRolesAsync:266-355` لا يحمّل `Person` ولا يستدعي `PersonClassificationPolicy.ApplyForRoles` بعكس `CreateUserAsync:121`. | **يبقى محجوبًا بانتظار قرار المالك في `DEC-09`.** |
| **`P01-BUG-04`** | متوسطة (`UpdateUserAsync`) | **مؤكد ومُوسَّع** | `IdentityUserAdministrationService.UpdateUserAsync:214-230` لا يفحص `account.MergedIntoAccountId is not null`. | **توسيع:** نفس غياب الحماية موجود في `AssignRolesAsync:286-345` و`AccountRestrictionService.ApplyAsync:72-89` — يجب رفض تعديل/تفعيل/تغيير أدوار/تقييد أي حساب مدموج (`409`). |
| **`P01-BUG-05`** | منخفضة–متوسطة | **مؤكد 100%** | `IdentityUserAdministrationService.BuildUserQuery:369-375` يمرر `$"%{term}%"` مباشرة إلى `EF.Functions.ILike` دون `LikePattern.Contains` و`LikePattern.Escape`. | مطابق. |
| **`P01-BUG-06`** | منخفضة | **مؤكد 100%** | `Host/IdentityRateLimiting.cs:35` يستخدم `DateTimeOffset.UtcNow` بدل `TimeProvider`؛ والسطور `119-128` تسقط `CustomerRequest` إلى `"3600"` بدل نافذته `"600"`. | مطابق. |
| **`P01-BUG-07`** | منخفضة | **مؤكد ومُرقّى إلى متوسطة** | `IdentityEmailChangeService.cs:180-189` لا يستخدم `FormC` ولا `EmailAddressAttribute`؛ والسطور `137-151` لا تلغي `EmailCode` النشط للبريد القديم. | **ترقية الخطورة إلى متوسطة:** قبول بريد غير صالح مثل `user@@example.com` ثم تأكيده وإلغاء كل الجلسات يؤدي إلى رفضه بـ `400` في `EmailCodeSignInService.NormalizeEmail` فيُقفَل الحساب نهائيًا أمام الدخول بـ OTP! |
| **`P01-BUG-08`** | منخفضة | **مؤكد ومُوسَّع** | `AccountRestrictionService.cs:50-61,85` يقبل `ExpiresAtUtc` مع `Ban` رغم تجاهله في `IsActive:156`؛ و`ReinstateAsync:117-138` لا يفحص حد `1000` حرف فيرمي `500` من PostgreSQL (`22001`). | **إضافة:** `AccountRestrictionService` لا يسجل `Identity.AdministrationRejected` عند رفض `403`/`409` بعكس خدمات إدارة المستخدمين والأدوار. |

### ب. تصحيحات على وثائق Neon High (`01-functional-map.md` و`02-rules-and-traceability.md`)

1. **خطأ في تحديد مستهلك `IdentityProfileService.GetAuthorsAsync`:**
   - ذكر Neon High (`01-functional-map.md:227,230,236`) أن `GetAuthorsAsync` تُستخدم في `PcBuilder` (`BuildAuthors`) وأجّل فحصها إلى Phase 05.
   - **الواقع المؤكد بالكود:** `BuildAuthors.cs:10-11` يستدعي `GetFullNameAsync` (الكلمة الأولى فقط)، بينما **`ReviewEndpoints.cs:39,56`** (نقاط التقييمات العامة المجهولة) هي المستهلك الوحيد لـ `GetAuthorsAsync` — مما يجعل تسريب البريد الإلكتروني عيبًا فعليًا وحرجًا داخل نطاق Phase 01 (`P01-BUG-09`).
2. **أخطاء في مسارات `RequireStepUp` المذكورة في `02-rules-and-traceability.md:80-85`:**
   - المسارات الفعلية للإعدادات في `StorefrontEndpoints.cs:24-39` هي `/api/v1/admin/storefront/settings/{payment,controls,sales,backup}` (وليس `/api/v1/admin/settings/...`، والمفتاح الفعلي لـ `StoreControlSettings.Key` هو **`controls`** لا `store-control`).
   - المسارات الفعلية للتصدير في `ExportEndpoints.cs:17` هي `/api/v1/admin/system/export/{orders,returns,audit,customers}` (وليس `/api/v1/admin/export/...`).
3. **تناقض عددي داخلي حول عدد مسارات `Step-Up`:**
   - ورد رقم `31` في `01-functional-map.md:23,192` و`02-rules-and-traceability.md:28,59`، بينما الجرد المستقل الكامل على الكود يؤكد وجود **`34` مسارًا فعليًا** محميًا بـ `RequireStepUp` (`3` هوية ذاتية + `8` إدارة مستخدمين وأدوار وتقييدات + `2` عملاء + `5` أوديت/نسخ/تصفير/سلة + `4` إعدادات + `4` تصدير + `8` مالية/رواتب/شركاء).
4. **ملاحظات `P01-DOC-01` و`P01-DOC-02`:** مؤكدتان 100% (`audit_days` غير موجود كجدول DB، و`AuditUserAccountReference` محصور بـ `ExcludeFromMigrations()` و`ON DELETE SET NULL`).

---

## 3. سجل العيوب الجديدة المكتشفة مستقلاً في Phase 01 (`P01-BUG-09` إلى `P01-BUG-15`)

| المعرّف | الخطورة | الموقع الدقيق (ملف:سطر) | الوصف الفني والأثر الوظيفي/الأمني | يتطلب قرار مالك؟ |
|---|---|---|---|---|
| **`P01-BUG-09`** | **عالية (أمن/خصوصية — تسريب PII)** | `src/Modules/Identity/IdentityProfileService.cs:28-37` + `src/Host/HardwareStore.Api/ReviewEndpoints.cs:39,56` | `GetAuthorsAsync` تُرجع `account.Username` كاسم مؤلف عام. وبما أن `IdentityAccountProvisioner.ChooseUsernameAsync:86` يضع البريد الإلكتروني في `Username` لكل عميل يسجل بـ OTP أو Google، فإن النقطتين العامتين المجهولتين `GET /api/v1/catalog/products/{id}/reviews` و`GET /api/v1/content/store-reviews` (مع `Cache-Control: public, max-age=60`) **تُسرّبان البريد الإلكتروني الحقيقي للعميل علنًا** بمجرد تفعيل التقييمات. مخالفة صريحة لـ `docs/03-security.md`. | **لا** (قاعدة `docs/03-security.md` صريحة بمنع البيانات الخاصة في الـ DTOs العامة؛ البديل الآمن استخدام `Person.FullName` / الاسم الأول أسوةً بـ `BuildAuthors.cs`). |
| **`P01-BUG-10`** | **عالية (حوكمة — خطر قفل المالك)** | `src/Modules/Identity/IdentityAdministrationSupport.cs:80-118` + `src/Modules/Identity/IdentityUserAdministrationService.cs:266-355` | `EnsureAdministrativeAccessAsync` و`EnsureNotLastOwnerAsync` تحسبان المالكين/المديرين النشطين بشرط `UserAccount.IsActive == true` فقط. وبما أن `AccountRestrictionService.ApplyAsync` لا يُغيّر `IsActive` (يبقيه `true`)، وبما أن `AssignRolesAsync` لا يمنع منح دور `Owner` لحساب عليه تقييد نشط (`Ban`/`Suspension`)، كما يُحتسب المالك المدعو الذي لم يوثق بريده (`IsEmailVerified == false`) كمالك بديل: يمكن للمالك الوحيد الفعلي تعطيل/تخفيض نفسه بوجود مالك آخر **محظور أو غير موثَّق البريد** فيُقفل النظام بلا مالك قادر على الدخول. | **لا** (ثغرة مباشرة في قاعدة حماية آخر مالك نشط الموثقة). |
| **`P01-BUG-11`** | **متوسطة (اتساق الجلسات)** | `src/Modules/Identity/Authentication/IdentitySessionService.cs:109-149,172-200`, `src/Modules/Identity/Staff/IdentityStaffAccountService.cs:22-33`, `src/Modules/Identity/Customers/CustomerAdminService.cs:69` | استعلامات عرض وعدّ الجلسات النشطة تصفّي بـ `RevokedAtUtc == null` وتواريخ الانتهاء فقط، وتتجاهل مطابقة `AuthorizationVersion` و`authorization_state.RbacRevision` التي يفرضها `DatabaseTicketStore.RetrieveAsync:135-137`. عند تعديل صلاحيات أي دور (`RbacRevision++`)، تسقط الجلسات القديمة أمنيًا لكنها تبقى ظاهرة كـ«أجهزة نشطة» في `/api/v1/identity/sessions` و`StaffAccountView.ActiveSessions` وملف العميل حتى `14`–`60` يومًا. | **لا** (خلل اتساق وظيفي واضح مع `DatabaseTicketStore`). |
| **`P01-BUG-12`** | **متوسطة (أمن وتزامن تغيير الإيميل)** | `src/Modules/Identity/IdentityEmailChangeService.cs:28-90,111-162` | (1) `ConfirmAsync:124-125` لا يتحقق من `AccountRestrictions` النشطة؛ فيستطيع حساب محظور/موقوف إتمام تغيير بريده عبر نقطة التأكيد المجهولة إذا كان لديه رمز سارٍ (30 دقيقة). (2) غياب قفل/معالجة `23505` عند تصادم متزامن على `NormalizedNewEmail` في `ConfirmAsync` يرمي `500` بدل `409`. (3) غياب قفل صف `user_accounts` في `RequestAsync` يسمح لطلبين متزامنين بإنشاء رمزي تغيير نشطين في آنٍ واحد. | **لا** (ثغرة أمنية وتزامنية واضحة). |
| **`P01-BUG-13`** | **متوسطة (ذرية الأوديت وتزامن المصادقة)** | `src/Modules/Identity/Authentication/GoogleSignInService.cs:81-126`, `IdentityAccountProvisioner.cs:17-35`, `EmailCodeSignInService.cs:44-58`, `Host/EmailCodeSignInEndpoints.cs:93-113` | (1) `GoogleSignInService.LinkAsync:96-97` و`UnlinkAsync:122-123` تكتبان حدث الأمان **خارج المعاملة** بعد `SaveChanges`/`Commit`، بخلاف `ISecurityAuditTransactionWriter` المعتمد. (2) `IdentityAccountProvisioner.FindOrCreateVerifiedAsync` بلا قفل `pg_advisory_xact_lock` على البريد، فتصادم دخولين متزامنين لأول مرة يرمي `23505` (`500`)؛ كما يحوّل `IsEmailVerified = true` لحساب غير نشط أو مقيّد. (3) `EmailCodeSignInService.RequestAsync:48` يوقف الإرسال للحساب غير النشط فقط لكنه يواصل إرسال أكواد OTP لحساب مقيّد (`Ban`/`Suspension`). (4) غياب معالجة `23505` على `external_logins` في `GoogleSignInService`. | **لا** (عيوب ذرية وتزامن وحوكمة مصادقة). |
| **`P01-BUG-14`** | **منخفضة–متوسطة (التباس أسماء الأدوار المحجوزة)** | `src/Modules/Identity/IdentityRoleAdministrationService.cs:42,55` + `IdentityDbContext.cs:268` | فحص الأدوار المحجوزة `code is "Owner" or "Customer"` والفهرس `ux_roles_code` حساسان لحالة الأحرف؛ فيسمح النظام بإنشاء أدوار مزيفة باسم `"owner"` أو `"OWNER"` أو `"customer"` أو `"cashier"` أو `"tester"`. لا يمنح ذلك صلاحيات المالك (محمي بـ `EnsureNoOwnerOnly` و`Ordinal`) لكنه يسبب التباسًا إداريًا وفي سجلات التدقيق. | **لا** (تحقق إدخال واضح). |
| **`P01-BUG-15`** | **منخفضة (ضوابط دفاعية ومعايير هندسية)** | `StepUpService.cs:38-49`, `EmailCodeSignInService.cs:67`, `DbContextAuditRestoreTarget.cs:39-67`, `AccountGovernanceEndpoints.cs:85-90`, `GoogleSignInEndpoints.cs:63-69`, `SecurityAuditPersistence.cs:162`, `SecurityAuditQueryService.cs:56`, `DatabaseTicketStore.cs:103` | حزمة تحسينات دفاعية ومعيارية محددة: (أ) غياب تسجيل حدث أمني عند فشل/احتراق كود `StepUp` في `StepUpService.ConfirmAsync`؛ (ب) عدم عمل `.Trim()` لكود OTP في `EmailCodeSignInService.VerifyAsync` (بعكس `StepUpService:44`)؛ (ج) نافذة TOCTOU في `DbContextAuditRestoreTarget` بين `ReadCurrentAsync` و`ApplyAsync` لعملهما بسياقين منفصلين دون معاملة أو فحص `RowVersion`؛ (د) غياب `Cache-Control: no-store` على `GET /users/{id}/restrictions` و`POST /login-methods/google`؛ (هـ) اعتماد `SecurityAuditWriter` على `CURRENT_TIMESTAMP` بدل `TimeProvider` ورمي `ArgumentException` بدل `AppException` في `SecurityAuditQueryService`؛ (و) دالة عامة ميتة `DatabaseTicketStore.RevokeSessionCreatedByRequestAsync` (`0` مستدعين). | **لا** (بنود أ–و). *(ملاحظة منفصلة: وجود صلاحيتين غير مستخدمتين في `PermissionCatalog`: `System.ViewErrorLogs` و`System.ExecuteAllowlistedAction` يُوثَّق للمالك فقط ولا يُحذف دون قراره تحت `DEC-06`).* |

---

## 4. التدقيق الكامل لميتاداتا سجل الأمان (`P01-BUG-02` عبر كل الموديولات)

أثبت الجرد المستقل لكافة استدعاءات `SafeMetadata` في `src/` أن `SecurityAuditQueryService.AllowedMetadataKeys` يحجب مفاتيح غير حساسة حاسمة في `Identity` وباقي النظام، إضافةً إلى وجود **تناقض ذاتي** داخل الفلتر نفسه:

1. **التناقض الذاتي الحالي (`SecurityAuditQueryService.cs:40,44,49`):**
   - `AllowedMetadataKeys` يتضمن `"emailKind"` و`"emailQueued"`، لكن `SensitiveKeyFragments` يحتوي `"email"` مما يرفضهما دائمًا عند التشغيل! (الأنسب استبدال فحص الجزء الفرعي `"email"` بقائمة أسماء/أنماط دقيقة أو مطابقة قائمة بيضاء محكمة لا تضم أي مفتاح يحمل عنوان بريد، مع الإبقاء على حجب أي مفتاح سري صريح `token, secret, password, hash, ip, url, cookie, ticket, sessionkey, email, newEmail`).
2. **المفاتيح غير الحساسة المكتوبة فعليًا في الكود وتُحجب حاليًا:**
   - **Phase 01 (`Identity` & `Host` Auth):** `role`, `permissions`, `profileChanged`, `changed`, `active`, `restrictionId`, `type`, `requestId`, `scope`, `revokedCount`, `method`, `rememberDevice`, `sessionScope`, `operation`, `failure`, `source`, `ownershipProof`, `emailVerifiedByOperator`.
   - **Phase 10 (`CustomerMergeService`):** `sourceAccountId`, `targetAccountId`, `Orders`, `Warranties`, `Requests`, `SavedBuilds`, `addresses`, `googleMoved`.
   - **Phase 11/12 (`Export`, `Trash`, `Backups`, `DataReset`, `Storefront`):** `dataset`, `format`, `rows`, `id`, `runId`, `trigger`, `file`, `SizeBytes`, `destinations`, `error`, `tables`, `filesDeleted`, `sections`, `backupRunId`, `note`, `targetVersion`, `section`, `environment`.

---

## 5. التحقق المستقل من الضوابط الدفاعية المعتمدة في Phase 01

| الضابط الدفاعي | المرجع | حالة الالتزام الفعلي بعد فحص الكود | الملاحظات / الثغرات المرصودة |
|---|---|---|---|
| **المصادقة بلا كلمات مرور ولا SMS** | `AGENTS.md`, `01-business.md §10` | **ملتزم** | OTP 6 أرقام (`EmailCodeService`) + Google ID Token (`GoogleIdTokenValidator`) فقط. |
| **أمان الكوكي والجلسات (`__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, `SHA-256`)** | `docs/03-security.md` | **ملتزم** | تخزين بصمة `SHA-256` وتذكرة مشفرة؛ إبطال فوري بـ `AuthorizationVersion` و`RbacRevision`؛ عيب عرض الجلسات الميتة في `P01-BUG-11`. |
| **حماية CSRF (`X-CSRF-TOKEN`) والتعريب العربي الفوري** | `docs/03-security.md` | **ملتزم** | `CsrfProtectionMiddleware` قبل `UseAuthorization`، و`Results.Problem` تمر فعلًا عبر `CustomizeProblemDetails -> ApiErrorCatalog.Localize` (`Program.cs:49`). |
| **Fail-Closed RBAC (`FallbackPolicy`, `49` صلاحية، `5` `OwnerOnly`)** | `docs/03-security.md` | **ملتزم مع عيبين** | مطبّق بالكامل ومفحوص بـ `PermissionLiteralsTests`. العيوب: `P01-BUG-10` (حساب آخر مالك نشط) و`P01-BUG-14` (أدوار محجوزة بحالة أحرف مختلفة). |
| **التأكيد الإضافي (`X-Step-Up-Code` — `34` مسارًا)** | `AGENTS.md`, `docs/03-security.md` | **ملتزم مع ملاحظة** | الترتيب سليم (`UseAuthorization` قبل `EndpointFilter`). يفتقر لأوديت محاولات الفشل (`P01-BUG-15أ`)؛ وحد التكرار قيد `DEC-08`. |
| **تقييد المعدل (`18` سياسة) وترويسات الأمان و`ForwardedHeaders`** | `docs/03-security.md` | **ملتزم مع عيبين** | ترويسات الأمان قبل `UseExceptionHandler` (تغطي `500/401/403/404/429`)، و`Kestrel.AddServerHeader = false`، و`15 MB` حد الجسم، و`ForwardLimit = 1`. العيب: `P01-BUG-06` (`DateTimeOffset.UtcNow` + `Retry-After` لـ `CustomerRequest`). |
| **سجل النشاط الملحق فقط (`audit_entries`) والاسترجاع (`10` كيانات)** | `AGENTS.md`, `docs/03-security.md` | **ملتزم مع ملاحظة** | تريجرات `BEFORE UPDATE/DELETE` و`BEFORE TRUNCATE` + `REVOKE` + إخفاء `byte[]` و`AuditMasked` + منع `SaveChanges` المتزامن. ملاحظة TOCTOU صغيرة في `P01-BUG-15ج`. |
| **سجل الأمان الملحق فقط (`security_audit_events`)** | `docs/03-security.md` | **ملتزم جزئيًا** | محمي بفصل الأدوار (`SELECT, INSERT` لـ `hardware_store_audit_writer`، و`42501` مختبر)، لكنه بلا تريجر ضد مالك المخطط (اقتراح تحسين)، ويعاني من `P01-BUG-02` (حجب الميتاداتا) و`P01-BUG-13أ` (أوديت Google خارج المعاملة). |
| **حماية خصوصية DTOs العامة** | `docs/03-security.md` | **مخالف في نقطة واحدة** | **`P01-BUG-09`:** `IdentityProfileService.GetAuthorsAsync` يسرّب إيميل العميل عبر `ReviewEndpoints`. |
| **Fail-Closed لـ DataProtection وSMTP خارج Development** | `docs/03-security.md` | **ملتزم** | `IdentityAuthenticationRegistration.cs:27-41` و`IdentityAccountsRegistration.cs:38-52` و`SmtpEmailOptions.Validate`. |
| **`AppException -> ProblemDetails` RFC 9457 + تعريب + عزل Sentry** | `AGENTS.md`, `04-engineering-standards.md` | **ملتزم** | `ProblemDetailsExceptionHandler`, `Program.cs:35,49`, `ApiErrorCatalogTests` تفرض وجود ترجمة عربية لكل رسالة خطأ في الكود. |

---

## 6. تقييم جودة الاختبارات القائمة في Phase 01 (تحقق مباشر من كود الاختبارات)

قُرئت ملفات الاختبار الفعلية لتقييم **جودة التحققات (`Assertions`) لا مجرد عددها**:

| ملف الاختبار | تقييم الجودة | نقاط القوة الفعلية | نقاط الضعف والفجوات الحرجة المرصودة |
|---|---|---|---|
| `AuthenticationSessionTests.cs` (`9`) | **قوية جدًا** | تغطي التشفير، سباق `Renew`/`Remove` المتزامن، سقف 60 يومًا للعميل و14 يومًا للإداري، عزل الجلسات، ومنع `UPDATE`/`DELETE` على `security_audit_events` برمز `42501`. | لا تختبر `RetrieveAsync` أو `ListAsync` بعد رفع `RbacRevision`/`AuthorizationVersion` (مما أخفى `P01-BUG-11`)، ولا تختبر `TRUNCATE security_audit_events`. |
| `OwnerBootstrapTests.cs` (`3`) | **قوية** | اختبار سباق متزامن بالـ `Task.WhenAll`، واختبار تراجع كامل عند إسقاط `security_audit_events`. | ممتازة ضمن نطاقها. |
| `IdentityAdministrationTests.cs` (`8`) | **قوية** | اختبارات سباق متزامن لحماية آخر مالك وآخر مدير وتدرج التفويض الكامل. | لا تختبر: إعادة تفعيل/تعديل حساب مدموج (`P01-BUG-04`)، ترقية حساب مقيّد أو غير موثّق إلى `Owner` (`P01-BUG-10`)، أدوار محجوزة بحروف صغيرة `"owner"` (`P01-BUG-14`)، ولا البحث بـ `%` / `_` (`P01-BUG-05`). |
| `GoogleSignInTests.cs` (`10`) | **جيدة مع ثغرات حرجة** | تغطي التدفق الكامل عبر HTTP وCSRF وStep-Up و`404` عند غياب `ClientId`. | **لا تختبر دخول Google بحساب معطّل أو مقيّد** (سبب مرور `P01-BUG-01`!)؛ لا تختبر التفويض في `AdminUnlink` (مدير ضد مالك)؛ لا تختبر `409` عند ربط ثانٍ؛ و`0` اختبارات وحدة لـ `GoogleIdTokenValidator` (حد 8192 حرفًا). |
| `EmailCodeSignInTests.cs` (`6`) | **جيدة مع فجوات** | تغطي العد التنازلي للمحاولات، إخفاء الحساب المعطّل، فشل الأوديت، و60 يومًا مقابل 12 ساعة. | لا تختبر انتهاء صلاحية 5 دقائق، الحد الساعي (`5`/ساعة)، إلغاء الكود السابق عند إعادة الإرسال، عزل `SignIn` عن `StepUp`، رفض الحساب المقيّد، ولا كود به مسافات جانبية. |
| `StepUpTests.cs` (`1`) | **ضعيفة / محدودة جدًا** | حالة واحدة تثبت المنع دون كود، القبول مرة واحدة، ومنع إعادة الاستخدام. | لا تختبر العد التنازلي، الاحتراق بعد 5 محاولات، الانتهاء بعد 5 دقائق، تمرير كود `SignIn` كـ `StepUp`، ولا أسبقية فحص الصلاحية قبل `Step-Up`. |
| `StaffProfileTests.cs` (`5`) | **جيدة مع تحقق ضعيف** | تغطي الملاحظة، إخراج كل الأجهزة، الربط بالهاتف/الإيميل، والـ Avatar. | **تحقق ضعيف في السطر 150:** `Assert.False(string.IsNullOrWhiteSpace(author.Value.Name))` لم يتحقق من عدم تسريب البريد الإلكتروني فمرّ `P01-BUG-09`! |
| `SecurityAuditQueryTests.cs` (`1`) | **ضعيفة (اصطناعية)** | تختبر حجب `token/email/ip/url` والفلاتر الأساسية. | **تكتب JSON اصطناعيًا يدويًا** بدل تشغيل خدمات `Identity` الفعلية والاستعلام عنها — فمرت كل ثغرات `P01-BUG-02` والتناقض الذاتي لـ `emailKind`/`emailQueued` دون كشف! |
| `AuditLogTests.cs` (`11`) + `AuditInterceptorTests.cs` (`4`) + Unit (`30`) | **ممتازة** | تغطي المعاملة الموحدة، منع `UPDATE/DELETE/TRUNCATE` بالتريجر، الاسترجاع، `409` عند التغير اللاحق، التجميع بأيام القاهرة، والإخفاء. | **اعتمادية مهمة لـ `DEC-01`:** `AuditInterceptorTests.cs:3,15` يعتمد على `InventoryDbContext`/`Warehouse` (يجب نقله إلى `CatalogDbContext` أو `IdentityDbContext` لو قُرّر حذف `Modules/Inventory`). |
| `ApiContractTests.cs` (`4`) + `ApiErrorCatalogTests.cs` (`6`) + `PermissionLiteralsTests.cs` (`1`) | **ممتازة (حراس معماريون)** | تفرض آليًا تطابق `openapi.v1.json`، وجود ترجمة عربية فصحى لكل استثناء في الكود، ووجود كل صلاحية في `PermissionCatalog`. | يجب مراعاة أن أي رسالة خطأ إنجليزية جديدة في خطة الإصلاح **ستكسر `ApiErrorCatalogTests`** ما لم تُضَف ترجمتها العربية في `ApiErrorMessages.cs`. |
| `IdentityEmailOutboxTests.cs` (`4`) + `IdentityEmailProviderTests.cs` (`3`) + `EmailLayoutTests.cs` (`14`) | **قوية جدًا** | تغطي التشفير، محو الحمولة بعد الإرسال، التراجع الأسي، `DeadLetter`، النجاة بعد إعادة التشغيل بـ KeyRing، وFail-Closed لـ SMTP. | لا يوجد اختبار لاستعادة رسالة عالقة في `Processing` لأكثر من 10 دقائق (`ProcessingTimeout`). |
| **مناطق بـ `0` اختبارات backend مباشرة (`P01-GAP-01`)** | **فجوة حرجة** | — | (1) `AccountRestrictionService` بالكامل؛ (2) `IdentityEmailChangeService` بالكامل؛ (3) `IdentityProfileService.UpdateAsync` (`PATCH /profile`)؛ (4) `IdentityRateLimiting` (`429`, `Retry-After`, أوديت مُهدّأ)؛ (5) اختبار migration مستقل لدور `Tester` (`M70`) أسوةً بـ `CashierRoleTests`. |

---

## 7. أدلة التحقق المرصودة (مفصولة عن المراجعة الساكنة)

1. **التحقق من حالة Git (`git status --short --branch`):**
   - الفرع: `codex/fix-store-delivery` عند `a0b2fe1`.
   - كامل تعديلات Codex وNeon السابقة محفوظة بلا أي مساس؛ **`0` تعديلات على الكود أو الاختبارات أو قاعدة البيانات**.
2. **التحقق من البناء (`dotnet test ...` مرحلة البناء على `HardwareStore.Api.Tests.csproj`):**
   - النتيجة المرصودة: **نجح بناء `HardwareStore.Api.Tests` وكامل مشاريع `src/` بـ `0 Warning(s)` و`0 Error(s)`** (المدة `12.86s`).
3. **التحقق من مشغّل الاختبارات (`dotnet test` و`dotnet vstest` على اختبار وحدة نقي `BusinessDayTests` بدون قاعدة بيانات):**
   - النتيجة المرصودة: **فشل تشغيل `testhost` على بيئة Windows الحالية قبل بدء أي اختبار** بالاستثناء التالي:
     `System.ComponentModel.Win32Exception (5): Access is denied at ProcessManager.OpenProcess <- ProcessHelper.SetExitCallback <- DefaultEngineInvoker.SetParentProcessExitCallback`.
   - هذا يطابق القيد البيئي الموثق مسبقًا في `docs/delivery-checkpoint.md:10`.
   - **الأثر على الاعتماد:** لا تُرفع Phase 01 إلى `VERIFIED` بأي حال إلا بعد تنفيذ الإصلاحات وتشغيل جناح اختبارات الوحدة والتكامل (مع PostgreSQL 17 / Docker Desktop) وإرفاق مخرجات النجاح الفعلية لكل اختبار.

---

## 8. سجل `Re-review Required`

- **الحالة الحالية:** **`36` ملفًا تتطلب إعادة مراجعة مستقلة (`Re-review Required`)** بعد تنفيذ حزم الإصلاح `WP-1`–`WP-5` (بتاريخ 2026-12-18) — راجع `implementation-log.md` و`verification-results.md`:
  - **ملفات الإنتاج المعدَّلة (`24` ملفًا في `src/`):**
    1. `src/Common/Common.Domain/Audit/AuditRules.cs`
    2. `src/Common/Common.Infrastructure/Audit/DbContextAuditRestoreTarget.cs`
    3. `src/Host/HardwareStore.Api/AccountGovernanceEndpoints.cs`
    4. `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
    5. `src/Host/HardwareStore.Api/Audit/AuditLogService.cs`
    6. `src/Host/HardwareStore.Api/AuditEndpoints.cs`
    7. `src/Host/HardwareStore.Api/GoogleSignInEndpoints.cs`
    8. `src/Host/HardwareStore.Api/IdentityRateLimiting.cs`
    9. `src/Modules/Auditing/SecurityAuditPersistence.cs`
    10. `src/Modules/Auditing/SecurityAuditQueryService.cs`
    11. `src/Modules/Identity/AccountRestrictionService.cs`
    12. `src/Modules/Identity/Authentication/DatabaseTicketStore.cs`
    13. `src/Modules/Identity/Authentication/EmailCodeSignInService.cs`
    14. `src/Modules/Identity/Authentication/GoogleSignInService.cs`
    15. `src/Modules/Identity/Authentication/IdentityAccountProvisioner.cs`
    16. `src/Modules/Identity/Authentication/IdentitySessionService.cs`
    17. `src/Modules/Identity/Authentication/StepUpService.cs`
    18. `src/Modules/Identity/Customers/CustomerAdminService.cs`
    19. `src/Modules/Identity/IdentityAdministrationSupport.cs`
    20. `src/Modules/Identity/IdentityEmailChangeService.cs`
    21. `src/Modules/Identity/IdentityProfileService.cs`
    22. `src/Modules/Identity/IdentityRoleAdministrationService.cs`
    23. `src/Modules/Identity/IdentityUserAdministrationService.cs`
    24. `src/Modules/Identity/Staff/IdentityStaffAccountService.cs`
  - **ملفات الاختبارات المضافة والمعدَّلة (`12` ملفًا في `tests/HardwareStore.Api.Tests/`):**
    - جديدة (`4`): `AccountRestrictionTests.cs`, `IdentityEmailChangeTests.cs`, `IdentityRateLimitingTests.cs`, `TesterRoleTests.cs`.
    - معدّلة (`8`): `AuthenticationSessionTests.cs`, `EmailCodeSignInTests.cs`, `GoogleSignInTests.cs`, `IdentityAdministrationTests.cs`, `IdentityEmailOutboxTests.cs`, `SecurityAuditQueryTests.cs`, `StaffProfileTests.cs`, `StepUpTests.cs`.
  - **الملفات المحفوظة دون أي مساس:** جميع ملفات `apps/web/`, `packages/api-client/openapi.v1.json`, `BuilderService.cs`, `BuilderRules.cs`, `BuilderRulesTests.cs`, وجميع الترحيلات (`Migrations`).

---

## 9. خطة الإصلاح التفصيلية قبل التنفيذ (مستقلة تمامًا عن `DEC-01` إلى `DEC-10`)

> **تنبيه إلزامي:** لا يبدأ تنفيذ أي حزمة أدناه إلا بعد إذن صريح بالبدء في تعديلات الكود (ومراعاة `DEC-05` بخصوص حفظ checkpoint لتعديلات Codex/Neon قبل تعديل الكود). جميع البنود أدناه **مستقلة 100% عن القرارات المعلقة `DEC-01`–`DEC-10`** ولا تغير الواجهة أو التصميم أو PC Builder أو عقد OpenAPI (ما لم يتغير شكل استجابة، وهو غير مطلوب هنا).

### الحزمة `WP-1`: ثغرات الأمن والخصوصية الحرجة (`P01-BUG-01`, `P01-BUG-09`, `P01-BUG-10`)
1. **`P01-BUG-01` (`GoogleSignInService.cs`):**
   - استبدال `google.Email.Trim().ToLowerInvariant()` بـ `IdentityLoginService.NormalizeIdentifier(google.Email)` في السطر 49.
   - التأكد من عدم استدعاء `FindOrCreateVerifiedAsync` أو `AddLinkAsync` لأي حساب غير نشط أو مقيّد أو مرتبط مسبقًا بحساب Google آخر.
2. **`P01-BUG-09` (`IdentityProfileService.cs:28-37`):**
   - تعديل `GetAuthorsAsync` ليعرض اسم الشخص الآمن (`Person.FullName` — الكلمة الأولى أو الاسم مع استبعاد أي قيمة تحتوي `@` كصمام أمان، أسوةً بـ `BuildAuthors.cs`) بدل `account.Username` كي لا يتسرب بريد العميل أبدًا عبر `ReviewEndpoints`.
   - تحديث `StaffProfileTests.cs:150` للتحقق الصريح أن `author.Value.Name` لا يساوي البريد الإلكتروني ولا يحتوي `@`.
3. **`P01-BUG-10` (`IdentityAdministrationSupport.cs` + `IdentityUserAdministrationService.cs`):**
   - تحديث `EnsureAdministrativeAccessAsync` و`EnsureNotLastOwnerAsync` لاستبعاد أي حساب لديه `AccountRestriction` نشط (`RevokedAtUtc == null` و(`Ban` أو `ExpiresAtUtc == null || ExpiresAtUtc > now`)) أو `IsEmailVerified == false` (مع مراعاة عدم كسر اختبارات `IdentityAdministrationTests` التي تؤسس المالك الأول بـ `IsEmailVerified = true` — التحقق من الاختبارات التي تنشئ مالكًا ثانيًا مثل `IdentityAdministrationTests.cs:86` الذي يضع `IsEmailVerified = false`!).
   - منع `AssignRolesAsync` من ترقية حساب عليه تقييد نشط إلى دور `Owner` (أو أي دور يحوي `System.ManageUsers`) برفض `409` + إضافة ترجمة عربية في `ApiErrorMessages.cs`.

### الحزمة `WP-2`: تقييدات الحسابات وتغيير الإيميل وذرية المصادقة (`P01-BUG-07`, `P01-BUG-08`, `P01-BUG-12`, `P01-BUG-13`)
1. **`P01-BUG-07` + `P01-BUG-12` (`IdentityEmailChangeService.cs`):**
   - توحيد `NormalizeEmail` مع `EmailCodeSignInService.NormalizeEmail` (`FormC` + `EmailAddressAttribute` + `NormalizeIdentifier`) وحفظ `NewEmail` مطبّعًا بـ `FormC`.
   - في `RequestAsync`: قفل صف `user_accounts ... FOR UPDATE` قبل إلغاء الطلبات السابقة وإنشاء الطلب الجديد، وفحص `AccountRestrictions` النشطة.
   - في `ConfirmAsync`: فحص `AccountRestrictions` النشطة (`401`)، إلغاء أي `EmailCode` نشط للبريد القديم (`NormalizedEmail`), والتقاط `23505` على `ux_user_accounts_normalized_email` وتحويله إلى `409` (مع إزالة الالتزام قبل الرمي المسبب لـ `SafeRollbackAsync` بعد `Commit`).
2. **`P01-BUG-08` (`AccountRestrictionService.cs`):**
   - رفض `ExpiresAtUtc is not null` عند `type == AccountRestrictionType.Ban` بـ `400`.
   - فحص `request.Reason.Trim().Length > 1000` في `ReinstateAsync` بـ `400`.
   - رفض تطبيق تقييد على حساب مدموج (`MergedIntoAccountId is not null` → `409`).
   - استدعاء `adminSupport.TryWriteRejectionAuditAsync` عند فشل `403`/`409`.
3. **`P01-BUG-13` (`GoogleSignInService.cs`, `IdentityAccountProvisioner.cs`, `EmailCodeSignInService.cs`):**
   - تحويل كتابة `Identity.Google.Linked` و`Identity.Google.Unlinked` إلى `ISecurityAuditTransactionWriter` داخل نفس المعاملة، ومعالجة `23505` على `external_logins`.
   - إضافة قفل `pg_advisory_xact_lock(hashtextextended(normalizedEmail, 0))` داخل `IdentityAccountProvisioner.FindOrCreateVerifiedAsync` وعدم تعديل `IsEmailVerified` لحساب غير نشط أو مقيّد.
   - في `EmailCodeSignInService.RequestAsync`: إرجاع تذكرة وهمية (مضادة لتعداد الحسابات) دون إرسال بريد للحساب المقيّد أيضًا أسوةً بالحساب غير النشط.

### الحزمة `WP-3`: إدارة المستخدمين والأدوار والجلسات (`P01-BUG-04`, `P01-BUG-05`, `P01-BUG-11`, `P01-BUG-14`)
1. **`P01-BUG-04` (`IdentityUserAdministrationService.cs`):** منع إعادة تفعيل أو تعديل أدوار حساب مدموج (`account.MergedIntoAccountId is not null` → `409`).
2. **`P01-BUG-05` (`IdentityUserAdministrationService.BuildUserQuery`):** استخدام `LikePattern.Contains` مع `LikePattern.Escape` في كافة استدعاءات `EF.Functions.ILike`.
3. **`P01-BUG-11` (`IdentitySessionService.cs`, `IdentityStaffAccountService.cs`, `CustomerAdminService.cs`):** تصفية الجلسات النشطة بمطابقة `session.AuthorizationVersion == account.AuthorizationVersion` و`session.RbacRevision == currentRbacRevision` تمامًا كما يفعل `DatabaseTicketStore.RetrieveAsync`.
4. **`P01-BUG-14` (`IdentityRoleAdministrationService.cs`):** فحص الأدوار المحجوزة (`Owner`, `Customer`, `Cashier`, `Tester`) وتكرار `Code` بدون حساسية لحالة الأحرف (`ToLower` / `OrdinalIgnoreCase`).

### الحزمة `WP-4`: سجل الأمان، تقييد المعدل، والتحسينات الدفاعية (`P01-BUG-02`, `P01-BUG-06`, `P01-BUG-15`)
1. **`P01-BUG-02` (`SecurityAuditQueryService.cs`):**
   - تحديث `AllowedMetadataKeys` بكامل المفاتيح الآمنة المرصودة في القسم 4 (مع إزالة التناقض الذاتي لـ `"emailKind"`/`"emailQueued"`/`"emailVerifiedByOperator"` بفحص دقيق يمنع تسريب أي قيمة بريد أو سر دون تعطيل المفاتيح البيضاء الصريحة).
   - استبدال `ArgumentException` في `QueryAsync:57` بـ `AuditException(400, ...)` (أو إزالة `try/catch` في `AuditEndpoints.cs:102`).
2. **`P01-BUG-06` (`IdentityRateLimiting.cs`):**
   - حقن/قراءة `TimeProvider` من `context.RequestServices.GetRequiredService<TimeProvider>()` في `OnRejected`/`ShouldAuditRejection` بدل `DateTimeOffset.UtcNow`.
   - إضافة `IdentityRateLimitPolicies.CustomerRequest` إلى فرع `"600"` في `RetryAfterSeconds`.
3. **`P01-BUG-15` (التحسينات الدفاعية المتبقية):**
   - تسجيل حدث أمني `Identity.StepUp.Failed` عند فشل/احتراق كود `StepUp` في `StepUpService.ConfirmAsync`.
   - عمل `code?.Trim()` في `EmailCodeSignInService.VerifyAsync` قبل `EmailCodeService.VerifyAsync`.
   - دمج فحص `EnsureUnchangedSince` وتطبيق الاسترجاع في `DbContextAuditRestoreTarget` داخل نفس الـ `DbContext`/المعاملة (أو تمرير `RowVersion` المتوقع) لإغلاق نافذة TOCTOU.
   - إضافة `IdentityHttp.NoStore(context)` على `GET /api/v1/admin/identity/users/{id}/restrictions` و`POST /api/v1/identity/login-methods/google`.
   - استخدام `TimeProvider` لـ `OccurredAtUtc` في `SecurityAuditWriter`.
   - إزالة الدالة الميتة `DatabaseTicketStore.RevokeSessionCreatedByRequestAsync` (بعد التأكد من صفر استخدامات).
   - **إضافة الترجمة العربية الفصحى لكل رسالة خطأ جديدة** في `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`.

### الحزمة `WP-5`: إغلاق فجوات الاختبارات والتحقق الفعلي لرفع Phase 01 إلى `VERIFIED` (`P01-GAP-01`)
1. **`AccountRestrictionTests.cs` (جديد — PostgreSQL 17):** `Apply` (`Suspension`/`Ban`), رفض `Ban + ExpiresAtUtc` (`400`), `Reinstate`, رفض `Reason > 1000` (`400`), `RowVersion` (`409`), حماية الذات و`Owner` (`409`), التفويض (`403`) + أوديت الرفض، منع الدخول عبر OTP وGoogle بعد التقييد، ومنع تأكيد تغيير الإيميل لحساب مقيّد.
2. **`IdentityEmailChangeTests.cs` (جديد — PostgreSQL 17):** `Request` + Step-Up + رفض الإيميل غير الصالح (`a@@b` → `400`) + رفض التكرار (`409`), `Confirm` + `FOR UPDATE` + إلغاء الجلسات + إلغاء `EmailCode` القديم + منع إعادة الاستخدام والانتهاء، وتصادم متزامن يرجع `409` لا `500`.
3. **`IdentityProfileTests.cs` (أو توسيع `StaffProfileTests.cs`):** اختبار `PATCH /api/v1/identity/profile` (`UpdateAsync`), وتأكيد أن `GetAuthorsAsync` + `ReviewEndpoints` لا تسرّب البريد الإلكتروني أبدًا.
4. **`IdentityRateLimitingTests.cs` (جديد):** اختبار `429`, تحقق `Retry-After: 600` لـ `CustomerRequest`, وتهدئة أوديت الـ Rate Limit باستخدام `TimeProvider`.
5. **توسيع الاختبارات القائمة:**
   - `GoogleSignInTests.cs`: دخول Google لحساب معطّل/مقيّد (يثبت عدم إنشاء `ExternalLogin` وعدم تفعيل `IsEmailVerified`), تفويض `AdminUnlink` ضد `Owner`, و`409` للربط الثاني.
   - `StepUpTests.cs`: العد التنازلي + الاحتراق بعد 5 محاولات + الانتهاء + عزل `SignIn` عن `StepUp` + تسجيل `Identity.StepUp.Failed`.
   - `AuthenticationSessionTests.cs`: إخفاء الجلسات الميتة بعد رفع `RbacRevision` في `ListAsync` و`StaffAccountView.ActiveSessions`.
   - `IdentityAdministrationTests.cs`: منع إعادة تفعيل/تعديل حساب مدموج (`409`), منع ترقية مقيّد/غير موثّق لتجاوز آخر مالك نشط (`409`), رفض `"owner"`/`"OWNER"` (`409`), والبحث بـ `%` و`_`.
   - `SecurityAuditQueryTests.cs`: تشغيل خدمات `Identity` فعلية (إنشاء دور، تقييد، تسجيل دخول، تغيير إيميل) والتحقق من ظهور كامل الميتاداتا الآمنة وحجب الأسرار.
   - `TesterRoleTests.cs` (جديد): اختبار migration مستقل يثبت صلاحيات `Tester` الثلاث بالضبط أسوةً بـ `CashierRoleTests.cs`.
6. **بوابة الاعتماد لرفع Phase 01 إلى `VERIFIED`:**
   - `dotnet build HARDWARE_STORE.slnx` (`0` أخطاء و`0` تحذيرات).
   - تشغيل كامل جناح اختبارات Phase 01 (الوحدة + التكامل على PostgreSQL 17 عبر مشغّل xUnit/بيئة تسمح بـ `testhost` مع Docker Desktop) وإرفاق الأعداد الفعلية (Passed/Failed/Skipped).
   - `ApiContractTests` + `ApiErrorCatalogTests` + `PermissionLiteralsTests` ناجحة 100%.

---

## 10. البنود المحجوبة / المؤجلة بانتظار المالك (لا تُمس في خطة التنفيذ)

- **`DEC-01`:** مصير `src/Modules/Inventory` (مع ملاحظة اعتمادية `AuditInterceptorTests` عليه).
- **`DEC-03`:** توثيق مخطط `public` في `docs/02-architecture.md` (مع تثبيت سلامة `AuditUserAccountReference`).
- **`DEC-05`:** استراتيجية حفظ checkpoint لتعديلات Codex/Neon على `codex/fix-store-delivery` قبل بدء أي تعديل كود.
- **`DEC-06`:** مشروع `Common.Application` الفارغ + صلاحيتا `System.ViewErrorLogs` و`System.ExecuteAllowlistedAction` غير المستخدمتين في `PermissionCatalog`.
- **`DEC-08`:** حد تكرار أكواد `Step-Up` (`5`/ساعة للبريد + `10`/ساعة مشتركة بالـ IP).
- **`DEC-09`:** تفعيل `PersonClassificationPolicy.ApplyForRoles` في `AssignRolesAsync` (`P01-BUG-03`).
- **`DEC-10`:** سياسة الاحتفاظ/التنظيف لجداول `auth_sessions`, `email_codes`, `identity_email_outbox`.
- **`DEC-02`, `DEC-04`, `DEC-07`:** معلقة للمراحل القادمة (05، 07، 10، 11، 12).
