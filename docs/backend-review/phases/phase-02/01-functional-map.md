# الخريطة الوظيفية التفصيلية — Phase 02: الكتالوج والأقسام والمواصفات والمنتجات والصور والعلامة المائية

- **تاريخ الإعداد:** 2026-12-18
- **النطاق:** `src/Modules/Catalog/*` (عدا `Reviews.cs` المؤجل لـ Phase 10)، `src/Host/HardwareStore.Api/CatalogEndpoints*.cs`، `ContentMediaEndpoints.cs`، `RetailMediaReferenceGuard.cs`، `Host/Media/*` (`MediaWatermarkSource`, `PrivateMediaResults`, `WatermarkReapply`, `StockPhotoCopy`)، `Host/Retail/CatalogPriceOptionSource.cs`، `Common.Domain/ModelName.cs`، وحصر الحالة القائمة لـ `src/Modules/Inventory/*` + `Host/InventoryEndpoints.cs` (**تحت `DEC-01` المعلّق دون أي حذف أو تعديل**).
- **الحالة:** `REVIEWED` (توثيق ومراجعة ساكنة لمرحلة Mapping فقط — `0` تعديلات كود، `0` تعديلات قاعدة بيانات، `0` تشغيل اختبارات في هذه الخطوة، `0` Commit/Push/Deploy؛ كافة أعمال Codex وNeon محفوظة بالكامل).
- **المرجع الحاكم:** `AGENTS.md`، `docs/01-business.md` (§2 و§3)، `docs/02-architecture.md` (§2 و§4 و§8 القرارات 14 و17 و18 و33 و34 و36 و50)، `docs/03-security.md`، `docs/04-engineering-standards.md`.
- **تنبيه منهجي:** كل فقرة تميّز صراحةً بين `[قاعدة موثقة]`، `[سلوك موجود في التنفيذ]`، `[قرار تجاري غير محدد]`، و`[اقتراح تحسين]`.

---

## فهرس العمليات التجارية في Phase 02

| الرمز | العملية التجارية | الموديول / المكونات الرئيسية |
|---|---|---|
| **P02-01** | تأسيس وبذر الكتالوج الأساسي ومواصفاته ومقاعد المجمّع (`Base Catalog Seeding`) | `Catalog/Domain/BaseCatalog`, `BaseCategorySpecs`, `Features/Taxonomy/BaseCatalogSeeder`, `Host/DatabaseMigrator` |
| **P02-02** | إدارة شجرة الأقسام والتصنيفات والترتيب اليدوي وشروط التسعير ومسمياتها والأيقونات | `Catalog/Features/Taxonomy/TaxonomyService`, `TaxonomyOrderService`, `CategoryHierarchy`, `CategoryPriceRules`, `Domain/CategoryIcons`, `CatalogCategoryPolicy`, `Host/CatalogEndpoints.Taxonomy`, `Host/Retail/CatalogPriceOptionSource` |
| **P02-03** | إدارة الماركات واقتراحات ربط الماركة بالأقسام والترتيب اليدوي | `Catalog/Features/Taxonomy/TaxonomyService`, `TaxonomyOrderService`, `Domain/CatalogOrdering`, `CatalogBrandCategory` |
| **P02-04** | مخطط مواصفات الأقسام والوراثة الشجرية والتحقق من مواصفات القطع | `Catalog/Domain/CategorySpecSchema`, `Features/Taxonomy/CategorySpecService`, `CategorySpecDefinitionsMapping` |
| **P02-05** | إدارة منتجات الكتالوج المرجعية وتوحيد الأسماء والبحث العام والاقتراحات | `Catalog/Features/Products/ProductManagementService`, `ProductSearchService`, `ProductDetailQuery`, `Common.Domain/ModelName`, `Host/CatalogEndpoints.Products`, `CatalogEndpoints.Public` |
| **P02-06** | معالجة وتخزين وتقديم الصور والوسائط العامة والخاصة | `Catalog/CatalogMediaStorage` (`SkiaCatalogImageProcessor`, `LocalCatalogMediaStorage`), `CatalogMediaKeys`, `Host/CatalogEndpoints.Public.GetMediaAsync`, `Host/Media/PrivateMediaResults` |
| **P02-07** | العلامة المائية التلقائية وإعادة التطبيق من الأصل ونسخ صور القطع | `Catalog/WatermarkPlacement`, `Storefront/Domain/Settings/StoreLogos,WatermarkSettings`, `Host/Media/MediaWatermarkSource`, `WatermarkReapply` (`Service`/`Job`/`CliCommand`), `StockPhotoCopy` |
| **P02-08** | صور الأقسام وشعارات الماركات وصور منتجات الكتالوج ومكتبة وسائط المحتوى وسلة المهملات | `Catalog/Features/Taxonomy/TaxonomyImageService`, `Products/ProductImageService`, `ContentMediaService`, `ContentMediaTrashSource`, `ContentMediaDataReset`, `Host/ContentMediaEndpoints` |
| **P02-09** | تدقيق الوسائط وتنظيف الملفات اليتيمة وحراس المراجع عبر الموديولات | `Catalog/CatalogMediaMaintenanceService`, `IMediaReferenceGuard`, `Host/RetailMediaReferenceGuard` |
| **P02-10** | موديول المخازن القديم (`Warehouses` — **معلّق تحت `DEC-01`**) | `Modules/Inventory/*`, `Host/InventoryEndpoints` |

---

## P02-01: تأسيس وبذر الكتالوج الأساسي (`Base Catalog Seeding`)

1. **الهدف التجاري:** تزويد المتجر عند بدء التشغيل بشجرة أقسام أساسية جاهزة (`12` قسمًا: 10 رئيسية + `Intel`/`AMD` تحت المعالجات)، و`49` ماركة هاردوير، ومواصفات قياسية مبدئية (`9` أقسام)، ومقاعد PC Builder (`8` مقاعد) دون فرضها على ما يعدّله المالك لاحقًا. `[قاعدة موثقة — docs/01-business.md §3, BaseCatalog.cs]`
2. **المستخدم المسؤول عنها:** النظام تلقائيًا عقب تنفيذ الترحيلات عبر `DatabaseMigrator.MigrateAllAsync` (`--migrate`). `[سلوك موجود في التنفيذ]`
3. **البيانات المطلوبة:** قوائم ثابتة داخل `BaseCatalog` و`BaseCategorySpecs` + توقيت `TimeProvider.System.GetUtcNow()`.
4. **شروط بدء العملية:** إتمام ترحيلات جميع الـ `DbContext` الثمانية بنجاح في `DatabaseMigrator`.
5. **خطوات التنفيذ الطبيعية (`BaseCatalogSeeder.SeedAsync`):**
   1. `RenameCategoriesAsync`: يطبق `BaseCatalog.Renames` (`cases`: `"كيسات" → "كيس"`) فقط إذا لم يُعدّل المالك الاسم الأصلي.
   2. `SeedCategoriesAsync`: يضيف الأقسام الناقصة فقط (المطابقة بالـ `Slug` أو بالاسم مع نفس الأب) مع `SortOrder` متسلسل.
   3. `SeedBrandsAsync`: يضيف الماركات الـ `49` الناقصة فقط (مطابقة `Slug` أو `Name`).
   4. `SeedSpecsAsync`: يمنح الأقسام الـ `9` مواصفات البداية إذا كانت `SpecDefinitions.Count == 0`، أو يرقّي القائمة الأولى فقط إذا لم يُعدّلها المالك (`BaseCategorySpecs.Upgrade`).
   5. `SeedBuilderSlotsAsync`: يضبط `Code` و`ShowInBuilder = true` للـ `8` مقاعد (`CPU, BOARD, RAM, GPU, SSD, PSU, CASE, COOL`) فقط إذا لم يكن لأي قسم في DB كود مجمّع أو `ShowInBuilder` مسبقًا (لا يُبذر `FAN` — القرار 51).
   6. `FillEnglishNamesAsync`: يملأ `NameEn` للأقسام التي ما زالت `NameEn == null` دون المساس بما كتبه المالك.
6. **الحالات المسموح بها حسب قواعد العمل:** عملية idempotent بالكامل؛ لا تحذف ولا تستبدل ما عدّله المالك. `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** إدراج/تحديث في `categories` و`brands` (وتُشغّل عبر `CatalogDbContext` مباشر في `DatabaseMigrator` خارج `AuditSaveChangesInterceptor`).
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** يوفّر الأقسام والماركات ومخطط المواصفات ومقاعد المجمّع لتسجيل المشتريات والقطع.
10. **التأثير على التقارير:** لا يوجد مباشرًا (تظهر الأقسام لاحقًا في تجميعات الداشبورد).
11. **التأثير على الموديولات الأخرى:** `Retail` (قطع المخزون وفلاتر المتجر) و`PcBuilder` (مقاعد التجميع).
12. **الإلغاء والتراجع والاسترداد:** الأقسام والماركات لا تُحذف بل تُعطّل (`IsActive = false`) حتى لا يعود البذر لإضافتها. `[سلوك موجود في التنفيذ]`
13. **الاختبارات الحالية:** `BaseCatalogTests.cs` (`8` اختبارات)، `BaseCategorySpecsTests.cs` (`4` اختبارات).
14. **البيانات أو القرارات التجارية الناقصة:** لا يوجد. `[اقتراح تحسين]`: ملاحظة أن `DatabaseMigrator` يستخدم `CatalogDbContext` دون Interceptor، وهو مناسب لتأسيس النظام، كما أن `FillEnglishNamesAsync` يسبقها `SaveChangesAsync` إضافي.

---

## P02-02: إدارة شجرة الأقسام والترتيب اليدوي وشروط التسعير والأيقونات

1. **الهدف التجاري:** بناء شجرة أقسام متعددة المستويات للعرض والفلترة والتوافق، مع تحديد طرق البيع المسموحة لكل قسم (لوحدها / مع بوردة / مع تجميعة) ومسمياتها المخصصة (عربي/إنجليزي)، وترتيب الأشقاء يدويًا، واختيار أيقونة جاهزة أو صورة. `[قاعدة موثقة — docs/01-business.md §3, docs/02-architecture.md Dec 50]`
2. **المستخدم المسؤول عنها:**
   - عام: `GET /api/v1/catalog/categories` (`.AllowAnonymous()`, `OutputCache("public-catalog")` لمدة 3 ثوانٍ مرتبطة بـ `StoreChanges.CatalogKey`).
   - إداري: `Catalog.View` (`GET /api/v1/admin/catalog/categories`)، `Catalog.ManageTaxonomy` (`POST/PUT /categories`, `PUT /categories/order`).
3. **البيانات المطلوبة:** `Name` (≤160)، `NameEn` (≤160 اختياري)، `Slug` (lowercase + أرقام + شرطات)، `ParentId` اختياري، `Description` (≤2000)، `IconStorageKey` (≤512)، `IconKey` (من 17 مفتاحًا في `CategoryIcons.Keys`)، `SortOrder ≥ 0`، `IsActive`، `Code` (2–16 حرفًا/رقمًا لاتينيًا فريدًا)، `ShowInMenu`، `ShowInBuilder`، `PriceOptions` (`Alone/WithBoard/InBuild` — واحد على الأقل مفعّل)، `PriceLabels` (6 حقول ≤60 حرفًا لكل منها)، و`RowVersion` عند التعديل.
4. **شروط بدء العملية:** تحقق الصلاحية، CSRF، فحص `RowVersion` (`409` عند التعارض)، منع تعيين القسم أبًا لنفسه أو تكوين دورة (`EnsureParentIsAcyclicAsync` داخل معاملة `IsolationLevel.Serializable`)، وتفرد `Slug` و`Code`.
5. **خطوات التنفيذ الطبيعية:**
   - **الحفظ (`SaveCategoryAsync`):** تحقق المدخلات → معاملة `Serializable` → فحص النسخة والدورة وتفرد `Slug`/`Code` → حفظ وتحديث `RowVersion++` → إعادة `CategoryView` مع `IsEffectivelyActive` (نشط وكل آبائه نشطون عبر `CatalogCategoryPolicy`).
   - **العرض العام (`GetPublicCategoriesAsync`):** يقرأ الشجرة النشطة فعليًا فقط، ويحقن `AvailableCount` التراكمي من `StoreItemService.GetAvailableCountsByCategoryAsync`.
   - **الترتيب اليدوي (`ReorderCategoriesAsync`):** يستقبل `ParentId` وقائمة `Ids` لكل الأشقاء تحت هذا الأب دون تكرار أو نقص (`CatalogOrdering.EnsureSameRecords` → `409` عند أي تغير)، ويحدث `SortOrder` ويزيد `RowVersion` للأقسام التي تغير موقعها فقط.
   - **وراثة طرق البيع (`CategoryPriceRules` + `CatalogPriceOptionSource`):** الطفل يرث إيقاف الأب (`AND`)؛ وإن أدى ذلك لإغلاق الطرق الثلاث معًا تسري إعدادات الطفل وحده كي تبقى للقطعة طريقة بيع واحدة على الأقل. الدفع الأونلاين يقرأ `LoadFreshAsync` مباشرة بلا كاش.
6. **الحالات المسموح بها حسب قواعد العمل:** إنشاء/تعديل/إيقاف/تفعيل/نقل أب بلا دورات/ترتيب؛ **لا يوجد حذف قسم** (`DeleteBehavior.Restrict`). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** `categories` + `audit_entries` (عبر `AuditSaveChangesInterceptor`) + نشر `StoreChanges.Area.Catalog | Area.Settings` تلقائيًا من Middleware `Program.cs:231`.
8. **التأثير المالي:** التحكم في طرق البيع المسموحة (`PriceAlone`/`PriceWithBoard`/`PriceInBuild`) يؤثر مباشرةً على خيارات السعر المتاحة للعميل وفي POS.
9. **التأثير على المخزون:** إيقاف قسم يُخفي فروعه ومنتجاته من المتجر العام (`IsEffectivelyActive`).
10. **التأثير على التقارير:** أسماء الأقسام تُستهلك في `DashboardComposer` (`CatalogNames`).
11. **التأثير على الموديولات الأخرى:** `Retail` (`StockItems`, `OrderDrafting` عبر `IPriceOptionSource`), `PcBuilder` (`BuilderCatalogLoader` عبر `ShowInBuilder` و`Code`), `Storefront` (الروابط والفلاتر والبانرات).
12. **الإلغاء والتراجع والاسترداد:** استرجاع الحقول الوصفية من سجل النشاط للمالك + `Step-Up` عبر `CatalogAuditRestore` (**عيب `P02-BUG-07`**: غياب `IconKey` و`PriceLabels` من القائمة البيضاء للاسترجاع).
13. **الاختبارات الحالية:** `CatalogTests.cs`, `CatalogPostgreSqlTests.cs`, `CategoryIconsTests.cs`, `CategoryPriceRulesTests.cs`, `TaxonomyOrderTests.cs`.
14. **البيانات أو القرارات التجارية الناقصة / العيوب:** رُصدت عيوب كود جاهزة للإصلاح (`P02-BUG-05`: `Slug` بحد `200` مقابل عمود `160`؛ `P02-BUG-07`: غياب `IconKey`/`PriceLabels` من `CatalogAuditRestore` وغياب حارس الدورات في `CategoryPriceRules.Effective`؛ `P02-BUG-08`: قبول `IconStorageKey` خام في `SaveCategoryAsync`).

---

## P02-03: إدارة الماركات واقتراحات ربط الماركة بالأقسام والترتيب اليدوي

1. **الهدف التجاري:** إدارة قائمة الماركات وترتيبها يدويًا، وتحديد اقتراحات الأقسام لكل ماركة لتسهيل الاختيار في نماذج الإدارة دون تقييد البيع (`Brand ↔ Category` اقتراح لا قيد صارم — القرار 50). `[قاعدة موثقة]`
2. **المستخدم المسؤول عنها:** عام `GET /api/v1/catalog/brands` (`OutputCache("public-catalog")`)؛ إداري `Catalog.View` (`GET /admin/catalog/brands`) و`Catalog.ManageTaxonomy` (`POST/PUT /brands`, `PUT /brands/order`).
3. **البيانات المطلوبة:** `Name` (≤160)، `Slug` (≤160 في DB)، `Description` (≤2000)، `LogoStorageKey` (≤512)، `SupportUrl` (HTTP/HTTPS مطلق ≤512)، `IsActive`، `CategoryIds` اختياري، `RowVersion` عند التعديل.
4. **شروط بدء العملية:** الصلاحية، CSRF، تفرد `Slug`، صلاحية جميع `CategoryIds` الموجودة في `categories` (`400` إن لم يوجد أي قسم)، و`RowVersion` (`409`).
5. **خطوات التنفيذ الطبيعية:** إنشاء الماركة الجديدة بـ `SortOrder = max + 1` (تظهر في آخر القائمة)؛ مزامنة `brand_categories` (إزالة غير الموجود وإضافة الجديد)؛ وعند العرض العام تُضاف `AvailableCount` من `StoreItemService.GetAvailableCountsByBrandAsync`. `ReorderBrandsAsync` تفرض إرسال كل الماركات مرة واحدة وإلا `409`.
6. **الحالات المسموح بها حسب قواعد العمل:** إنشاء/تعديل/تفعيل/إيقاف/ترتيب/تعديل اقتراحات الأقسام؛ لا يوجد حذف (`DeleteBehavior.Restrict`). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** `brands`، `brand_categories`، `audit_entries`، ونشر `StoreChanges.Area.Catalog | Area.Settings`.
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** إيقاف ماركة يخفي منتجات `CatalogProduct` المرتبطة بها من البحث العام؛ أما قطع المخزون (`StockItem`) في `Retail` فتُراجع علاقتها في Phase 04.
10. **التأثير على التقارير:** لا يوجد مباشرًا.
11. **التأثير على الموديولات الأخرى:** `Retail` (فلاتر الماركات في المتجر واختيار الماركة في نموذج القطعة)، `Host/Audit` (`CatalogNames`).
12. **الإلغاء والتراجع والاسترداد:** استرجاع `Name`, `Description`, `SupportUrl`, `IsActive` من `audit_entries` (المالك + `Step-Up`).
13. **الاختبارات الحالية:** `CatalogPostgreSqlTests.cs`, `TaxonomyOrderTests.cs` (`4` اختبارات للماركات والربط).
14. **البيانات أو القرارات التجارية الناقصة / العيوب:** `P02-BUG-05` (`Slug` 200 مقابل 160) و`P02-BUG-08` (قبول `LogoStorageKey` خام في `SaveBrandAsync`).

---

## P02-04: مخطط مواصفات الأقسام والوراثة الشجرية والتحقق من قيم المواصفات

1. **الهدف التجاري:** تعريف خانات المواصفات لكل قسم (مع وراثة تلقائية من الجذر إلى الفرع وإمكانية تجاوز الفرع لنفس المفتاح في موضعه)، مع إبقاء جميع المواصفات **اختيارية** على كل قطعة واستخدامها في الفلاتر وتوافق PC Builder. `[قاعدة موثقة — docs/01-business.md §3, docs/02-architecture.md Dec 18]`
2. **المستخدم المسؤول عنها:** عام `GET /api/v1/catalog/categories/{id:guid}/specs` (`.AllowAnonymous()`)؛ إداري `Catalog.ManageTaxonomy` (`PUT /api/v1/admin/catalog/categories/{id:guid}/specs`).
3. **البيانات المطلوبة:** `Specs` (حتى `40` تعريفًا لكل قسم: `Key` بنمط `^[a-z][a-z0-9_]{0,39}$` فريد، `Name` 1–64، `NameEn` اختياري ≤64، `Type` ضمن `Choice|Number|YesNo|Text`، `Options` 1–50 خيارًا ≤64 حرفًا لـ `Choice` فقط بلا تكرار، `Unit` ≤16، `IsFilter`، `IsCompatibility`) + `RowVersion`.
4. **شروط بدء العملية:** الصلاحية، مطابقة `RowVersion` (`409`)، وصحة جميع تعريفات المواصفات.
5. **خطوات التنفيذ الطبيعية:**
   - `SetSpecsAsync`: تطبيع القائمة عبر `CategorySpecSchema.Normalize` وحفظها في عمود `jsonb` (`spec_definitions`) مع `RowVersion++`.
   - `GetEffectiveSpecsAsync`: تجميع سلسلة الآباء من الجذر إلى القسم (مع حماية ضد الدورات عبر `visited`) ودمجها بـ `CategorySpecSchema.Effective` (الابن يستبدل نفس المفتاح في موضعه).
   - `CheckValuesAsync`: يُستدعى من `Host` عند تعديل قطعة مخزون أو إضافة قطعة لتجميعة (`RetailEndpoints.StockItems.cs:39`, `RetailEndpoints.Assemblies.cs:96`): يحذف القيم الفارغة (كل المواصفات اختيارية)، ويسمح بأي مفتاح لو كان مخطط القسم فارغًا، وإلا يرفض المفاتيح غير المعرّفة ويطبّع الأرقام (`InvariantCulture`) و`YesNo` (`yes`/`no`) و`Choice` (مطابقة غير حساسة لحالة الأحرف ثم إرجاع التهجئة المعرّفة).
6. **الحالات المسموح بها حسب قواعد العمل:** استبدال مواصفات القسم؛ كل المواصفات اختيارية على القطع (`docs/01-business.md §3`). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** تحديث `categories.spec_definitions` و`row_version` + `audit_entries`.
8. **التأثير المالي:** لا يوجد.
9. **التأثير على المخزون:** أي قيمة مواصفة على `StockItem` تمر عبر `CategorySpecService.CheckValuesAsync` قبل الحفظ في `Retail`.
10. **التأثير على التقارير:** لا يوجد.
11. **التأثير على الموديولات الأخرى:** `Retail` (فلاتر `jsonb` على المتجر ونموذج القطعة)، `PcBuilder` (`IsCompatibility` و`power_w` و`max_length`).
12. **الإلغاء والتراجع والاسترداد:** `SpecDefinitions` ضمن الحقول القابلة للاسترجاع في `CatalogAuditRestore`.
13. **الاختبارات الحالية:** `CategorySpecSchemaTests.cs` (`7` وحدة)، `CategorySpecTests.cs` (`5` تكامل PG17).
14. **البيانات أو القرارات التجارية الناقصة / العيوب:** **`P02-BUG-07`** — `GetEffectiveSpecsAsync` لا يستدعي `BaseCategorySpecs.WithEnglishName` بعكس `TaxonomyService`؛ كما أن `GET /api/v1/catalog/categories/{id}/specs` لا يفحص `IsEffectivelyActive` للقسم.

---

## P02-05: إدارة منتجات الكتالوج المرجعية وتوحيد الأسماء والبحث العام

1. **الهدف التجاري:** الاحتفاظ بكتالوج موديلات مرجعي (`CatalogProduct`) للاقتراحات السريعة وقت الشراء/الإضافة (مع توحيد أسماء الموديلات عبر `Common.Domain.ModelName.Key` بحيث `rx6600` = `RX 6600` = `RX-6600`) ولربط العروض، مع واجهات بحث وتصفية عامة للمنتجات المنشورة فقط. `[قاعدة موثقة جزئيًا — docs/01-business.md §3, Dec 17]`
2. **المستخدم المسؤول عنها:**
   - عام: `GET /api/v1/catalog/products`, `/products/{slug}`, `/specification-filters`, `/search/suggestions` (مقيد بمعدل `catalog-suggest`: `120 / دقيقة` لكل IP + `Cache-Control: public, max-age=30`).
   - إداري: `Catalog.View` (`GET /admin/catalog/products`, `/{id}`), `Catalog.ManageProducts` (`POST/PUT /products`, `PATCH /products/{id}/status`).
3. **البيانات المطلوبة:** `Name` (≤255)، `Slug` (≤200)، `Sku` (≤128 فريد)، `Barcode` (≤128 فريد اختياري)، `CategoryId`، `BrandId` اختياري، `ShortDescription` (≤600)، `Description` (≤8000)، `BasePrice ≥ 0` (حتى 4 خانات عشرية)، `Status` (`Draft|Published`)، `Condition` (`New|Used` فقط)، `Specifications` (`GroupName`, `Name`, `Value`, `SortOrder` فريدة داخل المجموعة)، `RowVersion`.
4. **شروط بدء العملية:** عدم السماح بالنشر (`Published`) تحت قسم غير نشط فعليًا أو ماركة غير نشطة (`400`)؛ تفرد `Sku`/`Barcode`/`Slug` (`409`)؛ مطابقة `RowVersion` (`409`).
5. **خطوات التنفيذ الطبيعية:** التحقق من المدخلات → معاملة → فحص فعالية القسم والماركة عند النشر → مزامنة جدول `product_specifications` (إزالة المحذوف وتحديث/إضافة الباقي) → حفظ. والبحث العام يعرض فقط `Published` تحت أقسام نشطة فعليًا وماركات نشطة (أو بلا ماركة)، بحد أقصى للصفحة `100` وبـ 6 خيارات فرز.
6. **الحالات المسموح بها حسب قواعد العمل:** `Draft ↔ Published`؛ الحالة `New` أو `Used` فقط (بلا درجات A/B/C). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** `products`، `product_specifications`، `audit_entries`.
8. **التأثير المالي:** `BasePrice` مرجعي على الكتالوج ولا يُباع منه مباشرةً (البيع الفعلي على `StockItem` في `Retail` — القرار 17).
9. **التأثير على المخزون:** `ProductManagementService.FindNamesAsync` تغذي اقتراحات الموديل في `RetailEndpoints.StockItems.SuggestModelsAsync`؛ و`StockItem.ProductId` مرجع اختياري.
10. **التأثير على التقارير:** لا يوجد.
11. **التأثير على الموديولات الأخرى:** `Storefront/Offers` (اختيار منتجات في العروض عبر `offers-api.ts:17`), `Catalog/Reviews` (Phase 10), `Retail/StockItems`.
12. **الإلغاء والتراجع والاسترداد:** استرجاع `Name`, `ShortDescription`, `Description` فقط من `audit_entries`؛ لا يوجد حذف منتج (`DeleteBehavior.Restrict`).
13. **الاختبارات الحالية:** `CatalogTests.cs`, `CatalogPostgreSqlTests.cs` (`8` تكامل PG17).
14. **البيانات أو القرارات التجارية الناقصة / العيوب:**
    - **`P02-BUG-04`:** `ProductSearchService.SuggestAsync` و`GetProductsAsync` يستخدمان `$"%{term}%"` خامًا بلا `LikePattern`.
    - **`P02-BUG-08`:** غياب `Enum.IsDefined` لـ `Status` و`Condition`.
    - **`DEC-11` [قرار تجاري غير محدد]:** دور `CatalogProduct` المستقبلي وتفادي تحميله بالكامل بلا ترقيم في `GET /api/v1/admin/catalog/products` (`GetProductsAsync` يعيد `IReadOnlyList` لا `PagedResult`).

---

## P02-06: معالجة وتخزين وتقديم الصور والوسائط العامة والخاصة

1. **الهدف التجاري:** قبول رفع الصور بأمان، التحقق الفعلي من الترويسة والأبعاد قبل فك الضغط، إزالة بيانات EXIF/GPS بإعادة الترميز إلى WebP، حفظ نسخة كاملة ومصغرة وأصل خام (عند الحاجة)، وعزل الملفات الخاصة عن المسار العام. `[قاعدة موثقة — docs/02-architecture.md Dec 33, docs/03-security.md]`
2. **المستخدم المسؤول عنها:**
   - تقديم عام: `GET /api/v1/catalog/media/{**storageKey}` (`.AllowAnonymous()`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=31536000, immutable`, `image/webp`).
   - تقديم خاص: `PrivateMediaResults.Image` (`Cache-Control: no-store`, `nosniff`) خلف مسارات إدارية بصلاحيات `Requests.View` / `Finance.ViewReports` / `Sales.ViewOrders`.
3. **البيانات المطلوبة:** ملف صورة ضمن `multipart/form-data` باسم حقل `image`:
   - `MaxUploadBytes = 12 MB` (حد الجسم `MaxUploadBytes + 64 KB` في `ReadImageFormAsync`، مع `413 Payload Too Large` إن تجاوز).
   - `MaxSourceDimension = 8192 px` للضلع، `MaxSourcePixels = 40,000,000` بكسل (حماية ضد Decompression Bombs قبل `SKBitmap.Decode`).
   - `MaxStoredBytes = 8 MB`، `StoredMaxDimension = 2000 px`، `ThumbnailMaxDimension = 480 px`، `WebpQuality = 82`.
4. **شروط بدء العملية:** التحقق من `SKCodec.Create` والأبعاد قبل الفك؛ رفض `storageKey` يحتوي على `..` أو `\` أو مسار مطلق (`ResolvePath` مع فحص `RootPath` prefix)؛ ورفض `.original` و`private/` في `GetMediaAsync` بـ `404`.
5. **خطوات التنفيذ الطبيعية:**
   1. قراءة محدودة الحجم (`ReadBoundedAsync`) ثم فحص `SKCodec` والأبعاد ثم `SKBitmap.Decode`.
   2. تطبيق اتجاه EXIF (`ApplyOrientation` لجميع الحالات الثماني) ثم التصغير (`ResizeToFit`) للنسخة الكاملة (`2000px`) والمصغرة (`480px`).
   3. رسم العلامة المائية إن مُرّرت (`DrawWatermark` على الكاملة والمصغرة فقط، **أبدًا ليس على `Original`**).
   4. ترميز WebP (بما يجرّد EXIF/GPS تلقائيًا) وحساب `SHA-256` للأصل.
   5. كتابة ذرية عبر ملف `.tmp` بـ `FileOptions.WriteThrough` ثم `File.Move` (`WriteAtomicallyAsync`).
   6. التقسيم التخزيني: `products/{ownerId}/{imageId}.webp|-thumb.webp|.original` · `content/{assetId}/{assetId}.webp|-thumb.webp|.original` · `{categories|brands|avatars|banners}/{ownerId}/{assetId}.webp` · `settings/{store|watermark}/{guid}.webp` · `private/{requests|receipts|order-receipts}/{ownerId}/{guid}.webp`.
6. **الحالات المسموح بها حسب قواعد العمل:** الصور الخاصة (`private/`) لا تُوسَم أبدًا بالعلامة المائية ولا تُقدَّم عبر المسار العام أبدًا؛ الشعارات تحافظ على الشفافية (`Rgba8888`). `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** ملفات على القرص تحت `Catalog:MediaRoot` (`App_Data/catalog-media` افتراضيًا).
8. **التأثير المالي / المخزون / التقارير:** لا يوجد مباشرًا.
9. **التأثير على الموديولات الأخرى:** كل الموديولات تعتمد على `ICatalogMediaStorage` كبوابة وسائط وحيدة.
10. **الإلغاء والتراجع والاسترداد:** عند فشل كتابة إحدى النسخ تُحذف الملفات الجزئية فورًا (إلا في حالة `replace: true` بـ `SaveContentImageAsync` — انظر `P02-BUG-02`).
11. **الاختبارات الحالية:** `CatalogTests.cs` (`4` اختبارات معالجة/تجاوز مسار/شفافية)، `MediaRulesTests.cs` (`8`)، `MediaTests.cs` (`8`).
12. **البيانات أو القرارات التجارية الناقصة:** لا يوجد قرار ناقص (راجع `P02-BUG-02` و`P02-BUG-06`).

---

## P02-07: العلامة المائية التلقائية وإعادة التطبيق ونسخ صور القطع

1. **الهدف التجاري:** وضع شعار المتجر كعلامة مائية تلقائيًا على صور قطع المخزون والتجميعات (واختياريًا المقالات عند تفعيل `ApplyToArticles`) مع إبقاء الأصل نظيفًا لإعادة التطبيق أو الإزالة عند تغيير الإعدادات، ونسخ صور القطع عند `"نسخ من منتج موجود"` كنسخ مستقلة. `[قاعدة موثقة — docs/01-business.md §3, Dec 33]`
2. **المستخدم المسؤول عنها:**
   - إعدادات وشعارات وإعادة تطبيق: `System.StoreSettings` (`PUT /api/v1/admin/storefront/settings/watermark`, `PUT/DELETE /logos/{store|watermark}`, `POST /watermark/reapply` → `202 Accepted`).
   - تشغيل سطر أوامر: `--reapply-watermark` (`WatermarkCliCommand`).
   - رفع صور قطع/تجميعات: `Inventory.StockAdjust` (تُقرأ العلامة تلقائيًا عبر `MediaWatermarkSource.ForPhotosAsync`).
3. **البيانات المطلوبة:** `WatermarkSettings` (`Enabled` افتراضي `false`، `Position` ضمن `TopLeft|TopRight|BottomLeft|BottomRight|Center`، `OpacityPercent` 5–100، `SizePercent` 5–50، `ApplyToArticles`) + شعار `WatermarkLogoKey ?? StoreLogoKey`.
4. **شروط بدء العملية:** تفعيل `Watermark.Enabled` ووجود ملف الشعار على القرص؛ عند الإيقاف أو عدم وجود شعار يُعيد `MediaWatermarkSource` القيمة `null` (وعند `Reapply` يُعيد التصيير من `.original` بلا علامة لإزالتها).
5. **خطوات التنفيذ الطبيعية:**
   - `WatermarkPlacement.Compute`: حساب الموضع بهامش `3%` من الضلع الأقصر وحفظ نسبة الأبعاد مع تقليص العرض لو تجاوز الارتفاع طول الصورة.
   - `WatermarkReapplyService.RunAsync`: يمر على كل صور `StockItems` و`Assemblies` → يقرأ `.original` → يولّد مفاتيح جديدة عبر `SaveImageAsync` (لأن الكاش `immutable`) → يستبدل المفاتيح بتحديث مشروط (`ReplacePhotoAsync`) ويحذف الملفات الجديدة لو تغيّرت الصورة أثناء المعالجة.
   - `WatermarkReapplyJob`: قناة محدودة السعة `1` (`DropWrite`) تدمج الإشارات المتتالية وتنفّذها بالخلفية بلا Polling.
   - `StockPhotoCopyService.CopyAsync`: ينسخ صور القطعة المصدر لكل قطعة جديدة مستلمة — من `.original` بالعلامة المائية الحالية إن وُجد، وإلا من `.webp` بلا علامة مكررة.
6. **الحالات المسموح بها حسب قواعد العمل:** الصور الخاصة وإيصالات الطلبات والمصروفات وصور العملاء لا تُوسم أبدًا؛ الشعارات تُحفظ بمفتاح جديد في كل رفع. `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** `store_settings.watermark`, `store_settings.logos`, `stock_items.photos`, `assemblies.photos`, `security_audit_events` (`Storefront.SettingsUpdated`, `Storefront.LogoUpdated`/`Removed`).
8. **التأثير المالي / المخزون / التقارير:** لا يوجد.
9. **التأثير على الموديولات الأخرى:** `Storefront` (الإعدادات) ← `Host` (`MediaWatermarkSource`, `WatermarkReapply`, `StockPhotoCopy`) → `Retail` (`StockItems`, `Assemblies`) و`Catalog` (`ICatalogMediaStorage`, `ContentMediaService`).
10. **الإلغاء والتراجع والاسترداد:** خطأ في صورة واحدة لا يُسقط بقية الدفعة (يُسجل `Failed` ويحذف الملف المؤقت)؛ عند تغيير الإعدادات يمكن إعادة التشغيل مجددًا طالما `.original` محفوظ.
11. **الاختبارات الحالية:** `MediaRulesTests.cs` (`4` اختبارات هندسة الموضع)، `MediaTests.cs` (`4` اختبارات علامة مائية وشعارات وإعادة تطبيق).
12. **البيانات أو القرارات التجارية الناقصة / العيوب:**
    - **`P02-BUG-01` (تقاطع حرج):** `CleanupOrphansAsync` يحذف ملفات `.original` لقطع المخزون والتجميعات فيُعطّل `WatermarkReapply` لاحقًا!
    - **`P02-BUG-03`:** `WatermarkReapplyJob` لا ينشر `StoreChanges.Area.Catalog` بعد تبديل المفاتيح.
    - **`P02-BUG-06`:** `StockPhotoCopyService` يُسقط `AltText`, `ContentHash`, `Width`, `Height`, `IsRealConditionPhoto` عند النسخ.

---

## P02-08: صور الأقسام والماركات والمنتجات ومكتبة وسائط المحتوى

1. **الهدف التجاري:** إدارة أيقونات الأقسام وشعارات الماركات ومعرض صور `CatalogProduct` ومكتبة وسائط المحتوى (`ContentMediaAssets`) مع تتبع الاستخدام وسلة المهملات (`30` يومًا) والتصفير الجزئي (`content`). `[قاعدة موثقة جزئيًا — Dec 34, 35]`
2. **المستخدم المسؤول عنها:** `Catalog.ManageMedia` عبر `CatalogEndpoints.Taxonomy`, `CatalogEndpoints.Products`, `ContentMediaEndpoints` (`/api/v1/admin/media/assets*`).
3. **البيانات المطلوبة:** ملف صورة (`image`) + بيانات وصفية (`AltText` ≤300 لصور المنتج؛ `TitleAr/En` ≤200, `AltAr/En` ≤300, `CaptionAr/En` ≤500, `Tags` حتى 10 وسوم ≤32 حرفًا لمكتبة المحتوى، مع fallback بين العربي والإنجليزي).
4. **شروط بدء العملية:** الصلاحية، CSRF؛ حذف صورة منتج أو أصل محتوى يُرفض (`400`/`409`) إذا كان مستخدمًا في محتوى منشور (`ContentMediaAssetUsages.IsPublished`) أو مرجع خارجي (`IMediaReferenceGuard`).
5. **خطوات التنفيذ الطبيعية:**
   - **صور الأقسام/الماركات (`TaxonomyImageService`):** حفظ تحت `categories/` أو `brands/` → حفظ DB → حذف الملف القديم (أو حذف الجديد عند فشل DB).
   - **صور المنتج (`ProductImageService`):** أول صورة تصبح `IsPrimary = true` تلقائيًا؛ الحذف يرقّي التالية حسب `SortOrder`.
   - **مكتبة المحتوى (`ContentMediaService`):** رفع مع علامة مائية اختيارية (`ForArticlesAsync`)، تعديل بيانات، استبدال صورة، حذف ناعم إلى سلة المهملات (`TrashRules.MoveToTrash` + `TrashAuditor.DeletedAsync`)، واسترجاع/حذف نهائي عبر `ContentMediaTrashSource` (المالك + `Step-Up` يحذف الملفات الثلاثة من القرص).
   - **التصفير (`ContentMediaDataReset`):** يمسح `content_media_asset_usages` و`content_media_assets` وملفاتها عند تصفير قسم `content` فقط.
6. **الحالات المسموح بها حسب قواعد العمل:** الحذف الناعم لوسائط المحتوى 30 يومًا ثم التطهير للمالك بـ `Step-Up`؛ حماية المراجع المنشورة والتاريخية. `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** `categories.icon_storage_key`، `brands.logo_storage_key`، `product_images`، `content_media_assets`، `content_media_asset_usages`، `audit_entries` (مستثنى `ContentMediaAssetUsage`)، `security_audit_events` (`Trash`).
8. **التأثير المالي / المخزون / التقارير:** لا يوجد.
9. **التأثير على الموديولات الأخرى:** `Storefront` (تسجيل استخدام الصور في المقالات عبر `IContentMediaUsageSink`)، `Host/Trash`، `Host/Backups/DataResetService`.
10. **الإلغاء والتراجع والاسترداد:** وسائط المحتوى قابلة للاستعادة من السلة خلال 30 يومًا؛ صور الأقسام والماركات والمنتجات تُحذف نهائيًا من القرص فور الحذف.
11. **الاختبارات الحالية:** `CatalogPostgreSqlTests.cs` (`1` لصورة المنتج الأساسية)، `ContentMediaTests.cs` (`3` اختبارات شاملة للسلة وحارس المراجع).
12. **البيانات أو القرارات التجارية الناقصة / العيوب:** `P02-BUG-02` (`400` بدل `409` في `RowVersion`، واستبدال in-place مع `immutable` كاش، وغياب تنظيف الملف عند فشل `UploadAsync`)، `P02-BUG-04` (`ILike` خام في `ListAsync`)، `P02-BUG-08` (سباق `IsPrimary` وغياب المعاملة في `ProductImageService`، وغياب فحص `<`/`>` في `MediaText.Tags`)، و`DEC-11`.

---

## P02-09: تدقيق الوسائط وتنظيف الملفات اليتيمة وحراس المراجع

1. **الهدف التجاري:** اكتشاف الملفات المفقودة أو اليتيمة على القرص وتنظيف اليتيمة بأمان بعد فترة سماح (`OrphanGracePeriod = 30 min`) دون المساس بأي صورة مستخدمة في أي موديول أو في الطلبات التاريخية أو الملفات الخاصة أو الشعارات. `[قاعدة موثقة — docs/02-architecture.md Dec 33, docs/03-security.md]`
2. **المستخدم المسؤول عنها:** `Catalog.ManageMedia` عبر `GET /api/v1/admin/catalog/media-audit` و`POST /api/v1/admin/catalog/media-audit/cleanup`.
3. **البيانات المطلوبة:** لا توجد مدخلات؛ يعتمد على `CatalogMediaOptions.OrphanGracePeriod` (`30` دقيقة).
4. **شروط بدء العملية:** صلاحية `Catalog.ManageMedia` (+ CSRF للـ `POST`). *(ملاحظة: ليس عليه `RequireStepUp` رغم أنه يحذف ملفات فعليًا من القرص).*
5. **خطوات التنفيذ الطبيعية (الوضع الفعلي المرصود):**
   - `AuditAsync`: يجمع المفاتيح من جداول `CatalogDbContext` فقط (`ProductImages`, `Categories`, `Brands`, `ContentMediaAssets` شاملًا المحذوفة ناعمًا) ويقارنها بـ `storage.ListFilesAsync()` (كل `.webp` و`.original`)، مستثنيًا `private/` و`settings/` فقط.
   - `CleanupOrphansAsync`: يمر على قائمة `audit.OrphanStorageKeys`، يعيد فحص `IsReferencedAsync` (جداول `Catalog` + `IMediaReferenceGuard` الوحيد المسجل `RetailMediaReferenceGuard`)، ثم يحذف الملف من القرص.
6. **الحالات المسموح بها حسب قواعد العمل:** يجب عدم حذف أي ملف خاص أو شعار أو صورة لقطعة/تجميعة/بانر/أفاتار/مقالة/طلب تاريخي أو ملف `.original` تابع لصورة حية. `[قاعدة موثقة]`
7. **التغييرات المتوقعة في البيانات:** حذف ملفات فعلية من `Catalog:MediaRoot` (بلا سجل `security_audit_events` حاليًا).
8. **التأثير المالي / المخزون / التقارير:** **خطر فقدان صور حية بالكامل عند التشغيل الحالي (`P02-BUG-01`).**
9. **التأثير على الموديولات الأخرى:** يمس `Retail` (`StockItems`, `Assemblies`, `OrderLines`), `Storefront` (`StoreBanners`), `Identity` (`UserAccounts.AvatarStorageKey`), `Catalog`.
10. **الإلغاء والتراجع والاسترداد:** **غير قابل للتراجع** (الحذف نهائي من نظام الملفات، لا يسترد إلا من النسخة الاحتياطية اليومية).
11. **الاختبارات الحالية:** `CatalogTests.cs:Media_audit_preserves_referenced_files_and_ignores_recent_orphans` (وحدة نقية)، `MediaRulesTests.cs:Orphan_cleanup_never_lists_private_or_logo_files` (وحدة نقية) — **0 اختبارات تكامل لـ `CleanupOrphansAsync` مع بانرات وأفاتارات وقطع مخزون وطلبات!**
12. **البيانات أو القرارات التجارية الناقصة / العيوب:** **`P02-BUG-01` [حرج — فقدان بيانات]**: حذف البانرات الحية والأفاتارات وملفات `.original` لقطع المخزون والتجميعات وصور الطلبات التاريخية، وتقارير `AuditAsync` الخاطئة؛ ويُوصى أيضًا بتسجيل حدث أمان (`Catalog.MediaCleanup`) وتقييم تقييد `cleanup` بـ `Step-Up` أو حصره بالمالك.

---

## P02-10: موديول المخازن القديم (`src/Modules/Inventory`) — **معلّق تحت `DEC-01`**

1. **الوضع الفعلي المرصود (دون أي حذف أو تعديل):**
   - المشروع `src/Modules/Inventory` (`Warehouse`, `InventoryDbContext`, `WarehouseDirectoryService`, 2 migrations) مسجل في `DatabaseMigrator.cs:28` و`Program.cs:89,310` مع `4` نقاط API إدارية في `Host/InventoryEndpoints.cs`:
     - `GET /api/v1/admin/inventory/warehouses` و`/{id:guid}` (`Inventory.View`, `no-store`)
     - `POST /api/v1/admin/inventory/warehouses` و`PUT /{id:guid}` (`Inventory.ManageWarehouses`)
   - مسجل له اختباران في `WarehouseDirectoryTests.cs` (`2` تكامل PG17)، كما يعتمد `AuditInterceptorTests.cs` عليه حاليًا.
   - لا يوجد أي استخدام له في `Retail` ولا أي شاشة في `apps/web` (ذكر اسم الجدول `warehouses` فقط في `audit-rules.ts:66`).
2. **التناقض الموثق:** يتعارض مع القرار 14 في `docs/02-architecture.md` (*"remove warehouses"*).
3. **ملاحظة فنية مرصودة (تُعالج فقط لو قرر المالك إبقاء الموديول):** `WarehouseDirectoryService.GetAsync:37-39` يستخدم `$"%{term}%"` خامًا في `ILike` دون `LikePattern`.
4. **الحالة:** **`NEEDS DECISION` (`DEC-01`)** — يبقى الموديول وبياناته ونقاطه واختباراته دون أي حذف أو تعديل لحين قرار المالك.
