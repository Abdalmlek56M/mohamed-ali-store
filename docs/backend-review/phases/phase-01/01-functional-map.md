# الخريطة الوظيفية التفصيلية — Phase 01: الأسس المعمارية والهوية والصلاحيات والـ Step-Up وسجل النشاط

- **تاريخ الإعداد:** 2026-12-18
- **النطاق:** `src/Common/*`، `src/Modules/Identity/*`، `src/Modules/Auditing/*`، وطبقة الأسس والأمن والمصادقة والتفويض وسجل النشاط والموظفين في `src/Host/HardwareStore.Api/*`.
- **الحالة:** `REVIEWED` (مراجعة وتوثيق ساكن فقط — `0` تعديلات كود، `0` تعديلات قاعدة بيانات، `0` تشغيل اختبارات، كامل تعديلات Codex/Neon على `codex/fix-store-delivery` محفوظة دون مساس).
- **المرجع الحاكم:** `AGENTS.md`، `docs/01-business.md` (§10 و§13)، `docs/02-architecture.md`، `docs/03-security.md`، `docs/04-engineering-standards.md`.
- **تنبيه منهجي:** كل فقرة أدناه تميّز صراحةً بين:
  - **[قاعدة موثقة]** — منصوص عليها في التوثيق المعتمد.
  - **[سلوك موجود في التنفيذ]** — مرصود فعليًا في الكود الحالي.
  - **[قرار تجاري غير محدد]** — يحتاج بتّ المالك دون افتراض.
  - **[اقتراح تحسين]** — ملاحظة فنية/تشغيلية مقترحة للمرحلة التنفيذية.

---

## فهرس العمليات التجارية في Phase 01

| الرمز | العملية التجارية | الموديول / المكونات الرئيسية |
|---|---|---|
| **P01-01** | تهيئة المالك الأول للنظام (`First Owner Bootstrap`) | `Host/OwnerBootstrapCommand`, `Identity/OwnerBootstrap` |
| **P01-02** | تسجيل الدخول بكود البريد الإلكتروني (`Email 6-Digit OTP`) | `Host/EmailCodeSignInEndpoints`, `Identity/Authentication/EmailCode*`, `IdentityAccountProvisioner`, `IdentityLoginService` |
| **P01-03** | تسجيل الدخول عبر Google وإدارة ربط/فصل Google | `Host/GoogleSignInEndpoints`, `Identity/Authentication/Google*` |
| **P01-04** | إدارة الجلسات والأجهزة وتنبيهات الجهاز الجديد | `Host/IdentitySessionEndpoints`, `Identity/Authentication/DatabaseTicketStore`, `IdentitySessionService`, `NewDeviceSignInAlerts` |
| **P01-05** | التأكيد الإضافي للعمليات الحساسة (`Step-Up`) | `Host/StepUpEndpoints`, `Identity/Authentication/StepUpService` (عبر 31 نقطة API) |
| **P01-06** | الملف الشخصي والصورة وتغيير البريد الإلكتروني والإشعارات | `Host/IdentityCurrentUserEndpoints`, `ProfileAvatarEndpoints`, `AccountGovernanceEndpoints`, `Identity/IdentityProfileService`, `IdentityEmailChangeService`, `NotificationService` |
| **P01-07** | إدارة الموظفين وحساباتهم الإدارية (`Staff Lifecycle`) | `Host/IdentityAdministrationEndpoints`, `Host/Staff/StaffProfileComposer`, `Identity/IdentityUserAdministrationService`, `IdentityStaffAccountService`, `StaffCustomerLink` |
| **P01-08** | إدارة الأدوار والصلاحيات وسياسة التفويض (`RBAC & Delegation`) | `Identity/PermissionCatalog`, `PermissionAuthorization*`, `IdentityDelegationPolicy`, `IdentityRoleAdministrationService`, `IdentityAdministrationSupport` |
| **P01-09** | تقييد الحسابات وإعادة تفعيلها (`Suspension / Ban / Reinstate`) | `Host/AccountGovernanceEndpoints`, `Identity/AccountRestrictionService` |
| **P01-10** | بريد الهوية والنظام الصادر الموثوق (`Identity Email Outbox & SMTP`) | `Identity/IdentityEmailOutbox`, `SmtpEmailProvider`, `EmailLayout` |
| **P01-11** | سجل النشاط التجاري الملحق فقط واسترجاع القيم (`Business Audit Log`) | `Common.Domain/Audit/*`, `Common.Infrastructure/Audit/*`, `Auditing/AuditEntries`, `AuditDays`, `Host/Audit/*`, `Host/AuditEndpoints` |
| **P01-12** | سجل أحداث الأمان الملحق فقط (`Security Audit Events`) | `Auditing/SecurityAuditPersistence`, `SecurityAuditQueryService`, `Host/AuditEndpoints` |
| **P01-13** | الأسس العابرة للموديولات والضوابط الدفاعية في `Host` | `Common.Domain/AppException`, `BusinessDay`, `Host/Program`, `ProblemDetailsExceptionHandler`, `ApiErrorCatalog`, `CsrfProtectionMiddleware`, `IdentityRateLimiting`, `DatabaseMigrator`, `OpenApiSetup` |

---

## P01-01: تهيئة المالك الأول للنظام (`First Owner Bootstrap`)

1. **الهدف التجاري:** إنشاء دور `Owner` بكامل صلاحيات الكتالوج (`49` صلاحية) وأول حساب مالك للمتجر مرة واحدة فقط محليًا عند تهيئة البيئة، دون كلمات مرور أو نقطة HTTP عامة. `[قاعدة موثقة]`
2. **المستخدم المسؤول عنها:** مشغّل النظام محليًا عبر سطر الأوامر (`--bootstrap-owner`) مع تفعيل `OwnerBootstrap:Enabled=true` مؤقتًا. `[سلوك موجود في التنفيذ]`
3. **البيانات المطلوبة:** `Username` (≤ 128 حرفًا)، `Email` (≤ 255 حرفًا، بريد صالح)، `FullName` (≤ 255 حرفًا) عبر الإدخال التفاعلي.
4. **شروط بدء العملية:**
   - تشغيل التطبيق بالعلم `--bootstrap-owner` ووجود `OwnerBootstrap:Enabled = true` وإلا يُرفَض برمز خروج `2`. `[سلوك موجود في التنفيذ]`
   - عدم وجود دور `Owner` مسبقًا في `roles` وعدم وجود حدث `Owner.Bootstrapped` بحالة `Succeeded` في `security_audit_events`. `[سلوك موجود في التنفيذ]`
   - عدم تعارض `NormalizedUsername` أو `NormalizedEmail` مع أي حساب قائم.
5. **خطوات التنفيذ الطبيعية:**
   1. تطبيع البيانات (`Trim` + `NFC` + `ToUpperInvariant` للمعرفات) وفحصها قبل فتح أي اتصال قاعدة بيانات.
   2. فتح معاملة واحدة على `IdentityDbContext` ومشاركتها مع `SecurityAuditDbContext` على نفس الاتصال والمعاملة، وأخذ قفل `pg_advisory_xact_lock(0x524947584F574E)`.
   3. التحقق من عدم التهيئة المسبقة وعدم التصادم.
   4. استكمال أي صلاحية ناقصة في جدول `permissions` من `PermissionCatalog.All`.
   5. إنشاء دور `Owner` ومنحه كل الصلاحيات الـ `49` في `role_permissions`.
   6. إنشاء `Person` (`IsEmployee = true`, `IsActive = true`) وتخصيص كود `PER-yyyyMM-NNNNN` عبر `PersonCodeGenerator` بتوقيت القاهرة.
   7. إنشاء `UserAccount` (`IsEmailVerified = true`, `IsActive = true`, `AuthorizationVersion = 1`) وربطه بدور `Owner` في `user_roles`.
   8. رفع `authorization_state.rbac_revision` بمقدار `+1`.
   9. تسجيل حدث `Owner.Bootstrapped` (`Succeeded`, `System`) داخل نفس المعاملة، ثم `Commit`.
6. **الحالات المسموح بها حسب قواعد العمل:** تشغيل ناجح مرة واحدة فقط؛ أي محاولة ثانية تُرفَض بـ `AlreadyInitialized`. المالك يدخل بعدها عبر كود الإيميل أو Google بلا كلمة مرور. `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** إدراج صفوف في `permissions` (إن نقصت)، `roles`، `role_permissions`، `person_code_counters`، `persons`، `user_accounts`، `user_roles`، `security_audit_events`، وتحديث `authorization_state`. وتُسجَّل التغييرات على الكيانات المراقبة أيضًا في `audit_entries` عبر `AuditSaveChangesInterceptor` (بفاعل `System`).
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** لا يوجد.
10. **التأثير على التقارير:** لا يوجد (عدا ظهور حدث التأسيس في `security_audit_events` و`audit_entries`).
11. **التأثير على الموديولات الأخرى:** يُمكّن إدارة جميع الموديولات لاحقًا لامتلاك المالك كافة الـ `49` صلاحية، بما فيها الصلاحيات الـ `5` الحصرية للمالك.
12. **الإلغاء والتراجع والاسترداد:** إذا فشل أي جزء بما فيه كتابة `security_audit_events` تتراجع المعاملة بالكامل (`Rollback`)، ويُحاول تسجيل حدث `Owner.BootstrapFailed` خارج المعاملة. لا توجد عملية "إلغاء مالك" لأن القاعدة تمنع حذف/تعطيل آخر مالك نشط.
13. **الاختبارات الحالية:** `OwnerBootstrapTests.cs` (3 اختبارات تكامل: الذرية ومنح كل الصلاحيات ومنع التكرار، تراجع كامل عند فشل الأوديت، رفض الإدخال غير الصالح قبل لمس DB).
14. **البيانات أو القرارات التجارية الناقصة:** لا يوجد قرار تجاري ناقص. `[اقتراح تحسين]`: التأكد من بقاء `OwnerBootstrap:Enabled=false` في إعدادات الإنتاج (`deploy/`) بعد التشغيل الأول (تُراجَع في Phase 12).

---

## P01-02: تسجيل الدخول بكود البريد الإلكتروني (`Email 6-Digit OTP Sign-In`)

1. **الهدف التجاري:** مصادقة موحدة للعملاء والموظفين بكود 6 أرقام على الإيميل دون كلمات مرور أو SMS، مع إنشاء حساب عميل تلقائيًا عند أول دخول لبريد جديد وتوثيق بريد الموظف المدعو عند أول دخول. `[قاعدة موثقة — docs/01-business.md §10, docs/03-security.md]`
2. **المستخدم المسؤول عنها:** أي زائر/عميل/موظف (نقطتان عامتان `.AllowAnonymous()`): `POST /api/v1/identity/email-code/request` و`POST /api/v1/identity/email-code/verify`.
3. **البيانات المطلوبة:**
   - الطلب الأول: `Email` + `X-CSRF-TOKEN` + `Accept-Language` اختياري (لتحديد لغة البريد).
   - التحقق: `Email` + `Code` (6 أرقام ASCII) + `RememberDevice` (`bool`) + `X-CSRF-TOKEN`.
4. **شروط بدء العملية:**
   - اجتياز `CsrfProtectionMiddleware`.
   - اجتياز حدود المعدل بالـ IP: `EmailCodeRequest` (`10 / ساعة`) و`EmailCodeVerify` (`20 / 10 دقائق`).
   - بريد إلكتروني صالح (≤ 255 حرفًا، `EmailAddressAttribute`).
5. **خطوات التنفيذ الطبيعية:**
   - **طلب الكود (`RequestAsync`):**
     1. تطبيع البريد (`Trim + NFC + ToUpperInvariant`).
     2. إذا كان الحساب موجودًا وغير نشط (`IsActive = false`) يُرجع `202 Accepted` بتذكرة وهمية (`ExpiresInSeconds`, `ResendAfterSeconds`) دون إرسال بريد لمنع كشف وجود/حالة الحساب (`Account Enumeration`). `[قاعدة موثقة]`
     3. قفل العنوان بـ `pg_advisory_xact_lock(hashtextextended(normalizedEmail, 0))` لمنع سباق الطلبات.
     4. فحص التهدئة: حد `60` ثانية بين إرسال وآخر، وحد `5` أكواد في الساعة لنفس البريد والغرض (`SignIn`). عند التقييد لا يُرسل كود جديد وتُرجع التذكرة بوقت إعادة المحاولة. `[سلوك موجود في التنفيذ]`
     5. إلغاء أي كود سابق غير مستخدم لنفس البريد والغرض (`RevokedAtUtc = now`). `[قاعدة موثقة]`
     6. توليد كود عشوائي من 6 أرقام (`RandomNumberGenerator.GetInt32(100000, 1000000)`), تشفيره عبر DataProtection (`HardwareStore.Identity.EmailCode.v1`), حفظه بانتهاء بعد `5` دقائق، وإدراجه في `identity_email_outbox` داخل نفس المعاملة. `[قاعدة موثقة]`
   - **التحقق (`VerifyAsync`):**
     1. قفل صف الكود النشط بـ `SELECT ... FOR UPDATE`.
     2. التحقق من عدم انتهاء الصلاحية (`ExpiresAtUtc > now`) وعدم استنفاد المحاولات (`Attempts < 5`).
     3. مقارنة بزمن ثابت (`CryptographicOperations.FixedTimeEquals`):
        - عند الخطأ: زيادة `Attempts++` وحرق الكود (`RevokedAtUtc = now`) عند المحاولة الخامسة، وإرجاع `401` مع `extensions.attemptsLeft` وتسجيل `Identity.Login.Failed`.
        - عند الصواب: تعيين `UsedAtUtc = now` (استخدام واحد).
     4. استدعاء `IdentityAccountProvisioner.FindOrCreateVerifiedAsync`: إذا كان البريد جديدًا ينشئ `Person` (`IsCustomer = true`, `PER-yyyyMM-NNNNN`) + `UserAccount` (`IsEmailVerified = true`) + دور `Customer`؛ وإذا كان موجودًا (كموظف مدعو) يُفعّل `IsEmailVerified = true`.
     5. استدعاء `IdentityLoginService.CreateVerifiedSessionAsync`: يتحقق من `IsActive` و`IsEmailVerified` وعدم وجود `AccountRestriction` نشط، ويأخذ `SELECT ... FROM authorization_state WHERE id = 1 FOR SHARE` لبناء `ClaimsPrincipal` محمّلًا بـ `NameIdentifier`, `authorization_version`, `rbac_revision`, `email_verified`, `Role`, `permission`, `identity_session_scope=Full`.
     6. استدعاء `IdentitySignIn.CompleteAsync`: يكتب حدث `Identity.Login.Succeeded` أولًا (إن فشل لا تُنشأ جلسة)، ثم يرسل تنبيه جهاز جديد (إن انطبقت الشروط) قبل تخزين الجلسة، ثم `HttpContext.SignInAsync` بـ `IsPersistent = RememberDevice` ليُخزَّن عبر `DatabaseTicketStore`.
6. **الحالات المسموح بها حسب قواعد العمل:** بريد جديد → عميل جديد؛ موظف مدعو غير موثق → توثيق ودخول بصلاحياته؛ حساب موقوف أو مقيّد → رفض الدخول برسالة عامة (`401`). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** إدراج/تحديث `email_codes`، إدراج `identity_email_outbox`، إدراج محتمل في `persons` + `person_code_counters` + `user_accounts` + `user_roles`، إدراج `auth_sessions`، وإدراج `security_audit_events`.
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** لا يوجد.
10. **التأثير على التقارير:** يظهر الحساب الجديد في قوائم العملاء إن كان عميلًا، وتُسجَّل أحداث الدخول في `security_audit_events`.
11. **التأثير على الموديولات الأخرى:** `apps/web` تدمج مفضلة الضيف بعد الدخول؛ طلبات الضيف بنفس الهاتف تظهر في ملف العميل 360 (`Retail` + `Storefront` + `PcBuilder`).
12. **الإلغاء والتراجع والاسترداد:** لا يوجد تراجع عن إنشاء حساب العميل (يُعطَّل أو يُدمج لاحقًا إداريًا)؛ إعادة إرسال الكود تُلغي الكود السابق تلقائيًا؛ الجلسة قابلة للإلغاء الفوري عبر `IdentitySessionService`.
13. **الاختبارات الحالية:** `EmailCodeSignInTests.cs` (6 اختبارات تكامل)، `IdentitySessionEndpointTests.cs` (CSRF)، `EmailLayoutTests.cs` (قالب بريد الكود).
14. **البيانات أو القرارات التجارية الناقصة:** لا يوجد قرار تجاري ناقص للـ Sign-In. *(ملاحظة سلوك في `EmailCodeSignInService.cs`: لو وصلت محاولة تحقق على حساب مقيّد بعد كود صحيح، يُستهلك الكود أولًا ثم يُرفض الدخول في `CreateVerifiedSessionAsync` بـ `AccountRestricted` — سلوك مقبول أمنيًا).*

---

## P01-03: تسجيل الدخول عبر Google وإدارة ربط/فصل Google

1. **الهدف التجاري:** إتاحة الدخول بضغطة زر بحساب Google للعملاء والموظفين دون تخزين `ClientSecret`، مع إمكانية ربط حساب Google واحد فقط لكل حساب وفصله ذاتيًا أو إداريًا. `[قاعدة موثقة — docs/01-business.md §10, docs/03-security.md]`
2. **المستخدم المسؤول عنها:**
   - الدخول: أي مستخدم (`POST /api/v1/identity/google` — `.AllowAnonymous()`).
   - عرض/ربط/فصل ذاتي: المستخدم المسجّل (`GET|POST|DELETE /api/v1/identity/login-methods[/google]`).
   - فصل إداري: موظف يملك `System.ManageUsers` + Step-Up (`DELETE /api/v1/admin/identity/users/{id}/google`) أو `Customers.Manage` + Step-Up (`POST /api/v1/admin/customers/{id}/google/unlink` — يُستكمل في Phase 10).
3. **البيانات المطلوبة:** `IdToken` (JWT من Google بحد ≤ 8192 حرفًا)، `RememberDevice` عند الدخول، و`X-Step-Up-Code` عند الربط أو الفصل الذاتي أو الفصل الإداري.
4. **شروط بدء العملية:**
   - ضبط `Identity:Google:ClientId` وإلا ترجع نقاط التحقق `404` (`Google sign-in is not configured`). `[قاعدة موثقة]`
   - اجتياز CSRF وحد المعدل (`EmailCodeVerify` = 20 / 10 دقائق على الدخول).
   - للربط/الفصل: جلسة نشطة + كود `X-Step-Up-Code` حديث.
   - للفصل الإداري: صلاحية `System.ManageUsers` + `X-Step-Up-Code` + اجتياز `IdentityDelegationPolicy.EnsureCanManageUser` تحت قفل `authorization_state`.
5. **خطوات التنفيذ الطبيعية:**
   - **التحقق من التوكن (`GoogleIdTokenValidator`):** يجلب مفاتيح OIDC الرسمية من `accounts.google.com/.well-known/openid-configuration` (HTTPS فقط)، يتحقق من التوقيع، المصدر (`https://accounts.google.com` أو `accounts.google.com`)، الجمهور (`ClientId`)، الصلاحية (`ClockSkew = 2 min`)، ووجود `sub` و`email` وعلم `email_verified`.
   - **الدخول (`SignInAsync`):**
     1. يبحث في `external_logins` بـ `(Provider="Google", Subject=sub)`.
     2. إن لم يوجد ربط سابق: يشترط `google.EmailVerified == true`، ويفترض فحص حالة الحساب القائم بنفس الإيميل (انظر عيب `P01-BUG-01` أدناه!)، ثم يستدعي `provisioner.FindOrCreateVerifiedAsync`، ويتحقق ألا يكون الحساب مرتبطًا بحساب Google آخر (`OtherGoogleAccountLinked`)، ثم يضيف صفًا في `external_logins`.
     3. يستدعي `loginService.CreateVerifiedSessionAsync` ثم `IdentitySignIn.CompleteAsync`.
   - **الربط الذاتي (`LinkAsync`):** يقبل أي بريد Google صالح (لا يشترط تطابقه مع إيميل الحساب)، يرفض بـ `409` لو كان حساب Google مرتبطًا بحساب آخر أو لو كان لدى الحساب ربط Google قائم بالفعل؛ إن كان مربوطًا بنفس الحساب يرجع بدون خطأ (Idempotent)، ويكتب حدث `Identity.Google.Linked`. `[سلوك موجود في التنفيذ]`
   - **الفصل (`UnlinkAsync`):** داخل معاملة (وتحت `LockAuthorizationStateAsync` + `EnsureCanManageUser` إذا كان الفاعل غير صاحب الحساب)، يحذف صف `external_logins` (أو يرجع `404` إن لم يوجد ربط) ويكتب `Identity.Google.Unlinked`. يبقى الدخول بكود الإيميل متاحًا دائمًا.
6. **الحالات المسموح بها حسب قواعد العمل:** ربط Google واحد فقط لكل حساب (`ux_external_logins_account_provider`)، وربط واحد فقط لكل `Google Subject` (`PK(provider, subject)`). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** إدراج/حذف في `external_logins`؛ وعند الدخول لأول مرة: إنشاء `persons`/`user_accounts`/`user_roles`، `auth_sessions`، و`security_audit_events`. (جدول `external_logins` مراقب أيضًا بـ `AuditSaveChangesInterceptor` لأنه غير مستثنى في `IdentityDbContext`).
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** لا يوجد.
10. **التأثير على التقارير:** أحداث الدخول والربط والفصل في `security_audit_events` + تغييرات `external_logins` في `audit_entries`.
11. **التأثير على الموديولات الأخرى:** يظهر في ملف العميل 360 (`CustomerProfileComposer`) وملف المستخدم (`login-methods`).
12. **الإلغاء والتراجع والاسترداد:** الفصل (`Unlink`) فوري وآمن لأن الإيميل OTP يعمل دائمًا كطريقة دخول أساسية.
13. **الاختبارات الحالية:** `GoogleSignInTests.cs` (10 اختبارات تكامل ممتازة، **لكنها لا تغطي محاولة دخول Google بحساب غير نشط أو مقيّد!**).
14. **البيانات أو القرارات التجارية الناقصة + عيب كود حرج مكتشف ساكنًا:**
    - **[عيب كود مكتشف ساكنًا — `P01-BUG-01`]:** في `src/Modules/Identity/Authentication/GoogleSignInService.cs:49` كُتب:
      `var normalizedEmail = google.Email.Trim().ToLowerInvariant();`
      بينما عمود `user_accounts.normalized_email` مُخزَّن بأحرف كبيرة (`ToUpperInvariant()` عبر `IdentityLoginService.NormalizeIdentifier`) ومقارنة PostgreSQL حساسة لحالة الأحرف! النتيجة: استعلام `existingAccount` (السطور 50–53) يرجع `null` دائمًا، مما يعطّل فحص `IsActive` و`AccountRestriction` (السطور 54–64) قبل الربط؛ فيقوم `provisioner` بتحويل `IsEmailVerified = true` وربط `ExternalLogin` بحساب معطّل أو مقيّد قبل أن يرفض `CreateVerifiedSessionAsync` الجلسة لاحقًا! *(ملاحظة: موثَّق فقط لـ Neon Extra دون تعديل كود الآن).*

---

## P01-04: إدارة الجلسات والأجهزة وتنبيهات الجهاز الجديد

1. **الهدف التجاري:** جلسات خادمية قابلة للإلغاء الفوري (تتوقف فور تغيير الصلاحيات أو التعطيل أو التقييد)، مع تمكين العميل/الموظف من رؤية أجهزته النشطة وإغلاق أي جلسة، وتلقي بريد تنبيه عند الدخول من جهاز جديد. `[قاعدة موثقة — docs/01-business.md §10, docs/03-security.md]`
2. **المستخدم المسؤول عنها:** أي مستخدم مسجّل الدخول (`GET /api/v1/identity/sessions`، `DELETE /current`، `DELETE /others`، `DELETE /{id}`، `DELETE ""`، `GET|PUT /api/v1/identity/settings/new-device-alerts`).
3. **البيانات المطلوبة:** كوكيز الجلسة الصالحة + `X-CSRF-TOKEN` لطرق `DELETE`/`PUT` + `id` الجلسة (`PublicId`) أو قيمة `Enabled` لتنبيهات الجهاز الجديد.
4. **شروط بدء العملية:** مصادقة صالحة (جلسة غير ملغاة وغير منتهية ومطابقة لـ `AuthorizationVersion` و`RbacRevision`).
5. **خطوات التنفيذ الطبيعية:**
   - **تخزين الجلسة (`DatabaseTicketStore.StoreAsync`):**
     1. يتحقق من `IsActive` ومطابقة `authorization_version` و`rbac_revision` بين الـ Principal وقاعدة البيانات.
     2. يحسب سياسة المدة: `[قاعدة موثقة]`
        - عميل فقط (`Role == Customer` وحده) مع `RememberDevice = true`: خمول `6 ساعات`، حد أقصى مطلق `60 يومًا`.
        - موظف/مدير/كاشير/مختبر مع `RememberDevice = true`: خمول وحد أقصى `14 يومًا`.
        - بدون `RememberDevice`: حد أقصى مطلق `12 ساعة` (مع إبقاء خمول العميل `6 ساعات`).
     3. يولّد مفتاحًا عشوائيًا `32` بايت (Base64Url)، يخزن فقط بصمته `SHA-256` (`session_key_hash`) + `PublicId` (GUID) + التذكرة المشفّرة (`HardwareStore.AuthenticationTicket.v1`) + `UserAgent` (مقتطع لـ 512 حرفًا؛ لا يجمع IP خام).
   - **استرجاع الجلسة (`RetrieveAsync`):** يقرأ التذكرة فقط إذا كانت `revoked_at_utc IS NULL` و`idle_expires_at_utc > now` و`absolute_expires_at_utc > now` و`user.IsActive` و`user.AuthorizationVersion == row.AuthorizationVersion` و`authorization_state.RbacRevision == row.RbacRevision`. يُحدّث `LastActivityAtUtc` و`IdleExpiresAtUtc` كل `5 دقائق` فقط (`ActivityWriteInterval`) بتحديث متفائل (`RowVersion`)؛ وإذا فشل فك التشفير يرجع `null`.
   - **تجديد الجلسة (`RenewAsync`):** يُحدّث التذكرة بشرط عدم الإلغاء ومطابقة النسخ (`RowVersion`)؛ لا يُعيد أبدًا إحياء جلسة ملغاة ولا يتجاوز `AbsoluteExpiresAtUtc`.
   - **عرض وإلغاء الجلسات (`IdentitySessionService`):**
     - `ListAsync`: يعرض الأجهزة النشطة مرتبة بالأحدث مع وسم `IsCurrent` (بمقارنة `FixedTimeEquals` للبصمة) وتصنيف مبسط لـ `Device` (`Desktop`/`Mobile`/`Tablet`/`Unknown`) و`Browser` (`Edge`/`Firefox`/`Chrome`/`Safari`/`Other`/`Unknown`).
     - `RevokeCurrentAsync` / `RevokeSessionAsync` / `RevokeOtherSessionsAsync` / `RevokeAllAsync`: تقفل صف `user_accounts ... FOR UPDATE` وتلغي الجلسة/الجلسات بـ `RevokedAtUtc` و`RevokeReason` وتسجل حدثًا أمنيًا داخل نفس المعاملة، ثم تحذف الكوكي في `LogoutCurrent` و`LogoutAll`.
   - **تنبيه الجهاز الجديد (`NewDeviceSignInAlerts`):** يشتغل افتراضيًا (`NotifyNewDeviceSignIn = true`)؛ يُستدعى **قبل** `SignInAsync`؛ لا يُنبه في أول دخول على الإطلاق ولا إذا سبق وجود جلسة بنفس `UserAgent`؛ وإلا يُدرج بريد `NewDeviceSignIn` في `identity_email_outbox`. `[قاعدة موثقة]`
6. **الحالات المسموح بها حسب قواعد العمل:** المستخدم يلغي جلساته فقط (`WHERE user_account_id = accountId`)؛ محاولة إلغاء جلسة شخص آخر ترجع `404`.
7. **التغييرات المتوقعة في البيانات:** إدراج/تحديث `auth_sessions` (مستثنى من `audit_entries` عمدًا؛ موثق في `IdentityDbContext:303`)، تحديث `user_accounts.notify_new_device_sign_in` (يُلتقَط في `audit_entries`)، إدراج `identity_email_outbox`، وإدراج `security_audit_events`.
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** لا يوجد.
10. **التأثير على التقارير:** أحداث `Identity.Session.*` في `security_audit_events`، وعدد الجلسات النشطة وآخر نشاط يظهران في `StaffAccountView` و`CustomerProfile`.
11. **التأثير على الموديولات الأخرى:** أي تغيير في `AuthorizationVersion` (تعطيل، تقييد، تغيير أدوار، تغيير إيميل) أو `RbacRevision` (تعديل صلاحيات أي دور) يُسقط الجلسات فورًا في الطلب التالي عبر كافة نقاط API.
12. **الإلغاء والتراجع والاسترداد:** إلغاء الجلسة فوري ونهائي للجلسة الملغاة؛ يعيد المستخدم الدخول بكود الإيميل أو Google.
13. **الاختبارات الحالية:** `AuthenticationSessionTests.cs` (9 اختبارات تكامل)، `IdentitySessionEndpointTests.cs` (3 اختبارات)، `NewDeviceSignInAlertTests.cs` (5 اختبارات).
14. **البيانات أو القرارات التجارية الناقصة:**
    - **[قرار تجاري غير محدد — `DEC-10`]:** لا توجد حاليًا مهمة تنظيف/أرشفة دورية للصفوف القديمة المنتهية/الملغاة في `auth_sessions` و`email_codes` و`identity_email_outbox`. هل نحتفظ بها بالكامل أم نضيف سياسة تنظيف لاحقًا؟ *(ملاحظة: حذف صفوف `auth_sessions` يؤثر على كشف `NewDeviceSignInAlerts` الذي يفحص تاريخ الجلسات السابقة!).*

---

## P01-05: التأكيد الإضافي للعمليات الحساسة (`Step-Up Verification`)

1. **الهدف التجاري:** حماية الإجراءات الإدارية والشخصية الحساسة والمالية والمدمرة برمز بريد إلكتروني حديث لمرة واحدة، حتى لو كانت جلسة المستخدم مفتوحة. `[قاعدة موثقة — AGENTS.md, docs/03-security.md]`
2. **المستخدم المسؤول عنها:** أي مستخدم مسجّل يطلب تنفيذ عملية تحمل `.RequireStepUp()` (سواء كانت عملية شخصية كربط Google/تغيير الإيميل أو عملية إدارية/مالية/نظامية).
3. **البيانات المطلوبة:**
   - طلب الكود: `POST /api/v1/identity/step-up/request` (جلسة صالحة + CSRF).
   - تنفيذ العملية المحمية: ترويسة `X-Step-Up-Code: <6-digits>`.
4. **شروط بدء العملية:**
   - مستخدم مصادق وحسابه نشط (`IsActive = true`).
   - اجتياز حد المعدل بالـ IP (`EmailCodeRequest` = `10 / ساعة`) وحد البريد (`60` ثانية تهدئة، `5` أكواد/ساعة لغرض `StepUp`).
   - اجتياز `RequirePermission` قبل فلتر `RequireStepUp` (ترتيب المسار: `UseAuthorization` ينفذ قبل `EndpointFilter`).
5. **خطوات التنفيذ الطبيعية:**
   1. يستدعي المستخدم `POST /api/v1/identity/step-up/request` ← `StepUpService.RequestAsync` يُصدر كود 6 أرقام بغرض `EmailCodePurpose.StepUp` (صلاحية 5 دقائق، 5 محاولات، استخدام واحد، يُلغي السابق) ويضعه في `identity_email_outbox`.
   2. يرسل المستخدم الطلب الفعلي مع ترويسة `X-Step-Up-Code`.
   3. يلتقط فلتر `StepUpEndpoints.RequireStepUp` الطلب قبل المعالج، ويستدعي `StepUpService.ConfirmAsync`:
      - عند غياب الكود أو خطئه أو انتهائه: يرمي `StepUpRequiredException` (`403` + `errors.stepUpCode` بعدد المحاولات المتبقية) فتُظهر الواجهة نافذة إدخال الكود دون إظهار رسالة نقص صلاحية.
      - عند صحته: يستهلك الكود (`UsedAtUtc = now`) ذريًا تحت `FOR UPDATE` ويمرر التنفيذ لنقطة النهاية.
6. **الحالات المسموح بها حسب قواعد العمل:** كل كود يؤكد عملية واحدة فقط؛ لا يمكن إعادة استخدامه ولا استخدام كود `SignIn` كـ `StepUp` (العزل بعمود `purpose`). **قائمة الـ 31 مسارًا المحمية بـ `RequireStepUp` موثقة بالكامل في الملف `02-rules-and-traceability.md`.** `[سلوك موجود في التنفيذ]`
7. **التغييرات المتوقعة في البيانات:** إدراج/تحديث `email_codes` (`purpose = 'StepUp'`)، إدراج `identity_email_outbox`، ثم أثر العملية المحمية نفسها.
8. **التأثير المالي:** يحمي العمليات المالية الحرجة (التنازل عن دفع/عربون، صرف الرواتب، حذف/تحويل خزنة، رأس مال/إغلاق شهر/سداد الشركاء، إعدادات الدفع والبيع).
9. **التأثير على المخزون:** يحمي تصفير البيانات والتطهير النهائي من سلة المهملات.
10. **التأثير على التقارير:** يحمي تصدير البيانات الحساسة (`orders`, `returns`, `audit`, `customers`) وتنزيل/حذف النسخ الاحتياطية واسترجاع قيم سجل النشاط.
11. **التأثير على الموديولات الأخرى:** عنصر عرضي يربط `Host` بـ `Identity` و`OpenApiSetup` (يُوثَّق تلقائيًا في وصف العملية داخل `openapi.v1.json`).
12. **الإلغاء والتراجع والاسترداد:** طلب كود جديد يُلغي السابق؛ وإذا فشلت العملية المحمية بعد استهلاك الكود، يجب طلب كود جديد (استخدام واحد).
13. **الاختبارات الحالية:** `StepUpTests.cs` (اختبار تكامل واحد)، واختبارات متفرقة في `GoogleSignInTests.cs`, `AuditLogTests.cs`, `BackupTests.cs`, `DataResetTests.cs`, `TrashTests.cs`, `ExportEndpointTests.cs`, `CustomerAdminTests.cs`.
14. **البيانات أو القرارات التجارية الناقصة:**
    - **[قرار تجاري غير محدد — `DEC-08`]:** كود `StepUp` خاضع حاليًا لحد `5` أكواد في الساعة للبريد الواحد (`EmailCodeService.HourlyLimit = 5`) وحد `10` طلبات/ساعة لنفس IP المحل (`EmailCodeRequest` المشترك مع تسجيل الدخول). أثناء جلسة عمل إدارية مكثفة للمالك (تعديل عدة أدوار/موظفين/موافقات/تصديرات في ساعة واحدة) سيُحظر إصدار كود `StepUp` السادس لمدة قد تصل لساعة! يحتاج قرار المالك: هل نُبقي الحد الحالي (أعلى تشددًا) أم نرفع/نفصل حد `StepUp`؟

---

## P01-06: الملف الشخصي والصورة وتغيير البريد الإلكتروني والإشعارات

1. **الهدف التجاري:** تمكين المستخدم المسجّل من قراءة بياناته وصلاحياته وتعديل اسمه وهاتفه وصورته وتغيير بريده الإلكتروني بأمان وقراءة إشعاراته. `[قاعدة موثقة — docs/01-business.md §10]`
2. **المستخدم المسؤول عنها:** المستخدم المسجّل الدخول (`GET /api/v1/identity/me`, `PATCH /profile`, `POST|DELETE /profile/avatar`, `POST /email-change/request`, `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`)؛ وتأكيد تغيير الإيميل عام بالرمز (`POST /api/v1/identity/email-change/confirm` — `.AllowAnonymous()`).
3. **البيانات المطلوبة:**
   - `PATCH /profile`: `FullName` (إلزامي ≤ 255)، `PhoneNumber` (اختياري ≤ 32).
   - `POST /profile/avatar`: صورة واحدة ضمن حدود `CatalogMediaOptions` (تُعالَج وتُعاد صياغتها عبر `ICatalogMediaStorage` تحت منطقة `"avatars"`).
   - `POST /email-change/request`: `NewEmail` + `X-Step-Up-Code`.
   - `POST /email-change/confirm`: `Token` (32 بايت Base64Url مرسَل في Fragment الرابط بالبريد الجديد).
4. **شروط بدء العملية:**
   - CSRF على جميع الطلبات غير الآمنة؛ حدود معدل على Avatar (`RequestPhoto` = 20 / 10 دقائق)، طلب تغيير الإيميل (`EmailChange` = 10 / ساعة)، وتأكيد تغيير الإيميل (`EmailChangeConfirm` = 20 / 10 دقائق).
   - تغيير الإيميل: يجب ألا يطابق البريد الحالي (`400`) وألا يكون مستخدمًا بحساب آخر (`409`).
5. **خطوات التنفيذ الطبيعية:**
   - **تعديل الملف (`IdentityProfileService.UpdateAsync`):** يحدّث `Person.FullName` و`Person.PhoneNumber` داخل معاملة ويكتب `Identity.ProfileUpdated` في `security_audit_events` (مع تسجيل تلقائي في `audit_entries`).
   - **الصورة (`ProfileAvatarEndpoints`):** يحفظ الصورة الجديدة عبر `ICatalogMediaStorage`، يحدّث `UserAccount.AvatarStorageKey`، ثم يحاول حذف الملف القديم بأفضل جهد (`best-effort`).
   - **طلب تغيير الإيميل (`IdentityEmailChangeService.RequestAsync`):** يُلغي أي طلب تغيير سابق معلق للحساب، يولّد رمزًا عشوائيًا `32` بايت ويخزن بصمته `SHA-256` فقط بصلاحية `30` دقيقة في `identity_email_change_requests`، يُدرج بريد تحقق في `identity_email_outbox` برابط `#token=...`، ويكتب `Identity.EmailChange.Requested`.
   - **تأكيد تغيير الإيميل (`ConfirmAsync`):** يقفل صف الطلب بـ `SELECT ... FOR UPDATE` على `token_hash`، يتحقق من عدم استهلاكه/إلغائه/انتهائه ومن `Attempts < 5` ومن نشاط الحساب ومن عدم أخذ البريد لحساب آخر (وإن أُخذ يزيد `Attempts++` ويرجع `409`)، ثم يحدّث `UserAccount.Email`, `NormalizedEmail`, `Person.Email`, `IsEmailVerified = true`, يرفع `AuthorizationVersion++`، يُلغي **جميع** جلسات الحساب (`RevokeReason = "EmailChanged"`)، يعلّم الطلب مستهلكًا، ويكتب `Identity.EmailChange.Completed`.
   - **الإشعارات (`NotificationService`):** يعرض آخر `100` إشعار وعدد غير المقروء، ويعلّم إشعارًا واحدًا أو الكل كمقروء.
6. **الحالات المسموح بها حسب قواعد العمل:** لا يُسمح بحسابين بنفس البريد (`ux_user_accounts_normalized_email`)؛ بعد تغيير الإيميل يجب تسجيل الدخول من جديد بالبريد الجديد. `[سلوك موجود في التنفيذ]`
7. **التغييرات المتوقعة في البيانات:** تحديث `persons`, `user_accounts`, `identity_email_change_requests`, `auth_sessions`, `user_notifications` (مستثنى من `audit_entries`)، إدراج `identity_email_outbox`, `security_audit_events`, وملفات الوسائط تحت `avatars/`.
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** لا يوجد.
10. **التأثير على التقارير:** تغيير `FullName` ينعكس في الفواتير اللاحقة (`GetFullNameAsync`)؛ `AvatarStorageKey` و`Username` يظهران في تجميعات المجتمع (`GetAuthorsAsync`).
11. **التأثير على الموديولات الأخرى:**
    - `Catalog`: تخزين وحذف صور الـ Avatar عبر `ICatalogMediaStorage`.
    - `PcBuilder`: عرض اسم وصورة مؤلف التجميعة (`BuildAuthors`).
    - `Retail` / `Storefront`: تغيير هاتف/بريد المستخدم يؤثر على مطابقة `StaffCustomerLink` و`CustomerOwnership`.
12. **الإلغاء والتراجع والاسترداد:** طلب تغيير إيميل جديد يُلغي السابق تلقائيًا؛ حذف الـ Avatar يمسح المفتاح والملف؛ تعديل الملف الشخصي قابل لإعادة التعديل.
13. **الاختبارات الحالية:** `StaffProfileTests.cs` (تغطي `ReplaceAvatarAsync` و`GetAuthorsAsync`)، `IdentitySessionEndpointTests.cs` (`/me`)، `FavouritesAndNotificationsTests.cs` (`NotificationService`). **فجوة:** لا توجد اختبارات backend مباشرة لـ `IdentityEmailChangeService` ولا لـ `IdentityProfileService.UpdateAsync`.
14. **البيانات أو القرارات التجارية الناقصة + ملاحظات كود مكتشفة:**
    - **[عيب/ثغرة صغيرة في التنفيذ — `P01-BUG-07`]:** `IdentityEmailChangeService.NormalizeEmail` يكتفي بـ `trimmed.ToUpperInvariant()` دون `NormalizationForm.FormC` وبفحص سطحي (`Contains('@')`) بدل `EmailAddressAttribute`، كما لا يُلغي أي `EmailCode` نشط للغرض `SignIn` على الإيميل القديم عند إتمام التغيير.
    - **[ملاحظة سلوك]:** `GetAuthorsAsync` يعرض `account.Username` (الذي يكون هو البريد الإلكتروني افتراضيًا للعملاء الجدد عند التسجيل بكود الإيميل في `IdentityAccountProvisioner.ChooseUsernameAsync`!). *(تحتاج التحقق في Phase 05 مع `BuildAuthors` و`CommunityBuildService` ألا يتسرب بريد العميل كاسم مؤلف عام في تجميعات المجتمع!)*

---

## P01-07: إدارة الموظفين وحساباتهم الإدارية (`Staff Lifecycle`)

1. **الهدف التجاري:** دعوة الموظفين الجدد بالبريد الإلكتروني وتعيين أدوارهم، تحديث بياناتهم، تعطيلهم مع إسقاط جلساتهم فورًا، حفظ ملاحظة داخلية على الموظف، تسجيل خروجه من كل الأجهزة، وعرض ملف الموظف المتكامل مع مشترياته ورابط حسابه كعميل. `[قاعدة موثقة — docs/01-business.md §13]`
2. **المستخدم المسؤول عنها:** مستخدم يملك صلاحية `System.ManageUsers` (المالك أو مدير مفوّض ضمن حدود صلاحياته فقط).
3. **البيانات المطلوبة:**
   - إنشاء/دعوة (`POST /api/v1/admin/identity/users` + Step-Up): `Email`، `FullName`، `RoleIds` (دور واحد على الأقل)، واختياريًا `Username` و`PhoneNumber`.
   - تعديل/تعطيل (`PATCH /api/v1/admin/identity/users/{id}` + Step-Up): `FullName`، `PhoneNumber`، `IsActive`.
   - ملاحظة الموظف (`PUT /users/{id}/note`): `Note` (≤ 2000 حرف، الفارغ يمسحها).
   - إخراج من كل الأجهزة (`POST /users/{id}/sign-out-all`): لا حقول إضافية.
   - قراءة الملف (`GET /users/{id}/profile`): يجمع `User`, `StaffAccountView`, `CustomerSalesView` (محكوم بـ `Sales.ViewOrders || Customers.View` والسيريال بـ `Inventory.ViewSerials`), و`LinkedCustomers`.
4. **شروط بدء العملية:**
   - صلاحية `System.ManageUsers` (+ `X-Step-Up-Code` للإنشاء والتعديل وتغيير الأدوار).
   - قفل `authorization_state WHERE id = 1 FOR UPDATE` داخل المعاملة لمنع تضارب تغييرات الصلاحيات والتعطيل المتزامن.
   - اجتياز `IdentityDelegationPolicy` (`EnsureCanManageUser` / `EnsureCanAssignRoles`) بالرجوع لصلاحيات الفاعل **من قاعدة البيانات مباشرة** لا من التوكن فقط.
   - منع تعطيل الذات (`id == actorUserId && !IsActive` → `409`)، منع تعطيل أو نزع دور **آخر مالك نشط** (`409`)، وضمان بقاء مستخدم نشط واحد على الأقل يحمل `System.ManageUsers` (`409`).
   - في `SignOutStaffEverywhere`: يُمنع تطبيقه على الذات (`409`: استخدم صفحة حسابك).
5. **خطوات التنفيذ الطبيعية:**
   - **دعوة موظف (`CreateUserAsync`):**
     1. التحقق من البيانات ووجود كل الأدوار ومن سياسة التفويض ومن عدم تكرار `Username`/`Email` (`409`).
     2. إنشاء `Person` مع تطبيق `PersonClassificationPolicy.ApplyForRoles` (يعين `IsEmployee = true` للأدوار غير `Customer` و`IsCustomer = true` لدور `Customer`) وتخصيص `PER-yyyyMM-NNNNN`.
     3. إنشاء `UserAccount` بحالة `IsEmailVerified = false`, `IsActive = true`, `AuthorizationVersion = 1` وربطه بـ `UserRoles`.
     4. كتابة حدث `Identity.UserInvited` في `security_audit_events` داخل المعاملة ثم `Commit`.
     5. بعد الـ `Commit`: محاولة وضع رسالة `StaffInvitation` في `identity_email_outbox`؛ إذا فشل إدراج البريد يرجع `dispatchQueued = false` دون إلغاء الحساب (يستطيع الموظف الدخول فورًا بطلب كود على الإيميل).
   - **تعديل/تعطيل (`UpdateUserAsync`):** يحدّث `FullName`, `PhoneNumber`, `IsActive`. عند التعطيل يرفع `AuthorizationVersion++` ويلغي كافة `AuthSessions` النشطة (`RevokeReason = "IdentityAdministration"`). يتحقق من `EnsureAdministrativeAccessAsync` ويكتب `Identity.UserDeactivated` أو `Identity.UserUpdated`.
   - **ملف الموظف (`StaffProfileComposer`):** يدمج بيانات `Identity` مع مبيعات/مشتريات الموظف من `Retail` (وفق BOPLA: فقط إذا كان لدى العارض `Sales.ViewOrders` أو `Customers.View`، والسيريال فقط مع `Inventory.ViewSerials`) ومع حسابات العملاء المطابقة بالبريد أو آخر 10 أرقام هاتف (`StaffCustomerLinkService`).
6. **الحالات المسموح بها حسب قواعد العمل:** لا توجد كلمات مرور ولا روابط تفعيل سرية؛ الموظف يثبت بريده بأول دخول بالكود أو Google؛ لا حذف نهائي للموظفين (تعطيل فقط مع بقاء التاريخ والمرتبات والمبيعات). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** `persons`, `person_code_counters`, `user_accounts`, `user_roles`, `auth_sessions`, `identity_email_outbox`, `security_audit_events`, و`audit_entries`.
8. **التأثير المالي:** تعطيل موظف أو تغيير دوره يؤثر على أهليته في شاشة المرتبات (`StaffPayrollService` يشترط موظفًا نشطًا غير عميل — تُراجع تفصيليًا في Phase 09).
9. **التأثير على المخزون:** لا يوجد تأثير مباشر (يوقف قدرة الموظف على تعديل المخزون فور إسقاط جلساته).
10. **التأثير على التقارير:** يظهر الموظف في فلاتر `audit_entries`، `security_audit_events`، ومرتبات الموظفين، وملف الموظف.
11. **التأثير على الموديولات الأخرى:** `Retail` (`StaffPayrollService`، `CustomerSalesService` في `StaffProfileComposer`، `UserDisplayNames` في الفواتير والأوديت).
12. **الإلغاء والتراجع والاسترداد:** يمكن إعادة تفعيل حساب موظف معطّل بـ `PATCH /users/{id}` (`IsActive = true` + Step-Up)، ولا يمكن التراجع التلقائي عن بيانات الحساب من `Audit.Restore` (الحسابات غير مدرجة في Allowlist الاسترجاع عمدًا).
13. **الاختبارات الحالية:** `IdentityAdministrationTests.cs` (8 اختبارات تكامل)، `StaffProfileTests.cs` (5 اختبارات)، `StaffCustomerLinkRulesTests.cs` (6 اختبارات وحدة).
14. **البيانات أو القرارات التجارية الناقصة + ملاحظات كود مكتشفة:**
    - **[عيب كود محتمل — `P01-BUG-04`]:** `IdentityUserAdministrationService.UpdateUserAsync` لا يتحقق من `account.MergedIntoAccountId is not null`؛ بالتالي يمكن تقنيًا لمدير إعادة تفعيل حساب عميل مدموج (`IsActive = true`) عبر مسار إدارة المستخدمين!
    - **[ملاحظة أمان — `P01-BUG-05`]:** `BuildUserQuery` لا يستخدم `LikePattern.Contains` للهروب من `%` و`_` في البحث بـ `ILike`.
    - **[ملاحظة سلوك]:** `POST /api/v1/admin/identity/users/{id}/sign-out-all` و`PUT /users/{id}/note` لا يتطلبان `RequireStepUp` (بخلاف `POST/PATCH /users` و`PUT /roles`).

---

## P01-08: إدارة الأدوار والصلاحيات وسياسة التفويض (`RBAC & Delegation`)

1. **الهدف التجاري:** فرض مبدأ أقل صلاحية عبر أدوار مخصصة وأدوار مدمجة (`Owner`, `Customer`, `Cashier`, `Tester`) فوق كتالوج ثابت من `49` صلاحية، مع منع تصعيد الصلاحيات وحماية صلاحيات المالك الـ `5` الحصرية، وإسقاط الجلسات فور تغير الصلاحيات. `[قاعدة موثقة — docs/01-business.md §13, docs/03-security.md]`
2. **المستخدم المسؤول عنها:** مستخدم يملك `System.ManageUsers` (+ `X-Step-Up-Code` لكل عملية كتابة: إنشاء دور، تعديل صلاحيات دور، تعيين أدوار لمستخدم).
3. **البيانات المطلوبة:**
   - إنشاء دور (`POST /api/v1/admin/identity/roles`): `Code` (≤ 64، حروف/أرقام ASCII و`.`/`_`/`-` فقط)، `Name` (≤ 128)، `PermissionCodes[]`.
   - تعديل صلاحيات دور (`PUT /roles/{id}/permissions`): `PermissionCodes[]`.
   - تعيين أدوار لمستخدم (`PUT /users/{id}/roles`): `RoleIds[]` (دور واحد على الأقل).
   - استعراض: `GET /roles` و`GET /permissions`.
4. **شروط بدء العملية:**
   - صلاحية `System.ManageUsers` + `X-Step-Up-Code` (للكتابة).
   - كل الصلاحيات المطلوبة يجب أن تكون ضمن `PermissionCatalog.All` (`49` صلاحية)، وإلا `400`.
   - قفل `authorization_state WHERE id = 1 FOR UPDATE` طوال المعاملة.
   - **قواعد التفويض (`IdentityDelegationPolicy`):**
     1. لا يمكن إنشاء دور بكود `Owner` أو `Customer` (`409`).
     2. لا يمكن تعديل صلاحيات دوري `Owner` أو `Customer` (`409` — ثابتان).
     3. لا يمكن منح أي من الصلاحيات الحصرية للمالك الـ `5` (`System.Purge`, `System.BackupDownload`, `System.ResetData`, `Audit.Restore`, `System.ViewAuditLogs`) لأي دور جديد أو مخصص (`409`). `[قاعدة موثقة]`
     4. المدير لا يمنح صلاحية لا يملكها، ولا يعدل دورًا يحوي صلاحية لا يملكها، ولا يعدل أدوار مستخدم يملك صلاحية أعلى منه أو يحمل دور `Owner`، ولا يمنح دور `Owner` إلا إذا كان `Owner` بنفسه (`403`). `[قاعدة موثقة]`
     5. لا يجوز نزع دور `Owner` من آخر مالك نشط ولا ترك النظام بلا مستخدم نشط يحمل `System.ManageUsers` (`409`). `[قاعدة موثقة]`
5. **خطوات التنفيذ الطبيعية:**
   - **إنشاء دور (`CreateRoleAsync`):** يتحقق من عدم تكرار `Code` (`409`)، ينشئ `Role` + `RolePermissions`، يكتب `Identity.RoleCreated`، ثم `Commit`. (لا يرفع `RbacRevision` لأنه دور جديد بلا مستخدمين).
   - **تعديل صلاحيات دور (`UpdateRolePermissionsAsync`):** يستبدل `RolePermissions` للدور، يرفع `authorization_state.RbacRevision++` (مما يُبطل جميع الجلسات النشطة فورًا لضمان إعادة تحميل الصلاحيات المحدّثة عند الدخول التالي!)، يتحقق من `EnsureAdministrativeAccessAsync`، يكتب `Identity.RolePermissionsChanged`، ثم `Commit`.
   - **تعيين أدوار مستخدم (`AssignRolesAsync`):** يستبدل `UserRoles`، يرفع `account.AuthorizationVersion++`، يلغي كافة `AuthSessions` الخاصة بالمستخدم المستهدف، يتحقق من `EnsureAdministrativeAccessAsync`، يكتب `Identity.UserRolesChanged`، ثم `Commit`.
   - **عند أي رفض `403` أو `409`:** تتراجع المعاملة ويُسجَّل حدث `Identity.AdministrationRejected` في `security_audit_events`.
   - **فرض الصلاحيات وقت الطلب:**
     - `AuthorizationOptions.FallbackPolicy` يشترط مستخدمًا مصادقًا افتراضيًا (`Fail-Closed`)، باستثناء النقاط الموسومة بـ `.AllowAnonymous()`.
     - `PermissionAuthorizationHandler` يتحقق أن الصلاحية موجودة في `PermissionCatalog.All` وأن الـ `ClaimsIdentity` المصادَقة نفسها تحمل claim من نوع `"permission"` بقيمة مطابقة حرفيًا (`Ordinal`).
6. **الحالات المسموح بها حسب قواعد العمل:**
   - الأدوار المدمجة الأربعة:
     - `Owner`: كامل الـ `49` صلاحية (بما فيها الـ `5` الحصرية للمالك).
     - `Customer`: 0 صلاحيات إدارية (`11111111-1111-4111-8111-111111111111`).
     - `Cashier` (`M49`): 6 صلاحيات (`Sales.CreatePOS`, `Sales.FulfillStorePickup`, `Sales.ViewOrders`, `Sales.ViewCustomerContact`, `Catalog.View`, `Inventory.View`) — لا يرى التكلفة ولا الأرباح؛ ويستطيع فتح مرتجع يدوي عبر فحص ديناميكي (`Sales.CreatePOS || Sales.ProcessReturn`) في `RetailEndpoints.Sales`.
     - `Tester` (`M70`): 3 صلاحيات قراءة فقط (`Storefront.PreviewMaintenance`, `Catalog.View`, `Inventory.View`) — يتخطى شاشة الصيانة ومواعيد الجدولة بلا أي كتابة أو تكلفة.
7. **التغييرات المتوقعة في البيانات:** `roles`, `role_permissions`, `user_roles`, `user_accounts.authorization_version`, `authorization_state.rbac_revision`, `auth_sessions`, `security_audit_events`, و`audit_entries`.
8. **التأثير المالي:** يضبط الوصول إلى الخزنة والتكاليف والأرباح والخصومات والرواتب والشركاء والمصروفات.
9. **التأثير على المخزون:** يضبط الوصول إلى التعديل والجرد والسيريالات والأسعار.
10. **التأثير على التقارير:** يضبط رؤية التقارير والتكاليف والسجل والتصدير.
11. **التأثير على الموديولات الأخرى:** يحكم جميع الـ `376` نقطة API في `Host` ووسوم الواجهة الأمامية ومفاتيح إخفاء الحقول الحساسة (`BOPLA`).
12. **الإلغاء والتراجع والاسترداد:** يمكن تعديل صلاحيات الأدوار المخصصة أو أدوار المستخدمين في أي وقت (لا يوجد حذف للأدوار في الـ API الحالي؛ وجود `DeleteBehavior.Restrict` على `user_roles` يمنع حذف دور مستخدم).
13. **الاختبارات الحالية:** `PermissionAuthorizationTests.cs` (12 اختبارًا)، `PermissionLiteralsTests.cs` (1 اختبار يضمن أن كل نص صلاحية في كود الـ API موجود في `PermissionCatalog.All`)، `IdentityAdministrationTests.cs` (8 اختبارات)، `CashierRoleTests.cs` (2 اختباران)، `RetailAuthorizationMatrixTests.cs` (8 اختبارات)، `Phase8SecurityOperationsTests.cs` (2 اختباران منها `Tester` و`AdminBadges`).
14. **البيانات أو القرارات التجارية الناقصة + ملاحظات كود مكتشفة:**
    - **[عيب كود — `P01-BUG-03` + قرار تجاري `DEC-09`]:** `AssignRolesAsync` لا يستدعي `PersonClassificationPolicy.ApplyForRoles`؛ فإذا تم تعيين دور موظف لحساب بدأ كعميل يبقى `Person.IsEmployee = false`! *(يلزم تأكيد المالك في `DEC-09` على السلوك التراكمي المطلوب).*
    - **[ملاحظة سلوك]:** `UpdateRolePermissionsAsync` يرفع `RbacRevision` العالمي مما يُخرج **كل مستخدمي النظام** (بما فيهم المالك والعملاء!) عند تعديل صلاحيات أي دور مخصص. `[اقتراح تحسين]`: موثَّق كسلوك دفاعي متعمد (`Fail-Safe`)، لكن يُنبه المالك له قبل تعديل الأدوار وقت الذروة، أو يُنظر لاحقًا في إلغاء جلسات حاملي ذلك الدور فقط.
    - **[ملاحظة سلوك]:** في `PermissionCatalog.All` لا تزال توجد صلاحيات: `Inventory.ManageWarehouses` (مرتبطة بـ `DEC-01`)، و`System.ViewErrorLogs` و`System.ExecuteAllowlistedAction` (تحقق في المراحل اللاحقة إن كانت مربوطة بأي مسار أم متبقية من مراحل قديمة).

---

## P01-09: تقييد الحسابات وإعادة تفعيلها (`Suspension / Ban / Reinstate`)

1. **الهدف التجاري:** إيقاف مؤقت (`Suspension` بتاريخ انتهاء اختياري) أو حظر دائم (`Ban`) لحساب عميل أو موظف غير مالك مع سبب موثق وإسقاط فوري للجلسات، وإمكانية رفع التقييد لاحقًا (`Reinstate`) بسبب موثق مع حماية التزامن. `[قاعدة موثقة — docs/01-business.md §10, docs/03-security.md]`
2. **المستخدم المسؤول عنها:** مستخدم يملك `System.ManageUsers` + `X-Step-Up-Code` (`POST /api/v1/admin/identity/users/{id}/restrictions`, `POST /restrictions/{id}/reinstate`)، وللعرض `GET /users/{id}/restrictions` (`System.ManageUsers`).
3. **البيانات المطلوبة:**
   - تطبيق التقييد: `Type` (`Suspension` أو `Ban`)، `Reason` (5–1000 حرف)، `ExpiresAtUtc` (اختياري؛ يجب أن يكون في المستقبل).
   - رفع التقييد: `Reason` (5–1000 حرف)، `RowVersion` (للتزامن المتفائل).
4. **شروط بدء العملية:**
   - صلاحية `System.ManageUsers` + `X-Step-Up-Code` + قفل `authorization_state FOR UPDATE`.
   - منع تقييد الذات (`targetAccountId == actorId` → `409`).
   - اجتياز `IdentityDelegationPolicy.EnsureCanManageUser`.
   - **منع تقييد أي حساب يحمل دور `Owner` مطلقًا (`409` — حتى من قِبل مالك آخر).** `[سلوك موجود في التنفيذ]`
   - عند الرفع: يجب ألا يكون التقييد ملغى مسبقًا (`409`) وأن يطابق `RowVersion` (`409`).
5. **خطوات التنفيذ الطبيعية:**
   - **التطبيق (`ApplyAsync`):** يدرج صف `AccountRestriction` (`EffectiveAtUtc = now`), يرفع `target.AuthorizationVersion++`، يلغي كافة `AuthSessions` النشطة (`RevokeReason = "AccountRestricted"`), ويكتب `Identity.AccountBanned` أو `Identity.AccountSuspended` في نفس المعاملة.
   - **الرفع (`ReinstateAsync`):** يعين `RevokedAtUtc = now`, `RevokedByUserAccountId = actorId`, `ReinstatementReason`, `RowVersion++`, ويكتب `Identity.AccountReinstated` في نفس المعاملة.
   - **التحقق عند الدخول:** `AccountRestrictionService.IsActive` يعتبر التقييد نشطًا إذا كان `RevokedAtUtc == null` وكان `Ban` (بغض النظر عن `ExpiresAtUtc`!) أو `Suspension` و(`ExpiresAtUtc == null || ExpiresAtUtc > now`).
6. **الحالات المسموح بها حسب قواعد العمل:** التمييز الواضح بين **تقييد الحساب** (يمنع الدخول كليًا) وبين **القائمة السوداء** (`Retail/Sales/BlacklistService` التي تسمح باستقبال الطلب بعلامة وتُلزم الدفع الكامل مقدمًا — Phase 10). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** إدراج/تحديث `account_restrictions`, تحديث `user_accounts.authorization_version`, تحديث `auth_sessions`, إدراج `security_audit_events`, و`audit_entries`.
8. **التأثير المالي:** لا يوجد مباشر (يمنع المستخدم من تنفيذ معاملات جديدة).
9. **التأثير على المخزون:** لا يوجد.
10. **التأثير على التقارير:** يظهر سجل التقييدات في ملف العميل 360 (`CustomerProfileComposer`) وفي `security_audit_events` و`audit_entries`.
11. **التأثير على الموديولات الأخرى:** `IdentityLoginService` و`GoogleSignInService` يفحصان التقييد عند الدخول (انظر `P01-BUG-01` بشأن Google!).
12. **الإلغاء والتراجع والاسترداد:** عبر `ReinstateAsync` (لا يُحذف صف التقييد أبدًا؛ يُحفظ تاريخه الكامل بسببي التقييد والرفع والفاعلين).
13. **الاختبارات الحالية:** **فجوة اختبارية واضحة (`P01-GAP-01`)** — لا يوجد أي اختبار backend مباشر لـ `AccountRestrictionService.ApplyAsync` أو `ReinstateAsync` أو منع دخول حساب مقيّد! (فقط `IdentityPersistenceTests` للجدول و`Assert.Empty(profile.Restrictions)` في `CustomerAdminTests`).
14. **البيانات أو القرارات التجارية الناقصة + ملاحظات كود:**
    - **[ملاحظة سلوك]:** في `ApplyAsync` لو أرسل المدير `Type = "Ban"` مع `ExpiresAtUtc` مستقبلي يُحفَظ `ExpiresAtUtc` في الجدول، بينما `IsActive` يتجاهل `ExpiresAtUtc` تمامًا عندما يكون النوع `Ban`! `[اقتراح تحسين]`: رفض `ExpiresAtUtc != null` عند `Ban` (`400`) لمنع التباس الإدارة.
    - **[ملاحظة سلوك]:** في `ReinstateAsync` لا يوجد فحص `maxLength (1000)` على `request.Reason` قبل حفظه (بينما عمود DB محدد بـ `HasMaxLength(1000)`، فيرمي خطأ DB 500 بدل 400 إذا تجاوز 1000 حرف!).

---

## P01-10: بريد الهوية والنظام الصادر الموثوق (`Identity Email Outbox & SMTP`)

1. **الهدف التجاري:** ضمان عدم ضياع أي بريد حرج (أكواد الدخول وStep-Up، دعوات الموظفين، تغيير الإيميل، تنبيه الجهاز الجديد، تحديثات الطلبات والمرتجعات وبلغني وتنبيهات الإدارة) مع تشفير المحتوى الحساس في قاعدة البيانات وإعادة المحاولة التلقائية. `[قاعدة موثقة — docs/03-security.md]`
2. **المستخدم المسؤول عنها:** تلقائي بواسطة النظام (`IdentityEmailOutboxWriter` و`IdentityEmailOutboxProcessor` كـ `BackgroundService`).
3. **البيانات المطلوبة:** `Kind` (أحد 8 أنواع معرفة)، `UserAccountId` اختياري، و`Payload` يُحوَّل إلى JSON ويُشفَّر بـ `IDataProtector` (`HardwareStore.IdentityEmailOutbox.v1`).
4. **شروط بدء العملية:**
   - في التطوير والاختبار (`Development`/`Testing`): يُسجَّل `InMemoryTestEmailProvider`.
   - في الإنتاج: يشترط ضبط `Identity:Email:Smtp` (`Host`, `Port`, `FromAddress`, `FromName`, `TimeoutSeconds` وتطابق وجود `UserName` و`Password` معًا أو غيابهما معًا) وإلا يفشل بدء التشغيل فورًا (`Fail-Closed`). `[سلوك موجود في التنفيذ]`
5. **خطوات التنفيذ الطبيعية:**
   1. `Enqueue` يكتب الصف بحالة `Pending` وحمولة مشفّرة `ProtectedPayload` (داخل نفس معاملة العملية إن أُمرّر `IdentityDbContext`).
   2. المهمة الخلفية `IdentityEmailOutboxProcessor` تدور كل `5` ثوانٍ:
      - تعيد أي رسالة عالقة في `Processing` لأكثر من `10` دقائق إلى `Failed` (`LastErrorCode = "ProcessingTimeout"`).
      - تسحب حتى `10` رسائل مستحقة (`status IN ('Pending','Failed') AND next_attempt_at_utc <= now`) بـ `FOR UPDATE SKIP LOCKED` وتنقلها لـ `Processing`.
   3. لكل رسالة: تفك التشفير، تبني الرسالة الثنائية (Plain Text + Branded HTML عبر `EmailLayout` و`StoreEmailBrandingProvider`)، وترسلها عبر `SmtpEmailProvider`.
   4. عند النجاح: `Status = Sent`، وتُمسح الحمولة المشفرة نهائيًا (`ProtectedPayload = []`) كي لا تبقى أكواد أو روابط في القاعدة، ويُسجَّل `Identity.EmailDelivery.Sent`. `[قاعدة موثقة]`
   5. عند الفشل: `Attempts++`, `LastErrorCode = exception.GetType().Name`, تراجع أسي `min(60, 2^Attempts)` دقيقة، وعند `Attempts >= 5` تنتقل إلى `DeadLetter`، ويُسجَّل `Identity.EmailDelivery.Failed`.
6. **الحالات المسموح بها حسب قواعد العمل:** `Pending → Processing → Sent | Failed → ... → DeadLetter`. الأسرار لا تُخزَّن كنص صريح أبدًا. `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** إدراج/تحديث `identity_email_outbox` (مستثنى من `audit_entries`) وإدراج `security_audit_events`.
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** لا يوجد.
10. **التأثير على التقارير:** أحداث الإرسال والفشل في `security_audit_events`.
11. **التأثير على الموديولات الأخرى:** هو قناة البريد الوحيدة لكل النظام (`Identity`, `Retail/OrderEmails`, `Storefront/BackInStock`).
12. **الإلغاء والتراجع والاسترداد:** لا توجد شاشة إدارية لإعادة دفع رسائل `DeadLetter`؛ أكواد OTP وروابط تغيير الإيميل تنتهي صلاحيتها تلقائيًا ويطلب المستخدم جديدة.
13. **الاختبارات الحالية:** `IdentityEmailOutboxTests.cs` (4 اختبارات تكامل)، `IdentityEmailProviderTests.cs` (3 اختبارات وحدة)، `EmailLayoutTests.cs` (14 اختبار وحدة).
14. **البيانات أو القرارات التجارية الناقصة:**
    - **[ملاحظة سلوك]:** عند فشل إرسال كود OTP (صلاحيته 5 دقائق)، إعادة المحاولة الأولى بعد `2` دقيقة، والثانية بعد `4` دقائق (وقد يكون الكود انتهت صلاحيته عند المحاولة الثالثة بعد `8` دقائق ومع ذلك يظل يُعاد إرساله حتى المحاولة 5). `[اقتراح تحسين]`: عدم إعادة إرسال `EmailCode` منتهي الصلاحية (`ExpiresAtUtc <= now`) لتفادي وصول كود منتهٍ للمستخدم.

---

## P01-11: سجل النشاط التجاري الملحق فقط واسترجاع القيم (`Business Audit Log`)

1. **الهدف التجاري:** تسجيل كل عملية إنشاء/تعديل/حذف/حذف لين/استعادة/استرجاع قيم على كيانات الأعمال تلقائيًا في نفس المعاملة (الفاعل، الوقت، الجهاز، قبل/بعد لكل حقل متغير مع إخفاء الأسرار) في سجل غير قابل للتعديل أو الحذف أو التصفير، مع تمكين المالك فقط من استرجاع قيم وصفية محددة بكود Step-Up. `[قاعدة موثقة — AGENTS.md, docs/01-business.md §13, docs/03-security.md]`
2. **المستخدم المسؤول عنها:**
   - التسجيل: تلقائي في كل حفظ عبر `AuditSaveChangesInterceptor`.
   - التصفح والتفاصيل والشهور والأيام والفلاتر والتصدير: **المالك فقط** (`System.ViewAuditLogs` — ضمن `PermissionCatalog.OwnerOnly`، والتصدير يتطلب `X-Step-Up-Code` إضافيًا).
   - استرجاع القيم السابقة: **المالك فقط** (`Audit.Restore` — ضمن `OwnerOnly`) + `X-Step-Up-Code` (`POST /api/v1/admin/audit/entries/{id}/restore`).
3. **البيانات المطلوبة:**
   - الاستعلام (`GET /api/v1/admin/audit/entries`): فلاتر اختيارية (`actorUserId`, `module`, `entity`, `entityId`, `action`, `from`, `to` الافتراضي آخر 30 يومًا بتوقيت القاهرة، `page`, `pageSize` 1–100).
   - الشهور/الأيام (`GET /months`, `GET /days?month=yyyy-MM`, `GET /filters`, `GET /entries/{id}`).
   - الاسترجاع: `id` صف السجل + `X-Step-Up-Code`.
4. **شروط بدء العملية:**
   - **قاعدة `AUD-026`:** كل التعديلات على الكيانات المراقبة تمر عبر `SaveChangesAsync` (الحفظ المتزامن `SaveChanges` يرمي `NotSupportedException`، ولا `ExecuteUpdate`/`ExecuteDelete` على الكيانات المراقبة). `[قاعدة موثقة]`
   - **الاسترجاع (`AuditLogService.RestoreAsync`):**
     - يجب أن يكون `entry.Action == "Updated"` فقط.
     - يجب أن يكون `(Module, Entity)` مسجلًا ضمن `IAuditRestoreTarget` (10 كيانات وصفية فقط — لا أموال ولا مخزون ولا طلبات ولا حسابات!).
     - وجود حقل واحد على الأقل من التغييرات ضمن `RestorableFields`.
     - **حماية التغيير اللاحق (`EnsureUnchangedSince`):** القيم الحالية لكل حقل مستهدف يجب أن تطابق `change.After` في السجل؛ إن تغير أي حقل لاحقًا يُرفَض بـ `409` مع أسماء الحقول المتعارضة `errors.fields`.
5. **خطوات التنفيذ الطبيعية:**
   - **التقاط التغييرات (`AuditSaveChangesInterceptor`):**
     1. في `SavingChangesAsync`: يجمع التغييرات من `ChangeTracker` (`AuditChangeSet.Collect`), يستبعد الكيانات الموسومة بـ `ExcludeFromAudit`، يستبعد حقول المفتاح الأساسي وحقول الصيانة (`RowVersion`, `UpdatedAtUtc`, `DeletedAtUtc`, `DeletedByUserId`)، يُخفي حقول `byte[]` والموسومة بـ `AuditMasked` بالقيمة `"***"` (مع مقارنة القيم الخام كي لا يظهر حقل سري لم يتغير)، ويصنف التعديل (`SoftDeleted` / `Restored` / `ValuesRestored` / `Updated` أو يتجاهله إن لم يتغير شيء فعليًا).
     2. إذا لم توجد معاملة مفتوحة يفتح معاملة يملكها؛ وإن وُجدت معاملة للمستدعي ينضم إليها دون التزامها.
     3. في `SavedChangesAsync`: بعد توليد المفاتيح يُدرج صفوف `audit_entries` بـ SQL صريح (بدفعات حتى `400` صف) داخل نفس المعاملة باستخدام `Guid.CreateVersion7(now)` و`TimeProvider` و`IAuditActor` (`HttpAuditActor` أو `SystemAuditActor`). عند أي فشل تتراجع المعاملة فلا يترك صف أوديت يتيمًا.
   - **القراءة والإثراء (`AuditLogService`):** يقرأ من `AuditEntryStore`، يضيف أسماء الفاعلين عبر `UserDisplayNames`، وعند فتح التفاصيل (`GetAsync`) يستخرج كل الـ `GUID` داخل `Changes` ويجلب أسماءها من `CatalogNames` و`UserDisplayNames` (`LinkedNames`). التصفح بالشهور محدود بآخر `60` شهرًا.
   - **الاسترجاع (`RestoreAsync`):** يفتح `AuditRestoreScope.Begin(entry.Id)`، يكتب القيم السابقة عبر `DbContextAuditRestoreTarget.ApplyAsync` (مع زيادة `RowVersion` وتنفيذ أي `validate` مخصص مثل `ValidatePartnerRestoreAsync` والتقاط `23505`/`23514` كـ `409`) فيُسجَّل التعديل الجديد بحدث `ValuesRestored` و`RestoredFromEntryId = entry.Id`.
6. **الحالات المسموح بها حسب قواعد العمل:**
   - الأحداث المسموحة في قيد DB `ck_audit_entries_action`: `Created`, `Updated`, `Deleted`, `SoftDeleted`, `Restored`, `ValuesRestored`.
   - **الحماية في قاعدة البيانات (`M47_AuditEntries`):** تريجر `trg_audit_entries_no_change` يمنع `UPDATE`/`DELETE`، وتريجر `trg_audit_entries_no_truncate` يمنع `TRUNCATE` (حتى على مالك المخطط!)، مع `REVOKE UPDATE, DELETE, TRUNCATE ... FROM PUBLIC, hardware_store_app`. `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** إدراج فقط في `audit_entries`؛ وعند الاسترجاع: تحديث الكيان المستهدف + إدراج صف `ValuesRestored` جديد في `audit_entries`.
8. **التأثير المالي:** لا يُسمح باسترجاع أي جدول مالي (خزنة، مدفوعات، مصروفات، مرتبات، طلبات). استثناء واحد في `RetailAuditRestore.cs`: يسمح باسترجاع `Partner.DefaultPercent` (مع تشغيل `ValidatePartnerRestoreAsync` للتحقق من النسبة ومجموع نسب `WholeShop ≤ 100%`) و`StockItem.Price`/`Assembly.SalePrice`/`ExcludedFromStockValue` (تؤثر على المبيعات والتقارير اللاحقة فقط دون المساس بالصفقات الماضية). `[سلوك موجود في التنفيذ]`
9. **التأثير على المخزون:** لا يُسمح باسترجاع `InventoryUnit` أو حالة الحجز أو الكميات؛ فقط البيانات الوصفية/السعرية على `StockItem` و`Assembly`.
10. **التأثير على التقارير:** تصدير السجل عبر `GET /api/v1/admin/export/audit` (حد 50,000 صف، Step-Up، بتوقيت القاهرة، ويُسجَّل في `security_audit_events`).
11. **التأثير على الموديولات الأخرى:** يعمل عبر كل الـ 7 `DbContext` للأعمال المسجّلة عبر `AddAuditedDbContextFactory`. (`SecurityAuditDbContext` لا يستخدم الـ Interceptor عمدًا لتجنب الدوران).
12. **الإلغاء والتراجع والاسترداد:** السجل نفسه لا يُلغى ولا يُعدّل ولا يُصفَّر أبدًا؛ استرجاع القيم لا يمسح السجل بل يضيف صفًا جديدًا `ValuesRestored`.
13. **الاختبارات الحالية:** `AuditChangeSetTests.cs` (13)، `AuditDaysTests.cs` (6)، `AuditRulesTests.cs` (11)، `AuditInterceptorTests.cs` (4 تشمل اختبار رفض PostgreSQL للـ `UPDATE`/`DELETE`/`TRUNCATE`)، `AuditLogTests.cs` (11)، و`apps/web/.../audit-rules.test.ts`.
14. **البيانات أو القرارات التجارية الناقصة + ملاحظات توثيقية:**
    - **[تناقض توثيقي طفيف — `P01-DOC-01`]:** يذكر `AGENTS.md` و`docs/03-security.md` وجود جدول `audit_days` ضمن الجداول الملحقة فقط، بينما فعليًا لا يوجد جدول `audit_days` في قاعدة البيانات؛ بل `AuditDays` كلاس حسابي نقي يجمع أيام القاهرة لحظيًا من `audit_entries`.
    - **[ملاحظة أداء قابلة للتحقق في Phase 12]:** `AuditLogService.MonthsAsync` ينفّذ استعلام `COUNT(*)` منفصلًا لكل شهر حتى 60 شهرًا؛ و`DaysAsync` يجلب كل الـ `AuditStamp` للشهر في الذاكرة ليجمعها بتوقيت القاهرة.

---

## P01-12: سجل أحداث الأمان الملحق فقط (`Security Audit Events`)

1. **الهدف التجاري:** تسجيل أحداث الأمان والهوية والحوكمة والتشغيل الحرجة (الدخول، الفشل، الجلسات، الأدوار، التقييدات، التصدير، النسخ الاحتياطي، التصفير، تقييد المعدل، تسليم البريد) في جدول مستقل محمي بصلاحيات قاعدة بيانات مستقلة، مع عرض مصفّى لا يسرّب أي أسرار أو عناوين IP. `[قاعدة موثقة — docs/03-security.md]`
2. **المستخدم المسؤول عنها:**
   - الكتابة: خدمات `Identity` و`Host` عبر `ISecurityAuditWriter` / `ISecurityAuditTransactionWriter`.
   - القراءة: **المالك فقط** (`GET /api/v1/admin/audit/events` — يتطلب `System.ViewAuditLogs` المصنّفة `OwnerOnly`).
3. **البيانات المطلوبة:**
   - الكتابة: `EventType` (1–128)، `Outcome` (`Succeeded`/`Failed`/`Rejected`/`Recorded`)، `ActorKind` (`Anonymous`/`User`/`System`)، `ActorUserAccountId?`، `SubjectUserAccountId?`، `SessionKeyHash?` (32 بايت إن وُجد)، `CorrelationId?`، `SafeMetadata` (JSONB).
   - القراءة: فلاتر اختيارية (`fromUtc`, `toUtc`, `eventType`, `outcome`, `actorUserAccountId`, `subjectUserAccountId`, `correlationId`, `search`, `page`, `pageSize`).
4. **شروط بدء العملية:** صلاحية `System.ViewAuditLogs` للقراءة؛ تحقق من `FromUtc <= ToUtc` ومن صحة قيمة `Outcome` (`400`).
5. **خطوات التنفيذ الطبيعية:**
   - **الكتابة (`SecurityAuditWriter`):** تتحقق من قيود الطول والقيم وتدرج صفًا في `security_audit_events` (إما بسياق مستقل أو داخل معاملة المستدعي عبر `UseTransactionAsync` لضمان الذرية كما في الجلسات والأدوار والتقييدات). لا توفر أي دالة تحديث أو حذف.
   - **القراءة (`SecurityAuditQueryService`):** ترجع `SecurityAuditItemView` **دون** `SessionKeyHash`، وتمرّر `SafeMetadata` على قائمة بيضاء (`AllowedMetadataKeys`) + فلتر كلمات حساسة (`SensitiveKeyFragments`: `token, secret, password, hash, ip, email, url, cookie, ticket, sessionkey`) مع اقتصاص القيم إلى 256 حرفًا.
6. **الحالات المسموح بها حسب قواعد العمل:** ملحق فقط (`SELECT, INSERT` فقط لدور `hardware_store_audit_writer`، وملكية الجدول لدور `hardware_store_audit_owner`، وسحب كل الصلاحيات من `PUBLIC` و`hardware_store_app` في `M3_2a_SecurityAuditEvents`). مفتاحا FK إلى `user_accounts` بقاعدة `OnDelete(DeleteBehavior.SetNull)` (مُحدَّثة في `M46_BackupRuns`) ليبقى سجل الأمان سالمًا حتى لو حُذفت حسابات العملاء في `DataReset`. `[قاعدة موثقة + سلوك موجود في التنفيذ]`
7. **التغييرات المتوقعة في البيانات:** إدراج فقط في `security_audit_events`.
8. **التأثير المالي:** لا يوجد مباشر (يُوثق أحداث التصدير والتصفير وحذف النسخ الاحتياطية).
9. **التأثير على المخزون:** لا يوجد.
10. **التأثير على التقارير:** مصدر التدقيق الأمني في لوحة التحكم.
11. **التأثير على الموديولات الأخرى:** يُستخدم من `Identity`, `Inventory`, `Storefront`, و`Host` (`Trash`, `Export`, `Backups`, `RateLimiting`, `Auth Endpoints`).
12. **الإلغاء والتراجع والاسترداد:** غير قابل للإلغاء أو التعديل أو الحذف أو التصفير أبدًا.
13. **الاختبارات الحالية:** `SecurityAuditQueryTests.cs` (1 اختبار تكامل)، `AuthenticationSessionTests.cs` (اختبار تحقق من أن دور التشغيل يقدر `INSERT` ولا يقدر `UPDATE`/`DELETE` على `security_audit_events`)، واختبارات تتحقق من كتابة الأحداث داخل `IdentityAdministrationTests` و`EmailCodeSignInTests` و`OwnerBootstrapTests`.
14. **البيانات أو القرارات التجارية الناقصة + ملاحظات كود مكتشفة:**
    - **[عيب كود — `P01-BUG-02`]:** قائمة `SecurityAuditQueryService.AllowedMetadataKeys` تحذف بصمت مفاتيح metadata آمنة ومفيدة تكتبها خدمات `Identity` فعليًا (`role`, `permissions`, `profileChanged`, `active`, `restrictionId`, `type`, `requestId`, `scope`, `revokedCount`, `method`, `rememberDevice`, `sessionScope`, `operation`, `failure`)؛ فيظهر سجل الأحداث الأمني بميتاداتا شبه فارغة لأغلب عمليات الهوية!
    - **[ملاحظة تباين دفاعي — `اقتراح تحسين`]:** جدول `audit_entries` محمي بتريجرات PostgreSQL (`BEFORE UPDATE OR DELETE`, `BEFORE TRUNCATE`) + سحب الصلاحيات، بينما `security_audit_events` محمي بفصل الأدوار وسحب الصلاحيات فقط (دون تريجر `BEFORE UPDATE/DELETE/TRUNCATE` ضد دور مالك المخطط).
    - **[ملاحظة `DEC-03`]:** تم التحقق ساكنًا من خريطة `AuditUserAccountReference` في `SecurityAuditDbContext.cs:38-43`: هي خريطة مرجعية مستثناة من الترحيلات (`ExcludeFromMigrations()`) غرضها الوحيد تعريف `FK ... ON DELETE SET NULL` نحو `user_accounts`، ولا تكتب أو تقرأ بيانات `Identity`.

---

## P01-13: الأسس العابرة للموديولات والضوابط الدفاعية في `Host`

1. **الهدف التجاري:** توحيد معالجة الأخطاء بـ RFC 9457 ProblemDetails باللغتين الإنجليزية والعربية الفصحى، وتوحيد التوقيت التجاري بتوقيت القاهرة، وحماية كل نقاط الـ API بـ CSRF وترويسات الأمان وحدود المعدل والوكلاء الموثوقين وعقد OpenAPI. `[قاعدة موثقة — AGENTS.md, docs/02-architecture.md, docs/03-security.md]`
2. **المستخدم المسؤول عنها:** طبقة البنية التحتية المشتركة في `Common.Domain`, `Common.Infrastructure`, `Host/Program.cs` (تعمل تلقائيًا على كل طلب HTTP وكل مهمة).
3. **البيانات المطلوبة:** ترويسات الطلب (`Accept-Language`, `X-CSRF-TOKEN`, `X-Forwarded-For/Proto` من الوكلاء الموثوقين فقط)، متغيرات التهيئة (`ConnectionStrings:Default/Migrations`, `Business:TimeZone`, `DataProtection:*`, `ForwardedHeaders:KnownProxies`, `Sentry:Dsn`).
4. **شروط بدء العملية:**
   - خط أنابيب الوسطاء (`Program.cs:186-225`) بترتيب محدد:
     1. ترويسات الأمان (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `CSP: default-src 'none'; frame-ancestors 'none'`) + تعطيل `Kestrel Server Header` + حد جسم الطلب `15 MB`.
     2. أوامر CLI الحصرية قبل تشغيل HTTP (`--migrate`, `--bootstrap-owner`, `--reapply-watermark`).
     3. `UseResponseCompression` → `UseExceptionHandler` → `UseStatusCodePages` → `UseForwardedHeaders` (`ForwardLimit = 1`, Loopback + `KnownProxies` فقط) → `UseRouting` → `UseRateLimiter` → `UseAuthentication` → `CsrfProtectionMiddleware` → `UseAuthorization` → `UseOutputCache` → ناشر `StoreChanges` (SSE).
5. **خطوات التنفيذ الطبيعية:**
   - **معالجة الأخطاء (`ProblemDetailsExceptionHandler` + `ApiErrorCatalog`):**
     - أي `AppException` يُحوَّل إلى `ProblemDetails` (أو `HttpValidationProblemDetails`) برمزه المقصود دون تسجيله كـ Error ودون إرساله إلى Sentry (`SetBeforeSend` يصفّي `AppException`).
     - أي `DbUpdateConcurrencyException` يُحوَّل تلقائيًا إلى `409 Conflict`.
     - أي استثناء غير متوقع يُسجَّل كـ Error ويُرسَل لـ Sentry ويُرجع `500` عامة بلا تفاصيل داخلية.
     - كل استجابة خطأ (بما فيها `401/403/404/405/429`) تمر عبر `ApiErrorCatalog.Localize`: إذا كان أول تفضيل في `Accept-Language` يبدأ بـ `ar` تُترجم الرسالة لعربية فصحى (من `ApiErrorMessages.Exact` أو `Templates` أو جملة احتياطية حسب رمز الحالة — فلا يرى المستخدم العربي أي نص إنجليزي).
   - **حماية CSRF (`CsrfProtectionMiddleware` + `GET /api/v1/identity/antiforgery`):** كل طريقة غير (`GET`, `HEAD`, `OPTIONS`) تتطلب ترويسة `X-CSRF-TOKEN` صالحة مطابقة لكوكي `__Host-HardwareStore.CSRF` (`SameSite=Lax`, `HttpOnly`, `Secure` خارج Development)؛ عند الفشل يرجع `400 ProblemDetails`.
   - **حدود المعدل (`IdentityRateLimiting`):** `18` سياسة `FixedWindowLimiter` مقسّمة بـ `RemoteIpAddress` (`QueueLimit = 0`, `429` + `Retry-After` + تسجيل أمني مُهدّأ مرة في الدقيقة لكل IP/سياسة).
   - **التوقيت التجاري (`BusinessDay` + `TimeProvider`):** يعتمد `Business:TimeZone` (`Africa/Cairo`، يُتحقَّق منه عند بدء التشغيل) لتحويل اللحظات إلى أيام عمل محلية وحساب نطاقات اليوم (`FromUtc..ToUtc`).
   - **الترحيل (`DatabaseMigrator`):** يطبّق ترحيلات الـ 8 `DbContext` بترتيب الاعتمادية (`Identity` → `SecurityAudit` → `Catalog` → `Storefront` → `Purchasing` → `Inventory` → `Retail` → `PcBuilder`) ثم يبذر الكتالوج الأساسي.
   - **عقد OpenAPI (`OpenApiSetup`):** يولّد `/openapi/v1.json` في التطوير فقط مع حقن مخططات الكوكي وCSRF و`ProblemDetails` والصلاحيات و`Step-Up` في وصف كل عملية.
6. **الحالات المسموح بها حسب قواعد العمل:** الفشل المغلق (`Fail-Closed`) عند غياب شهادة DataProtection أو SMTP خارج التطوير، وعند غياب الصلاحية أو CSRF.
7. **التغييرات المتوقعة في البيانات:** `DatabaseMigrator` يُحدّث المخطط و`__EFMigrationsHistory`؛ `IdentityRateLimiting.OnRejected` يكتب في `security_audit_events`.
8. **التأثير المالي:** يضمن سلامة `decimal` و`BusinessDay` (فواتير وتقارير يومية دقيقة بتوقيت القاهرة) وحماية الأخطاء والتزامن (`409`).
9. **التأثير على المخزون:** يحمي السباقات (`DbUpdateConcurrencyException → 409`) ومعدلات السحب والتأكيد.
10. **التأثير على التقارير:** `BusinessDay.Range` هو المرجع الزمني الموحد لتقارير الداشبورد والأوديت والتصدير.
11. **التأثير على الموديولات الأخرى:** يشكل الهيكل التشغيلي لكل موديولات النظام الـ `8` والواجهة الأمامية (`packages/api-client/openapi.v1.json`).
12. **الإلغاء والتراجع والاسترداد:** لا يوجد تراجع تلقائي للترحيلات في الإنتاج (`DatabaseMigrator` يتوقف عند أول موديول فاشل برمز خروج `1`).
13. **الاختبارات الحالية:** `CsrfProtectionTests.cs` (2)، `ApiContractTests.cs` (4)، `ApiErrorCatalogTests.cs` (6)، `BusinessDayTests.cs` (4)، `LikePatternTests.cs` (2)، `HealthEndpointTests.cs` (1)، `SecurityHardeningTests.cs` (ترويسات الأمان وCSRF وإخفاء Server header)، `IdentityPersistenceTests.cs` (فحص التوقيت غير الصالح)، `PostgreSqlReadinessTests.cs` (1).
14. **البيانات أو القرارات التجارية الناقصة + ملاحظات كود مكتشفة:**
    - **[عيب كود صغير — `P01-BUG-06`]:** `IdentityRateLimiting.cs:35` يستخدم `DateTimeOffset.UtcNow` بدل `TimeProvider` (مخالفة معيار هندسي في `AGENTS.md`)، و`RetryAfterSeconds` لا يدرج `CustomerRequest` في فرع `600` ثانية فيُرجع `Retry-After: 3600` رغم أن نافذته 10 دقائق فقط!
    - **[ملاحظة قرار معلق — `DEC-06`]:** مشروع `src/Common/Common.Application` فارغ تمامًا (`0` ملفات `.cs`).
    - **[ملاحظة قرار معلق — `DEC-03`]:** جميع الـ 8 `DbContext` تعمل في مخطط `public` بعزل منطقي (يُوثَّق في `docs/02-architecture.md` بعد موافقة المالك).
    - **[ملاحظة قرار معلق — `DEC-07`]:** `IdentityRateLimiting` يعمل في ذاكرة المثيل الواحد (`FixedWindowRateLimiter` محلي) و`LastAuditByPartition` محلي أيضًا — متوافق مع VPS بمثيل API واحد، ويتطلب توزيعًا عند تعدد الخوادم.
