# سجل تنفيذ الإصلاحات — Phase 01 Implementation Log

- **المرحلة:** Phase 01 — الأسس المعمارية والهوية والموظفون والصلاحيات والـ Step-Up وسجل النشاط
- **تاريخ التنفيذ:** 2026-12-18
- **الفرع:** `codex/fix-store-delivery` (بلا Commit / Push / Deploy؛ مع حفظ كامل تعديلات Codex وNeon السابقة دون أي مساس).
- **المرجع المعتمد:** `docs/backend-review/phases/phase-01/04-independent-review-and-fix-plan.md`، `AGENTS.md`، `docs/01-business.md`، `docs/02-architecture.md`، `docs/03-security.md`، `docs/04-engineering-standards.md`.
- **حالة القرارات المعلقة:** `DEC-01` إلى `DEC-10` تظل معلقة (`NEEDS DECISION`) ولم يُنفذ `P01-BUG-03` (المرتبط بـ `DEC-09`).
- **تعديلات الواجهة / التصميم / PC Builder / قاعدة البيانات (Migrations) / عقد OpenAPI:** **`0` تعديلات**.

---

## ملخص تنفيذي حسب الحزم

| الحزمة | العيوب المشمولة | الحالة |
|---|---|---|
| **WP-1** (أمن وخصوصية وحوكمة حرجة) | `P01-BUG-01`, `P01-BUG-09`, `P01-BUG-10` | `VERIFIED` (أُثبت الفشل قبل الإصلاح `4/4` ونجح `26/26` بعده + الجناح الكامل) |
| **WP-2** (تقييدات، تغيير الإيميل، ذرية المصادقة) | `P01-BUG-07`, `P01-BUG-08`, `P01-BUG-12`, `P01-BUG-13` | `VERIFIED` (أُثبت الفشل قبل الإصلاح `6/6` ونجح `23/23` بعده + الجناح الكامل) |
| **WP-3** (إدارة المستخدمين والأدوار والجلسات) | `P01-BUG-04`, `P01-BUG-05`, `P01-BUG-11`, `P01-BUG-14` | `VERIFIED` (أُثبت الفشل قبل الإصلاح `5/5` ونجح `31/31` بعده + الجناح الكامل) |
| **WP-4** (سجل الأمان، تقييد المعدل، التحسينات الدفاعية، تعريب الأخطاء) | `P01-BUG-02`, `P01-BUG-06`, `P01-BUG-15`, `P01-BUG-16` *(مرصود أثناء التحقق الأساسي)* | `VERIFIED` (أُثبت الفشل قبل الإصلاح `5/5` + `ApiErrorCatalogTests` ونجح الجناح الكامل) |
| **WP-5** (إغلاق فجوات الاختبارات `P01-GAP-01`) | `AccountRestrictionTests`, `IdentityEmailChangeTests`, `IdentityRateLimitingTests`, `TesterRoleTests` + توسيع 8 ملفات اختبار | `VERIFIED` (`276/276` اختبار خلفي + `5/5` client + `1050/1050` web unit) |
| **محجوب بقرار مالك** | `P01-BUG-03` (`DEC-09`) | `NEEDS DECISION` (لم يُمس) |

---

## تفاصيل الإصلاحات (Finding-by-Finding)

### 1. `P01-BUG-01` — تعطّل فحص `IsActive` و`AccountRestrictions` قبل أول ربط Google
- **Finding ID:** `P01-BUG-01` (عالية — أمن/مصادقة)
- **Root Cause:** استخدم `GoogleSignInService.SignInAsync` التعبير `google.Email.Trim().ToLowerInvariant()` عند البحث في عمود `user_accounts.normalized_email` المخزّن بصيغة `IdentityLoginService.NormalizeIdentifier` (`FormC` + `ToUpperInvariant()`). وبسبب حساسية حالة الأحرف في PostgreSQL، كان الاستعلام يعود بـ `null` دائمًا فتُسقط فحوص `IsActive` و`AccountRestrictions` ويمر الحساب المعطّل أو المقيّد إلى `FindOrCreateVerifiedAsync` و`AddLinkAsync`.
- **Before:**
  - `var normalizedEmail = google.Email.Trim().ToLowerInvariant();`
  - الحساب المعطّل أو المقيّد يحصل على صف في `external_logins` وتُفعّل `IsEmailVerified = true` قبل رفض إنشاء الجلسة.
- **After:**
  - استبدال التطبيع بـ `IdentityLoginService.NormalizeIdentifier(google.Email)`، وإيقاف `IdentityAccountProvisioner` عن تفعيل `IsEmailVerified` لأي حساب غير نشط أو مدموج أو مقيّد.
- **Files Changed:**
  - `src/Modules/Identity/Authentication/GoogleSignInService.cs`
  - `src/Modules/Identity/Authentication/IdentityAccountProvisioner.cs`
- **Tests Added:**
  - `GoogleSignInTests.Deactivated_or_restricted_account_cannot_link_or_verify_via_first_google_sign_in` (فشل قبل الإصلاح بإثبات إنشاء صف `ExternalLogins`، ونجح بعده).
- **Tests Executed:** `GoogleSignInTests` (جميع الحالات).
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 2. `P01-BUG-09` — تسريب البريد الإلكتروني الشخصي للعميل عبر `GetAuthorsAsync` ونقاط التقييمات العامة
- **Finding ID:** `P01-BUG-09` (عالية — خصوصية / PII)
- **Root Cause:** أعاد `IdentityProfileService.GetAuthorsAsync` القيمة `account.Username` كاسم مؤلف عام. ولأن `IdentityAccountProvisioner.ChooseUsernameAsync` يخزّن البريد الإلكتروني في `Username` لحسابات OTP وGoogle، كانت نقطتا التقييمات العامة المجهولتان (`ReviewEndpoints.cs` مع `Cache-Control: public, max-age=60`) تُسرّبان البريد الإلكتروني للعملاء علنًا، بمخالفة صريحة لـ `docs/03-security.md` و`docs/02-architecture.md §6`.
- **Before:**
  - `.Select(account => new AccountAuthor(account.Id, account.Username, account.AvatarStorageKey))`
- **After:**
  - قراءة `account.Person.FullName` وتنسيقه عبر `IdentityProfileService.FormatPublicAuthorName` لإرجاع الاسم الأول فقط (أسوةً بـ `BuildAuthors.cs`)، مع استبدال أي قيمة فارغة أو تحتوي على `@` بالنص العام الآمن `"Mohamed Ali customer"`.
- **Files Changed:**
  - `src/Modules/Identity/IdentityProfileService.cs`
- **Tests Added:**
  - تشديد `StaffProfileTests.Authors_are_the_active_accounts_among_the_ids_each_once` للتحقق من عدم وجود `@` وعدم مطابقة البريد.
  - إضافة `StaffProfileTests.Authors_use_safe_public_display_name_and_never_leak_emails` (فشل قبل الإصلاح بإرجاع البريد الكامل، ونجح بعده).
- **Tests Executed:** `StaffProfileTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 3. `P01-BUG-10` — ثغرة حماية آخر مالك نشط واحتساب المقيّد/غير الموثّق وترقية المقيّد إلى `Owner`
- **Finding ID:** `P01-BUG-10` (عالية — حوكمة وأمان)
- **Root Cause:** اعتمدت `EnsureAdministrativeAccessAsync` و`EnsureNotLastOwnerAsync` على `IsActive == true` فقط، فتجاهلتا أن التقييدات (`AccountRestrictions`) لا تُغيّر `IsActive`، وأن المالك المدعو الذي لم يوثّق بريده (`IsEmailVerified == false`) لم يثبت قدرته على الدخول بعد، كما سمحت `AssignRolesAsync` بترقية حساب عليه تقييد نشط إلى `Owner` أو دور يحمل `System.ManageUsers`.
- **Before:**
  - استعلامات `EnsureAdministrativeAccessAsync` و`EnsureNotLastOwnerAsync` ثابتة (`static`) تفحص `IsActive` فقط، و`RequireActorAsync` تفحص `IsActive` فقط، و`AssignRolesAsync` لا تمنع ترقية مقيّد إلى `Owner`/`System.ManageUsers`.
- **After:**
  - تحويل `EnsureAdministrativeAccessAsync` و`EnsureNotLastOwnerAsync` إلى دوال كائنية تستخدم `TimeProvider`، وإضافة `HasActiveRestrictionAsync`.
  - اشتراط `IsActive && IsEmailVerified && MergedIntoAccountId == null` وغياب أي `AccountRestriction` نشط في احتساب المالكين والمديرين النشطين.
  - تشديد `RequireActorAsync` لاستبعاد الحسابات المقيّدة أو المدموجة.
  - رفض ترقية حساب عليه تقييد نشط إلى `Owner` أو أي دور يحتوي `System.ManageUsers` برمز `409` في `AssignRolesAsync` مع ترجمة عربية فصحى في `ApiErrorMessages.cs`.
- **Files Changed:**
  - `src/Modules/Identity/IdentityAdministrationSupport.cs`
  - `src/Modules/Identity/IdentityUserAdministrationService.cs`
  - `src/Modules/Identity/IdentityRoleAdministrationService.cs`
  - `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
- **Tests Added:**
  - `IdentityAdministrationPostgreSqlTests.Unverified_or_restricted_owners_do_not_satisfy_last_active_owner_protection_and_restricted_cannot_become_owner` (فشل قبل الإصلاح، ونجح بعده).
- **Tests Executed:** `IdentityAdministrationPostgreSqlTests`, `ApiErrorCatalogTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 4. `P01-BUG-07` — قبول بريد غير صالح في تغيير البريد الإلكتروني وعدم إلغاء أكواد OTP القديمة
- **Finding ID:** `P01-BUG-07` (متوسطة — مصادقة / خطر قفل الحساب)
- **Root Cause:** استخدمت `IdentityEmailChangeService.NormalizeEmail` تحققًا بدائيًا (`Contains('@')` دون `FormC` أو `EmailAddressAttribute`) مما يقبل بريدًا مثل `broken@@example.test` فيُقفَل الحساب نهائيًا أمام `EmailCodeSignInService` بعد إلغاء جلساته، كما لم تُلغِ `ConfirmAsync` صفوف `EmailCode` النشطة للبريد القديم.
- **Before:**
  - قبول `broken@@example.test` وحفظ `input.NewEmail!.Trim()` دون `FormC` وترك أكواد `email_codes` للبريد القديم نشطة بعد إتمام التغيير.
- **After:**
  - توحيد `NormalizeEmail` على `FormC` + `EmailAddressAttribute` + `IdentityLoginService.NormalizeIdentifier`.
  - إلغاء جميع صفوف `EmailCodes` غير المستخدمة وغير الملغاة لـ `previousNormalizedEmail` داخل نفس معاملة `ConfirmAsync`.
- **Files Changed:**
  - `src/Modules/Identity/IdentityEmailChangeService.cs`
- **Tests Added:**
  - `IdentityEmailChangeTests.Email_change_validates_address_revokes_sessions_and_old_email_codes_and_rejects_reuse_or_expiry` (فشل قبل الإصلاح بقبول `broken@@example.test` برمز `200`، ونجح بعده).
- **Tests Executed:** `IdentityEmailChangeTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 5. `P01-BUG-12` — تأكيد تغيير البريد لحساب مقيّد وسباق `23505` وغياب قفل `RequestAsync`
- **Finding ID:** `P01-BUG-12` (متوسطة — أمن وتزامن)
- **Root Cause:** لم تفحص `RequestAsync` ولا `ConfirmAsync` التقييدات النشطة (`AccountRestrictions`) ولا حالة الدمج (`MergedIntoAccountId`), وافتقرت `RequestAsync` لقفل صف `user_accounts FOR UPDATE`، كما لم تؤمّن `ConfirmAsync` سباق تصادم `NormalizedNewEmail` (`pg_advisory_xact_lock` + معالجة `23505` إلى `409`)، وكانت تستدعي `SafeRollbackAsync` حتى بعد `CommitAsync` في فرع التكرار.
- **Before:**
  - حساب محظور برمز سارٍ تمكّن من تأكيد تغيير بريده (`200 OK`)، وتصادم تأكيدين متزامنين إلى البريد نفسه قد يُرجع `500`.
- **After:**
  - قفل صف الحساب `FOR UPDATE` في `RequestAsync` و`ConfirmAsync`، وقفل استشاري `pg_advisory_xact_lock(hashtextextended(NormalizedNewEmail, 1))` في `ConfirmAsync`.
  - فحص `IsActive`, `MergedIntoAccountId is null`, وغياب أي `AccountRestriction` نشط في العمليتين (`401`).
  - التقاط `PostgresErrorCodes.UniqueViolation` (`23505`) وتحويله إلى `409` مع تتبع `committed` لتجنب `SafeRollbackAsync` بعد `CommitAsync`.
- **Files Changed:**
  - `src/Modules/Identity/IdentityEmailChangeService.cs`
- **Tests Added:**
  - `AccountRestrictionTests.Restricted_account_cannot_receive_otp_or_confirm_pending_email_change` (فشل قبل الإصلاح برمز `200`، ونجح بعده برمز `401`).
  - `IdentityEmailChangeTests.Concurrent_email_change_confirms_to_same_target_return_409_never_500`.
- **Tests Executed:** `AccountRestrictionTests`, `IdentityEmailChangeTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 6. `P01-BUG-08` — ثغرات التحقق وأوديت الرفض في `AccountRestrictionService`
- **Finding ID:** `P01-BUG-08` (منخفضة — تحقق وحوكمة)
- **Root Cause:** قبلت `ApplyAsync` تحديد `ExpiresAtUtc` مع نوع `Ban` الدائم رغم تجاهله في `IsActive`، ولم تتحقق `ReinstateAsync` من حد `1000` حرف لسبب إعادة التفعيل (فيقع `500` من PostgreSQL `22001`)، ولم تُسجَّل محاولات الرفض (`403`/`409`) عبر `TryWriteRejectionAuditAsync`.
- **Before:**
  - `Ban` + `ExpiresAtUtc` يُقبل؛ `ReinstatementRequest.Reason` > 1000 يرمي خطأ قاعدة بيانات؛ رفض التفويض أو تقييد الذات/المالك لا يكتب `Identity.AdministrationRejected`.
- **After:**
  - رفض `Ban` مع `ExpiresAtUtc != null` برمز `400`، ورفض `Reinstate.Reason.Trim().Length > 1000` برمز `400`، ورفض تقييد حساب مدموج (`409`)، وإضافة `adminSupport.TryWriteRejectionAuditAsync` في مسارات الرفض مع ترجمة الرسائل الجديدة في `ApiErrorMessages.cs`.
- **Files Changed:**
  - `src/Modules/Identity/AccountRestrictionService.cs`
  - `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
- **Tests Added:**
  - `AccountRestrictionTests.Apply_and_reinstate_enforce_validation_delegation_merged_guard_concurrency_and_rejection_audit` (فشل قبل الإصلاح، ونجح بعده).
- **Tests Executed:** `AccountRestrictionTests`, `ApiErrorCatalogTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 7. `P01-BUG-13` — ذرية أوديت Google وتزامن `IdentityAccountProvisioner` ومنع إرسال OTP للمقيّد
- **Finding ID:** `P01-BUG-13` (متوسطة — ذرية وتزامن المصادقة)
- **Root Cause:**
  1. `GoogleSignInService.LinkAsync` و`UnlinkAsync` كانتا تكتبان حدث الأمان خارج المعاملة بعد `SaveChanges`/`CommitAsync` ولم تعالجا سباق `23505` على `external_logins`.
  2. `IdentityAccountProvisioner.FindOrCreateVerifiedAsync` افتقر لقفل `pg_advisory_xact_lock` على البريد وكان يفعل `IsEmailVerified = true` حتى لحساب معطّل أو مدموج أو مقيّد.
  3. `EmailCodeSignInService.RequestAsync` أوقف إرسال OTP للحساب غير النشط فقط، واستمر في إرساله للحساب المقيّد.
- **Before:**
  - فشل أوديت `Google.Unlinked` يترك رابط Google محذوفًا بلا سجل أمان؛ دخولان متزامنان لأول مرة يتسابقان على `23505`؛ الحساب المقيّد يستلم أكواد OTP.
- **After:**
  - تحويل `GoogleSignInService` إلى `ISecurityAuditTransactionWriter` وكتابة `Identity.Google.Linked` و`Identity.Google.Unlinked` داخل نفس المعاملة، مع معالجة `PostgresErrorCodes.UniqueViolation` (`23505`).
  - إضافة `pg_advisory_xact_lock(hashtextextended(normalizedEmail, 0))` في `IdentityAccountProvisioner` وتقييد تفعيل `IsEmailVerified = true` بالحساب النشط غير المدموج وغير المقيّد.
  - إرجاع تذكرة وهمية دون إرسال بريد في `EmailCodeSignInService.RequestAsync` للحساب المقيّد أسوةً بغير النشط.
- **Files Changed:**
  - `src/Modules/Identity/Authentication/GoogleSignInService.cs`
  - `src/Modules/Identity/Authentication/IdentityAccountProvisioner.cs`
  - `src/Modules/Identity/Authentication/EmailCodeSignInService.cs`
- **Tests Added:**
  - `GoogleSignInTests.Manager_cannot_unlink_owner_google_and_second_google_link_returns_409_and_audit_failure_rolls_back`
  - `GoogleSignInTests.Concurrent_first_time_provisioning_creates_single_account_and_skips_verifying_inactive_or_restricted`
  - `AccountRestrictionTests.Restricted_account_cannot_receive_otp_or_confirm_pending_email_change`
- **Tests Executed:** `GoogleSignInTests`, `EmailCodeSignInTests`, `AccountRestrictionTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 8. `P01-BUG-04` — منع تعديل/إعادة تفعيل/تغيير أدوار/تقييد حساب عميل مدموج
- **Finding ID:** `P01-BUG-04` (متوسطة — سلامة بيانات)
- **Root Cause:** لم تفحص `UpdateUserAsync` ولا `AssignRolesAsync` ولا `AccountRestrictionService.ApplyAsync` الحقل `account.MergedIntoAccountId is not null`، فكان ممكنًا إعادة تفعيل أو تعديل أدوار حساب عميل تم دمجه وإغلاقه.
- **Before:**
  - تعديل أو إعادة تفعيل أو تعيين أدوار لحساب مدموج كان ينجح.
- **After:**
  - فرض رفض `409` (`"A merged account cannot be modified."`) في `UpdateUserAsync`, `AssignRolesAsync`, و`AccountRestrictionService.ApplyAsync` مع ترجمتها العربية في `ApiErrorMessages.cs`.
- **Files Changed:**
  - `src/Modules/Identity/IdentityUserAdministrationService.cs`
  - `src/Modules/Identity/AccountRestrictionService.cs`
  - `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
- **Tests Added:**
  - `IdentityAdministrationPostgreSqlTests.Merged_account_cannot_be_updated_reactivated_or_assigned_roles`
  - حالة الحساب المدموج داخل `AccountRestrictionTests.Apply_and_reinstate_...`
- **Tests Executed:** `IdentityAdministrationPostgreSqlTests`, `AccountRestrictionTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 9. `P01-BUG-05` — تمرير محارف `LIKE` الخام (`%`/`_`) في بحث المستخدمين
- **Finding ID:** `P01-BUG-05` (منخفضة–متوسطة — جودة بحث/أمان استعلام)
- **Root Cause:** مرّر `IdentityUserAdministrationService.BuildUserQuery` النمط `$"%{term}%"` مباشرة إلى `EF.Functions.ILike` دون استخدام `LikePattern.Contains` و`LikePattern.Escape`.
- **Before:**
  - البحث بـ `"%"` يُرجع جميع الحسابات، والبحث بـ `"alpha_one"` يطابق `"alphaXone"`.
- **After:**
  - استخدام `LikePattern.Contains(term)` و`LikePattern.Escape` في جميع استدعاءات `EF.Functions.ILike`.
- **Files Changed:**
  - `src/Modules/Identity/IdentityUserAdministrationService.cs`
- **Tests Added:**
  - `IdentityAdministrationPostgreSqlTests.User_search_escapes_sql_like_wildcards_literally`
- **Tests Executed:** `IdentityAdministrationPostgreSqlTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 10. `P01-BUG-11` — عرض وعدّ الجلسات الميتة بعد رفع `RbacRevision` أو `AuthorizationVersion`
- **Finding ID:** `P01-BUG-11` (متوسطة — اتساق الجلسات)
- **Root Cause:** استعلامات `IdentitySessionService.ListAsync` و`RevokeOtherSessionsAsync` و`IdentityStaffAccountService.GetAsync` و`CustomerAdminService.GetAsync` لم تطابق `user.IsActive` و`user.AuthorizationVersion == session.AuthorizationVersion` و`authorization_state.RbacRevision == session.RbacRevision` كما يفرض `DatabaseTicketStore.RetrieveAsync`.
- **Before:**
  - بعد تعديل صلاحيات أي دور (`RbacRevision++`)، تسقط الجلسات القديمة أمنيًا لكنها تبقى ظاهرة كـ«جلسات نشطة» في قائمة الأجهزة وملف الموظف وملف العميل.
- **After:**
  - توحيد شرط الجلسة النشطة في الخدمات الثلاث مع `DatabaseTicketStore.RetrieveAsync` (`IsActive`, `AuthorizationVersion`, `RbacRevision`, `RevokedAtUtc == null`, وعدم الانتهاء).
  - تصحيح أداة الاختبار `StaffProfileTests.AddSessionAsync` لتقرأ `account.AuthorizationVersion` الفعلي بدل قيمة ثابتة `1`.
- **Files Changed:**
  - `src/Modules/Identity/Authentication/IdentitySessionService.cs`
  - `src/Modules/Identity/Staff/IdentityStaffAccountService.cs`
  - `src/Modules/Identity/Customers/CustomerAdminService.cs`
- **Tests Added:**
  - `PostgreSqlIdentitySessionManagementTests.ListAsync_excludes_sessions_invalidated_by_rbac_revision_or_authorization_version_change`
  - `StaffProfileTests.Staff_and_customer_active_session_counts_exclude_stale_rbac_and_auth_version_sessions`
- **Tests Executed:** `PostgreSqlIdentitySessionManagementTests`, `StaffProfileTests`, `CustomerAdminTests`, `IdentitySessionEndpointTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 11. `P01-BUG-14` — السماح بأدوار محجوزة أو مكررة بحالة أحرف مختلفة
- **Finding ID:** `P01-BUG-14` (منخفضة–متوسطة — حوكمة أدوار)
- **Root Cause:** فحص الأدوار المحجوزة (`code is "Owner" or "Customer"`) وفحص التكرار (`role.Code == code`) كانا حساسين لحالة الأحرف، مما سمح بإنشاء أدوار مزيفة مثل `"owner"`, `"OWNER"`, `"cashier"`, `"tester"`, أو تكرار دور قائم بحالة أحرف مختلفة.
- **Before:**
  - إنشاء `"owner"` أو `"cashier"` أو `"storemanager"` ينجح رغم وجود `Owner`/`Cashier`/`StoreManager`.
- **After:**
  - رفض `Owner`/`Customer`/`Cashier`/`Tester` دون حساسية لحالة الأحرف (`409`)، وفحص تكرار `role.Code.ToLower() == codeLower` على قاعدة البيانات (`409`) مع ترجمة `"This role code is reserved."` في `ApiErrorMessages.cs`.
- **Files Changed:**
  - `src/Modules/Identity/IdentityRoleAdministrationService.cs`
  - `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
- **Tests Added:**
  - `IdentityAdministrationPostgreSqlTests.Reserved_and_existing_role_codes_are_rejected_case_insensitively`
- **Tests Executed:** `IdentityAdministrationPostgreSqlTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 12. `P01-BUG-02` — حجب ميتاداتا سجل الأمان الآمنة والتناقض الذاتي في `SecurityAuditQueryService`
- **Finding ID:** `P01-BUG-02` (متوسطة — حوكمة وتدقيق)
- **Root Cause:** افتقرت `AllowedMetadataKeys` إلى المفاتيح الآمنة الفعلية التي تكتبها خدمات `Identity` و`Host` و`Backups` و`DataReset` و`Export` و`Trash` و`CustomerMerge` و`Storefront`، كما تعارضت المقاطع الفرعية `"email"` و`"ip"` في `SensitiveKeyFragments` مع المفاتيح البيضاء `"emailKind"` و`"emailQueued"` و`"emailVerifiedByOperator"` و`"ownershipProof"`! بالإضافة إلى رمي `ArgumentException` بدل `AuditException(400)`.
- **Before:**
  - حذف معظم الميتاداتا غير الحساسة في `GET /api/v1/admin/audit/events` بما في ذلك مفاتيح موجودة داخل `AllowedMetadataKeys` نفسها؛ ووجود `try/catch (ArgumentException)` يدوي في `AuditEndpoints.cs`.
- **After:**
  - تحديث `AllowedMetadataKeys` بكامل المفاتيح الآمنة المجرودة عبر النظام.
  - نقل مفاتيح العناوين (`email`, `newEmail`, `oldEmail`, `emailAddress`, `userEmail`, `googleEmail`, `ip`, `ipAddress`, `actorIp`, `clientIp`, `remoteIp`) إلى `SensitiveExactKeys` مع الإبقاء على مقاطع الأسرار الصارمة (`token`, `secret`, `password`, `hash`, `url`, `cookie`, `ticket`, `sessionkey`) — بما يحجب الأسرار والعناوين بالكامل دون إتلاف `emailKind`/`emailQueued`/`emailVerifiedByOperator`/`ownershipProof`.
  - استبدال `ArgumentException` بـ `AuditException(400, ...)` وإزالة `try/catch` اليدوي من `AuditEndpoints.cs`.
- **Files Changed:**
  - `src/Modules/Auditing/SecurityAuditQueryService.cs`
  - `src/Host/HardwareStore.Api/AuditEndpoints.cs`
- **Tests Added:**
  - `SecurityAuditQueryPostgreSqlTests.Real_identity_and_system_metadata_keys_are_exposed_while_secrets_stay_redacted_and_writer_uses_time_provider` + تحديث `Query_filters_and_returns_only_whitelisted_metadata` لاختبار `AuditException(400)`.
- **Tests Executed:** `SecurityAuditQueryPostgreSqlTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 13. `P01-BUG-06` — `DateTimeOffset.UtcNow` و`Retry-After` الخاطئ لـ `CustomerRequest` في `IdentityRateLimiting`
- **Finding ID:** `P01-BUG-06` (منخفضة — تقييد معدل ومعايير زمنية)
- **Root Cause:** استخدم `IdentityRateLimiting.ShouldAuditRejection` القيمة `DateTimeOffset.UtcNow` ومعجمًا ثابتًا `static` بدل `TimeProvider`، كما سقطت سياسة `CustomerRequest` (نافذتها 10 دقائق) في فرع `_ => "3600"` بدل `"600"`.
- **Before:**
  - `POST /api/v1/requests` عند `429` يُرجع `Retry-After: 3600`، وتهدئة أوديت الـ Rate Limit لا تحترم `TimeProvider`.
- **After:**
  - قراءة `TimeProvider` من `context.RequestServices` داخل `OnRejected` مع معجم تهدئة معزول لكل تسجيل `AddIdentityRateLimiting`، وإضافة `IdentityRateLimitPolicies.CustomerRequest` إلى فرع `"600"`.
- **Files Changed:**
  - `src/Host/HardwareStore.Api/IdentityRateLimiting.cs`
- **Tests Added:**
  - `IdentityRateLimitingTests.Customer_request_rate_limit_returns_429_with_600s_retry_after_and_throttles_audit_using_time_provider` (فشل قبل الإصلاح، ونجح بعده).
- **Tests Executed:** `IdentityRateLimitingTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 14. `P01-BUG-15` — حزمة التحسينات الدفاعية والمعيارية (بنود أ–و)
- **Finding ID:** `P01-BUG-15` (منخفضة — ضوابط دفاعية ومعايير هندسية)
- **Root Cause:**
  - (أ) `StepUpService.ConfirmAsync` لم تسجل حدث أمان عند فشل/احتراق كود Step-Up.
  - (ب) `EmailCodeSignInService.VerifyAsync` لم تقم بـ `.Trim()` لكود OTP.
  - (ج) `AuditLogService.RestoreAsync` استدعت `ReadCurrentAsync` ثم `ApplyAsync` في سياقين منفصلين دون معاملة أو قفل صف (نافذة TOCTOU).
  - (د) غياب `Cache-Control: no-store` على `GET /api/v1/admin/identity/users/{id}/restrictions` و`POST /api/v1/identity/login-methods/google`.
  - (هـ) `SecurityAuditWriter` لم يمرر `OccurredAtUtc` من `TimeProvider`.
  - (و) وجود دالة عامة ميتة `DatabaseTicketStore.RevokeSessionCreatedByRequestAsync` (`0` مستدعين).
- **Before:** راجع البنود (أ–و) أعلاه.
- **After:**
  - (أ) حقن `ISecurityAuditWriter` في `StepUpService` وتسجيل `Identity.StepUp.Failed` (`Rejected`) عند فشل التحقق.
  - (ب) تمرير `code?.Trim()` في `EmailCodeSignInService.VerifyAsync`.
  - (ج) إضافة `IAuditRestoreTarget.RestoreAsync` وتنفيذها في `DbContextAuditRestoreTarget` داخل معاملة واحدة مع قفل الصف `SELECT 1 FROM "<table>" WHERE "<pk>" = @key FOR UPDATE` والتحقق `AuditRules.EnsureUnchangedSince` والحفظ ذريًا مع `AuditSaveChangesInterceptor` ومعالجة `DbUpdateConcurrencyException` إلى `409`.
  - (د) إضافة `IdentityHttp.NoStore(context)` على النقطتين.
  - (هـ) حقن `TimeProvider? timeProvider = null` في `SecurityAuditWriter` وتعيين `OccurredAtUtc`.
  - (و) إزالة `RevokeSessionCreatedByRequestAsync` و`RequestSessionKeyItem` غير المستخدمين من `DatabaseTicketStore`.
- **Files Changed:**
  - `src/Modules/Identity/Authentication/StepUpService.cs`
  - `src/Modules/Identity/Authentication/EmailCodeSignInService.cs`
  - `src/Common/Common.Domain/Audit/AuditRules.cs`
  - `src/Common/Common.Infrastructure/Audit/DbContextAuditRestoreTarget.cs`
  - `src/Host/HardwareStore.Api/Audit/AuditLogService.cs`
  - `src/Host/HardwareStore.Api/AccountGovernanceEndpoints.cs`
  - `src/Host/HardwareStore.Api/GoogleSignInEndpoints.cs`
  - `src/Modules/Auditing/SecurityAuditPersistence.cs`
  - `src/Modules/Identity/Authentication/DatabaseTicketStore.cs`
- **Tests Added:**
  - `StepUpTests.Wrong_step_up_codes_count_down_burn_record_audit_and_reject_expired_or_signin_codes_and_enforce_permission_first`
  - `EmailCodeSignInTests.Whitespace_code_is_trimmed_resend_revokes_previous_code_expiry_and_hourly_limit_are_enforced`
  - `StaffProfileTests.Profile_patch_updates_full_name_phone_and_audits_and_sensitive_endpoints_set_no_store`
  - تحقق `no-store` داخل `GoogleSignInTests.Linking_needs_step_up_and_a_google_account_belongs_to_one_account_only`
  - تحقق `OccurredAtUtc` من `TimeProvider` داخل `SecurityAuditQueryPostgreSqlTests`
- **Tests Executed:** `StepUpTests`, `EmailCodeSignInTests`, `AuditLogTests`, `StaffProfileTests`, `GoogleSignInTests`, `SecurityAuditQueryPostgreSqlTests`, `AuthenticationSessionTests`.
- **Verification Result:** `VERIFIED` (انظر `verification-results.md`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 15. `P01-BUG-16` *(عيب إضافي رُصد أثناء تشغيل الاختبار الأساسي)* — نقص `13` رسالة خطأ عربية في `ApiErrorMessages.cs`
- **Finding ID:** `P01-BUG-16` (متوسطة — التزام `AGENTS.md` ونجاح `ApiErrorCatalogTests`)
- **Root Cause:** عند التشغيل الأساسي لـ `ApiErrorCatalogTests.Every_error_message_written_in_the_code_has_an_Arabic_text` قبل أي تعديل كود، فشل الاختبار بوجود `13` رسالة خطأ إنجليزية جديدة في الكود (`Banners.cs`, `StorefrontLayoutConfig.cs`, `StorefrontCustomizerService.cs`, `StaffPayrollService.cs`) بلا نص عربي فصيح مقابل في `ApiErrorMessages.cs`.
- **Before:** فشل `ApiErrorCatalogTests` (`5/6` فقط، ورسائل الأخطاء تلك تسقط إلى نص عام في الواجهة العربية).
- **After:** إضافة الترجمة العربية الفصحى الدقيقة لجميع الرسائل الـ `13` (`10` رسائل ثابتة + `3` قوالب) إضافةً إلى الرسائل الـ `5` الجديدة الخاصة بإصلاحات Phase 01.
- **Files Changed:**
  - `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
- **Tests Added:** تغطية قائمة عبر `ApiErrorCatalogTests` (`6/6`).
- **Tests Executed:** `ApiErrorCatalogTests`.
- **Verification Result:** `VERIFIED` (`6/6 PASSED`).
- **Remaining Work:** إعادة مراجعة مستقلة ضمن `Re-review Required`.

---

### 16. `P01-GAP-01` — إغلاق فجوات التغطية الاختبارية في Phase 01 (WP-5)
- **Finding ID:** `P01-GAP-01`
- **Tests Added (4 ملفات جديدة + توسيع 8 ملفات قائمة):**
  1. `tests/HardwareStore.Api.Tests/AccountRestrictionTests.cs` (جديد — 2 اختبارات تكامل شاملة).
  2. `tests/HardwareStore.Api.Tests/IdentityEmailChangeTests.cs` (جديد — 2 اختبارات تكامل تشمل التزامن).
  3. `tests/HardwareStore.Api.Tests/IdentityRateLimitingTests.cs` (جديد — 1 اختبار تكامل مع `TimeProvider`).
  4. `tests/HardwareStore.Api.Tests/TesterRoleTests.cs` (جديد — 1 اختبار migration لصلاحيات `Tester` و`Owner`).
  5. توسيع `GoogleSignInTests.cs` (+3 تكامل + `GoogleIdTokenValidatorTests` وحدة)، `EmailCodeSignInTests.cs` (+1)، `StepUpTests.cs` (+1)، `StaffProfileTests.cs` (+3)، `IdentityAdministrationTests.cs` (+4)، `AuthenticationSessionTests.cs` (+1 + `TRUNCATE` `42501`)، `SecurityAuditQueryTests.cs` (+1)، `IdentityEmailOutboxTests.cs` (+1 `ProcessingTimeout`).
- **Verification Result:** جميعها ضمن `verification-results.md`.

---

## بند محجوب ولم يُنفَّذ (بانتظار قرار المالك)

- **`P01-BUG-03` (`DEC-09`):** استدعاء `PersonClassificationPolicy.ApplyForRoles` عند تعيين الأدوار في `IdentityUserAdministrationService.AssignRolesAsync` — **يبقى معلقًا (`NEEDS DECISION`)** لحين اعتماد المالك لـ `DEC-09`.
- جميع القرارات التجارية والمعمارية المعلقة الأخرى (`DEC-01` إلى `DEC-10` في `docs/backend-review/06-decisions-required.md`) **تظل معلقة دون أي افتراض أو تعديل**.
