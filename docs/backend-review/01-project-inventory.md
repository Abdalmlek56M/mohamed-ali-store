# الجرد الهندسي الشامل للمشروع — Project Inventory

- **تاريخ الجرد:** 2026-12-18 (فحص ساكن لأسماء المجلدات والملفات وعدد الأسطر دون تحميل كامل الأكواد في السياق).
- **الفرع الحالي:** `codex/fix-store-delivery` (مبني على `a0b2fe1` مع تعديلات محلية غير ملتزم بها من Codex وNeon).
- **منهجية الاستبعاد:** استُبعدت من إحصائيات الكود المكتوب يدويًا كل من:
  - مجلدات البناء والتشغيل والمكتبات: `.git/`, `node_modules/`, `.next/`, `bin/`, `obj/`, `dist/`, `coverage/`, `test-results/`, `playwright-report/`, `App_Data/`, `.auth/`.
  - الملفات المولدة وملفات القفل والعقد المولَّد: `package-lock.json`, `packages/api-client/openapi.v1.json`, `packages/api-client/src/generated/schema.d.ts`, `next-env.d.ts`, `tsconfig.tsbuildinfo`.
  - ملفات ترحيلات EF Core المولّدة آليًا (`Migrations/*.cs`, `*.Designer.cs`, `*ModelSnapshot.cs`).
  - المكتبات الخارجية والوسائط داخل `apps/web/public/scanner/` (`zxing_reader.wasm`, `tesseract-core-lstm.wasm.js`, `worker.min.js`, `eng.traineddata.gz`) و`kit-demo/CREDITS.txt` وجميع الصور والأيقونات والخطوط.
  - ملفات الترجمة (`en.json`, `ar.json`) وملفات التوثيق (`*.md`) — مفصولة في بند مستقل للشفافية الكاملة.

---

## 1. ملخص حجم المشروع الإجمالي

| التصنيف | عدد الملفات | إجمالي الأسطر (LOC) | ملاحظات |
|---|---:|---:|---|
| **كود إنتاج مكتوب يدويًا — Backend (.NET 10)** | **471** | **45,604** | يشمل `Common` + `Modules` (8 مشاريع) + `Host` (376 نقطة API و9 مهام خلفية) |
| **كود إنتاج مكتوب يدويًا — Frontend (`apps/web`)** | **880** | **73,991** | Next.js 16 / React 19 / TypeScript (بعد استبعاد مكتبات `public/scanner/` والترجمة) |
| **كود إنتاج مكتوب يدويًا — API Client (`packages/api-client`)** | **4** | **172** | الغلاف المكتوب يدويًا فقط |
| **بنية تحتية وتهيئة (`deploy/`, `docker/`, Root configs)** | **18** | **630** | Docker, Nginx, Scripts, `.slnx`, `Directory.Build.props`, `compose.yaml` |
| **إجمالي كود الإنتاج المكتوب يدويًا** | **1,373** | **120,397** | — |
| **كود اختبارات مكتوب يدويًا (Backend + Frontend + Client)** | **296** | **34,082** | `125` ملف xUnit + `151` ملف Node unit + `19` ملف Playwright + `1` ملف client |
| **إجمالي الكود المكتوب يدويًا (إنتاج + اختبارات)** | **1,669** | **154,479** | — |
| ملفات الترجمة (`apps/web/messages/en.json`, `ar.json`) | 2 | 14,198 | `7,099` سطرًا لكل لغة (`5,657` مفتاحًا متطابقًا 100%) |
| التوثيق (`docs/` + ملفات `.md` في الجذر) | 32 | 3,021 | قبل إنشاء `docs/backend-review/` |
| ترحيلات EF Core واللقطات (مستبعدة من اليدوي) | 255 | 169,252 | `124` ترحيلة موزعة على 8 `DbContext` |
| ملفات مولدة / عقد OpenAPI / Lockfile (مستبعدة) | 5 | 70,808 | `openapi.v1.json` (37,992)، `schema.d.ts` (22,983)، `package-lock.json` (9,825) |
| مكتبات خارجية في `apps/web/public/scanner/` + `CREDITS.txt` (مستبعدة) | 4 (+1 `.gz`) | 19,190 | `zxing_reader.wasm` (18,976)، `tesseract-core-lstm.wasm.js` (191)، `worker.min.js` (3)، `CREDITS.txt` (20) |
| ملفات وسائط وثنائية (`brand/`, `apps/web/public/images/`, إلخ) | 93 | 0 | صور PNG/JPG/SVG وملفات مضغوطة |

---

## 2. جدول الموديولات الفعلية في المشروع (الجرد الكامل)

> يشمل جميع الموديولات والمشاريع الموجودة فعليًا في المستودع حتى لو لم تكن ضمن الخطة المبدئية أو كانت قديمة/فارغة.

| الموديول الفعلي | المسار | عدد الملفات | أسطر الكود (يدوي) | ملفات الاختبارات المرتبطة | المسؤولية الوظيفية | التوثيق الموجود | حالة المراجعة |
|---|---|---:|---:|---:|---|---|---|
| **Common.Domain** | `src/Common/Common.Domain` | 21 | 693 | مغطى داخل `Api.Tests` (~10 ملفات قواعد) | الأساس المشترك للنطاق: `AppException`, `BusinessDay` (توقيت القاهرة), `EgyptGovernorates`, `EgyptMobile`, `ModelName`, `PublicCode`, `OfferPriceFloor`, `LikePattern`, `Paging`, وقواعد `Audit`/`Backup`/`Export`/`Reset`/`Trash` | `02-architecture.md` §4، `04-engineering-standards.md` | `NOT STARTED` |
| **Common.Application** | `src/Common/Common.Application` | 1 | 10 | 0 | **مشروع فارغ (`.csproj` فقط بلا ملفات `.cs`)** — بقايا هيكل مبدئي مرجعي لـ `Common.Infrastructure` | غير مذكور كمكوّن نشط | `NEEDS DECISION` |
| **Common.Infrastructure** | `src/Common/Common.Infrastructure` | 19 | 1,390 | مغطى داخل `Api.Tests` (~5 ملفات) | `AuditSaveChangesInterceptor` و`DbContextAuditRestoreTarget`، محركات التصدير/الاستيراد (`Csv`/`Xlsx`/`Xml`/`XlsxImportReader`)، `SoftDeleteTrashSource`، `TableReset`، و`HardwareStoreDbContext` | `02-architecture.md` §4 وDecisions 34/36/46 | `NOT STARTED` |
| **Auditing** | `src/Modules/Auditing` | 6 (+7 ترحيلات) | 661 | 6 ملفات (`Audit*`, `SecurityAudit*`) | سجل الأمان (`security_audit_events`)، سجل نشاط الأعمال الملحق فقط (`audit_entries`, `audit_days`)، سجل تشغيل النسخ الاحتياطي (`backup_runs`)، وخدمات الاستعلام | `02-architecture.md` §2/D36/D50، `03-security.md` | `NOT STARTED` |
| **Catalog** | `src/Modules/Catalog` | 35 (+33 ترحيلة) | 4,440 | 10 ملفات (`Catalog*`, `BaseCatalog*`, `CategorySpec*`, `TaxonomyOrder*`, `Media*`, `ContentMedia*`, `Reviews*`) | موديلات المنتجات، شجرة الأقسام ووراثة مخطط المواصفات والتسعير، الماركات واقتراحات الماركة-القسم، تخزين الوسائط والعلامة المائية، مكتبة وسائط المحتوى، وتقييمات العملاء (`Reviews.cs`) | `01-business.md` §3/§11، `02-architecture.md` §2/D18/D33/D50 | `NOT STARTED` |
| **Identity** | `src/Modules/Identity` | 49 (+59 ترحيلة) | 6,782 | 19 ملفًا (`Authentication*`, `EmailCode*`, `GoogleSignIn*`, `Identity*`, `StepUp*`, `CustomerAddress*`, `Staff*`, `OwnerBootstrap*`, `Permission*`, `NewDevice*`) | الحسابات، الجلسات في DB، الدخول بكود إيميل 6 أرقام وGoogle ID Token، الـ Step-Up، الأدوار والصلاحيات (49 صلاحية)، تقييد الحسابات، عناوين العملاء، بيانات العملاء والموظفين، وبريد الـ Outbox + قوالب Email Suite v2 (`EmailLayout.cs`, `SmtpEmailProvider.cs`) | `01-business.md` §10/§13، `02-architecture.md` §2/D3/D15/D31، `03-security.md` | `NOT STARTED` |
| **Inventory (Legacy Warehouses)** | `src/Modules/Inventory` | 5 (+5 ترحيلات) | 431 | 1 ملف (`WarehouseDirectoryTests.cs`) | **موديول المخازن (`Warehouse`, `WarehouseDirectoryService`) — ما زال نشطًا في API وDB رغم قرار D14 بحذف المخازن وعدم وجود شاشة له في الواجهة** | `02-architecture.md` §2 وDecision 14 (تناقض قائم) | `NEEDS DECISION` |
| **PcBuilder** | `src/Modules/PcBuilder` | 15 (+9 ترحيلات) | 976 | 8 ملفات (`Builder*`, `BuildRules*`, `BuildView*`) | قواعد التوافق والطاقة والحدود لكل خانة (`BuilderRules.cs`)، التجميعات المحفوظة بروابط (`SavedBuildStore`)، تجميعات المجتمع ومراجعتها (`CommunityBuildStore`)، التفاعلات (قلوب/إعجابات)، وعدّاد المشاهدات | `01-business.md` §3، `02-architecture.md` D25/D49/D51، `delivery-checkpoint.md` | `NOT STARTED` |
| **Purchasing** | `src/Modules/Purchasing` | 19 (+22 ترحيلة) | 1,113 | 3 ملفات (`PurchaseIntake*`, `PurchaseRules*`) | الموردون (`SellerService`)، أوامر الشراء (`PO-xxxx`) والسطور وحالات السداد وخصم مرتجع المورد؛ الاستلام الفعلي يُنسَّق عبر Host | `01-business.md` §3/§6، `02-architecture.md` §2/D26/D52 | `NOT STARTED` |
| **Retail (Core ERP)** | `src/Modules/Retail` | 119 (+79 ترحيلة) | 11,405 | ~42 ملفًا (`Retail*`, `StockItem*`, `Assembly*`, `Sales*`, `Order*`, `Coupon*`, `Warranty*`, `Invoice*`, `Money*`, `Expenses*`, `Partner*`, `Dashboard*`, `BusinessReconciliation*`, `StockImport*`, `CustomerRules*`, `Tracking*`) | **النواة التجارية والمالية للمتجر** (15 مجالًا فرعيًا داخل `RetailDbContext` واحد): المخزون والوحدات (`MA-xxxx`)، الجرد الفعلي، الاستيراد، التجميعات الجاهزة (`BLD-xxxx`)، الطلبات وPOS والحجز والمدفوعات والمرتجعات ومرتجع المورد والقائمة السوداء، الكوبونات، الضمان، الفواتير، الخزنة، المصروفات، المرتبات، الشركاء، التقارير والداشبورد | `01-business.md` §3–§9/§13، `02-architecture.md` §2 وD17–D28/D52–D55، `business-reconciliation-phase-7.md` | `NOT STARTED` |
| **Storefront** | `src/Modules/Storefront` | 55 (+41 ترحيلة) | 6,535 | 14 ملفًا (`StoreSettings*`, `StorefrontCustomizer*`, `Content*`, `Requests*`, `NotifyMe*`, `Favourites*`, `ReviewsAndOffers*`, `FreeShipping*`, `YouTubeUrl*`) | الإعدادات (12 قسمًا في `jsonb`)، محرر الواجهة والمسودات والنشر والرجوع (`Layout`)، البانرات (`Banners.cs`)، العروض (`Offers.cs`)، المقالات والأسئلة الشائعة والسياسات (`Content`)، صندوق طلبات العملاء (`REQ-xxxx` شامل الصيانة وبلغني)، المفضلة، وجرس الإشعارات | `01-business.md` §2/§11–§13، `02-architecture.md` §2/D16/D24/D30/D32/D48/D49/D52 | `NOT STARTED` |
| **Host (`HardwareStore.Api`)** | `src/Host/HardwareStore.Api` | 127 | 11,168 | ~16 ملفًا مباشرًا (`ApiContract*`, `ApiError*`, `Backup*`, `DataReset*`, `Export*`, `Trash*`, `Health*`, `Csrf*`, `SecurityHardening*`, `Phase8*`, `StoreChanges*`, `Preview*`, `CustomerAdmin*`) | نقطة التجميع والتشغيل: **جميع نقاط الـ API (376 نقطة)**، التنسيق العابر للموديولات (الاستلام، مرتجع المورد، دمج العملاء، المجمّع، الداشبورد، إيميلات الطلبات، العلامة المائية)، التصدير، سلة المهملات، النسخ الاحتياطي وتجربة الاستعادة، تصفير البيانات، SSE والمزامنة (`StoreChanges`, `StoreReadCache`)، جسر الماسح الضوئي (`ScannerBridgeService`)، و8 مهام خلفية | `02-architecture.md` §1/§6/D11–D12، `03-security.md`، `06-operations.md`، `security-operations-phase-8.md` | `NOT STARTED` |
| **Web Frontend (`apps/web`)** | `apps/web` | 880 (+2 i18n) | 73,991 | 170 ملفًا (151 وحدة + 19 E2E) | واجهة المتجر (SSR/App Router)، الحساب، التتبع والفاتورة والضمان العام، PC Builder، الكاشير (`/cashier`)، لوحة التحكم الكاملة (33 مجلد ميزة إدارية)، محرر المعاينة المعزول (`/store-preview`)، وماسح الهاتف (`/scan/[token]`) | `docs/ui/design-system.md`, `docs/ui/progress.md`, `apps/web/AGENTS.md`, تقارير المراحل 2–6 | `NOT STARTED` |
| **API Client (`packages/api-client`)** | `packages/api-client` | 4 (+2 مولّدان) | 172 | 1 ملف (`client.test.ts`) | العقد المتفق عليه `openapi.v1.json` + الأنواع المولّدة `schema.d.ts` + غلاف `openapi-fetch` بالـ CSRF والكوكيز | `02-architecture.md` §6–§7/D37–D38 | `NOT STARTED` |
| **Backend Tests (`HardwareStore.Api.Tests`)** | `tests/HardwareStore.Api.Tests` | 125 | 24,065 | 125 ملفًا (967 اختبارًا) | اختبارات الوحدة للقواعد + اختبارات التكامل على PostgreSQL 17 (Testcontainers) + اختبارات العقد والأمن والتزامن والمطابقة | `04-engineering-standards.md`، `06-operations.md`، `07-test-coverage.md` | `NOT STARTED` |
| **Deploy & Docker & Root** | `deploy/`, `docker/`, Root | 18 | 630 | 0 | إعدادات الإنتاج Docker Compose (`mas`), Host Nginx + Cloudflare Real-IP, سكريبت التهيئة والنسخ الخارجي المشفر (`rclone crypt`), أدوار PostgreSQL، وتهيئة الحل | `06-operations.md`، `11-launch-runbook.md`، `security-operations-phase-8.md` | `NOT STARTED` |

---

## 3. تفصيل الموديول الأضخم (`src/Modules/Retail` — 119 ملفًا، 11,405 سطرًا)

لأن `Retail` يضم 15 نطاقًا وظيفيًا داخل `RetailDbContext` واحد، يُعرض تفصيله الداخلي لتسهيل التوزيع على المراحل:

| المسار الداخلي في `Retail` | الملفات | الأسطر | المسؤولية والملفات الرئيسية |
|---|---:|---:|---|
| `Domain/` | 32 | 2,526 | الكيانات وقواعد النطاق النقية (Assembly, Order, Coupon, Customer, Expense, Invoice, Money, Partner, Payroll, StockItem, StockImport, Stocktake, Tracking, Warranty, AllocationMath) |
| `Features/Sales/` | 13 | 2,122 | `OrderDrafting`, `OrderService`, `OrderStatusService`, `OrderStockAllocator`, `OrderPaymentService`, `OrderFulfillmentService`, `OrderTrackingService`, `OrderMapping`, `PosService`, `ReturnService`, `SupplierReturnService`, `BlacklistService` |
| `Persistence/` | 5 | 937 | `RetailDbContext` (670 سطرًا)، `RetailQueries`، وتكوينات EF |
| `Features/StockItems/` | 8 | 875 | `StockItemAdminService`, `StoreItemService`, `StockItemFactory`, `BuilderItemService`, `StockItemSearch`, `StockItemSlugs`, `StockModelLookupService` |
| `Features/Assemblies/` | 5 | 832 | إدارة التجميعات الجاهزة `BLD-xxxx`، القطع، التبديل، النسخ المطابقة، وضع `Reserved`/`DisplayOnly` |
| `Features/Financials/` | 6 | 718 | `StaffPayrollService` (282), `ExpenseService` (141), `RecurringExpenseService` (133), `BusinessReportService` (83), `ExpenseTypeService` (52), `ExpensePosting` (27) |
| `Contracts/` | 18 | 660 | عقود الطلبات والعروض (DTOs) لكل النطاقات |
| `Features/Inventory/` | 4 | 605 | `StocktakeService` (437), `InventoryUnitService` (124), `UnitPartnerService` (25), `UnitStockValueService` (19) |
| `Features/Partners/` | 9 | 587 | `PartnerEarningsPosting`, `PartnerService`, `PartnerLedgerService`, `PartnerCapitalService`, `PartnerMonthCloseService`, `PartnerStatementService`, `PartnerPayouts` |
| `Features/Money/` | 2 | 272 | `MoneyAccountService` (206), `MoneyLedger` (66) |
| `Features/Dashboard/` | 3 | 265 | `DashboardService`, `DashboardShopState` ومؤشرات الفترة والمقارنة |
| `Features/Warranty/` | 2 | 223 | `WarrantyService` (175), `WarrantyRegistry` (48) |
| `Features/Invoicing/` | 3 | 187 | `InvoiceService` (127), `QuoteService` (31), `InvoiceRegistry` (29) |
| `Features/Coupons/` | 2 | 162 | إدارة وتطبيق كوبونات الخصم |
| `Features/Export/` | 1 | 124 | `RetailExportService` (مجموعات بيانات التصدير) |
| `Features/StockImport/` | 1 | 94 | `StockImportService` (استيراد الرصيد الافتتاحي من Excel) |
| `Features/Customers/` | 1 | 70 | قراءة سجل المبيعات والضمانات والكوبونات للعميل |
| `Features/Reset/` + جذر الموديول | 4 | 146 | `RetailDataReset`, `RetailModule`, `RetailAuditRestore`, `.csproj` |

---

## 4. تفصيل طبقة `Host` (`src/Host/HardwareStore.Api` — 127 ملفًا، 11,168 سطرًا، 376 نقطة API)

| الفئة في `Host` | الملفات | الأسطر | عدد نقاط API | الدور الوظيفي |
|---|---:|---:|---:|---|
| `Retail/` | 25 | 2,199 | 135 | نقاط API للـ Retail + `StoreChanges` (SSE) + `StoreReadCache` + `ScheduledChangesJob` + `OrderEmails` + `DashboardComposer` + `InvoiceDocuments` + `RecurringExpenseJob` + `ReservationExpiryJob` |
| `Preview*` (تطوير فقط) | 8 | 1,284 | 2 | بذور البيانات التجريبية وقراءة كود الإيميل في Development فقط |
| `ApiErrors/` + `ProblemDetailsExceptionHandler` | 4 | 949 | 0 | خريطة الأخطاء الموحدة RFC 9457 ProblemDetails |
| `Backups/` | 13 | 778 | 7 | النسخ الاحتياطي، `BackupJob`، `RestoreDrill`، تصفير البيانات (`DataResetService`)، والاتصالات |
| `Builder/` | 10 | 631 | 18 | تنسيق PC Builder + المجتمع + `BuildViewFlushJob` |
| Identity & Auth Endpoints | 9 | 947 | 47 | Login OTP, Google, Sessions, CurrentUser, Governance, Administration, Addresses, Avatar, Step-Up + `IdentityRateLimiting` |
| Catalog & Reviews & ContentMedia Endpoints | 6 | 705 | 46 | منتجات، أقسام، ماركات، تقييمات، وسائط محتوى |
| Content, Banners, Offers, Storefront Endpoints | 4 | 720 | 57 | مقالات، FAQ، سياسات، بانرات، عروض، إعدادات، محرر المتجر |
| `ScannerBridge*` | 2 | 321 | 5 | جسر الماسح الضوئي المؤقت من الهاتف للكمبيوتر (256-bit CSPRNG) |
| `Requests/` + `RequestEndpoints` | 4 | 250 | 16 | صندوق الطلبات، `BackInStockJob`، تحويل بيع/بدل إلى شراء |
| `Audit/` + `AuditEndpoints` | 3 | 249 | 7 | استعلام سجل النشاط بالأيام والشهور + استرجاع القيم |
| `Media/` | 4 | 235 | 0 | مصدر العلامة المائية، `WatermarkReapply`، وخدمة الوسائط الخاصة |
| `Purchasing/` + `PurchasingEndpoints` | 5 | 333 | 14 | تنسيق استلام المشتريات، سداد المورد، مرتجع المورد، وشراء قطعة لتجميعة |
| `Customers/` + `CustomerEndpoints` | 4 | 220 | 8 | تجميع ملف العميل 360 + دمج الحسابات + View-As |
| `Trash/` + `Export/` | 7 | 243 | 4 | سلة المهملات + `TrashPurgeJob` + تشغيل التصدير |
| `Program.cs`, `OpenApi/`, `DatabaseMigrator`, `InventoryEndpoints`, `AccountEngagement`, `AdminBadge`, `Staff`, أخرى | 17 | 1,144 | 10 | تكوين التطبيق، OpenAPI 3.1، تشغيل الترحيلات، مخازن `Inventory` القديمة (4 نقاط)، المفضلة والجرس (7 نقاط في `AccountEngagement` ضمن الحسبة أعلاه)، وشارات الأدمن |

---

## 5. ملخص الواجهة الأمامية (`apps/web` — 880 ملف إنتاج، 73,991 سطرًا)

- **المسارات (`src/app/` — 105 ملفات، 5,935 سطرًا):**
  - **المتجر العام والحساب (`(store)/`):** 31 صفحة (`/`، `/products`، `/p/[slug]`، `/builds`، `/builds/[code]`، `/builder`، `/builder/quote`، `/customer-builds`، `/b/[token]`، `/offers`، `/cart`، `/checkout`، `/checkout/success`، `/t/[token]`، `/i/[token]`، `/warranty`، `/services`، `/faq`، `/feedback`، `/policies/[kind]`، `/login`، و9 صفحات تحت `/account/*`).
  - **لوحة التحكم (`/admin/*`):** 33 صفحة إدارية تغطي كل أقسام الـ ERP والنظام.
  - **مسارات متخصصة:** `/cashier` (بيئة الكاشير المعزولة)، `/scan/[token]` (ماسح الهاتف)، `/store-preview` (معاينة المحرر معزولة الأصل)، `/kit` (استعراض المكونات).
- **المكونات (`src/components/`):** 103 ملفات إنتاج (8,194 سطرًا) مبنية على نظام التصميم الموحّد `components/ds/`.
- **ميزات الواجهة (`src/features/`):**
  - ميزات المتجر والعميل: `builder` (4,414 LOC)، `account` (2,200)، `checkout` (2,033)، `catalog` (1,375)، `product` (1,180)، `home` (1,081)، `cart` (802)، `builds` (772)، `invoice` (476)، `tracking` (462)، `auth` (455)، `services` (434)، `notifications` (329)، `warranty` (265)، `requests` (258)، `feedback` (224)، `favourites` (215)، `community` (197)، `policies` (154)، `scanner` (96)، `faq` (92).
  - ميزات الإدارة والكاشير (33 مجلدًا): أبرزها `admin/kit` (3,300)، `admin/inventory` (2,751)، `admin/settings` (2,386)، `admin/purchases` (2,321)، `admin/orders` (2,236)، `admin/builds` (1,812)، `admin/pos` (1,705)، `admin/audit` (1,641)، `admin/aftersales` (1,406)، `admin/banners` (1,371)، `admin/system` (1,371)، `admin/customizer` (1,284)، `admin/stock` (1,208)، `admin/users` (1,195)، `admin/offers` (1,019)، `admin/partners` (1,008 — مقفول بـ `PARTNERS_ENABLED = false`)، `admin/categories` (948)، `admin/cashier` (874)، `admin/requests` (836)، `admin/articles` (834)، `admin/customers` (809)، `admin/dashboard` (773)، `admin/expenses` (727)، `admin/stocktake` (661)، `admin/payroll` (589)، `admin/faq` (509)، `admin/suppliers` (477)، `admin/policies` (442)، `admin/accounts` (413)، `admin/brands` (397)، `admin/coupons` (393)، `admin/palette` (382)، `admin/stock-import` (194)، `admin/customer-builds` (156)، `admin/badges` (94).
- **المكتبات الداخلية (`src/lib/`):** 42 ملفًا (2,699 سطرًا) تشمل `security/csp.ts`, `storefront.ts`, تنسيق الأرقام واللغات والـ API.

---

## 6. موديولات ووظائف غير مبنية (لعدم الافتراض)

1. **`Messaging` (موديول مستقل):** مذكور كـ "to build" في `docs/02-architecture.md`؛ حاليًا يعيش البريد والـ Outbox داخل `Identity` (`IdentityEmailOutbox.cs`, `EmailLayout.cs`, `SmtpEmailProvider.cs`)، وقوالب واتساب تعمل بروابط `wa.me` يدوية.
2. **بوابة الدفع الإلكتروني بالبطاقات (Paymob / Fawry):** مصممة فقط في `docs/06-operations.md` وغير منفذة في الكود.
3. **طبقات ولاء العملاء (Customer Tiers):** موصوفة في `docs/01-business.md` §10 و`docs/05-roadmap.md` كميزة مستقبلية، ولا يوجد لها كيانات أو منطق في الكود الخلفي.
4. **ورشة الصيانة / تذاكر RMA المستقلة:** لا يوجد نظام تذاكر فحص وإصلاح وقطع غيار للعملاء؛ الموجود فعليًا هو نوع طلب `Service -> Maintenance` داخل صندوق الطلبات (`customer_requests`) + وضع صيانة الموقع (`MaintenanceMode`).
