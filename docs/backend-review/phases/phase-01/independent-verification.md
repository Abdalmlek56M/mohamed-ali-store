# تقرير التحقق المستقل وضمان الجودة — Phase 01 Independent Verification

- **المرحلة:** Phase 01 — الأسس المعمارية والهوية والموظفون والصلاحيات والـ Step-Up وسجل النشاط
- **تاريخ التحقق المستقل:** 2026-12-18
- **الدور:** Independent Quality Assurance (تحقق مستقل كامل من التعديلات الفعلية عبر `git diff` وفحص الكود وتشغيل الاختبارات في بيئة معزولة — دون الاعتماد على تقرير الموديل السابق وحده).
- **الحالة النهائية للمرحلة:** **`VERIFIED` *(مع ملاحظات غير حاجزة — `P01-BUG-15ج` تحت `PARTIALLY VERIFIED` لاختبار تزامن TOCTOU، و`P01-BUG-03` تحت `NEEDS DECISION` / `DEC-09`)***
- **الالتزام بضوابط التنفيذ:**
  - **`0` تعديلات على الكود الإنتاجي أو الاختبارات أو الترحيلات أو الواجهة أو عقد OpenAPI.**
  - **`0` عمليات `commit` أو `push` أو `deploy`.**
  - **القرارات `DEC-01` إلى `DEC-10` تظل معلقة (`NEEDS DECISION`) كما هي دون أي مساس.**
  - **`P01-BUG-03` يبقى بحالة `NEEDS DECISION` (مرتبط بـ `DEC-09`).**

---

## 1. الخلاصة التنفيذية وحكم الجاهزية

1. **سلامة نطاق التعديلات:** تطابق `git status` و`git diff --stat` بنسبة **100%** مع قائمة `Re-review Required` (`24` ملف إنتاج في `src/` + `12` ملف اختبار في `tests/HardwareStore.Api.Tests/`). لم تُمس أي ملفات من تعديلات Codex/Neon السابقة (`apps/web/`, `BuilderService.cs`, `BuilderRules.cs`, `BuilderRulesTests.cs`), ولا `packages/api-client/openapi.v1.json` (`0` أسطر diff), ولا أي `Migrations`.
2. **التحقق التنفيذي المستقل (بيئة محلية معزولة):**
   - بناء الحل كاملًا (`dotnet build HARDWARE_STORE.slnx --no-incremental`): **نجح (`0 Warning(s)`, `0 Error(s)`)**.
   - مشغّل xUnit v2 مستقل داخل العملية (محفوظ خارج المستودع في مجلد `scratch` لتجاوز قيد Windows `Win32Exception (5): Access is denied` في `testhost`) + حاويات Docker Desktop (`29.9.2`) `postgres:17-alpine` مؤقتة:
     - **Batch A (وحدة + عقد + حراس — 16 فئة):** **`115 / 115 PASSED`** (`0 Failed`, `0 Skipped`)
     - **Batch B (تكامل Phase 01 الأساسي — 15 فئة على PG17):** **`64 / 64 PASSED`** (`0 Failed`, `0 Skipped`)
     - **Batch C + انحدار التقييمات (15 فئة على PG17):** **`97 / 97 PASSED`** (`0 Failed`, `0 Skipped`)
     - **Batch D (حزمة انحدار إضافية مستقلة للعمليات المرتبطة: `BackupTests`, `DataResetTests`, `ExportEndpointTests`, `TrashTests` على PG17):** **`24 / 24 PASSED`** (`0 Failed`, `0 Skipped`)
     - **إجمالي اختبارات الخلفية المنفّذة مستقلاً:** **`300 / 300 PASSED` (`0 Failed`, `0 Skipped`)**.
   - التوافق الأمامي والعقد: `@mas/api-client` **`5/5 PASSED`** · `@mas/web` `typecheck` **`0` أخطاء** · `eslint --max-warnings 0` **`0` تحذيرات** · `@mas/web` unit tests **`1050 / 1050 PASSED`**.
   - نظافة الـ Diff (`git diff --check -- src/ tests/`): **`exit 0`**.
3. **حكم الجاهزية للانتقال إلى Phase 02:**
   - **جاهزة للانتقال إلى Phase 02 (مع ملاحظات غير حاجزة):** تم إغلاق جميع العيوب الحرجة والمتوسطة والمنخفضة المستقلة عن قرارات المالك (`14` بندًا `VERIFIED` بالكامل + `P01-BUG-15` بتصنيف `PARTIALLY VERIFIED` لغياب اختبار سباق متوازٍ فقط في البند الفرعي `15ج` بينما التنفيذ والقفل الوظيفي سليم ومُختبَر)، كما أُغلقت فجوة التغطية `P01-GAP-01` (`VERIFIED`)، ولا توجد أي انحدارات أو مخالفات لقواعد العمل.
   - **ما بقي مفتوحًا قبل الإغلاق النهائي المطلق أو قرار المالك:**
     - `P01-BUG-03` (`NEEDS DECISION` — ينتظر حسم `DEC-09`).
     - القرارات `DEC-01` إلى `DEC-10` (خصوصًا `DEC-05` لاستراتيجية Commit/الفرع، و`DEC-01` قبل تعديل أي كود مرتبط بالمخازن في Phase 02).
     - ثلاث ملاحظات هندسية غير حاجزة (`P01-QA-OBS-01`..`03`) يمكن تضمينها في جولة تحسين لاحقة إن رغب المالك.

---

## 2. جدول التحقق المستقل حسب المعايير التسعة (9 QA Criteria)

| # | المعيار | التقييم المستقل | الدليل الفعلي المرصود |
|---|---|---|---|
| **1** | مطابقة الإصلاحات لقواعد العمل المعتمدة (`01-business.md`, `03-security.md`, `AGENTS.md`) | **`VERIFIED`** | فحص مباشر لكل `git diff` في الـ 24 ملفًا: لا كلمات مرور ولا SMS، تعريب فصيح في `ApiErrorMessages.cs` (`ApiErrorCatalogTests 6/6`), منع تسريب الإيميل في `GetAuthorsAsync` (`03-security.md`), استخدام `TimeProvider` و`AppException` (`AuditException 400`), `no-store` على النقاط الحساسة، التزام كامل بـ `AGENTS.md`. |
| **2** | معالجة السبب الجذري للمشكلة | **`VERIFIED`** *(باستثناء ملاحظة تزامن ثانوية غير حاجزة `P01-QA-OBS-01`)* | كل عيب عُولج في مصدره الحقيقي (تطبيع `NormalizeIdentifier`، منع `IsEmailVerified` في `Provisioner`، توحيد فحص `IsActive`/`IsEmailVerified`/`MergedIntoAccountId`/التقييدات في `IdentityAdministrationSupport`، قفل صف `FOR UPDATE` في `DbContextAuditRestoreTarget`، حل تعارض `SensitiveExactKeys` في `SecurityAuditQueryService`). |
| **3** | عدم تغيير سلوك تجاري غير مطلوب | **`VERIFIED`** | لم تتغير أي قاعدة تجارية؛ بقيت `P01-BUG-03` (`AssignRolesAsync`/`PersonClassificationPolicy`) و`DEC-01`–`DEC-10` و`apps/web/` و`Builder*` و`Migrations` دون أي تعديل. |
| **4** | استمرار توافق العقود بين الموديولات | **`VERIFIED`** | `ApiContractTests` `4/4 PASSED`، `git diff -- packages/api-client/openapi.v1.json` = `0` أسطر، `@mas/api-client` `5/5 PASSED`، `SecurityAuditWriter` أبقى `TimeProvider? = null` اختياريًا، `IAuditRestoreTarget.RestoreAsync` نُفّذ على التنفيذ الوحيد `DbContextAuditRestoreTarget`. |
| **5** | صحة الاختبارات المضافة (`12` ملفًا) | **`VERIFIED`** | فحص سطر-بسطر لـ 4 ملفات جديدة + 8 ملفات موسّعة (+22 `[Fact]`/`[Theory]`): تحققات قوية ضد PostgreSQL 17 وخط HTTP الحقيقي (CSRF + Cookie + Step-Up + `Task.WhenAll` + `TimeProvider`) بدل mocks اصطناعية. |
| **6** | عدم حذف أو إضعاف الاختبارات السابقة | **`VERIFIED`** | فحص `git diff -- tests/` كاملًا (`736` سطرًا): **`0` اختبارات محذوفة و`0` تحققات مُضعَفة**. تم تشديد `StaffProfileTests:150`، وترقية `SecurityAuditQueryTests` من `ArgumentException` إلى `AuditException(400)`، وتصحيح مساعدات الجلسة (`CreateSessionAsync`/`AddSessionAsync`) لقراءة `AuthorizationVersion`/`RbacRevision` الفعليين بدل قيم صلبة `0`/`1`. |
| **7** | عدم حدوث Regression في العمليات المرتبطة | **`VERIFIED`** | تشغيل مستقل ناجح لـ `300/300` اختبار خلفي (يشمل `CustomerAdminTests 14/14`, `RetailAuthorizationMatrixTests 8/8`, `ReviewsAndOffersPostgreSqlTests 2/2`, `BackupTests 9/9`, `DataResetTests 5/5`, `ExportEndpointTests 4/4`, `TrashTests 6/6`, `SecurityHardening* 20/20`) + `1050/1050` وحدة أمامية + `typecheck` + `lint`. |
| **8** | تطابق التوثيق مع التغييرات النهائية | **`PARTIALLY VERIFIED` → أُصلح التوثيق الآن** | مطابقة `implementation-log.md` و`verification-results.md` و`04-independent-review-and-fix-plan.md` سليمة 100% لقائمة الـ 36 ملفًا. رُصد تأخر تحديث جدولَي الملخص في `05-review-progress.md` (بقاء `Host` و`API Client` بحالة `NOT STARTED`) و`07-test-coverage.md` (الأعداد الساكنة القديمة `125`/`967` بدل `128 .cs`/`989` و`1,410` حالة مكتشفة) — وتم تصحيحها في هذه الجولة. |
| **9** | وجود دليل فعلي لكل نتيجة مسجلة `VERIFIED` | **`VERIFIED`** | كل بند مُصنَّف `VERIFIED` أدناه مربوط بملف وسطر الـ diff وبنتيجة اختبار مستقلة فعلية من هذه الجلسة (ولا يوجد أي اعتماد أعمى على تقرير الموديل السابق). |

---

## 3. تصنيف كل نتيجة وبند في Phase 01 (Finding-by-Finding Verdict)

| المعرّف | الوصف المختصر | التصنيف المستقل | الدليل الفعلي (Code Diff + Independent Test Evidence) |
|---|---|---|---|
| **`P01-BUG-01`** | تعطّل فحص `IsActive`/التقييدات في `GoogleSignInService` بسبب `.ToLowerInvariant()` | **`VERIFIED`** | `GoogleSignInService.cs:51` يستخدم `IdentityLoginService.NormalizeIdentifier(google.Email)`؛ `IdentityAccountProvisioner.cs:33-44` يمنع `IsEmailVerified = true` لغير النشط/المدموج/المقيّد. إثبات مستقل: `GoogleSignInTests` (`13/13 PASSED` شاملة `Deactivated_or_restricted_account_cannot_link_or_verify_via_first_google_sign_in`). |
| **`P01-BUG-02`** | حجب ميتاداتا سجل الأمان الآمنة وتعارض `"email"`/`"ip"` و`ArgumentException` | **`VERIFIED`** | جرد مستقل لكل استدعاءات `SafeMetadata` في `src/` أكد تغطية كامل المفاتيح الآمنة في `SecurityAuditQueryService.cs:38-58` ونقل مفاتيح البريد والـ IP الدقيقة إلى `SensitiveExactKeys:60-64` مع بقاء حجب الأسرار (`token/secret/password/hash/url/cookie/ticket/sessionkey`)، واستبدال `ArgumentException` بـ `AuditException(400)` وإزالة `try/catch` من `AuditEndpoints.cs`. إثبات مستقل: `SecurityAuditQueryPostgreSqlTests` (`2/2 PASSED`). |
| **`P01-BUG-03`** | استدعاء `PersonClassificationPolicy.ApplyForRoles` في `AssignRolesAsync` | **`NEEDS DECISION`** | تم التحقق من `IdentityUserAdministrationService.cs:269-363`: لم يُمس الكود وبقي البند معلقًا بانتظار قرار المالك في `DEC-09`. |
| **`P01-BUG-04`** | السماح بتعديل/تفعيل/تغيير أدوار/تقييد حساب مدموج (`MergedIntoAccountId`) | **`VERIFIED`** | فرض `409` (`"A merged account cannot be modified."`) في `IdentityUserAdministrationService.UpdateUserAsync:220` و`AssignRolesAsync:293` و`AccountRestrictionService.ApplyAsync:77` + استبعاد المدموج في `IdentityAdministrationSupport` و`IdentityEmailChangeService` و`IdentityAccountProvisioner`. إثبات مستقل: `IdentityAdministrationPostgreSqlTests` (`12/12 PASSED`) + `AccountRestrictionTests` (`2/2 PASSED`). |
| **`P01-BUG-05`** | تمرير `%`/`_` خام في بحث المستخدمين (`BuildUserQuery`) | **`VERIFIED`** | `IdentityUserAdministrationService.cs:377-385` يستخدم `LikePattern.Contains` و`LikePattern.Escape` في كافة `EF.Functions.ILike`. إثبات مستقل: `IdentityAdministrationPostgreSqlTests.User_search_escapes_sql_like_wildcards_literally` (`PASSED`). |
| **`P01-BUG-06`** | `DateTimeOffset.UtcNow` و`Retry-After: 3600` لـ `CustomerRequest` في `IdentityRateLimiting` | **`VERIFIED`** | `IdentityRateLimiting.cs:34-37,79,131` يقرأ `TimeProvider` من `RequestServices` مع قاموس معزول لكل تسجيل `AddIdentityRateLimiting` ويدرج `CustomerRequest` تحت `"600"`. إثبات مستقل: `IdentityRateLimitingTests` (`1/1 PASSED` — أثبت `429`, `Retry-After: 600`, وتقدم الساعة عبر `MutableTimeProvider`). |
| **`P01-BUG-07`** | ضعف تحقق البريد في `IdentityEmailChangeService` وعدم إلغاء `EmailCode` القديم | **`VERIFIED`** | `IdentityEmailChangeService.cs:229-237` يطابق `FormC` + `EmailAddressAttribute` + `NormalizeIdentifier`؛ والسطور `173-178` تلغي كل `EmailCodes` غير المستخدمة للبريد القديم (`EmailCode` مستثنى من أوديت `AUD-026`). إثبات مستقل: `IdentityEmailChangeTests` (`2/2 PASSED`). |
| **`P01-BUG-08`** | قبول `Ban + ExpiresAtUtc`، غياب حد `1000` في `Reinstate`، وغياب أوديت الرفض في `AccountRestrictionService` | **`VERIFIED`** | `AccountRestrictionService.cs:57-58` (`400` لـ `Ban` مع انتهاء)، `124-125` (`400` لـ `Reason > 1000`)، نقل فحص تقييد الذات داخل `try` (`67-68`) وإضافة `TryWriteRejectionAuditAsync` (`111, 157`). إثبات مستقل: `AccountRestrictionTests` (`2/2 PASSED`). |
| **`P01-BUG-09`** | تسريب البريد الإلكتروني للعميل في `GetAuthorsAsync` ونقاط التقييمات العامة | **`VERIFIED`** | `IdentityProfileService.cs:31-47` يعيد الاسم الأول من `Person.FullName` عبر `FormatPublicAuthorName` ويستبدل أي قيمة فارغة أو تحتوي `@` بـ `"Mohamed Ali customer"` (مطابق للافتراضي القائم في `ReviewEndpoints.cs:44,60`). إثبات مستقل: `StaffProfileTests` (`8/8 PASSED`) + `ReviewsAndOffersPostgreSqlTests` (`2/2 PASSED`). |
| **`P01-BUG-10`** | ثغرة حماية آخر مالك نشط ضد المقيّد/غير الموثّق وترقية المقيّد إلى `Owner`/`ManageUsers` | **`VERIFIED`** | `IdentityAdministrationSupport.cs:26-36,89-169` و`IdentityUserAdministrationService.cs:316-321` تشترط `IsActive && IsEmailVerified && MergedIntoAccountId == null && !ActiveRestriction` وتمنع ترقية مقيّد إلى `Owner` أو `System.ManageUsers` (`409`). إثبات مستقل: `IdentityAdministrationPostgreSqlTests` (`12/12 PASSED`). |
| **`P01-BUG-11`** | إظهار وعدّ الجلسات الميتة بعد رفع `RbacRevision` أو `AuthorizationVersion` | **`VERIFIED`** | فحص جميع استخدامات `AuthSessions` في `src/` أكد توحيد شرط الجلسة النشطة في `IdentitySessionService` (`ListAsync`, `RevokeOtherSessionsAsync`), `IdentityStaffAccountService.GetAsync`, و`CustomerAdminService.GetAsync` مطابقًا لـ `DatabaseTicketStore.RetrieveAsync`. إثبات مستقل: `PostgreSqlIdentitySessionManagementTests` (`3/3`) + `StaffProfileTests` (`8/8`) + `CustomerAdminTests` (`14/14`). |
| **`P01-BUG-12`** | تأكيد تغيير الإيميل لحساب مقيّد، سباق `23505`، وغياب قفل `RequestAsync` | **`VERIFIED`** *(مع ملاحظة تزامن غير حاجزة `P01-QA-OBS-01`)* | `IdentityEmailChangeService.cs:45-50,135-145,186-191` تضيف `FOR UPDATE` على `user_accounts`، و`pg_advisory_xact_lock` على `NormalizedNewEmail`، وفحص التقييدات والدمج (`401`)، وتحويل `23505` إلى `409` مع حارس `committed`. إثبات مستقل: `AccountRestrictionTests` (`2/2`) + `IdentityEmailChangeTests` (`2/2` بما فيها `Task.WhenAll` → واحد `200` وواحد `409`). |
| **`P01-BUG-13`** | ذرية أوديت `Google` وتزامن `IdentityAccountProvisioner` وحجب OTP للمقيّد | **`VERIFIED`** *(مع ملاحظة مسبقة غير حاجزة `P01-QA-OBS-03`)* | `GoogleSignInService.cs` حُوّل إلى `ISecurityAuditTransactionWriter` داخل نفس المعاملة مع معالجة `23505`؛ `IdentityAccountProvisioner.cs:25-27` يفرض `pg_advisory_xact_lock`؛ `EmailCodeSignInService.cs:48-58` يحجب OTP للمقيّد برد عام. إثبات مستقل: `GoogleSignInTests` (`13/13`), `EmailCodeSignInTests` (`7/7`), `AccountRestrictionTests` (`2/2`). |
| **`P01-BUG-14`** | قبول أدوار محجوزة أو مكررة بحالة أحرف مختلفة | **`VERIFIED`** | `IdentityRoleAdministrationService.cs:42-47,59-61` يرفض `Owner/Customer/Cashier/Tester` بـ `OrdinalIgnoreCase` ويفحص تكرار `role.Code.ToLower() == codeLower` (`409`). إثبات مستقل: `IdentityAdministrationPostgreSqlTests.Reserved_and_existing_role_codes_are_rejected_case_insensitively` (`PASSED`). |
| **`P01-BUG-15`** | حزمة التحسينات الدفاعية والمعيارية (`أ`–`و`) | **`PARTIALLY VERIFIED`** *(5/6 `VERIFIED` بالكامل + `15ج` `PARTIALLY VERIFIED` لاختبار تزامن TOCTOU)* | **(أ)** أوديت `Identity.StepUp.Failed` (`StepUpService.cs:50-62`, `StepUpTests 2/2`): **`VERIFIED`**. **(ب)** `.Trim()` لـ OTP (`EmailCodeSignInService.cs:75`, `EmailCodeSignInTests 7/7`): **`VERIFIED`**. **(ج)** إغلاق TOCTOU في `DbContextAuditRestoreTarget.RestoreAsync` بقفل `FOR UPDATE` ومعاملة واحدة ومشاركة `AuditSaveChangesInterceptor` و`validate` ومعالجة `DbUpdateConcurrencyException`: الكود سليم ومسار الاستعادة مُختبَر عبر `AuditLogTests` (`15/15` على PG17)، لكن لم يُضَف اختبار سباق متوازٍ (`Task.WhenAll`) لفرع التزامن → **`PARTIALLY VERIFIED`**. **(د)** `no-store` على `restrictions` و`link google` (`StaffProfileTests`, `GoogleSignInTests`): **`VERIFIED`**. **(هـ)** `TimeProvider` في `SecurityAuditWriter` (`SecurityAuditQueryPostgreSqlTests`, `IdentityRateLimitingTests`): **`VERIFIED`**. **(و)** إزالة الدالة الميتة `RevokeSessionCreatedByRequestAsync` (`0` مراجع، بناء نظيف): **`VERIFIED`**. |
| **`P01-BUG-16`** | نقص `13` رسالة خطأ عربية مسبقة + `5` رسائل جديدة في `ApiErrorMessages.cs` | **`VERIFIED`** | مراجعة كافة الـ 18 مدخلة عربية فصحى في `ApiErrorMessages.cs` + إثبات مستقل عبر `ApiErrorCatalogTests` (`6/6 PASSED`). |
| **`P01-GAP-01`** | إغلاق فجوات الاختبارات في Phase 01 (`WP-5`: 4 ملفات جديدة + توسيع 8 ملفات) | **`VERIFIED`** | جميع الـ 12 ملف اختبار فُحصت سطر-بسطر وشُغّلت مستقلاً ونجحت بالكامل (`0` فشل، `0` اختبارات محذوفة أو مُضعَفة، بما فيها `TesterRoleTests 1/1` و`TRUNCATE 42501` و`ProcessingTimeout`). |

---

## 4. سجل المراجعة المستقلة لقائمة `Re-review Required` (`36` ملفًا)

### أ. ملفات الإنتاج (`24` ملفًا في `src/`) — جميعها مُراجعة عبر `git diff` الكامل

| # | الملف | العيب/البند | حكم المراجعة المستقلة |
|---|---|---|---|
| 1 | `src/Common/Common.Domain/Audit/AuditRules.cs` | `P01-BUG-15ج` | `VERIFIED` (إضافة نظيفة `RestoreAsync` إلى `IAuditRestoreTarget`) |
| 2 | `src/Common/Common.Infrastructure/Audit/DbContextAuditRestoreTarget.cs` | `P01-BUG-15ج` | `PARTIALLY VERIFIED` (الكود والقفل والمعاملة والتحقق سليم ومختبَر وظيفيًا في `AuditLogTests 15/15`؛ ينقص اختبار سباق متوازٍ فقط) |
| 3 | `src/Host/HardwareStore.Api/AccountGovernanceEndpoints.cs` | `P01-BUG-15د` | `VERIFIED` (`IdentityHttp.NoStore(context)` على `ListRestrictionsAsync`) |
| 4 | `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs` | `P01-BUG-16`, `04`, `08`, `10`, `14` | `VERIFIED` (18 ترجمة عربية فصحى دقيقة + `ApiErrorCatalogTests 6/6`) |
| 5 | `src/Host/HardwareStore.Api/Audit/AuditLogService.cs` | `P01-BUG-15ج` | `VERIFIED` (استبدال `ReadCurrentAsync` + `ApplyAsync` بـ `RestoreAsync` داخل `AuditRestoreScope`) |
| 6 | `src/Host/HardwareStore.Api/AuditEndpoints.cs` | `P01-BUG-02` | `VERIFIED` (إزالة `try/catch (ArgumentException)` اليدوي؛ الخطأ يمر عبر `AuditException -> ProblemDetails`) |
| 7 | `src/Host/HardwareStore.Api/GoogleSignInEndpoints.cs` | `P01-BUG-15د` | `VERIFIED` (`IdentityHttp.NoStore(context)` على `LinkAsync`) |
| 8 | `src/Host/HardwareStore.Api/IdentityRateLimiting.cs` | `P01-BUG-06` | `VERIFIED` (`TimeProvider` + قاموس معزول + `Retry-After: 600` لـ `CustomerRequest`) |
| 9 | `src/Modules/Auditing/SecurityAuditPersistence.cs` | `P01-BUG-15هـ` | `VERIFIED` (`TimeProvider? = null` متوافق للخلف وتُحقن تلقائيًا عبر DI) |
| 10 | `src/Modules/Auditing/SecurityAuditQueryService.cs` | `P01-BUG-02` | `VERIFIED` (قائمة بيضاء مطابقة لكامل النظام + `SensitiveExactKeys` + `AuditException(400)`) |
| 11 | `src/Modules/Identity/AccountRestrictionService.cs` | `P01-BUG-04`, `08` | `VERIFIED` (`Ban+Expiry`, `Reason>1000`, حارس المدموج، أوديت الرفض) |
| 12 | `src/Modules/Identity/Authentication/DatabaseTicketStore.cs` | `P01-BUG-15و` | `VERIFIED` (إزالة دالة ميتة `0` مستدعين) |
| 13 | `src/Modules/Identity/Authentication/EmailCodeSignInService.cs` | `P01-BUG-13`, `15ب` | `VERIFIED` (حجب OTP للمقيّد + `code?.Trim()`) |
| 14 | `src/Modules/Identity/Authentication/GoogleSignInService.cs` | `P01-BUG-01`, `13` | `VERIFIED` (`NormalizeIdentifier` + أوديت ذري + `23505`؛ ملاحظة مسبقة `P01-QA-OBS-03`) |
| 15 | `src/Modules/Identity/Authentication/IdentityAccountProvisioner.cs` | `P01-BUG-01`, `13` | `VERIFIED` (`pg_advisory_xact_lock` + منع توثيق غير النشط/المدموج/المقيّد) |
| 16 | `src/Modules/Identity/Authentication/IdentitySessionService.cs` | `P01-BUG-11` | `VERIFIED` (مطابقة `IsActive`/`AuthorizationVersion`/`RbacRevision` في `ListAsync` و`RevokeOtherSessionsAsync`) |
| 17 | `src/Modules/Identity/Authentication/StepUpService.cs` | `P01-BUG-15أ` | `VERIFIED` (أوديت `Identity.StepUp.Failed` عند فشل التحقق) |
| 18 | `src/Modules/Identity/Customers/CustomerAdminService.cs` | `P01-BUG-11` | `VERIFIED` (عدّ الجلسات النشطة الحقيقية فقط) |
| 19 | `src/Modules/Identity/IdentityAdministrationSupport.cs` | `P01-BUG-10` | `VERIFIED` (حماية آخر مالك/مدير نشط موثّق غير مدموج وغير مقيّد + `RequireActorAsync`) |
| 20 | `src/Modules/Identity/IdentityEmailChangeService.cs` | `P01-BUG-07`, `12` | `VERIFIED` (تحقق البريد، إلغاء `EmailCode` القديم، منع المقيّد/المدموج، `23505 -> 409`؛ ملاحظة `P01-QA-OBS-01`) |
| 21 | `src/Modules/Identity/IdentityProfileService.cs` | `P01-BUG-09` | `VERIFIED` (`FormatPublicAuthorName` يمنع تسريب البريد نهائيًا) |
| 22 | `src/Modules/Identity/IdentityRoleAdministrationService.cs` | `P01-BUG-10`, `14` | `VERIFIED` (الأدوار المحجوزة والمكررة بلا حساسية لحالة الأحرف + `support.EnsureAdministrativeAccessAsync`) |
| 23 | `src/Modules/Identity/IdentityUserAdministrationService.cs` | `P01-BUG-04`, `05`, `10` | `VERIFIED` (حارس المدموج، `LikePattern`، منع ترقية مقيّد، وبقاء `P01-BUG-03` دون تعديل) |
| 24 | `src/Modules/Identity/Staff/IdentityStaffAccountService.cs` | `P01-BUG-11` | `VERIFIED` (عدّ الجلسات النشطة الحقيقية فقط) |

### ب. ملفات الاختبارات (`12` ملفًا في `tests/HardwareStore.Api.Tests/`) — جميعها مُراجعة ومُنفَّذة مستقلاً

- **ملفات جديدة (`4`):** `AccountRestrictionTests.cs` (`2/2`), `IdentityEmailChangeTests.cs` (`2/2`), `IdentityRateLimitingTests.cs` (`1/1`), `TesterRoleTests.cs` (`1/1`) → جميعها **`VERIFIED`**.
- **ملفات موسّعة (`8`):** `AuthenticationSessionTests.cs` (`9/9` عبر 3 فئات PG17 + `1/1` Model), `EmailCodeSignInTests.cs` (`7/7`), `GoogleSignInTests.cs` (`13/13` + `GoogleIdTokenValidatorTests 1/1`), `IdentityAdministrationTests.cs` (`12/12`), `IdentityEmailOutboxTests.cs` (`5/5`), `SecurityAuditQueryTests.cs` (`2/2`), `StaffProfileTests.cs` (`8/8`), `StepUpTests.cs` (`2/2`) → جميعها **`VERIFIED`** (`0` اختبارات محذوفة أو مُضعَفة).

---

## 5. أدلة التشغيل المستقلة المعزولة (2026-12-18)

| الفحص / الحزمة | الأمر / النطاق | النتيجة المرصودة فعليًا |
|---|---|---|
| **Clean Build** | `dotnet build HARDWARE_STORE.slnx --no-incremental` | **PASS** — `0 Warning(s)`, `0 Error(s)` (`54.55s`) |
| **Diff Hygiene (Phase 01)** | `git diff --check -- src/ tests/` + `git diff -- packages/api-client/openapi.v1.json` | **PASS** — `exit 0` و`0` أسطر تغيير في `openapi.v1.json` |
| **Default `dotnet test` Probe** | `dotnet test ... --filter BusinessDayTests` | **قيد بيئة Windows المؤكد** — `Win32Exception (5): Access is denied` داخل `testhost` `OpenProcess` (نفس القيد الموثق مسبقًا) |
| **Batch A (Unit + Guards + Contract)** | 16 فئة عبر `QaXunitRunner` المستقل في `scratch` | **PASS — `115 / 115`** (`ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`, `PermissionAuthorizationTests 12/12`, `AuditChangeSetTests 13/13`, `AuditDaysTests 12/12`, `AuditRulesTests 19/19`, `EmailLayoutTests 18/18`, `StaffCustomerLinkRulesTests 11/11`, `LikePatternTests 7/7`, `BusinessDayTests 4/4`, `IdentityEmailProviderTests 3/3`, `CsrfProtectionTests 2/2`, `GoogleIdTokenValidatorTests 1/1`, `HealthEndpointTests 1/1`, `AuthenticationSessionModelTests 1/1`) |
| **Batch B (Core PG17 Integration)** | 15 فئة على Docker Engine `29.9.2` (`postgres:17-alpine`) | **PASS — `64 / 64`** (`AccountRestrictionTests 2/2`, `CashierRoleTests 2/2`, `EmailCodeSignInTests 7/7`, `GoogleSignInTests 13/13`, `IdentityAdministrationPostgreSqlTests 12/12`, `IdentityEmailChangeTests 2/2`, `IdentityRateLimitingTests 1/1`, `IdentitySessionEndpointTests 3/3`, `PostgreSqlAuthenticationSessionTests 5/5`, `PostgreSqlIdentitySessionManagementTests 3/3`, `PostgreSqlSecurityAuditTests 1/1`, `SecurityAuditQueryPostgreSqlTests 2/2`, `StaffProfileTests 8/8`, `StepUpTests 2/2`, `TesterRoleTests 1/1`) |
| **Batch C + Reviews Regression (PG17)** | 15 فئة على Docker PG17 | **PASS — `97 / 97`** (`AuditInterceptorTests 4/4`, `AuditLogTests 15/15`, `CustomerAddressPostgreSqlTests 3/3`, `CustomerAdminTests 14/14`, `IdentityEmailOutboxPostgreSqlTests 5/5`, `IdentityPersistenceTests 6/6`, `NewDeviceSignInAlertTests 5/5`, `OwnerBootstrapPostgreSqlTests 3/3`, `Phase8SecurityOperationsTests 2/2`, `PostgreSqlIdentityMigrationPreflightTests 3/3`, `PostgreSqlIdentityPersistenceTests 7/7`, `RetailAuthorizationMatrixTests 8/8`, `ReviewsAndOffersPostgreSqlTests 2/2`, `SecurityHardeningPostgreSqlTests 7/7`, `SecurityHardeningUnitTests 13/13`) |
| **Batch D (Extra Cross-Module Regression — PG17)** | 4 فئات إضافية على Docker PG17 | **PASS — `24 / 24`** (`BackupTests 9/9`, `DataResetTests 5/5`, `ExportEndpointTests 4/4`, `TrashTests 6/6`) |
| **API Client** | `npm test -w @mas/api-client` | **PASS — `5 / 5`** |
| **Frontend Regression Guard** | `typecheck` + `eslint --max-warnings 0` + `npm test -w @mas/web` | **PASS** — `0` أخطاء، `0` تحذيرات، **`1050 / 1050`** اختبار وحدة |

---

## 6. الملاحظات غير الحاجزة والمفتوحات المتبقية

### أ. ملاحظات هندسية غير حاجزة رُصدت أثناء التحقق المستقل (لم يُعدَّل لها كود الآن)
1. **`P01-QA-OBS-01` (ترتيب الأقفال في `IdentityEmailChangeService`):** `RequestAsync` يقفل `user_accounts FOR UPDATE` أولًا ثم يحدّث `identity_email_change_requests`، بينما `ConfirmAsync` يقفل `identity_email_change_requests FOR UPDATE` أولًا ثم `user_accounts FOR UPDATE`. في حالة نادرة جدًا لتزامن `RequestAsync` و`ConfirmAsync` على نفس الحساب في الملي-ثانية نفسها قد يقع deadlock (`40P01`). *(تحسين اختياري لاحق).*
2. **`P01-QA-OBS-02` (تغطية اختبار تزامن TOCTOU لـ `P01-BUG-15ج`):** منطق `DbContextAuditRestoreTarget.RestoreAsync` سليم ومُختبَر وظيفيًا على PG17 (`AuditLogTests 15/15`), ويُنصح لاحقًا بإضافة اختبار تزامن متوازٍ (`Task.WhenAll`) يضغط على فرع `FOR UPDATE`/`DbUpdateConcurrencyException`.
3. **`P01-QA-OBS-03` (سباق مسبق غير حرج في `GoogleSignInService.SignInAsync:69-71`):** فحص `ExternalLogins.AnyAsync(link => link.UserAccountId == account.AccountId && link.Provider == Provider)` لا يستثني `link.Subject == google.Subject` عند تزامن أول دخول بنفس حساب Google تمامًا؛ كان موجودًا قبل Phase 01 ولا يُشكّل انحدارًا (بل حسّن التعديل مسار `23505`).

### ب. المفتوح بانتظار قرار المالك (`NEEDS DECISION` — دون أي افتراض)
- **`P01-BUG-03` (`DEC-09`):** استدعاء `PersonClassificationPolicy.ApplyForRoles` في `IdentityUserAdministrationService.AssignRolesAsync`.
- **القرارات المعلقة بالكامل (`docs/backend-review/06-decisions-required.md`):** `DEC-01` إلى `DEC-10` — لم يُمس أي منها.
- **ملاحظة Commit/الفرع (`DEC-05`):** جميع التعديلات لا تزال محلية على `codex/fix-store-delivery` بلا `commit` أو `push` أو `deploy`.
