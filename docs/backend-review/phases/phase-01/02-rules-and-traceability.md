# مصفوفة قواعد العمل والتنفيذ والاختبارات والضوابط الدفاعية — Phase 01

- **المرجع:** استكمال مباشر لـ `01-functional-map.md` (Phase 01 فقط — مراجعة ساكنة، دون تعديل كود أو تشغيل اختبارات).
- **مفتاح التصنيف الإلزامي:**
  - `قاعدة موثقة` — منصوص عليها في `AGENTS.md` / `docs/01-business.md` / `docs/02-architecture.md` / `docs/03-security.md` / `docs/04-engineering-standards.md`.
  - `سلوك موجود في التنفيذ` — سلوك فعلي مرصود في الكود ومطابَق بالملف والسطر.
  - `قرار تجاري غير محدد` — يحتاج قرارًا من صاحب المشروع دون اختراع أو افتراض.
  - `اقتراح تحسين` — توصية فنية/تشغيلية تُطرح للمراجعة دون فرضها كقاعدة عمل.

---

## 1. جدول الربط الشامل: القاعدة التجارية ← التنفيذ المسؤول ← الاختبارات الحالية

| # | القاعدة / السلوك | التصنيف | التنفيذ المسؤول (ملف:سطر) | الاختبارات الحالية | الحالة / الملاحظات |
|---|---|---|---|---|---|
| **R01-01** | تهيئة المالك الأول مرة واحدة محليًا فقط عبر CLI `--bootstrap-owner` و`OwnerBootstrap:Enabled=true` بكامل الـ 49 صلاحية وبلا كلمة مرور | `قاعدة موثقة` | `Host/OwnerBootstrapCommand.cs:14-51`, `Identity/OwnerBootstrap.cs:60-198` | `OwnerBootstrapTests.cs` (3) | مطابق؛ محمي بـ `pg_advisory_xact_lock` وأوديت ذري |
| **R01-02** | الدخول حصريًا بكود 6 أرقام على الإيميل أو Google ID Token (لا كلمات مرور ولا SMS) | `قاعدة موثقة` | `Identity/Authentication/EmailCodeSignInService.cs`, `GoogleSignInService.cs`, `M13_RemovePasswords.cs` | `EmailCodeSignInTests.cs` (6), `GoogleSignInTests.cs` (10) | مطابق بالكامل |
| **R01-03** | كود الإيميل: 6 أرقام، صلاحية 5 دقائق، 5 محاولات، استخدام واحد، مشفّر في القاعدة، إعادة الإرسال تُلغي السابق، ورد عام لا يكشف وجود/تعطيل الحساب | `قاعدة موثقة` | `Identity/Authentication/EmailCodeService.cs:33-148`, `EmailCodeSignInService.cs:40-58` | `EmailCodeSignInTests.cs` (6) | مطابق؛ مقفل بـ `pg_advisory_xact_lock` و`FOR UPDATE` ومقارنة `FixedTimeEquals` |
| **R01-04** | تهدئة إرسال الكود: مرة كل 60 ثانية وحد أقصى 5 أكواد في الساعة لكل بريد ولكل غرض (`SignIn` / `StepUp`) | `سلوك موجود في التنفيذ` | `Identity/Authentication/EmailCodeService.cs:35-37,141-148` | `EmailCodeSignInTests.cs` (resend throttled) | انظر `DEC-08` بخصوص كفاية حد 5/ساعة لغرض `StepUp` للمالك |
| **R01-05** | أول دخول ناجح لبريد جديد ينشئ حساب عميل تلقائيًا (`PER-yyyyMM-NNNNN` + دور `Customer`)؛ وأول دخول لموظف مدعو يوثّق بريده ويبقي أدواره | `قاعدة موثقة` | `Identity/Authentication/IdentityAccountProvisioner.cs:17-87`, `PersonCodeGenerator.cs:26-71` | `EmailCodeSignInTests.cs` (2), `GoogleSignInTests.cs` (2), `IdentityPersistenceTests.cs` (9) | مطابق |
| **R01-06** | Google ID Token: التحقق خادميًا من التوقيع والمصدر والجمهور (`Identity:Google:ClientId`) والصلاحية دون `ClientSecret`؛ وإرجاع `404` عند عدم ضبط `ClientId` | `قاعدة موثقة` | `Identity/Authentication/GoogleIdTokenValidator.cs:32-72` | `GoogleSignInTests.cs` (10) | مطابق |
| **R01-07** | ربط Google واحد فقط لكل حساب ولكل `Google Subject`؛ الربط والفصل الذاتي والإداري يتطلب `Step-Up`؛ والفصل الإداري يخضع لسياسة التفويض تحت قفل `authorization_state` | `قاعدة موثقة` | `Identity/Authentication/GoogleSignInService.cs:81-126`, `Host/GoogleSignInEndpoints.cs:20-28` | `GoogleSignInTests.cs` (3) | مطابق؛ `ux_external_logins_account_provider` + `PK(provider, subject)` |
| **R01-08** | فحص نشاط وتقييد الحساب قبل أول ربط Google تلقائي عند الدخول | `قاعدة موثقة` | `Identity/Authentication/GoogleSignInService.cs:49-64` | **غير مغطى باختبار** | **عيب كود (`P01-BUG-01`)**: يستخدم `.ToLowerInvariant()` بدل `NormalizeIdentifier` (`ToUpperInvariant`)، فالفحص لا يطابق أي صف في DB! |
| **R01-09** | كوكي الجلسة: `HttpOnly`, بادئة `__Host-` و`Secure` خارج التطوير، `SameSite=Lax`، تخزين خادمي لبصمة `SHA-256` وتذكرة مشفّرة (`DatabaseTicketStore`) قابلة للإلغاء الفوري | `قاعدة موثقة` | `Identity/Authentication/IdentityAuthenticationRegistration.cs:60-89`, `DatabaseTicketStore.cs:27-259` | `AuthenticationSessionTests.cs` (9) | مطابق |
| **R01-10** | سياسة عمر الجلسة: العميل (`RememberDevice=true`) خمول 6س / مطلق 60 يومًا؛ الموظف 14 يومًا؛ بدون تذكر الجهاز 12 ساعة كحد أقصى | `قاعدة موثقة` | `Identity/Authentication/DatabaseTicketStore.cs:287-299` | `AuthenticationSessionTests.cs` (2), `EmailCodeSignInTests.cs` (1) | مطابق |
| **R01-11** | عرض الأجهزة النشطة وإلغاء الجلسة الحالية أو جلسة محددة أو باقي الجلسات أو الكل (للنفس أو إداريًا) | `قاعدة موثقة` | `Identity/Authentication/IdentitySessionService.cs:37-200`, `Host/IdentitySessionEndpoints.cs` | `AuthenticationSessionTests.cs` (2), `IdentitySessionEndpointTests.cs` (3) | مطابق؛ يعزل المستخدم بجلساته فقط |
| **R01-12** | تنبيه الدخول من جهاز جديد (افتراضيًا مفعّل؛ لا يُنبه في أول دخول مطلقًا ولا لنفس `UserAgent`) | `قاعدة موثقة` | `Identity/Authentication/NewDeviceSignInAlerts.cs:15-60`, `Host/IdentityCurrentUserEndpoints.cs:15-18` | `NewDeviceSignInAlertTests.cs` (5) | مطابق |
| **R01-13** | التأكيد الإضافي `X-Step-Up-Code` على كافة الإجراءات الحساسة والمدمرة والمالية والتصديرات الحساسة (31 نقطة API) | `قاعدة موثقة` | `Identity/Authentication/StepUpService.cs:20-60`, `Host/StepUpEndpoints.cs:19-38` | `StepUpTests.cs` (1) + اختبارات متفرقة في `Google`/`Audit`/`Backup`/`DataReset`/`Trash`/`Export`/`CustomerAdmin` | مطابق؛ موثق تلقائيًا في `OpenApiSetup.cs:99` |
| **R01-14** | تعديل الملف الشخصي والـ Avatar وتغيير الإيميل (Step-Up للطلب + توكن 32 بايت ببصمة `SHA-256` لمدة 30 دقيقة + `FOR UPDATE` + إسقاط كل الجلسات عند التأكيد) | `قاعدة موثقة` | `Identity/IdentityProfileService.cs`, `Host/ProfileAvatarEndpoints.cs`, `Identity/IdentityEmailChangeService.cs` | `StaffProfileTests.cs` (Avatar), `IdentitySessionEndpointTests.cs` (`/me`) | **فجوة اختبار (`P01-GAP-01`)**: 0 اختبارات backend لـ `IdentityEmailChangeService` و`IdentityProfileService.UpdateAsync` + ملاحظة `P01-BUG-07` |
| **R01-15** | مبدأ أقل صلاحية (Fail-Closed `FallbackPolicy`) + كتالوج ثابت من 49 صلاحية + 5 صلاحيات حصرية للمالك لا تُمنح لأي دور مخصص | `قاعدة موثقة` | `Identity/PermissionCatalog.cs:5-27`, `PermissionAuthorization.cs`, `PermissionAuthorizationExtensions.cs` | `PermissionAuthorizationTests.cs` (12), `PermissionLiteralsTests.cs` (1), `RetailAuthorizationMatrixTests.cs` (8) | مطابق بالكامل |
| **R01-16** | الأدوار المدمجة: `Owner` (49 صلاحية)، `Customer` (0 صلاحيات إدارية)، `Cashier` (6 صلاحيات POS/Pickup/Orders/Contact/View بلا تكلفة)، `Tester` (3 صلاحيات معاينة صيانة وقراءة فقط) | `قاعدة موثقة` | `IdentityDbContext.cs:302`, `OwnerBootstrap.cs:109-123`, `M49_CashierRole.cs`, `M70_TesterRole.cs` | `CashierRoleTests.cs` (2), `OwnerBootstrapTests.cs` (1), `Phase8SecurityOperationsTests.cs` (1) | مطابق؛ يُقترح اختبار migration مستقل لـ `Tester` أسوةً بـ `CashierRoleTests` |
| **R01-17** | سياسة التفويض (`IdentityDelegationPolicy`) وحماية آخر مالك نشط وآخر حامل لـ `System.ManageUsers` تحت قفل `authorization_state FOR UPDATE` | `قاعدة موثقة` | `Identity/IdentityDelegationPolicy.cs`, `IdentityAdministrationSupport.cs:70-118`, `IdentityRoleAdministrationService.cs`, `IdentityUserAdministrationService.cs` | `IdentityAdministrationTests.cs` (8), `StaffProfileTests.cs` (1) | مطابق؛ مع ملاحظتي `P01-BUG-03` (عدم تحديث `IsEmployee` في `AssignRoles`) و`P01-BUG-04` (إمكانية إعادة تفعيل حساب مدموج في `UpdateUser`) |
| **R01-18** | إبطال فوري للجلسات عند تغيير صلاحيات دور (`RbacRevision++`) أو تغيير أدوار/تعطيل/تقييد/تغيير إيميل مستخدم (`AuthorizationVersion++` + `RevokeSessionsAsync`) | `قاعدة موثقة` | `DatabaseTicketStore.cs:132-140`, `IdentityRoleAdministrationService.cs:135`, `IdentityUserAdministrationService.cs:232,326`, `AccountRestrictionService.cs:89` | `AuthenticationSessionTests.cs`, `IdentityAdministrationTests.cs` | مطابق |
| **R01-19** | ملف الموظف 360: إخفاء المبيعات بدون `Sales.ViewOrders || Customers.View` وإخفاء السيريال بدون `Inventory.ViewSerials`، وربط الموظف بحساب العميل عبر الإيميل أو آخر 10 أرقام هاتف | `قاعدة موثقة` | `Host/Staff/StaffProfileComposer.cs`, `Host/IdentityAdministrationEndpoints.cs:76-86`, `Identity/Staff/StaffCustomerLink.cs` | `StaffProfileTests.cs` (5), `StaffCustomerLinkRulesTests.cs` (6) | مطابق |
| **R01-20** | تقييد الحسابات (`Suspension` / `Ban`) ورفع التقييد (`Reinstate`) بـ Step-Up وتفويض و`RowVersion`، مع منع تقييد الذات أو أي `Owner` | `قاعدة موثقة` | `Identity/AccountRestrictionService.cs`, `Host/AccountGovernanceEndpoints.cs:24-33` | **غير مغطى باختبار backend مباشر** | **فجوة اختبار (`P01-GAP-01`)** + ملاحظتان صغيرتان (`Ban` مع `ExpiresAtUtc`، وغياب فحص `MaxLength(1000)` في `Reinstate`) |
| **R01-21** | البريد الصادر الموثوق: تشفير `ProtectedPayload`، سحب بـ `FOR UPDATE SKIP LOCKED`، محو الحمولة فور النجاح، تراجع أسي حتى 5 محاولات ثم `DeadLetter`، وFail-Closed لـ SMTP في الإنتاج | `قاعدة موثقة` | `Identity/IdentityEmailOutbox.cs`, `SmtpEmailProvider.cs`, `IdentityAccountsRegistration.cs:38-53` | `IdentityEmailOutboxTests.cs` (4), `IdentityEmailProviderTests.cs` (3), `EmailLayoutTests.cs` (14) | مطابق |
| **R01-22** | سجل النشاط التجاري (`audit_entries`): التقاط تلقائي داخل نفس المعاملة، إخفاء الأسرار (`***`) و`byte[]`، منع `SaveChanges` المتزامن و`ExecuteUpdate/Delete` على الكيانات المراقبة (`AUD-026`)، ومنع `UPDATE/DELETE/TRUNCATE` بتريجر PostgreSQL وسحب الصلاحيات | `قاعدة موثقة` | `Common.Infrastructure/Audit/*`, `Auditing/AuditEntries.cs`, `M47_AuditEntries.cs` | `AuditChangeSetTests.cs` (13), `AuditRulesTests.cs` (11), `AuditInterceptorTests.cs` (4), `AuditLogTests.cs` (11), `AuditDaysTests.cs` (6) | مطابق تمامًا؛ مع توضيح `P01-DOC-01` (`audit_days` ليست جدول DB) |
| **R01-23** | استرجاع القيم من سجل النشاط: للمالك فقط (`Audit.Restore`) + `Step-Up` + لحدث `Updated` فقط + للكيانات والحقول الوصفية المسموحة فقط (10 كيانات) + رفض `409` عند تغير أي حقل لاحقًا | `قاعدة موثقة` | `Common.Domain/Audit/AuditRules.cs:66-79`, `Common.Infrastructure/Audit/DbContextAuditRestoreTarget.cs`, `Host/Audit/AuditLogService.cs:78-88` | `AuditRulesTests.cs` (3), `AuditLogTests.cs` (3) | مطابق |
| **R01-24** | سجل أحداث الأمان (`security_audit_events`): ملحق فقط بصلاحيات DB (`SELECT, INSERT` لـ `hardware_store_audit_writer`)، عرض للمالك فقط (`System.ViewAuditLogs`) مع تصفية `SafeMetadata` وإزالة الأسرار | `قاعدة موثقة` | `Auditing/SecurityAuditPersistence.cs`, `SecurityAuditQueryService.cs`, `M3_2a_SecurityAuditEvents.cs` | `SecurityAuditQueryTests.cs` (1), `AuthenticationSessionTests.cs` (1) | **عيب كود (`P01-BUG-02`)**: قائمة `AllowedMetadataKeys` تحجب 14 مفتاح metadata تكتبها خدمات `Identity` |
| **R01-25** | خط الأمان في `Host`: CSRF (`X-CSRF-TOKEN`), ترويسات الأمان + API CSP `default-src 'none'`, إخفاء Server Header، حد 15 MB، شهادة DataProtection خارج التطوير، `ForwardedHeaders` محددة، و18 سياسة Rate Limit | `قاعدة موثقة` | `Host/Program.cs:23-225`, `CsrfProtectionMiddleware.cs`, `IdentityAuthenticationRegistration.cs:27-41`, `IdentityRateLimiting.cs` | `CsrfProtectionTests.cs` (2), `SecurityHardeningTests.cs` (1), `ApiContractTests.cs` (1) | **فجوة اختبار**: 0 اختبارات لـ `429`/RateLimiting + عيب `P01-BUG-06` (`DateTimeOffset.UtcNow` و`RetryAfter` لـ `CustomerRequest`) |
| **R01-26** | أخطاء `AppException` → `ProblemDetails` RFC 9457 موحدة + ترجمة عربية فصحى كاملة عند `Accept-Language: ar` + عدم إرسال `AppException` إلى Sentry | `قاعدة موثقة` | `Common.Domain/AppException.cs`, `Host/ProblemDetailsExceptionHandler.cs`, `Host/ApiErrors/ApiErrorCatalog.cs`, `Host/Program.cs:35,49` | `ApiErrorCatalogTests.cs` (6), `ApiContractTests.cs` (4) | مطابق |
| **R01-27** | التوقيت التجاري `Africa/Cairo` عبر `TimeProvider` و`BusinessDay` (ممنوع `DateTime.UtcNow`) | `قاعدة موثقة` | `Common.Domain/BusinessDay.cs`, `IdentityPersistenceRegistration.cs:18-36` | `BusinessDayTests.cs` (4), `IdentityPersistenceTests.cs` (4) | مطابق عدا `IdentityRateLimiting.cs:35` (`DateTimeOffset.UtcNow` — `P01-BUG-06`) |
| **R01-28** | توثيق مخطط DB (`public` مقابل Schema لكل موديول) وخريطة `user_accounts` في `SecurityAuditDbContext` | `قرار تجاري غير محدد` (`DEC-03`) | `Host/DatabaseMigrator.cs`, `Auditing/SecurityAuditPersistence.cs:38-43` | `PostgreSqlReadinessTests.cs` (1) | التحقق الساكن أثبت سلامة `AuditUserAccountReference` (`ExcludeFromMigrations` + `SetNull`)؛ بانتظار اعتماد المالك لتحديث نص `docs/02-architecture.md` |

---

## 2. جرد الضوابط الدفاعية المعتمدة في Phase 01 (مرجع سريع)

### أ. كتالوج الصلاحيات (`49` صلاحية — `PermissionCatalog.cs`)
- **الكتالوج (4):** `Catalog.View`, `Catalog.ManageProducts`, `Catalog.ManageTaxonomy`, `Catalog.ManageMedia`
- **المبيعات (9):** `Sales.ViewOrders`, `Sales.LogCommunication`, `Sales.ApproveOrder`, `Sales.CreatePOS`, `Sales.OverrideMinimumPrice`, `Sales.FulfillStorePickup`, `Sales.ProcessReturn`, `Sales.CompleteOrder`, `Sales.ViewCustomerContact`
- **المخزون (8):** `Inventory.View`, `Inventory.Transfer`, `Inventory.StockCount`, `Inventory.StockAdjust`, `Inventory.ManageSerials`, `Inventory.ManageWarehouses` *(مرتبطة بـ `DEC-01`)*, `Inventory.ViewCosts`, `Inventory.ViewSerials`
- **المشتريات (5):** `Purchasing.View`, `Purchasing.ManageSuppliers`, `Purchasing.CreateOrder`, `Purchasing.ReceiveGoods`, `Purchasing.PostBill`
- **المالية (7):** `Finance.ViewVaults`, `Finance.VerifyPayment`, `Finance.Disburse`, `Finance.ManageExpenses`, `Finance.ViewReports`, `Finance.ManagePartnerAgreements`, `Finance.PostPartnerSettlements`
- **النظام والأمان (11):** `System.ManageUsers`, **`System.ViewAuditLogs`**, `System.ViewErrorLogs`, `System.ExecuteAllowlistedAction`, `System.ManageBackups`, `System.StoreSettings`, `System.Trash`, **`System.Purge`**, **`System.BackupDownload`**, **`System.ResetData`**, **`Audit.Restore`**
- **المتجر والصندوق والعملاء (5):** `Storefront.PreviewMaintenance`, `Requests.View`, `Requests.Manage`, `Customers.View`, `Customers.Manage`
- **الصلاحيات الحصرية للمالك فقط (`OwnerOnly` — 5 صلاحيات):** `System.Purge`, `System.BackupDownload`, `System.ResetData`, `Audit.Restore`, `System.ViewAuditLogs`.

### ب. خريطة كافة مسارات `RequireStepUp` في النظام (`31` مسارًا)
| المجموعة | المسار (Method + Path) | الصلاحية المصاحبة | المصدر |
|---|---|---|---|
| **الهوية الذاتية (3)** | `POST /api/v1/identity/email-change/request` | مصادق فقط | `AccountGovernanceEndpoints.cs:14` |
| | `POST /api/v1/identity/login-methods/google` | مصادق فقط | `GoogleSignInEndpoints.cs:22` |
| | `DELETE /api/v1/identity/login-methods/google` | مصادق فقط | `GoogleSignInEndpoints.cs:23` |
| **إدارة الموظفين والأدوار (8)** | `POST /api/v1/admin/identity/users` | `System.ManageUsers` | `IdentityAdministrationEndpoints.cs:19` |
| | `PATCH /api/v1/admin/identity/users/{id}` | `System.ManageUsers` | `IdentityAdministrationEndpoints.cs:22` |
| | `PUT /api/v1/admin/identity/users/{id}/roles` | `System.ManageUsers` | `IdentityAdministrationEndpoints.cs:31` |
| | `DELETE /api/v1/admin/identity/users/{id}/google` | `System.ManageUsers` | `GoogleSignInEndpoints.cs:27` |
| | `POST /api/v1/admin/identity/roles` | `System.ManageUsers` | `IdentityAdministrationEndpoints.cs:38` |
| | `PUT /api/v1/admin/identity/roles/{id}/permissions` | `System.ManageUsers` | `IdentityAdministrationEndpoints.cs:41` |
| | `POST /api/v1/admin/identity/users/{id}/restrictions` | `System.ManageUsers` | `AccountGovernanceEndpoints.cs:29` |
| | `POST /api/v1/admin/identity/restrictions/{id}/reinstate` | `System.ManageUsers` | `AccountGovernanceEndpoints.cs:32` |
| **العملاء (2)** | `POST /api/v1/admin/customers/{id}/google/unlink` | `Customers.Manage` | `CustomerEndpoints.cs:25` |
| | `POST /api/v1/admin/customers/{id}/merge` | `Customers.Manage` | `CustomerEndpoints.cs:27` |
| **النظام والأوديت والنسخ والسلة (5)** | `POST /api/v1/admin/audit/entries/{id}/restore` | `Audit.Restore` (`OwnerOnly`) | `AuditEndpoints.cs:23` |
| | `GET /api/v1/admin/system/backups/{id}/download` | `System.BackupDownload` (`OwnerOnly`) | `BackupEndpoints.cs:21` |
| | `DELETE /api/v1/admin/system/backups/{id}` | `System.BackupDownload` (`OwnerOnly`) | `BackupEndpoints.cs:23` |
| | `POST /api/v1/admin/system/reset` | `System.ResetData` (`OwnerOnly`) | `DataResetEndpoints.cs:12` |
| | `DELETE /api/v1/admin/system/trash/{kind}/{id}` | `System.Purge` (`OwnerOnly`) | `TrashEndpoints.cs:16` |
| **الإعدادات الحساسة (4)** | `PUT /api/v1/admin/settings/{payment,store-control,sales}` | `System.StoreSettings` | `StorefrontEndpoints.cs:29,31,37` |
| | `PUT /api/v1/admin/settings/backup` | `System.ManageBackups` | `StorefrontEndpoints.cs:39` |
| **التصدير الحساس (4)** | `GET /api/v1/admin/export/orders` | `Sales.ViewOrders` | `ExportEndpoints.cs:25` + `ExportDatasets.cs` |
| | `GET /api/v1/admin/export/returns` | `Sales.ViewOrders` | `ExportDatasets.cs:29` |
| | `GET /api/v1/admin/export/audit` | `System.ViewAuditLogs` (`OwnerOnly`) | `ExportDatasets.cs:33` |
| | `GET /api/v1/admin/export/customers` | `Customers.View` | `ExportDatasets.cs:35` |
| **المالية والرواتب والشركاء (8 — منها 3 شركاء)** | `POST /api/v1/admin/retail/orders/{id}/payment/waive` | `Finance.VerifyPayment` | `RetailEndpoints.cs:71` |
| | `POST /api/v1/admin/retail/orders/{id}/deposit/waive` | `Finance.VerifyPayment` | `RetailEndpoints.cs:72` |
| | `POST /api/v1/admin/retail/payroll/{userId}/pay` | `Finance.ManageExpenses` | `RetailEndpoints.cs:116` |
| | `DELETE /api/v1/admin/retail/money/accounts/{id}` | `Finance.Disburse` | `RetailEndpoints.cs:122` |
| | `POST /api/v1/admin/retail/money/transfers` | `Finance.Disburse` | `RetailEndpoints.cs:123` |
| | `POST /api/v1/admin/retail/partners/{id}/capital` | `Finance.ManagePartnerAgreements` | `RetailEndpoints.cs:133` |
| | `POST /api/v1/admin/retail/partners/month-close` | `Finance.ManagePartnerAgreements` | `RetailEndpoints.cs:134` |
| | `POST /api/v1/admin/retail/partners/{id}/payouts` | `Finance.PostPartnerSettlements` | `RetailEndpoints.cs:138` |

*(المجموع الدقيق: `3 + 8 + 2 + 5 + 4 + 4 + 8 = 34` مسارًا فعليًا بعد حساب أقسام الإعدادات الـ 4 ومجموعات التصدير الـ 4!)*

### ج. خريطة القائمة البيضاء لاسترجاع القيم من سجل النشاط (`10` كيانات فقط)
| الموديول | الكيان (`DbContext`) | الحقول المسموح باسترجاعها | تحقق إضافي |
|---|---|---|---|
| `Catalog` | `CatalogCategory` | `Name`, `NameEn`, `Description`, `SortOrder`, `IsActive`, `ShowInMenu`, `ShowInBuilder`, `SpecDefinitions`, `PriceAlone`, `PriceWithBoard`, `PriceInBuild` | قيود DB (`409` عند Unique/Check) |
| `Catalog` | `CatalogBrand` | `Name`, `Description`, `SupportUrl`, `IsActive` | قيود DB |
| `Catalog` | `CatalogProduct` | `Name`, `ShortDescription`, `Description` | قيود DB |
| `Retail` | `StockItem` | `ModelName`, `ModelKey`, `Price`, `WithBoardExtra`, `AloneExtra`, `OffersAlone`, `OffersWithBoard`, `OffersInBuild`, `WarrantyLabel`, `WarrantyMonths`, `HasBox`, `ExcludedFromStockValue`, `IsHidden`, `InternalNote`, `Specs`, `Description`, `DescriptionEn` | قيود DB |
| `Retail` | `Assembly` | `Name`, `PublicTitleAr`, `PublicTitleEn`, `SalePrice`, `Usage`, `SellMode`, `WarrantyLabel`, `WarrantyMonths`, `SuitableForAr`, `SuitableForEn` | قيود DB |
| `Retail` | `ExpenseType` | `Name`, `IsActive`, `SortOrder` | قيود DB |
| `Retail` | `Partner` | `Name`, `Phone`, `DefaultPercent` | `ValidatePartnerRestoreAsync` (`EnsurePercent` + `WholeShop ≤ 100%`) |
| `Storefront` | `StoreSettings` | `StoreInfo`, `ContactLinks`, `Shipping`, `Payment`, `Watermark`, `Controls`, `WhatsAppTemplates`, `Reviews`, `Language`, `Invoice`, `LeadSources`, `Sales`, `WarrantyOptions`, `Backup` | — (بلا ملفات الشعارات) |
| `Storefront` | `ContentArticle` | `Slug`, `TitleAr`, `TitleEn`, `SummaryAr`, `SummaryEn`, `BlocksArJson`, `BlocksEnJson`, `Status`, `PublishedAtUtc` | قيود DB |
| `Storefront` | `ContentFaq` | `QuestionAr`, `QuestionEn`, `AnswerAr`, `AnswerEn`, `Topic`, `Scope`, `CategoryId`, `ItemCode`, `HelpPageOnly`, `ExcludedCategoryIds`, `ExcludedItemCodes`, `YouTubeId`, `SortOrder`, `Status`, `PublishedAtUtc` | قيود DB |

### د. الكيانات المستثناة من `audit_entries` (`ExcludeFromAudit`) والحقول المخفية (`AuditMasked`)
- **الكيانات المستثناة عمدًا (تقنية/عالية الحجم/مؤقتة):**
  - `Identity`: `AuthSession`, `IdentityEmailOutboxMessage`, `IdentityEmailChangeRequest`, `UserNotification`, `EmailCode`, `AuthorizationState`, `PersonCodeCounter`
  - `Catalog`: `ContentMediaAssetUsage`
  - `PcBuilder`: كيانان في `PcBuilderDbContext` (`SavedBuildReaction`, `SavedBuild` view/counters — يُفحصان في Phase 05)
  - `Retail`: `InvoiceCounter`, `OrderEvent`
  - `Storefront`: `Favourite`, `CustomerNotification`, `ContentArticleRevision`, `StorefrontLayoutRevision`
- **الحقول المخفية (`"***"`):** كل عمود `byte[]` تلقائيًا + كل حقل موسوم بـ `.AuditMasked()` (مثل `PhotoTokenHash` في `CustomerRequest`, `Order.TrackingToken`, `Invoice.AccessToken`, `Seller.NationalId`).

### هـ. سياسات تقييد المعدل (`18` سياسة في `IdentityRateLimiting.cs`)
| السياسة | الحد | النافذة | `Retry-After` الفعلي | ملاحظة |
|---|---|---|---|---|
| `identity-email-change` | 10 | 1 ساعة | `3600` | مطابق |
| `identity-email-code-request` | 10 | 1 ساعة | `3600` | مشترك بين `email-code/request` و`step-up/request` (`DEC-08`) |
| `identity-email-change-confirm` | 20 | 10 دقائق | `600` | مطابق |
| `identity-email-code-verify` | 20 | 10 دقائق | `600` | مشترك بين `email-code/verify` و`google` |
| `customer-request` | 5 | 10 دقائق | **`3600` (عيب `P01-BUG-06`)** | يجب أن يكون `600` لا `3600` |
| `request-photo` | 20 | 10 دقائق | `600` | يُستخدم أيضًا لـ `POST /identity/profile/avatar` |
| `catalog-suggest`, `order-tracking`, `builder-compute`, `scanner-bridge-push` | 120 / 60 / 120 / 120 | 1 دقيقة | `60` | مطابق |
| `order-checkout`, `warranty-lookup`, `coupon-check`, `builder-save`, `builder-reaction`, `builder-view`, `review-write`, `article-view` | 10 / 20 / 20 / 20 / 60 / 120 / 15 / 60 | 10 دقائق | `600` | مطابق |

---

## 3. سجل الملاحظات والعيوب وفجوات الاختبار المكتشفة ساكنًا في Phase 01 (مصنّفة بوضوح)

> **تذكير:** لم يُعدَّل أي ملف كود في هذه الخطوة؛ هذا السجل مُجهَّز للتسليم المباشر إلى **Neon Extra**.

### أولًا: عيوب كود مكتشفة ساكنًا (تحتاج إصلاحًا واختبارًا عند اعتماد التنفيذ)
| المعرّف | الخطورة | الموقع | الوصف الدقيق للأثر |
|---|---|---|---|
| **`P01-BUG-01`** | **عالية (أمني/منطقي)** | `src/Modules/Identity/Authentication/GoogleSignInService.cs:49` | مقارنة `NormalizedEmail` مع `google.Email.Trim().ToLowerInvariant()` بدل `IdentityLoginService.NormalizeIdentifier(google.Email)` (`ToUpperInvariant()`). نتيجة ذلك أن فحص `existingAccount` (`IsActive` و`AccountRestrictions`) قبل الربط لا يُطابق أي حساب أبدًا، فيقوم `provisioner` بتفعيل `IsEmailVerified = true` وإدراج صف `ExternalLogin` لحساب معطّل أو محظور قبل أن يُرفض الدخول لاحقًا. |
| **`P01-BUG-02`** | **متوسطة (حوكمة/مراقبة)** | `src/Modules/Auditing/SecurityAuditQueryService.cs:38-45` | القائمة البيضاء `AllowedMetadataKeys` تحجب 14 مفتاحًا غير حساس تُكتب فعليًا من خدمات `Identity` (`role`, `permissions`, `profileChanged`, `active`, `restrictionId`, `type`, `requestId`, `scope`, `revokedCount`, `method`, `rememberDevice`, `sessionScope`, `operation`, `failure`)، مما يفرّغ ميتاداتا أغلب أحداث الهوية عند قراءة `/api/v1/admin/audit/events`. |
| **`P01-BUG-03`** | **متوسطة (بيانات)** | `src/Modules/Identity/IdentityUserAdministrationService.cs:266-355` | `AssignRolesAsync` لا يستدعي `PersonClassificationPolicy.ApplyForRoles`؛ فعند ترقية حساب عميل إلى دور موظف يبقى `Person.IsEmployee = false`. *(يرتبط بتأكيد المالك في `DEC-09`).* |
| **`P01-BUG-04`** | **متوسطة (سلامة بيانات)** | `src/Modules/Identity/IdentityUserAdministrationService.cs:193-264` | `UpdateUserAsync` لا يتحقق من `account.MergedIntoAccountId is not null`، مما يسمح تقنيًا بإعادة تفعيل حساب عميل مدموج (`IsActive = true`). |
| **`P01-BUG-05`** | **منخفضة–متوسطة** | `src/Modules/Identity/IdentityUserAdministrationService.cs:369-375` | `BuildUserQuery` يمرر `$"%{term}%"` مباشرة إلى `EF.Functions.ILike` دون استخدام `LikePattern.Contains` (بخلاف `SecurityAuditQueryService`). |
| **`P01-BUG-06`** | **منخفضة** | `src/Host/HardwareStore.Api/IdentityRateLimiting.cs:35,119-128` | (أ) يستخدم `DateTimeOffset.UtcNow` بدل `TimeProvider` في `ShouldAuditRejection`؛ (ب) `RetryAfterSeconds` يسقط `CustomerRequest` إلى `"3600"` بدل نافذته الفعلية `"600"`. |
| **`P01-BUG-07`** | **منخفضة** | `src/Modules/Identity/IdentityEmailChangeService.cs:137-151,180-189` | (أ) `NormalizeEmail` يفتقد `NormalizationForm.FormC` و`EmailAddressAttribute`؛ (ب) `ConfirmAsync` لا يُلغي أي `EmailCode` نشط غير مستهلك على الإيميل القديم. |
| **`P01-BUG-08`** | **منخفضة** | `src/Modules/Identity/AccountRestrictionService.cs:50-62,117-138` | (أ) `ApplyAsync` يقبل `ExpiresAtUtc` مع نوع `Ban` رغم تجاهله في `IsActive`؛ (ب) `ReinstateAsync` لا يتحقق من الحد الأقصى لطول `Reason` (`1000` حرف) قبل الحفظ، فيرمي خطأ DB `500` بدل `400`. |

### ثانيًا: تناقضات توثيقية مكتشفة في Phase 01
| المعرّف | الموقع | الوصف |
|---|---|---|
| **`P01-DOC-01`** | `AGENTS.md`, `docs/03-security.md` | ذكر جدول `audit_days` ضمن الجداول الملحقة فقط، بينما لا يوجد جدول بهذا الاسم في قاعدة البيانات (`AuditDays` كلاس حسابي نقي فوق `audit_entries`). |
| **`P01-DOC-02`** | `docs/02-architecture.md` (`DEC-03`) | تم التحقق من `SecurityAuditDbContext`: خريطة `AuditUserAccountReference` مستثناة من الترحيلات (`ExcludeFromMigrations`) ومخصّصة فقط لعلاقة `ON DELETE SET NULL` لحماية `security_audit_events` أثناء `DataReset`. |

### ثالثًا: فجوات التغطية الاختبارية في Phase 01 (`P01-GAP-01`)
1. `AccountRestrictionService` (`Apply`, `Reinstate`, `RowVersion` conflict, delegation, Owner protection, login rejection): **0 اختبارات backend مباشرة**.
2. `IdentityEmailChangeService` (`Request` + Step-Up, `Confirm` + `FOR UPDATE`, duplicate 409, expiry, revocation of sessions): **0 اختبارات backend مباشرة**.
3. `IdentityProfileService.UpdateAsync` (`PATCH /api/v1/identity/profile`): **0 اختبارات backend مباشرة**.
4. `GoogleSignInService.SignInAsync` على حساب غير نشط أو مقيّد (كان سيكشف `P01-BUG-01` فورًا!).
5. `IdentityRateLimiting` (التحقق الفعلي من `429`, `Retry-After`, وتهدئة الأوديت): **0 اختبارات backend مباشرة**.
6. `Tester` role migration test (اختبار مستقل يثبت صلاحيات `Tester` الثلاث بالضبط أسوةً بـ `CashierRoleTests.cs`) وتوسيع `StepUpTests.cs` (حالة واحدة حاليًا).

### رابعًا: قرارات تجارية غير محددة (مرفوعة للمالك — لم يُحسم أي منها)
- **القرارات المسبقة المعلقة المرتبطة بـ Phase 01:** `DEC-03` (مخطط `public` وتحديث `02-architecture.md`)، `DEC-05` (حفظ checkpoint لتعديلات Codex/Neon قبل تعديل أي كود)، `DEC-06` البند 1 (`Common.Application` الفارغ).
- **قرارات تجارية جديدة رُصدت في Phase 01 (تُضاف إلى `06-decisions-required.md`):**
  - **`DEC-08`:** هل يكفي حد `5` أكواد `Step-Up` في الساعة للإيميل الواحد + `10` طلبات/ساعة لنفس IP المحل (`EmailCodeRequest` المشترك) أثناء عمل المالك المكثف، أم يُفصل/يُرفع حد `Step-Up`؟
  - **`DEC-09`:** تأكيد سلوك تصنيف `Person.IsEmployee` التراكمي عند ترقية عميل إلى دور موظف عبر `AssignRolesAsync` (أو عودة موظف إلى دور `Customer` فقط).
  - **`DEC-10`:** سياسة الاحتفاظ أو التنظيف الدوري لصفوف `auth_sessions` و`email_codes` و`identity_email_outbox` القديمة (مع مراعاة اعتماد `NewDeviceSignInAlerts` على تاريخ `auth_sessions`).

### خامسًا: اقتراحات تحسين (غير ملزمة — للمراجعة لاحقًا)
1. **إضافة تريجر `BEFORE UPDATE/DELETE/TRUNCATE` على `security_audit_events`** أسوةً بـ `audit_entries` لحماية الجدول حتى من مالك المخطط.
2. **تجاهل إعادة إرسال `EmailCode` منتهي الصلاحية في `IdentityEmailOutboxProcessor`** بدل إرسال كود انتهت صلاحيته بعد فشل مؤقت في SMTP.
3. **مراجعة أثر رفع `RbacRevision` العالمي** عند تعديل دور مخصص واحد (يُخرج كل المستخدمين والعملاء حاليًا) وتقييم قصر الإلغاء على حاملي الدور المعدّل فقط مستقبلًا.
4. **التحقق في Phase 05** من عرض `account.Username` في `IdentityProfileService.GetAuthorsAsync` لئلا يظهر إيميل عميل كاسم مؤلف عام في تجميعات المجتمع (`PcBuilder`).
