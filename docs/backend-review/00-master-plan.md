# الخطة الرئيسية للمراجعة الهندسية النهائية — Mohamed Ali Computer Store

- **المرحلة الحالية:** Phase 00 — الجرد الهندسي وبناء مرجعية المراجعة (`REVIEWED` — توثيق وجرد ساكن فقط، دون تشغيل اختبارات أو تعديل كود).
- **تاريخ التوثيق:** 2026-12-18
- **الفرع الحالي في Git:** `codex/fix-store-delivery` (آخر التزام: `a0b2fe1` + `57` ملفًا معدّلًا و`12` مسارًا جديدًا غير ملتزم بها من أعمال Codex وNeon — محفوظة بالكامل دون أي مساس).

---

## 1. قواعد وضوابط المراجعة

1. **حفظ الأعمال القائمة:** يُحظر استبدال أو مسح أي تعديل قائم من أعمال Codex أو Neon على الفرع الحالي.
2. **صفر افتراض أو اختراع:** لا يُفترض وجود ميزة غير موجودة فعليًا في الكود أو التوثيق المعتمد، ولا تُخترع أي قاعدة تجارية؛ أي قرار تجاري ناقص يُسجَّل في `06-decisions-required.md` ويُرفع للمالك.
3. **المرجع التجاري والهندسي:** `AGENTS.md` و`docs/01-business.md` هما المرجع الحاكم؛ أي كود يخالف `docs/01-business.md` يُسجَّل كعيب وظيفي.
4. **نظام الحالات المعتمد:**
   - `NOT STARTED` · `IN PROGRESS` · `REVIEWED` · `NEEDS DECISION` · `FIXED` · `VERIFIED` · `BLOCKED`
   - **شرط الاعتماد:** لا تُنقَل أي مرحلة أو موديول إلى `VERIFIED` إلا بدليل اختبار فعلي موثق ومفصول عن المراجعة الساكنة للكود.
5. **نطاق Phase 00 فقط:** جرد ساكن وتوثيق شامل دون تعديل كود، دون نشر، دون تعديل قاعدة بيانات، ودون تشغيل اختبارات على بيئة التشغيل.

---

## 2. مصفوفة تغطية المجالات المطلوبة (الوضع الفعلي في المشروع)

قبل جدولة المراحل، يوضح الجدول التالي الوضع الفعلي لكل مجال ذُكر في نطاق المراجعة النهائية بناءً على الجرد الفعلي للكود والتوثيق (دون افتراض وجود وظائف غير مبنية):

| # | المجال الوظيفي | الحالة الفعلية في المشروع | الموديول / المسار الفعلي | المرحلة المخصصة |
|---|---|---|---|---|
| 1 | المنتجات والكتالوج والأقسام والمواصفات | **موجود ونشط** | `src/Modules/Catalog` + `Host/CatalogEndpoints.*` | Phase 02 |
| 2 | المشتريات والاستلام | **موجود ونشط** | `src/Modules/Purchasing` + `Host/Purchasing/*` | Phase 03 |
| 3 | الموردون (الملف المالي ومرتجع المورد) | **موجود ونشط** | `Purchasing/Features/Sellers` + `Retail/Sales/SupplierReturnService` | Phase 03 |
| 4 | المخزون والوحدات والجرد الفعلي | **موجود ونشط** (+ موديول `Inventory` قديم للمخازن قيد القرار) | `Retail/StockItems`, `Retail/Inventory`, `Retail/StockImport`, `Modules/Inventory` | Phase 02 / 04 |
| 5 | الأسعار وشروط التسعير و`MaxDisplayedCount` | **موجود ونشط** | `Retail/StockItems`, `Retail/Sales/OrderDrafting`, `Storefront/Settings` | Phase 04 / 05 |
| 6 | العروض والكوبونات | **موجود ونشط** (تناقض توثيق في Decision 49 يحتاج توحيد) | `Storefront/Offers.cs` + `Retail/Features/Coupons` | Phase 05 |
| 7 | السلة (Cart) | **موجود ونشط** (عميل فقط `localStorage` مع تحديث لحظي من الـ API) | `apps/web/src/features/cart` + `StoreItemService` | Phase 05 |
| 8 | الطلبات والحجز والتتبع | **موجود ونشط** | `Retail/Features/Sales/*` + `Host/Retail/RetailEndpoints.Sales.cs` | Phase 06 |
| 9 | الشحن وأسعار المحافظات والعربون | **موجود ونشط** | `Storefront/Settings` + `Retail/Domain/OrderRules` + `Common/EgyptGovernorates` | Phase 06 |
| 10 | المدفوعات (يدوي أونلاين + POS) | **موجود للقنوات اليدوية فقط** (بوابة الدفع بالبطاقات Paymob/Fawry **مصممة فقط وغير مبنية**) | `Retail/Sales/OrderPaymentService` + `Retail/Money` | Phase 07 |
| 11 | الكاشير ونقطة البيع (POS) وقارئ الباركود | **موجود ونشط** (`/cashier` المستقل + `ScannerBridgeService`) | `Retail/Sales/PosService` + `Host/ScannerBridgeService` + `apps/web/.../pos,cashier` | Phase 07 |
| 12 | المرتجعات (البيع / اليدوي / المورد) | **موجود ونشط** | `Retail/Sales/ReturnService`, `SupplierReturnService` | Phase 03 / 07 |
| 13 | الضمان (تسجيل / بحث / مد / إلغاء) | **موجود ونشط إداريًا** (مخفي عن العميل افتراضيًا بمفتاح إعدادات) | `Retail/Features/Warranty` + `Retail/Domain/WarrantyRules` | Phase 08 |
| 14 | الصيانة | **موجود جزئيًا بصورتين:** (أ) **وضع صيانة الموقع** + دور `Tester`، (ب) **حجز خدمة صيانة** ضمن `customer_requests` (`Service -> Maintenance`). **لا يوجد موديول ورشة صيانة/تذاكر RMA مستقل.** | `Storefront/Settings` (`MaintenanceMode`) + `Storefront/Requests` (`Service/Maintenance`) | Phase 10 / 11 |
| 15 | الخزنة والحسابات المالية | **موجود ونشط** (نقدي، InstaPay، محفظة، بنكي — دفتر قيود غير قابل للتعديل) | `Retail/Features/Money` + `Retail/Domain/MoneyRules` | Phase 09 |
| 16 | التسويات (مورد / جرد / شركاء / تحويلات) | **موجود ونشط** (واجهة الشركاء متوقفة مؤقتًا عبر `PARTNERS_ENABLED = false`) | `Retail/Inventory/StocktakeService`, `Retail/Partners`, `Retail/Money`, `SupplierReturnService` | Phase 04 / 09 |
| 17 | المصروفات (مباشرة / عامة / متكررة / شريك) | **موجود ونشط** | `Retail/Features/Financials/Expense*`, `RecurringExpense*` + `Host/Retail/RecurringExpenseJob` | Phase 09 |
| 18 | الموظفون والأدوار والصلاحيات | **موجود ونشط** | `Modules/Identity` + `Host/Staff` + `Host/IdentityAdministrationEndpoints` | Phase 01 |
| 19 | المرتبات (Payroll) | **موجود ونشط** | `Retail/Features/Financials/StaffPayrollService` + `RetailEndpoints.Payroll` | Phase 09 |
| 20 | الفواتير الإلكترونية وعروض الأسعار | **موجود ونشط** (بيانات من الخادم + عرض وطباعة وQR في الواجهة) | `Retail/Features/Invoicing` + `Host/Retail/InvoiceDocuments` + `apps/web/.../invoice` | Phase 08 |
| 21 | العملاء (360 / دمج / قائمة سوداء / مفضلة / تنبيهات / طلبات) | **موجود ونشط** (**طبقات الولاء/Tiers غير مبنية بالكود**؛ التقييمات مقفولة افتراضيًا) | `Identity/Customers`, `Host/Customers`, `Retail/Customers`, `Retail/Sales/BlacklistService`, `Storefront/Requests,Favourites,Notifications`, `Catalog/Reviews` | Phase 10 |
| 22 | التقارير ولوحة التحكم والتصدير | **موجود ونشط** (Dashboard + BusinessReport + Excel/CSV/XML + A4 PDF) | `Retail/Dashboard`, `Retail/Financials/BusinessReportService`, `Retail/Export`, `Common/Export`, `Host/Export` | Phase 11 |
| 23 | PC Builder (التوافق والطاقة والبدائل والمجتمع) | **موجود ونشط** (شهد أحدث تعديلات Codex وNeon) | `Modules/PcBuilder` + `Host/Builder` + `Retail/StockItems/BuilderItemService` + `apps/web/features/builder` | Phase 05 |
| 24 | إدارة المحتوى والبانرات والمحرر والإعدادات | **موجود ونشط** (مقالات، FAQ، سياسات، بانرات، Customizer مع معاينة معزولة) | `Modules/Storefront` + `Host/ContentEndpoints,BannerEndpoints,StorefrontEndpoints` + `Catalog/ContentMedia*` | Phase 11 |
| 25 | المزامنة اللحظية والتخزين المؤقت والمهام الخلفية | **موجود ونشط** (SSE + Revision Cache + 9 Background Jobs؛ ملاحظة تعدد الخوادم مفتوحة) | `Host/Retail/StoreChanges`, `StoreReadCache`, `ScheduledChangesJob` + `apps/web` SSE hooks | Phase 12 |
| 26 | الأداء والفهرسة واختبار الحمل | **موجود جزئيًا** (تحسينات المرحلة 1 منفذة؛ قياس الحمل فوق 24 ألف منتج مفتوح) | DB Migrations/Indexes + `StoreReadCache` + `docs/performance-phase-1.md` | Phase 12 |
| 27 | سلامة البيانات (القيود، التزامن، سلة المهملات، التصفير) | **موجود ونشط** (`FOR UPDATE`, `RowVersion`, `DeleteBehavior.Restrict`, Trash 30d, 5-section Reset) | `Common/Trash,Reset` + `Host/Trash` + `Host/Backups/DataReset*` + Module `Persistence` | Phase 12 |
| 28 | النسخ الاحتياطي وتجربة الاستعادة | **موجود ونشط** (يومي 3 ص القاهرة + Drill + حذف بالـ Step-Up + `offsite-backup.sh`) | `Host/Backups/*` + `Auditing/BackupRuns` + `deploy/offsite-backup.sh` | Phase 12 |
| 29 | الضوابط الدفاعية والأمنية وسجل النشاط | **موجود ونشط** (Cookie `__Host-`, CSRF, 49×386 RBAC, Step-Up, Rate Limits, CSP, Append-Only Audit) | `Common/Audit`, `Modules/Auditing`, `Identity`, `Host/IdentityRateLimiting`, `apps/web/lib/security`, `deploy/nginx` | Phase 01 / 12 |

---

## 3. خطة المراجعة المرحلية التفصيلية (Phase 00 → Phase 12)

صُمّمت المراحل بحيث تبدأ بالأسس العابرة للموديولات (الصلاحيات، الأخطاء، السجل، الحدود المعمارية)، ثم تسير بتسلسل دورة البضاعة والمال (كتالوج ← شراء ← مخزون وتجميعات ← تسعير وعروض ومجمّع ← طلبات وشحن ← كاشير ومدفوعات ومرتجعات ← ضمان وفواتير ← خزنة ومصروفات ورواتب وشركاء)، وتنتهي بالعملاء والمحتوى والتقارير والتشغيل والأمن.

| المرحلة | النطاق الوظيفي | الموديولات والمسارات المستهدفة | الاعتمادية | الأولوية |
|---|---|---|---|---|
| **Phase 00** | الجرد الهندسي والتوثيق المرجعي الشامل | كل المشروع (ساكن فقط) → `docs/backend-review/*` | — | مكتملة التوثيق (`REVIEWED`) |
| **Phase 01** | الأسس المعمارية والهوية والموظفون والصلاحيات والـ Step-Up وسجل النشاط | `Common/*`, `Modules/Identity`, `Modules/Auditing`, `Host` (Auth/CSRF/Errors/RateLimit/Audit/Staff) | Phase 00 | **حرجة — أول مرحلة مقترحة** |
| **Phase 02** | الكتالوج والأقسام والمواصفات والوسائط والعلامة المائية وحسم موديول المخازن | `Modules/Catalog`, `Modules/Inventory` (قرار إبقاء/حذف), `Host/CatalogEndpoints.*`, `Host/Media/*` | Phase 01 | عالية |
| **Phase 03** | المشتريات والموردون والاستلام واستيراد الإكسل ومرتجعات الموردين | `Modules/Purchasing`, `Host/Purchasing/*`, `Retail/StockImport`, `Retail/Sales/SupplierReturnService` | Phase 02 | حرجة (مصدر التكلفة والمخزون) |
| **Phase 04** | المخزون والوحدات والحد الأقصى للعرض والجرد الفعلي والتجميعات الجاهزة | `Retail/StockItems`, `Retail/Inventory`, `Retail/Assemblies`, `Host/ScannerBridgeService` | Phase 03 | حرجة |
| **Phase 05** | التسعير والعروض والكوبونات والسلة وPC Builder | `Storefront/Offers.cs`, `Retail/Coupons`, `Modules/PcBuilder`, `Host/Builder/*`, `apps/web/features/cart,builder` | Phase 04 | عالية |
| **Phase 06** | الطلبات الأونلاين والحجز الذري والشحن والعربون والتتبع والإيميلات | `Retail/Sales` (Order/Drafting/Status/Allocator/Fulfillment/Tracking), `Host/Retail/OrderEmails` | Phase 05 | حرجة |
| **Phase 07** | الكاشير (POS) والمدفوعات ومرتجعات البيع والفحص | `Retail/Sales` (PosService/Payment/Return), `Host/Retail/RetailEndpoints.Sales`, `apps/web/.../pos,cashier` | Phase 06 | حرجة |
| **Phase 08** | الضمان والفواتير الإلكترونية وعروض الأسعار | `Retail/Warranty`, `Retail/Invoicing`, `Host/Retail/InvoiceDocuments`, `apps/web/.../invoice,warranty` | Phase 06 / 07 | عالية |
| **Phase 09** | الخزنة والحسابات المالية والمصروفات والمرتبات والشركاء والتسويات المالية | `Retail/Money`, `Retail/Financials`, `Retail/Partners`, `Host/Retail/RecurringExpenseJob` | Phase 03 / 07 | حرجة (المطابقة المالية) |
| **Phase 10** | العملاء (360 والدمج والقائمة السوداء) وصندوق الطلبات (شامل الصيانة وبلغني) والمفضلة والتنبيهات والتقييمات | `Identity/Customers`, `Host/Customers`, `Retail/Customers,Blacklist`, `Storefront/Requests,Favourites,Notifications`, `Catalog/Reviews` | Phase 06 / 08 | متوسطة–عالية |
| **Phase 11** | إدارة المحتوى والبانرات ومحرر الواجهة والإعدادات والداشبورد والتقارير والتصدير | `Storefront/Content,Banners,Layout,Settings`, `Retail/Dashboard,Export,BusinessReport`, `Common/Export`, `Host/Export` | Phase 09 / 10 | متوسطة–عالية |
| **Phase 12** | المزامنة اللحظية والأداء وسلامة البيانات وسلة المهملات والتصفير والنسخ الاحتياطي والضوابط الدفاعية | `Host/Retail/StoreChanges,StoreReadCache,ScheduledChangesJob`, `Host/Backups/*`, `Host/Trash/*`, `deploy/*`, `apps/web/lib/security` | Phase 01–11 | حرجة (بوابة الإطلاق) |

---

## 4. أول مرحلة مقترحة للمراجعة التفصيلية

**المقترح:** البدء بـ **Phase 01 (الأسس المعمارية والهوية والصلاحيات والـ Step-Up وسجل النشاط)**، للأسباب التالية:
1. كل مسارات الـ API الـ `376` في المشروع تقع في `Host` وتعتمد مركزيًا على `Identity` (`RequirePermission`, `RequireStepUp`, `HttpContextUserExtensions`), و`Common` (`AppException`, `AuditSaveChangesInterceptor`, `TimeProvider`, `BusinessDay`)، و`Auditing`.
2. أي ثغرة أو خلل في طبقة التفويض أو التقاط سجل النشاط أو عزل الأخطاء سيؤثر تلقائيًا على المراحل 02–12.
3. حجمها محدود ومنضبط (`~10,000` سطر كود عبر `Common` + `Identity` + `Auditing` + طبقة الأمن في `Host`) وتنتج أساسًا موثقًا يُبنى عليه تدقيق المال والمخزون في المراحل التالية.

---

## 5. ملحق تحديث المالك المعتمد (2026-12-18 — `DEC-01`–`DEC-11` والمتطلبات المستقبلية `FUT-01`–`FUT-06`)

> اعتمد المالك رسميًا جميع القرارات `DEC-01` إلى `DEC-11` وفق [`docs/08-codex-neon-delivery-plan.md`](../08-codex-neon-delivery-plan.md) و[`docs/backend-review/06-decisions-required.md`](06-decisions-required.md)، وأضاف `6` متطلبات مستقبلية تُراعى معماريًا وتُوزَّع على المراحل التالية دون تنفيذها جميعًا الآن:

| المرحلة | القرارات المعتمدة المرتبطة | المتطلبات المستقبلية المُجدوَلَة فيها |
|---|---|---|
| **Phase 01 (متابعة)** | `DEC-03` (توثيق ملكية الجداول و`Auditing`), `DEC-08` (فصل حدود `Step-Up`), `DEC-09` (`P01-BUG-03` التصنيف التراكمي للأشخاص), `DEC-10` | **`FUT-02`** (الموظفون والأدوار والصلاحيات الديناميكية واختبار كل صلاحية مع Codex `A01, A05, A12`) |
| **Phase 02 (الحالية)** | **`DEC-01`** (تعطيل دليل المخازن القديم بمفتاح ميزة بلا حذف جداول/بيانات)، **`DEC-11`** (استقلال `CatalogProduct`، `/products/paged`، علامة مائية لصور المنتجات التجارية، تعليق وتقييد `media-audit/cleanup` بالمالك و`Step-Up` والمعاينة المسبقة) | **`FUT-05` (تهيئة معمارية فقط الآن):** إبقاء `ICatalogMediaStorage` قابلاً للتبديل + `Catalog:Media:Provider` + تصنيف فئات الوسائط `CatalogMediaCategory` لفصل صور المنتجات عن باقي الوسائط استعدادًا لـ R2 في Phase 12 |
| **Phase 03** | `DEC-06` (إزالة المراجع غير المستخدمة في `Purchasing.csproj`), `DEC-09` | **`FUT-01`** (البيع للمورد كعميل أيضًا — جانب المورد والمشتريات ومنع تكرار الشخص) |
| **Phase 04** | `DEC-01` (تأكيد استمرار مخزون البيع الفعلي دون اعتماد على `Modules/Inventory`) | — |
| **Phase 05** | `DEC-02` (توحيد توثيق العروض وتثبيت حقول العرض في سطر الطلب)، `DEC-06` (إعادة تسعير السلة عند فقد شرط الباقة) | — |
| **Phase 07** | `DEC-02` (مطابقة المرتجعات والتحليلات للعروض)، `DEC-04` (تأجيل بوابات البطاقات) | **`FUT-01`** (اختيار المورد كعميل من الكاشير وفصل البيع والمرتجع عن المشتريات) |
| **Phase 09** | `DEC-06` (إبقاء الشركاء مخفيين مع اختبار الخلفية)، `DEC-09` | **`FUT-01`** (كشوف الطرفين والتقارير؛ لا مقاصة تلقائية دون قرار) |
| **Phase 10** | `DEC-04` (تأجيل الورشة الكاملة وطبقات الولاء)، `DEC-09` | **`FUT-01`** (ملف الشخص الموحّد)، **`FUT-04`** (الشكاوى والاقتراحات — فصل مشكلة/شكوى/اقتراح ومرجع المتابعة مع `customer_requests`) |
| **Phase 11** | `DEC-04` (تأجيل `Messaging` المستقل)، `DEC-11` (مكتبة الوسائط بالمحرر مع Codex `A06`) | **`FUT-04`** (مدخل واضح وتنويه قابل للإخفاء مع Codex `A08, A09`)، وتنسيق **`FUT-05`** لإعدادات العلامة المائية للمنتجات وحدها |
| **Phase 12** | `DEC-05` (نقطة حفظ ومراجعة قبل النشر)، `DEC-07` (VPS واحد + قياس `25k/100k` منتج و`100..1000` مستخدم)، `DEC-08` (محاكاة `Step-Up`)، `DEC-10` (سياسة الاحتفاظ)، `DEC-11` | **`FUT-05`** (مزود Cloudflare R2 ونقل تجريبي مع خطة رجوع لـ Local)، **`FUT-06`** (وجهة R2 خاصة مستقلة للنسخ المشفرة واستعادة معزولة؛ اقتراح `04:00` القاهرة قيد التثبيت) |
| **طلب تغيير مستقل (`CR`)** | — | **`FUT-03`** (إنشاء حساب بالاسم/الهاتف/البريد/كلمة المرور واستعادة كلمة المرور — يتعارض مع `AGENTS.md` ويُحسم نطاقه وترحيله وتحديث التعليمات في طلب تغيير مستقل؛ لا تعديل مصادقة في Phase 02) |
