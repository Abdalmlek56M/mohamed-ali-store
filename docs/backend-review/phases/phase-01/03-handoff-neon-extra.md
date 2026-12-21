# ملخص التسليم المركّز إلى Neon Extra — Phase 01

- **التاريخ:** 2026-12-18
- **الحالة:** Phase 01 موثَّقة ومراجعة ساكنًا بالكامل (`REVIEWED` — لم يُعدَّل أي كود، لم يُنفَّذ أي Commit/Push/Deploy، لم تُشغَّل اختبارات، وكامل تعديلات Codex/Neon على `codex/fix-store-delivery` محفوظة بلا مساس).
- **ملفات Phase 01 المرجعية:**
  1. `docs/backend-review/phases/phase-01/01-functional-map.md` — الخريطة الوظيفية التفصيلية لـ `13` عملية تجارية (`P01-01` إلى `P01-13`) بجميع المحاور الـ `14` المطلوبة.
  2. `docs/backend-review/phases/phase-01/02-rules-and-traceability.md` — جدول الربط (28 قاعدة ← التنفيذ ← الاختبارات)، وجرد الضوابط الدفاعية (49 صلاحية / 5 `OwnerOnly` / 34 مسار `Step-Up` / 10 كيانات استرجاع / 18 سياسة Rate Limit)، وسجل العيوب والفجوات.

---

## 1. الخلاصة الهندسية السريعة (ما يعمل بثبات في Phase 01)
- **المصادقة بلا كلمات مرور:** 6-digit Email OTP (`EmailCodeService`: 5 دقائق، 5 محاولات، استخدام واحد، مشفر بـ DataProtection، مقفل بـ `pg_advisory_xact_lock` و`FOR UPDATE` و`FixedTimeEquals`) + Google ID Token (`GoogleIdTokenValidator`: تحقق توقيع/مصدر/جمهور/عمر دون `ClientSecret`).
- **الجلسات والأمن:** كوكي `__Host-` / `HttpOnly` / `Secure` / `SameSite=Lax` + `DatabaseTicketStore` (بصمة `SHA-256` + تذكرة مشفرة + إبطال فوري بـ `AuthorizationVersion` و`RbacRevision`) + `CsrfProtectionMiddleware` (`X-CSRF-TOKEN`) + ترويسات الأمان + `FallbackPolicy` (`Fail-Closed`).
- **RBAC والتفويض:** 49 صلاحية ثابتة في `PermissionCatalog.All` (مفحوصة ضد كل نصوص الكود بـ `PermissionLiteralsTests`)، 5 صلاحيات حصرية للمالك (`OwnerOnly`)، 4 أدوار مدمجة (`Owner`, `Customer`, `Cashier`, `Tester`)، سياسة تفويض نقية (`IdentityDelegationPolicy`) تحت قفل `authorization_state FOR UPDATE` مع حماية آخر مالك نشط وآخر حامل لـ `System.ManageUsers`.
- **سجل النشاط (`audit_entries`):** التقاط تلقائي ذري عبر `AuditSaveChangesInterceptor`، إخفاء الأسرار و`byte[]` بـ `"***"`، تريجر PostgreSQL + `REVOKE` ضد `UPDATE`/`DELETE`/`TRUNCATE`، واسترجاع محصور للمالك + `Step-Up` على 10 كيانات وصفية فقط مع رفض `409` عند تغير أي حقل لاحقًا.
- **الأخطاء والتوقيت والعقد:** `AppException → ProblemDetails` RFC 9457 مع ترجمة عربية فصحى كاملة (`ApiErrorCatalog`)، تصفية `AppException` عن Sentry، `BusinessDay` بتوقيت القاهرة، وعقد `OpenAPI` موثق بـ `ApiContractTests`.

---

## 2. قائمة الإجراءات الفنية المطلوبة عند بدء التنفيذ (حسب الأولوية — دون كسر قرارات المالك)

### أ. عيوب كود جاهزة للإصلاح (لا تحتاج قرارًا تجاريًا من المالك)
1. **`P01-BUG-01` [عالية — أمن/منطق]:** في `src/Modules/Identity/Authentication/GoogleSignInService.cs:49` استبدال `.ToLowerInvariant()` بـ `IdentityLoginService.NormalizeIdentifier(google.Email)` حتى يعمل فحص `existingAccount` (`IsActive` + `AccountRestrictions`) قبل الربط فعليًا، وإضافة اختبار تكامل يثبت عدم إنشاء `ExternalLogin` وعدم تفعيل `IsEmailVerified` لحساب معطّل أو مقيّد.
2. **`P01-BUG-02` [متوسطة — حوكمة]:** في `src/Modules/Auditing/SecurityAuditQueryService.cs:38-45` مطابقة `AllowedMetadataKeys` مع المفاتيح غير الحساسة التي تكتبها خدمات `Identity` فعليًا (`role`, `permissions`, `profileChanged`, `active`, `restrictionId`, `type`, `requestId`, `scope`, `revokedCount`, `method`, `rememberDevice`, `sessionScope`, `operation`, `failure`) — أو توحيد أسماء المفاتيح في الجهتين — مع اختبار تكامل.
3. **`P01-BUG-04` [متوسطة — سلامة بيانات]:** في `src/Modules/Identity/IdentityUserAdministrationService.cs` منع إعادة تفعيل حساب عميل مدموج (`account.MergedIntoAccountId is not null && request.IsActive` → `409`).
4. **`P01-BUG-05` [منخفضة–متوسطة]:** في `IdentityUserAdministrationService.cs:369-375` استخدام `LikePattern.Contains` مع `LikePattern.Escape` في `BuildUserQuery`.
5. **`P01-BUG-06` [منخفضة]:** في `src/Host/HardwareStore.Api/IdentityRateLimiting.cs` استخدام `TimeProvider` بدل `DateTimeOffset.UtcNow` (السطر 35) وإضافة `IdentityRateLimitPolicies.CustomerRequest` إلى فرع `"600"` في `RetryAfterSeconds` (السطور 119–128).
6. **`P01-BUG-07` [منخفضة]:** في `src/Modules/Identity/IdentityEmailChangeService.cs` توحيد التطبيع والتحقق مع `EmailCodeSignInService.NormalizeEmail` وإلغاء أي `EmailCode` نشط للبريد القديم عند إتمام تغيير البريد.
7. **`P01-BUG-08` [منخفضة]:** في `src/Modules/Identity/AccountRestrictionService.cs` رفض `ExpiresAtUtc != null` عند نوع `Ban` (`400`)، وفحص طول `ReinstatementRequest.Reason <= 1000` (`400`).

### ب. فجوات الاختبار المطلوب إغلاقها لرفع Phase 01 إلى `VERIFIED`
1. إضافة اختبارات تكامل لـ `AccountRestrictionService` (Apply `Suspension`/`Ban`, `Reinstate`, `RowVersion 409`, `Owner 409`, delegation `403`, منع الدخول بالحساب المقيّد عبر OTP وGoogle).
2. إضافة اختبارات تكامل لـ `IdentityEmailChangeService` (Request + Step-Up, Confirm + `FOR UPDATE`, duplicate email `409`, expired/reused token `400`, session revocation).
3. إضافة اختبار تكامل لـ `PATCH /api/v1/identity/profile` (`IdentityProfileService.UpdateAsync`).
4. إضافة اختبار تكامل لـ `IdentityRateLimiting` (`429` + `Retry-After` + عدم كسر `CustomerRequest`).
5. إضافة اختبار migration مستقل لدور `Tester` أسوةً بـ `CashierRoleTests.cs`، وتوسيع `StepUpTests.cs`.
6. تشغيل جناح اختبارات Phase 01 فعليًا وإرفاق المخرجات المرصودة لنقل Phase 01 من `REVIEWED` إلى `VERIFIED`.

---

## 3. بنود تنتظر قرار المالك فقط (لا تُعدّل قبل البت فيها)
- **من Phase 00 (معلقة):** `DEC-03` (اعتماد مخطط `public` في `docs/02-architecture.md` بعد التأكد من سلامة `AuditUserAccountReference`)، `DEC-05` (حفظ checkpoint لتعديلات Codex/Neon قبل أي تعديل كود)، `DEC-06` البند 1 (`Common.Application` الفارغ).
- **جديدة رُصدت في Phase 01 (مسجّلة في `06-decisions-required.md`):**
  - `DEC-08`: حد تكرار `Step-Up` (حاليًا `5`/ساعة للإيميل + `10`/ساعة مشتركة للـ IP).
  - `DEC-09`: تحديث `Person.IsEmployee` التراكمي عند تغيير الأدوار في `AssignRolesAsync` (`P01-BUG-03`).
  - `DEC-10`: سياسة الاحتفاظ/التنظيف لجداول `auth_sessions`, `email_codes`, `identity_email_outbox`.
- **توثيق فقط (لاحقًا):** تصحيح ذكر جدول `audit_days` غير الموجود فعليًا (`P01-DOC-01`) عند تحديث التوثيق.
