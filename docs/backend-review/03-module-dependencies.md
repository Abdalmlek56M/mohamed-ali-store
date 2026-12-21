# خريطة الاعتماديات بين الموديولات والطبقات — Module Dependencies

> مستخرجة مباشرة من ملفات `.csproj`، وتحليل جمل `using` في الكود الفعلي، وتعريفات الـ `DbContext` والمهام الخلفية (`BackgroundService`).

---

## 1. رسم الاعتماديات على مستوى المشاريع (`.csproj ProjectReferences`)

```mermaid
flowchart TD
    Web["apps/web (Next.js 16)"] -->|"/api/* proxy + types"| ApiClient["packages/api-client"]
    ApiClient -.->|"openapi.v1.json contract"| Host["src/Host/HardwareStore.Api"]

    Host --> Identity["Modules/Identity"]
    Host --> Catalog["Modules/Catalog"]
    Host --> Inventory["Modules/Inventory (Legacy)"]
    Host --> Purchasing["Modules/Purchasing"]
    Host --> Storefront["Modules/Storefront"]
    Host --> PcBuilder["Modules/PcBuilder"]
    Host --> Retail["Modules/Retail"]
    Host --> Auditing["Modules/Auditing"]
    Host --> CommonInfra["Common/Common.Infrastructure"]

    Identity --> Auditing
    Inventory --> Auditing
    Purchasing -.->|"STALE REF (0 usings)"| Identity
    Purchasing -.->|"STALE REF (0 usings)"| Auditing
    Storefront --> Auditing
    Storefront --> Catalog

    Identity --> CommonInfra
    Catalog --> CommonInfra
    Inventory --> CommonInfra
    Purchasing --> CommonInfra
    Storefront --> CommonInfra
    PcBuilder --> CommonInfra
    Retail --> CommonInfra
    Auditing --> CommonInfra

    CommonInfra --> CommonApp["Common/Common.Application (EMPTY)"]
    CommonInfra --> CommonDomain["Common/Common.Domain"]
    CommonApp --> CommonDomain
```

---

## 2. مصفوفة الاعتماديات الفعلية (`.csproj` مقابل `using` الفعلي في الكود)

| المشروع المصدر | مراجع `.csproj` إلى موديولات أخرى | استيرادات `using` الفعلية بين الموديولات (عدد الملفات) | ملاحظات ومخالفات معمارية |
|---|---|---|---|
| `Common.Domain` | لا يوجد | لا يوجد | طبقة نطاق نقية (0 اعتماديات) |
| `Common.Application` | `Common.Domain` | لا يوجد (0 ملفات `.cs`) | **ملاحظة:** مشروع فارغ بلا كود |
| `Common.Infrastructure` | `Common.Domain`, `Common.Application` | `Common.Domain` (12 ملفًا) | سليم؛ مرجع `Common.Application` بلا أثر فعلي |
| `Modules/Auditing` | `Common.*` فقط | `Common.Domain` (5), `Common.Infrastructure` (1) | معزول برمجيًا؛ **لكن** `SecurityAuditDbContext` يعرّف ربطًا جدوليًا لـ `user_accounts` (انظر §3) |
| `Modules/Catalog` | `Common.*` فقط | `Common.Domain` (11), `Common.Infrastructure` (6) | معزول بالكامل |
| `Modules/PcBuilder` | `Common.*` فقط | `Common.Domain` (5), `Common.Infrastructure` (3) | معزول بالكامل |
| `Modules/Retail` | `Common.*` فقط | `Common.Domain` (41), `Common.Infrastructure` (7) | معزول عن باقي الموديولات (يستقبل الجسور عبر delegates/Host) |
| `Modules/Identity` | `Auditing`, `Common.*` | `Modules.Auditing` (15 ملفًا) | اعتماد مشروع لتسجيل `security_audit_events` مباشرة |
| `Modules/Inventory` | `Auditing`, `Common.*` | `Modules.Auditing` (1 ملف) | موديول قديم (Warehouses) متعارض مع Decision 14 |
| `Modules/Purchasing` | `Identity`, `Auditing`, `Common.*` | **0 ملفات** لـ `Identity` أو `Auditing` | **اعتماديتان ميتتان في `.csproj`** غير مستخدمتين في أي ملف `.cs` |
| `Modules/Storefront` | `Auditing`, `Catalog`, `Common.*` | `Modules.Auditing` (2: Customizer/Settings)، `Modules.Catalog` (2: Articles/FAQ) | اعتماد مباشر على `Catalog` في `ContentArticleService` و`ContentFaqService` |
| `Host/HardwareStore.Api` | جميع الـ 8 موديولات + `Common.Infrastructure` | يستورد كل الموديولات (74 ملفًا لـ Identity، 54 لـ Retail، 39 لـ Storefront، 35 لـ Catalog، 15 لـ Auditing، 12 لـ PcBuilder، 10 لـ Purchasing، 4 لـ Inventory) | نقطة التجميع + جميع نقاط الـ API (376) + منسّقات العمليات العابرة للموديولات |

---

## 3. طبقة قاعدة البيانات والـ `DbContext` (PostgreSQL 17)

يُدير `DatabaseMigrator.cs` ترحيل **8 سياقات `DbContext`** بترتيب محدد داخل قاعدة بيانات PostgreSQL واحدة:

| # | `DbContext` | الموديول | عدد الترحيلات | Schema الفعلي في EF Snapshot | ملاحظات الملكية والتداخل |
|---|---|---|---:|---|---|
| 1 | `SecurityAuditDbContext` | `Auditing` | 3 | `public` (`null`) | يملك `audit_entries`, `audit_days`, `security_audit_events`, `backup_runs` + **خريطة قراءة لـ `user_accounts`** |
| 2 | `IdentityDbContext` | `Identity` | 29 | `public` (`null`) | المستخدمون، الأدوار، الجلسات، الأكواد، Google، العناوين، التقييدات، بريد الـ Outbox |
| 3 | `CatalogDbContext` | `Catalog` | 16 | `public` (`null`) | الأقسام، الماركات، المنتجات، المواصفات، التقييمات، وسائط المحتوى |
| 4 | `InventoryDbContext` | `Inventory` | 2 | `public` (`null`) | جدول `warehouses` القديم (قرار D14) |
| 5 | `PurchasingDbContext` | `Purchasing` | 11 | `public` (`null`) | `sellers`, `purchases`, `purchase_lines` |
| 6 | `RetailDbContext` | `Retail` | 39 | `public` (`null`) | 15 نطاقًا ماليًا ومخزنيًا وتجاريًا في سياق واحد (670 سطرًا) |
| 7 | `StorefrontDbContext` | `Storefront` | 20 | `public` (`null`) | الإعدادات، المحرر، البانرات، العروض، المقالات، FAQ، السياسات، طلبات العملاء، المفضلة، الإشعارات |
| 8 | `PcBuilderDbContext` | `PcBuilder` | 4 | `public` (`null`) | `saved_builds`, `saved_build_moderations`, `saved_build_reactions` |

> **فجوة توثيقية مكتشفة:** يذكر `docs/02-architecture.md` عبارة *"PostgreSQL 17 — One database, one schema per module"*، بينما في الكود والترحيلات الفعلية تستخدم جميع الـ `DbContext` مخطط PostgreSQL الافتراضي (`public` / `schema: null`) مع عزل منطقي للجداول لكل سياق (مُسجَّل في `06-decisions-required.md` #DEC-03).

---

## 4. منسّقات العمليات العابرة للموديولات داخل `Host`

طبقًا للقرار 11 و12، تبقى العمليات التي تعبر أكثر من موديول داخل `src/Host/HardwareStore.Api/`:

| المنسّق في `Host` | الموديولات التي يربط بينها | الوظيفة |
|---|---|---|
| `Purchasing/PurchaseReceiptService` | `Purchasing` + `Retail` + `Catalog` | استلام فاتورة الشراء، إنشاء/تحديث `StockItem` و`InventoryUnit` ونسخ الصور |
| `Purchasing/PurchasePaymentService` | `Purchasing` + `Retail (Money)` | سداد المورد وتقييد حركة خروج من الحساب المالي |
| `Purchasing/SupplierReturnCoordinator` | `Purchasing` + `Retail` | مرتجع المورد وتسوية المبلغ أو الخصم من الفاتورة أو الإشعار الدائن |
| `Purchasing/BuildPartPurchaseService` | `Purchasing` + `Retail` | إضافة قطعة غير مخزنية مباشرة داخل تجميعة |
| `Builder/BuilderService` & `BuilderCatalog` | `PcBuilder` + `Retail` + `Catalog` + `Storefront` | تقييم التجميعة، تحميل مواصفات الأقسام، التوافق، الطاقة، السعر، والعروض |
| `Customers/CustomerProfileComposer` | `Identity` + `Retail` + `Storefront` + `PcBuilder` | تجميع ملف العميل 360 وعرض "شوف كأنك العميل" |
| `Customers/CustomerMergeOrchestrator` | `Identity` + `Retail` + `Storefront` + `PcBuilder` | دمج حسابين بخطوات Idempotent |
| `Retail/DashboardComposer` | `Retail` + `Catalog` + `Storefront` | تجميع لوحة التحكم مع أسماء الأقسام وعدد طلبات الصندوق الجديدة |
| `Retail/OrderEmails` & `OrderNotifications` | `Retail` + `Identity (Outbox)` + `Storefront` | توليد إيميلات الطلبات (Email Suite v2) وإشعارات جرس العميل |
| `Retail/InvoiceDocuments` | `Retail` + `Storefront (Settings)` | تجميع بيانات الفاتورة مع إعدادات المتجر والضمان |
| `Requests/RequestPurchaseConversion` | `Storefront` + `Purchasing` | تحويل طلب بيع/بدل مقبول (`REQ-`) إلى مسودة شراء (`PO-`) |
| `Requests/RetailStockModelDirectory` | `Storefront` + `Retail` | جسر التحقق من توفر الموديل لنظام "بلغني عند التوفر" |
| `Media/WatermarkReapply` & `MediaWatermarkSource` | `Catalog` + `Retail` + `Storefront` | إعادة تطبيق العلامة المائية من الأصل على صور المخزون والتجميعات |
| `Backups/DataResetService` & `BackupService` | جميع الموديولات (عبر `IModuleDataReset`) + `Auditing` | أخذ نسخة `BeforeReset` وتصفير 5 أقسام مع الحفاظ على سجلات النشاط |
| `Trash/TrashService` & `Export/ExportRunner` | جميع الموديولات (عبر `ITrashSource` وواجهات التصدير) + `Auditing` | سلة المهملات الموحدة والتصدير المسجّل |
| `Audit/AuditQueryComposer` | `Auditing` + `Catalog` + `Identity` | إثراء تفاصيل سجل النشاط بأسماء الماركات والأقسام والمنتجات والمستخدمين (`linkedNames`) |

---

## 5. المهام الخلفية (9 Background Jobs)

| # | المهمة الخلفية | المسار | المسؤولية والاعتماديات |
|---|---|---|---|
| 1 | `IdentityEmailOutbox` | `src/Modules/Identity/IdentityEmailOutbox.cs` | إرسال رسائل البريد الإلكتروني من جدول الـ Outbox مع إعادة المحاولة |
| 2 | `ReservationExpiryJob` | `src/Host/HardwareStore.Api/Retail/ReservationExpiryJob.cs` | مراقبة انتهاء مهلة حجز الطلبات المؤكدة (تنبيه أو فك تلقائي + إيميل) |
| 3 | `RecurringExpenseJob` | `src/Host/HardwareStore.Api/Retail/RecurringExpenseJob.cs` | ترحيل المصروفات الشهرية المتكررة بتوقيت القاهرة (وإعادة المحاولة عند نقص الرصيد) |
| 4 | `ScheduledChangesJob` | `src/Host/HardwareStore.Api/Retail/ScheduledChangesJob.cs` | تنفيذ مواعيد النشر وإلغاء النشر المجدولة وبث تغييرات المتجر |
| 5 | `BackInStockJob` | `src/Host/HardwareStore.Api/Requests/BackInStockJob.cs` | مطابقة طلبات "بلغني" بالمخزون المتاح (كل 10 دقائق) وإرسال إيميل/جرس مرة واحدة |
| 6 | `WatermarkReapply` | `src/Host/HardwareStore.Api/Media/WatermarkReapply.cs` | إعادة توليد الصور بالعلامة المائية الجديدة من `.original` بمفاتيح جديدة |
| 7 | `BuildViewFlushJob` | `src/Host/HardwareStore.Api/Builder/BuildViewFlushJob.cs` | تفريغ عدّادات مشاهدات التجميعات المحفوظة من الذاكرة لقاعدة البيانات كل دقيقة وعند الإغلاق |
| 8 | `TrashPurgeJob` | `src/Host/HardwareStore.Api/Trash/TrashPurgeJob.cs` | التطهير التلقائي لعناصر سلة المهملات الأقدم من 30 يومًا (كل 6 ساعات) |
| 9 | `BackupJob` | `src/Host/HardwareStore.Api/Backups/BackupJob.cs` | النسخ الاحتياطي اليومي (3 ص القاهرة) وحذف الأرشيفات الأقدم من مدة الاحتفاظ |

---

## 6. الحدود بين الواجهة الأمامية والخادم

- **الاتصال من المتصفح:** جميع طلبات المتصفح تذهب إلى نفس الأصل `/api/*` عبر Next.js rewrite (محليًا) أو Host Nginx (إنتاجًا) للحفاظ على كوكيز `__Host-` و`X-CSRF-TOKEN` دون CORS.
- **الاتصال أثناء SSR:** يقرأ الخادم مباشرة من `MAS_API_ORIGIN` / `http://api:8080` للبيانات العامة (مع تمرير كوكيز في حالات محددة مثل معاينة المحرر `/store-preview` أو التجميعة الخاصة).
- **العقد المكتوب:** `packages/api-client/openapi.v1.json` يُتحقَّق منه عبر `ApiContractTests` وتُشتق منه أنواع TypeScript آليًا عبر `openapi-typescript`.
- **المزامنة اللحظية:** تدفق SSE واحد مشترك لكل تبويب متصل بـ `StoreChanges.cs` يُبطِل ذاكرة المتصفح ودرج بدائل المجمّع والسلة عند تغير الأسعار أو المخزون أو البانرات (توجد ملاحظة مفتوحة حول تشارك الإبطال عند تشغيل أكثر من مثيل API — انظر `06-decisions-required.md` #DEC-07).
