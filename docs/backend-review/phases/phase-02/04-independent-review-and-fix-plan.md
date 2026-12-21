# المراجعة الهندسية المستقلة وخطة الإصلاح — Phase 02 Independent Review & Fix Plan

- **المرحلة:** Phase 02 — الكتالوج والأقسام والمواصفات والمنتجات والصور والعلامة المائية وموديول المخازن
- **تاريخ المراجعة والتنفيذ:** 2026-12-18
- **الحالة بعد التنفيذ:** `FIXED` *(تمت المراجعة المستقلة وتنفيذ جميع الإصلاحات المستقلة عن قرارات المالك والتحقق منها في بيئة معزولة ببيانات تجريبية — **بانتظار جولة التحقق المستقل وضمان الجودة `Independent QA` قبل رفع Phase 02 إلى `VERIFIED` وقبل الانتقال إلى Phase 03**).*
- **ضوابط النطاق المُلتزَم بها بالكامل:**
  - `0` Commit / `0` Push / `0` Deploy.
  - `0` تعديلات على `apps/web/` أو ملفات الواجهة أو التصميم.
  - بعد اعتماد المالك الرسمي لـ **`DEC-01`–`DEC-11`** (`docs/08-codex-neon-delivery-plan.md`): عُطّلت نقاط `src/Modules/Inventory/` خلف مفتاح ميزة (`Features:LegacyWarehousesEnabled = false`) دون حذف أي جدول أو بيانات، وحُصّن `WarehouseDirectoryService` بـ `LikePattern`، ونُفّذت بنود `DEC-11` الخلفية وتهيئة `FUT-05` المعمارية مع مزامنة [`packages/api-client/openapi.v1.json`](../../../../packages/api-client/openapi.v1.json) بإضافات غير كاسرة (`ApiContractTests 4/4`).
  - `0` عمليات تنظيف أو حذف على قاعدة البيانات الأصلية أو مجلد `App_Data/catalog-media`.
  - حفظ كامل تعديلات Codex وNeon السابقة وتعديلات Phase 01 دون أي مساس.

---

## 1. منهجية المراجعة المستقلة لمخرجات Neon High

أُعيد فحص كل ملف وكل سطر مذكور في `phases/phase-02/{01-functional-map,02-rules-and-traceability,03-handoff-neon-extra}.md` وكذلك بنود Phase 02 في `docs/neon-review.md` مباشرةً من الكود المصدري (`src/Modules/Catalog/*`، `src/Host/HardwareStore.Api/*`، `src/Modules/Storefront/*`، `src/Modules/Retail/*`، `src/Modules/Identity/*`، و`apps/web` للقراءة فقط لفهم المستهلكين) دون اعتبار أي ملاحظة مؤكدة لمجرد ورودها في التقرير.

---

## 2. نتائج التحقق المستقل من عيوب Neon High (`P02-BUG-01`–`08` و`P02-GAP-01`)

| المعرّف | حكم التحقق المستقل | التصحيحات والتوسيعات المكتشفة مستقلًا | الأولوية والترتيب |
|---|---|---|---|
| **`P02-BUG-01`** | **مؤكد ومُوَسَّع (حرج — فقدان بيانات وسائط حية)** | 1. **تصحيح اسم الجدول:** الجدول الفعلي في `RetailDbContext` هو `order_items` (`OrderItemRecord.ThumbnailStorageKeySnapshot`) وليس `order_lines` كما ورد في تقرير Mapping.<br>2. **توسيع النطاق المحمي:** إلى جانب `StoreBanners.ImageStorageKey` و`UserAccounts.AvatarStorageKey` و`StockItems`/`Assemblies` و`OrderItems`، كشفت المراجعة المستقلة 3 مراجع إضافية كانت مهددة أيضًا بالحذف: **`StoreBanners.MobileImageStorageKey`**، و**مقالات المحتوى `ContentArticles`** (شاملةً المقالات المحذوفة ناعمًا `IgnoreQueryFilters()` في السلة عبر `MainImageStorageKey` و`BlocksArJson`/`BlocksEnJson` في `ArticleBlockRules.ImageKeys`)، و**`StoreSettings.Logos`**.<br>3. **تجنب الإيجابيات الكاذبة:** عند حماية ملف `.original` المرتبط بملف `.webp` مرجعي، يجب ألا يُضاف `.original` إلى `ReferencedKeys` المباشرة لكي لا ينتج `MissingStorageKeys` كاذبة للصور التي لا تملك ملف `.original` (مثل البانرات والأفاتارات أو الصور التي أُنشئت قبل تفعيل حفظ الأصل).<br>4. **أوديت التنظيف:** أُضيف تسجيل `SecurityAuditEntry("Catalog.MediaCleanup", ...)` بمفاتيح الميتاداتا المسموحة مسبقًا (`count`, `filesDeleted`) مع ترك تقييد `Step-Up` معلقًا تحت `DEC-11`. | **الأولوية 1 (سلامة البيانات والصور)** — **مُصلَح** |
| **`P02-BUG-02`** | **مؤكد (عالية — تزامن + كاش `immutable` + تسرب ملفات)** | تأكدت جميع الأجزاء الثلاثة في `ContentMediaService` و`CatalogMediaStorage`: (أ) أخطاء `RowVersion` و`DbUpdateConcurrencyException` كانت ترمي `400` بدل `409`؛ (ب) `ReplaceImageAsync` كان يستبدل فوق نفس `StorageKey` مع كاش `immutable` وقبل إعادة فحص `RowVersion` مما يُفسد الصورة الحية حتى لو فشل الحفظ بـ `409`؛ (ج) `UploadAsync` لم ينظف القرص في `catch`. كما تبيّن أن `DeleteAsync`/`ListUsagesAsync` كانا يفحصان `StorageKey` فقط دون `ThumbnailStorageKey`، وأن `ContentMediaTrashSource` لم يتحقق من `IMediaReferenceGuard` قبل الحذف النهائي من السلة. | **الأولوية 2 (اتساق الحفظ والاستبدال والكاش)** — **مُصلَح** |
| **`P02-BUG-03`** | **مؤكد ومُوَسَّع (متوسطة — تقادم الكاش والمزامنة)** | 1. تأكد أن `WatermarkReapplyJob` يبدّل مفاتيح الصور في الخلفية دون استدعاء `StoreChanges.Publish(StoreChanges.Area.Catalog)`.<br>2. **تأكيد وتصحيح عيب مرتبط في `StoreChanges.AffectsCatalogSettings`:** كان يطابق `"/store-control"` و`"/languages"` في حين أن المفاتيح الفعلية في `SimpleSettings.cs` هي `StoreControlSettings.Key = "/controls"` و`LanguageSettings.Key = "/language"`؛ أُصلحت المطابقة فورًا في نفس الحزمة مع اختبارات وحدة في `StoreChangesTests`. | **الأولوية 2 (الكاش والمزامنة)** — **مُصلَح** |
| **`P02-BUG-04`** | **مؤكد (متوسطة — `ILike` خام بلا `LikePattern`)** | تأكد في `ProductSearchService` (`SuggestAsync` و`GetProductsAsync`) وفي `ContentMediaService.ListAsync`؛ تُرك `WarehouseDirectoryService` دون تعديل التزامًا بـ `DEC-01`. | **الأولوية 3 (البزنس لوجيك والبحث)** — **مُصلَح** |
| **`P02-BUG-05`** | **مؤكد (متوسطة — تعارض حد `Slug` 200 مقابل 160)** | تأكد في `CatalogValidation.Slug` و`TaxonomyService` (`SaveCategoryAsync` / `SaveBrandAsync`)؛ شُمِل فحص الطول بعد تطبيع `FormKC` لمنع أي حرف متمدد من تجاوز `160`. | **الأولوية 3 (التحقق والمدخلات)** — **مُصلَح** |
| **`P02-BUG-06`** | **مؤكد مع تصحيح قاعدة تجارية جوهرية (متوسطة — سلامة نسخ وحذف الصور)** | 1. **تصحيح قاعدة عمل مهم على `IsRealConditionPhoto`:** طلب تقرير Neon High نسخ `IsRealConditionPhoto` في `StockPhotoCopyService`، لكن بمراجعة `docs/01-business.md §3` (*"النسخ بينسخ الاسم والوصف والمواصفات بس — الحالة والضمان والصور المميزة للقطعة ما بتتنسخش"*) تبيّن أن نسخ `IsRealConditionPhoto = true` إلى قطعة مستعملة أخرى يُظهر للعميل كذبًا أن الصورة هي صورة الحالة الفعلية للقطعة الجديدة! لذلك تم **الحفاظ على `AltText` و`ContentHash` و`Width` و`Height`** مع تعيين **`IsRealConditionPhoto = false` عمدًا** وتوثيق ذلك.<br>2. تأكد تسرب الملف في `catch` في `RetailEndpoints.StockItems.cs` و`RetailEndpoints.Assemblies.cs` (وكذلك `ProfileAvatarEndpoints.cs` الذي أُضيف له نفس التنظيف الوقائي).<br>3. تأكد أن حذف صورة من قطعة/تجميعة يحذف الملفات فورًا دون فحص `order_items.thumbnail_storage_key_snapshot` أو أي `IMediaReferenceGuard`؛ أُنشئ `MediaReferenceDeletion.DeleteUnreferencedPhotoFilesAsync` ليحذف فقط الملفات غير المرجعية فرديًا (`StorageKey`, `ThumbnailStorageKey`, `.original`). | **الأولوية 1 (سلامة الصور ومنع حذف صور الطلبات)** — **مُصلَح** |
| **`P02-BUG-07`** | **مؤكد (منخفضة–متوسطة — المواصفات والأوديت والدورات)** | تأكدت الأجزاء الثلاثة: `BaseCategorySpecs.WithEnglishName` في `CategorySpecService.GetEffectiveSpecsAsync`، و`IconKey`+`PriceLabels` في `CatalogAuditRestore`، وحارس الدورات `visiting` في `CategoryPriceRules.Effective`. كما أُضيف معالج `DbUpdateConcurrencyException -> 409` في `TaxonomyOrderService`, `TaxonomyImageService`, `CategorySpecService`, `ProductManagementService`. | **الأولوية 3 (اتساق البزنس لوجيك)** — **مُصلَح** |
| **`P02-BUG-08`** | **مؤكد ومُوَسَّع أمنيًا وتزامنيًا (متوسطة–عالية)** | 1. **اكتشاف سلسلة ثغرة أمنية في `TaxonomyService` + `TaxonomyImageService`:** قبول `IconStorageKey`/`LogoStorageKey` خامًا كان يسمح بتمرير مسار `private/` أو `settings/`، ثم عند استبدال أو حذف الصورة يحاول `TaxonomyImageService` حذف `previous` من القرص! أُغلق المساران معًا عبر `CatalogValidation.OptionalPublicAssetKey` (اشتراط البادئة الصحيحة `"categories/"` أو `"brands/"` وامتداد `.webp` ورفض `private/` و`settings/` و`..`) وحارس حذف البادئة والمراجع في `TaxonomyImageService`.<br>2. **اكتشاف عيب فهرس فريد إضافي في `ProductImageService.UpdateImageAsync`:** إلى جانب غياب قفل المنتج `FOR UPDATE` وترك منتج بلا صورة أساسية، تبيّن أن تبديل `IsPrimary` لصورة ذات `Id` أصغر في نداء `SaveChangesAsync` واحد يصطدم بـ `ux_product_images_one_primary` في PostgreSQL لأن EF Core يحدّث الصفوف بترتيب المفتاح الأساسي فيحاول تعيين `true` قبل تصفير الصف ذي الـ `Id` الأكبر! حُلّ ذلك بحفظ تصفير `IsPrimary = false` أولًا داخل نفس معاملة `FOR UPDATE` قبل تعيين `IsPrimary = true`.<br>3. أُضيف `Enum.IsDefined` في `ProductManagementService` ورفض `<`/`>` وتطبيع `FormC` في `MediaText.Tags`. | **الأولوية 3 (تزامن وأمان وتحقق)** — **مُصلَح** |
| **`P02-GAP-01`** | **مؤكد (فجوات اختبارات التكامل)** | أُغلقت بالكامل عبر ملف التكامل الجديد `CatalogMediaSafetyTests.cs` (`6` اختبارات PG17) وتوسيع `CatalogTests.cs`, `CatalogPostgreSqlTests.cs`, `ContentMediaTests.cs`, `CategorySpecTests.cs`, `CategoryPriceRulesTests.cs`, و`StoreChangesTests.cs`. | **مُغلق ومُختبَر** |

---

## 3. عيب جديد حرج/عالٍ مكتشَف مستقلًا خارج تقرير Neon High

### **`P02-BUG-09` [جديد — عالية]: تلف وقص الصور المستطيلة ذات اتجاه EXIF مدوَّر (`RightTop` / `RightBottom` / `LeftBottom`) + خطأ `+1 byte` في حد الرفع**
- **الموقع الدقيق:** `src/Modules/Catalog/CatalogMediaStorage.cs` (`SkiaCatalogImageProcessor.ApplyOrientation` و`ReadBoundedAsync` و`ResolvePath`).
- **السبب الجذري (Root Cause):**
  1. في `ApplyOrientation`: عند تحويل صورة مستطيلة غير مربعة (مثل صور الهواتف `4000×3000` بحالة EXIF 6 = `RightTop` أو 7 = `RightBottom` أو 8 = `LeftBottom`) حيث تُبدَّل الأبعاد (`targetWidth = height`, `targetHeight = width`)، كان الكود يضع `TransX = width` بدل `height` في `RightTop` و`RightBottom`، و`TransY = height` بدل `width` في `RightBottom` و`LeftBottom`. النتيجة: إزاحة مصفوفة الرسم خارج حدود اللوحة المستهدفة فيُحفظ جزء كبير من الصورة **شفافًا/فارغًا ومقصوصًا** مع فقدان تفاصيل المنتج عند رفع صور مباشرة من كاميرا الهاتف!
  2. في `ReadBoundedAsync`: كان `var remaining = options.MaxUploadBytes + 1L;` يقبل ملفات أكبر من الحد بـ `1 byte` (`MaxUploadBytes + 1`) بدل رفضها.
  3. في `ResolvePath`: لم يُطبّع `options.RootPath` عبر `Path.GetFullPath` قبل `StartsWith` عند استخدام مسار نسبي.
- **الإصلاح:** تصحيح الإزاحات الهندسية في `ApplyOrientation` (`RightTop: TransX = height`, `RightBottom: TransX = height, TransY = width`, `LeftBottom: TransY = width`)، وتصحيح `remaining = options.MaxUploadBytes`، وتطبيع `rootPath`.
- **الاختبار:** اختبارات وحدة حتمية بالبكسل الفعلي على صور JPEG مستطيلة `80×40` بزاوية ملونة محددة (`RightTop`, `RightBottom`, `LeftBottom`) + اختبار رفض `MaxUploadBytes + 1` في `CatalogTests.cs`.

---

## 4. ملاحظة معمارية مُتحقَّق منها عمدًا (لم تُغيَّر حتى لا تنكسر الواجهة)

- **`GET /api/v1/catalog/categories/{id}/specs` على قسم غير نشط (ملاحظة `01-functional-map.md:115`):**
  - بالتحقق من مستهلكي الواجهة (`apps/web/src/features/admin/categories/categories-api.ts:25-26`) تبيّن أن شاشات الإدارة (تعديل قسم/إضافة قطعة) تستدعي هذا المسار العام نفسه لجلب المواصفات الفعالة حتى للأقسام غير النشطة. لذلك **لم يُقيَّد هذا المسار بـ `IsEffectivelyActive`** عمدًا لتجنب كسر شاشات الإدارة، مع توثيق الحاجة لفصل مسار إداري أو توحيد السلوك في حال تغير العقد لاحقًا بالتنسيق مع Codex.

---

## 5. التحقق المستقل من بنود `docs/neon-review.md` المرتبطة بـ Phase 02

| البند في `docs/neon-review.md` | نتيجة الفحص المستقل في الكود والبيانات | الإجراء المتخذ والتوجيه |
|---|---|---|
| **`A03-CAT-01`** *(صورة `AMD Ryzen 5 5600` المحلي تعرض Intel i7؛ بصمتا SHA256: `67C29BBFD750` و`3FE0700492BE`)* | تم التحقق من أن `StockPhotoCopyService` و`PurchaseReceiptService` لا يربطان صورًا تلقائيًا بموديلات مختلفة؛ المشكلة في بيانات الكتالوج المحلي الفعلية وليس عيب ربط تلقائي في كود الباك إند. | **لم تُعدَّل أو تُحذَف أي بيانات من المتجر الأصلي** التزامًا بالتوجيه الصريح؛ أُدرج البند في `10-pre-delivery-followup.md` كـ `OPEN` لمراجعة بيانات صور المتجر قبل الإطلاق بالتنسيق مع المالك و`A07`. |
| **`A03-CAT-02`** *(توفر `recommended_psu_w` لكروت الشاشة + `MA-0063`/`MA-0064`)* | تم التحقق في `CategorySpecSchema.cs` و`BaseCategorySpecs.cs`: المفتاح `recommended_psu_w` صالح بنيويًا بالكامل وفق نمط `KeyPattern` (`^[a-z][a-z0-9_]{0,39}$`) بنوع `Number` ووحدة `W` دون أي تغيير في عقد OpenAPI؛ **لكن** القائمة التمهيدية `BaseCategorySpecs.BySlug["graphics-cards"]` لا تتضمن هذا المفتاح حاليًا، وبما أن `CategorySpecSchema.CheckValues` ترفض (`400`) أي مفتاح غير معرَّف في مواصفات القسم، لا يمكن إدخال `recommended_psu_w` على كارت شاشة إلا بعد تعريفه في مواصفات قسم `graphics-cards` (إما من شاشة إدارة الأقسام أو بإضافته إلى `BaseCategorySpecs` بالتنسيق). | التزامًا بشرط *"لا تخمين للأرقام أو تعديل للعقد دون تنسيق"*، لم نُعدّل `BaseCategorySpecs` أو بيانات `MA-0063`/`MA-0064`؛ وُثّقت التفاصيل التقنية في `frontend-handoff.md` و`10-pre-delivery-followup.md` للتنسيق مع المالك وCodex. |
| **`A01-QA-01`** *(`PreviewDemoSeeder.Stock` يبني مخزونًا بلا صور)* | تم التحقق في `PreviewInitializationTests.cs:246-247`: الاختبار يفرض صراحةً `Assert.Equal(0, storefront.Total)` لضمان عدم نشر قطع تجريبية بلا صور حقيقية (حماية قاعدة المنع الصارم للصور الوهمية). | لم نُضعِف شرط النشر ولم نكسر `PreviewInitializationTests`؛ وُثّق البند في `frontend-handoff.md` و`10-pre-delivery-followup.md` كمتطلب تنسيق لصور معاينة تجريبية معتمدة لاختبارات QA/E2E فقط. |

---

## 6. سجل الملفات الخاضعة لإعادة المراجعة المستقلة (`Re-review Required` — `42` ملفًا)

### أ. ملفات الإنتاج والإعدادات المعدَّلة والمُنشأة (`33` ملفًا في `src/` + `1` ملف عقد OpenAPI)
**`src/Host/HardwareStore.Api/` (`15` ملفًا — `12` معدّلة + `3` جديدة):**
1. `src/Host/HardwareStore.Api/appsettings.json` *(إضافة `Catalog:Media:Provider`, `Catalog:Media:OrphanCleanupEnabled`, و`Features:LegacyWarehousesEnabled`)*
2. `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs` *(ترجمات رسائل Phase 02 و`DEC-01`/`DEC-11`؛ تعديلات Phase 01 محفوظة)*
3. `src/Host/HardwareStore.Api/CatalogEndpoints.Products.cs`
4. `src/Host/HardwareStore.Api/InventoryEndpoints.cs` *(تقييد المسارات الأربعة خلف `LegacyWarehousesOptions`)*
5. `src/Host/HardwareStore.Api/Media/IdentityMediaReferenceGuard.cs` *(جديد)*
6. `src/Host/HardwareStore.Api/Media/MediaReferenceDeletion.cs` *(جديد)*
7. `src/Host/HardwareStore.Api/Media/StockPhotoCopy.cs`
8. `src/Host/HardwareStore.Api/Media/StorefrontMediaReferenceGuard.cs` *(جديد)*
9. `src/Host/HardwareStore.Api/Media/WatermarkReapply.cs`
10. `src/Host/HardwareStore.Api/ProfileAvatarEndpoints.cs`
11. `src/Host/HardwareStore.Api/Program.cs`
12. `src/Host/HardwareStore.Api/Retail/RetailEndpoints.Assemblies.cs`
13. `src/Host/HardwareStore.Api/Retail/RetailEndpoints.StockItems.cs`
14. `src/Host/HardwareStore.Api/Retail/StoreChanges.cs`
15. `src/Host/HardwareStore.Api/RetailMediaReferenceGuard.cs`

**`src/Modules/Catalog/` (`17` ملفًا):**
16. `src/Modules/Catalog/CatalogAuditRestore.cs`
17. `src/Modules/Catalog/CatalogMediaMaintenanceService.cs`
18. `src/Modules/Catalog/CatalogMediaReferenceGuard.cs`
19. `src/Modules/Catalog/CatalogMediaStorage.cs`
20. `src/Modules/Catalog/CatalogModuleRegistration.cs`
21. `src/Modules/Catalog/CatalogValidation.cs`
22. `src/Modules/Catalog/ContentMediaService.cs`
23. `src/Modules/Catalog/ContentMediaTrashSource.cs`
24. `src/Modules/Catalog/Features/Products/ProductImageService.cs`
25. `src/Modules/Catalog/Features/Products/ProductManagementService.cs`
26. `src/Modules/Catalog/Features/Products/ProductSearchService.cs`
27. `src/Modules/Catalog/Features/Taxonomy/CategoryPriceRules.cs`
28. `src/Modules/Catalog/Features/Taxonomy/CategorySpecService.cs`
29. `src/Modules/Catalog/Features/Taxonomy/TaxonomyImageService.cs`
30. `src/Modules/Catalog/Features/Taxonomy/TaxonomyOrderService.cs`
31. `src/Modules/Catalog/Features/Taxonomy/TaxonomyService.cs`
32. `src/Modules/Catalog/WatermarkPlacement.cs`

**`src/Modules/Inventory/` (`1` ملف — بلا حذف جداول/بيانات):**
33. `src/Modules/Inventory/WarehouseDirectoryService.cs` *(تحصين `LikePattern` لـ `DEC-01` فقط)*

**عقد API (`1` ملف):**
34. `packages/api-client/openapi.v1.json` *(إضافات `DEC-11` غير الكاسرة: `/products/paged`, `previewToken`, و`System.Purge`+`Step-Up` على `/media-audit/cleanup`)*

### ب. ملفات الاختبارات المعدَّلة والمُنشأة (`8` ملفات في `tests/HardwareStore.Api.Tests/`)
1. `tests/HardwareStore.Api.Tests/CatalogMediaSafetyTests.cs` *(جديد — `9` اختبارات تكامل PG17)*
2. `tests/HardwareStore.Api.Tests/CatalogPostgreSqlTests.cs`
3. `tests/HardwareStore.Api.Tests/CatalogTests.cs`
4. `tests/HardwareStore.Api.Tests/CategoryPriceRulesTests.cs`
5. `tests/HardwareStore.Api.Tests/CategorySpecTests.cs`
6. `tests/HardwareStore.Api.Tests/ContentMediaTests.cs`
7. `tests/HardwareStore.Api.Tests/StoreChangesTests.cs`
8. `tests/HardwareStore.Api.Tests/WarehouseDirectoryTests.cs`
