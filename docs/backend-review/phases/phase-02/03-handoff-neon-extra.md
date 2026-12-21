# ملخص التسليم المركّز إلى Neon Extra — Phase 02

- **التاريخ:** 2026-12-18
- **الحالة:** Phase 02 Mapping مكتملة وموثّقة ساكنًا (`REVIEWED` — `0` تعديلات كود، `0` تعديلات قاعدة بيانات، `0` Commit/Push/Deploy، `DEC-01`–`DEC-11` معلقة كما هي، وكافة تعديلات Codex وNeon محفوظة دون مساس).
- **ملفات Phase 02 المرجعية:**
  1. `docs/backend-review/phases/phase-02/01-functional-map.md` — الخريطة الوظيفية التفصيلية لـ `10` عمليات تجارية (`P02-01`–`P02-10`) بالمحاور الـ `14`.
  2. `docs/backend-review/phases/phase-02/02-rules-and-traceability.md` — مصفوفة ربط `18` قاعدة تجارية بالتنفيذ والاختبارات وسجل العيوب (`P02-BUG-01`–`08`) والفجوات (`P02-GAP-01`).
  3. `docs/backend-review/phases/phase-02/frontend-handoff.md` — متطلبات وملاحظات الواجهة لـ Codex (بلا تعديل UI الآن).

---

## 1. الخلاصة الهندسية السريعة (ما يعمل بثبات في Phase 02)
- **شجرة الأقسام والمواصفات والتسعير:** `CatalogCategoryPolicy`, `CategoryHierarchy` (منع الدورات بـ `Serializable`), `CategorySpecSchema` (وراثة جذر → فرع مع بقاء كل المواصفات اختيارية)، `CategoryPriceRules` (`CatalogPriceOptionSource.LoadFreshAsync` وقت الدفع)، `CatalogOrdering` (ترتيب ذري بالـ `409`)، و`BaseCatalogSeeder` (idempotent يحترم تعديلات المالك).
- **أمن الصور والملفات الخاصة:** `SkiaCatalogImageProcessor` (فحص `SKCodec` والأبعاد قبل الفك + إعادة ترميز WebP تجرّد EXIF/GPS)، `LocalCatalogMediaStorage` (كتابة ذرية ومنع Path Traversal)، وعزل كامل لـ `private/` و`.original` عن المسار العام `/api/v1/catalog/media/`.
- **العلامة المائية:** `WatermarkPlacement` + `MediaWatermarkSource` + `WatermarkReapplyService` (حفظ `.original` نظيف وتوليد مفاتيح جديدة).

---

## 2. قائمة الأولويات للمراجعة المستقلة والتنفيذ في Phase 02 (دون المساس بـ `DEC-01`–`DEC-11`)

### أولًا: عيوب كود جاهزة للإصلاح (مستقلة عن قرارات المالك)
1. **`P02-BUG-01` [حرجة — منع فقدان بيانات وسائط حية]:**
   - توسيع `IMediaReferenceGuard` (أو إضافة حراس لـ `Storefront` و`Identity` وتوسيع `RetailMediaReferenceGuard`) لتغطية: `store_banners` (`banners/*.webp`)، `user_accounts.avatar_storage_key` (`avatars/*.webp`)، `order_lines.thumbnail_storage_key_snapshot`، وكذلك مطابقة `.original` مقابل `.webp` المرجعي في `stock_items.photos` و`assemblies.photos` (بما يضمن عدم حذف أي ملف `.original` تابع لصورة حية أو صورة طلب تاريخي).
   - تفعيل فحص `referenceGuards` داخل `CatalogMediaMaintenanceService.AuditAsync` (وليس فقط `CleanupOrphansAsync`) لتصحيح قائمة اليتيمة في التدقيق.
2. **`P02-BUG-02` [عالية — `ContentMediaService`]:**
   - تغيير أخطاء `RowVersion` من `CatalogValidationException` (`400`) إلى `CatalogConflictException` (`409`).
   - في `ReplaceImageAsync`: توليد مفتاح تخزين جديد (`StorageKey` جديد) بدل الاستبدال فوق نفس المسار (احترامًا لـ `Cache-Control: immutable`) والتحقق من `RowVersion` على نفس السياق قبل الحفظ مع حذف الملف الجديد عند الفشل (وعدم حذف القديم إن كان مرجعيًا).
   - في `UploadAsync`: تنظيف الملفات المخزنة في `catch` عند فشل `SaveChangesAsync`.
3. **`P02-BUG-03` [متوسطة — كاش العلامة المائية]:** استدعاء `StoreChanges.Publish(StoreChanges.Area.Catalog)` عند إتمام `WatermarkReapplyJob` باستبدال صورة واحدة على الأقل (ومراجعة `StoreChanges.AffectsCatalogSettings` لعدم تطابق `/controls` و`/language` في Phase 11/12).
4. **`P02-BUG-04` [متوسطة — `LikePattern`]:** تطبيق `LikePattern.Contains` + `LikePattern.Escape` في `ProductSearchService` (`SuggestAsync`, `GetProductsAsync`) و`ContentMediaService.ListAsync`.
5. **`P02-BUG-05` [متوسطة — حد طول `Slug`]:** إضافة معامل `maxLength` في `CatalogValidation.Slug(value, maxLength: 160)` للأقسام والماركات (`200` للمنتجات) ليرجع `400` بدل `409`/`22001`.
6. **`P02-BUG-06` [متوسطة — `StockPhotoCopy` و`RetailEndpoints`]:** حفظ كامل خصائص `StockItemPhoto` (`AltText`, `ContentHash`, `Width`, `Height`, `IsRealConditionPhoto`) في `StockPhotoCopyService`؛ وتنظيف الملف في `catch` عند فشل `AddPhotoAsync`؛ وعدم حذف ملف صورة من القرص عند إزالتها من قطعة/تجميعة إذا كانت مرجعية في `order_lines.thumbnail_storage_key_snapshot`.
7. **`P02-BUG-07` [منخفضة–متوسطة]:** استدعاء `BaseCategorySpecs.WithEnglishName` في `CategorySpecService.GetEffectiveSpecsAsync`؛ إضافة `IconKey` و`PriceLabels` إلى `CatalogAuditRestore`؛ وإضافة حارس دورات `visited` في `CategoryPriceRules.Effective`.
8. **`P02-BUG-08` [منخفضة–متوسطة]:** قفل صف المنتج ومنع ترك منتج بلا صورة أساسية ومعاملة موحدة وفحص `ThumbnailStorageKey` في `ProductImageService`؛ فحص `Enum.IsDefined` في `ProductManagementService`؛ رفض بادئة `private/` في `TaxonomyService` (`IconStorageKey`/`LogoStorageKey`)؛ وفحص `<`/`>` في `MediaText.Tags`.
   - *تنبيه إلزامي:* إضافة ترجمة عربية فصحى في `ApiErrorMessages.cs` لكل رسالة خطأ جديدة لتنجح `ApiErrorCatalogTests`.

### ثانيًا: فجوات الاختبار المطلوب إغلاقها لرفع Phase 02 إلى `VERIFIED` (`P02-GAP-01`)
1. اختبارات تكامل PostgreSQL 17 لـ `CatalogMediaMaintenanceService` (`AuditAsync` + `CleanupOrphansAsync`) تثبت بقاء البانرات والأفاتارات و`.original` لقطع المخزون/التجميعات و`ThumbnailStorageKeySnapshot` في الطلبات سليمة 100% وحذف اليتيم الحقيقي فقط.
2. اختبارات تكامل لـ `StockPhotoCopyService` (من `.original` ومن `.webp`) و`TaxonomyImageService` (`/categories/{id}/image`, `/brands/{id}/logo`).
3. اختبارات لـ `WatermarkReapplyJob` (بث `StoreChanges.CatalogKey`), `ProductSearchService`/`ContentMediaService` (`%`/`_`), `ContentMediaService` (`409` و`StorageKey` جديد), `Slug` > 160 (`400`), وسباق `ProductImageService.IsPrimary`.

---

## 3. قيود إلزامية لا تُمس
- **اترك `DEC-01` (موديول `src/Modules/Inventory` والمخازن) معلقًا** ولا تحذف أي ملف أو جدول أو نقطة API أو اختبار مرتبط به.
- **اترك `DEC-02`–`DEC-11` معلقة** لحين قرار المالك.
- **لا تعدّل أي ملفات واجهة `apps/web/`** (متطلبات الواجهة موثقة في `frontend-handoff.md` لـ Codex).
- **احتفظ بقائمة المتابعة قبل التسليم من Phase 01** (`docs/backend-review/10-pre-delivery-followup.md`: `P01-QA-OBS-01`, `02`, `03`, `P01-BUG-15ج`, `P01-BUG-03`).
