# سجل تنفيذ الإصلاحات — Phase 02 Implementation Log

- **المرحلة:** Phase 02 — الكتالوج والأقسام والمواصفات والمنتجات والصور والعلامة المائية وموديول المخازن
- **تاريخ التنفيذ:** 2026-12-18
- **الفرع:** `codex/fix-store-delivery` (بلا Commit / Push / Deploy؛ مع حفظ كامل تعديلات Codex وNeon السابقة وتعديلات Phase 01 دون أي مساس).
- **الحالة الحالية:** **`FIXED`** *(بانتظار جولة التحقق المستقل وضمان الجودة `Independent QA` قبل رفع الحالة إلى `VERIFIED` وقبل الانتقال إلى Phase 03)*.
- **المرجع المعتمد:** `docs/backend-review/phases/phase-02/{01-functional-map,02-rules-and-traceability,03-handoff-neon-extra,04-independent-review-and-fix-plan}.md`، `docs/neon-review.md`، `AGENTS.md`، `docs/01-business.md`، `docs/02-architecture.md`، `docs/03-security.md`، `docs/04-engineering-standards.md`.
- **ضوابط النطاق:**
  - بعد اعتماد المالك الرسمي لـ **`DEC-01`–`DEC-11`** (`docs/08-codex-neon-delivery-plan.md`): نُفّذت بنود Phase 02 المعتمدة (`DEC-01`, `DEC-11`) وتهيئة `FUT-05` المعمارية داخل نطاق Phase 02 فقط دون مساس ببيانات/جداول `warehouses` أو تنفيذ ميزات المراحل الأخرى.
  - `0` تعديلات على `apps/web/` أو ملفات الواجهة.
  - مزامنة إضافية غير كاسرة لـ `packages/api-client/openapi.v1.json` (`DEC-11` فقط؛ `ApiContractTests 4/4` و`@mas/api-client 5/5` و`@mas/web typecheck/lint/unit` سليمة 100%).
  - `0` عمليات تنظيف أو حذف على قاعدة البيانات الأصلية أو `App_Data/catalog-media`.

---

## ملخص تنفيذي حسب أولوية التنفيذ

| الأولوية / الحزمة | العيوب المشمولة | الحالة |
|---|---|---|
| **الأولوية 1: حماية سلامة البيانات والصور** | `P02-BUG-01` (حرج)، `P02-BUG-09` (جديد — عالٍ: EXIF + `+1 byte`)، `P02-BUG-06` (متوسطة: نسخ وحذف صور المخزون/التجميعات وتسرب الرفع) | **`FIXED`** *(مُختبَر في بيئة معزولة بانتظار Independent QA)* |
| **الأولوية 2: اتساق الحفظ والاستبدال والكاش والمزامنة** | `P02-BUG-02` (عالية: `ContentMediaService` + `ReplaceImageAsync` + `409`)، `P02-BUG-03` (متوسطة: بث `StoreChanges.Area.Catalog` بعد `WatermarkReapplyJob` + تصحيح `AffectsCatalogSettings`) | **`FIXED`** *(مُختبَر في بيئة معزولة بانتظار Independent QA)* |
| **الأولوية 3: البزنس لوجيك والبحث والتحقق والتزامن والأوديت** | `P02-BUG-04` (`LikePattern`)، `P02-BUG-05` (`Slug` 160)، `P02-BUG-07` (`WithEnglishName` + `CatalogAuditRestore` + دورات `CategoryPriceRules` + `409` concurrency)، `P02-BUG-08` (تزامن `ProductImageService` + `Enum.IsDefined` + حظر `private/`/`settings/` + `MediaText.Tags`) | **`FIXED`** *(مُختبَر في بيئة معزولة بانتظار Independent QA)* |
| **إغلاق فجوات الاختبارات** | `P02-GAP-01` (`CatalogMediaSafetyTests.cs` الجديد + توسيع 6 ملفات اختبار) | **`FIXED`** *(بانتظار Independent QA)* |
| **تنفيذ قرارات المالك المعتمدة لـ Phase 02 + تهيئة R2** | `DEC-01` (تعطيل دليل المخازن القديم بمفتاح ميزة + `LikePattern`)، `DEC-11` (`/products/paged` + علامة مائية لـ `CatalogProduct` + تقييد وتعليق `media-audit/cleanup`)، تهيئة `FUT-05` (`CatalogMediaCategory` + `Catalog:Media:Provider=Local`) | **`FIXED`** *(بانتظار Independent QA)* |
| **بنود بيانات المتجر والتنسيق** | `A03-CAT-01`, `A03-CAT-02`, `A01-QA-01`, ومتابعة `DEC-02..10` و`FUT-01..06` | **`OPEN` / `PLANNED` في `10-pre-delivery-followup.md`** |

---

## تفاصيل الإصلاحات (Finding-by-Finding)

### 1. `P02-BUG-01` — حماية ملفات الوسائط الحية وملفات `.original` في `CatalogMediaMaintenanceService`
- **السبب الجذري (Root Cause):**
  1. لم يكن لـ `Storefront` (`store_banners`, `content_articles`, `store_settings`) ولا `Identity` (`user_accounts.avatar_storage_key`) أي تطبيق لـ `IMediaReferenceGuard`، فكان `CleanupOrphansAsync` يعتبر كل صور البانرات (`banners/`) والأفاتارات (`avatars/`) والمقالات يتيمة ويحذفها نهائيًا بعد 30 دقيقة.
  2. في `RetailMediaReferenceGuard`: لم يتحقق من `order_items.thumbnail_storage_key_snapshot`، وكان يبحث في `stock_items.photos` و`assemblies.photos` بالمفتاح الخام مما يفشل عند فحص ملفات `.original` (المخزّنة باسم `.original` على القرص بينما JSON يحوي `.webp` فقط).
  3. لم يكن `CatalogMediaMaintenanceService.AuditAsync` يستدعي `IMediaReferenceGuard` إطلاقًا، مما أنتج تقارير تدقيق مضللة تصنّف الصور الحية كيتيمة.
  4. افتقرت نقطة `POST /api/v1/admin/catalog/media-audit/cleanup` لتسجيل حدث في سجل الأمان (`security_audit_events`).
- **الأثر:** فقدان نهائي لصور البانرات والمقالات والأفاتارات وصور الطلبات التاريخية وتدمير ملفات `.original` اللازمة لإعادة تطبيق العلامة المائية عند تشغيل التنظيف.
- **الإصلاح:**
  - إضافة دوال مساعدة آمنة `CatalogMediaKeys.TryGetOriginalKey` و`TryGetWebpKeyForOriginal` في `WatermarkPlacement.cs`.
  - توسيع `IMediaReferenceGuard` بدالة جمعية ذات تنفيذ افتراضي `GetReferencedKeysAsync(CancellationToken)` للتحقق الجماعي السريع في `AuditAsync` و`CleanupOrphansAsync`.
  - إنشاء `StorefrontMediaReferenceGuard` لحماية `StoreBanners` (`ImageStorageKey` و`MobileImageStorageKey`)، و`ContentArticles` (`IgnoreQueryFilters()` لتغطية المقالات المحذوفة ناعمًا في السلة: `MainImageStorageKey` + `BlocksArJson` + `BlocksEnJson` عبر `ArticleBlockRules.ImageKeys`)، و`StoreSettings.Logos`.
  - إنشاء `IdentityMediaReferenceGuard` لحماية `UserAccounts.AvatarStorageKey`.
  - تحديث `RetailMediaReferenceGuard` لتنفيذ `GetReferencedKeysAsync` (`StockItems.Photos` + `Assemblies.Photos` + `OrderItems.ThumbnailStorageKeySnapshot`) وتحسين `FindReferencesAsync` لربط `.original` بملفه `.webp` المقابل والتحقق الدقيق على الصور المفكوكة من JSON + `OrderItems`.
  - تسجيل الحارسين الجديدين في `Program.cs`.
  - تحديث `CatalogMediaMaintenanceService` بحيث يستدعي `AuditAsync` و`CleanupOrphansAsync` كل الحراس (`GetReferencedKeysAsync` + التحقق المزدوج عبر `FindReferencesAsync`)، وتحمي `Evaluate` ملفات `.original` عند وجود `.webp` مرجعي دون توليد `MissingStorageKeys` كاذبة، وتتحقق `IsReferencedAsync` مباشرةً قبل الحذف من المفتاح ورفيقه `.webp` عبر `CatalogDbContext` وكل الحراس.
  - إضافة تسجيل `SecurityAuditEntry("Catalog.MediaCleanup", ...)` بمفاتيح `count` و`filesDeleted` المسموحة مسبقًا في `CatalogEndpoints.Products.cs` (دون تغيير Step-Up أو الصلاحيات التزامًا بـ `DEC-11`).
- **الملفات المعدَّلة والمُنشأة:**
  - `src/Modules/Catalog/WatermarkPlacement.cs`
  - `src/Modules/Catalog/CatalogMediaReferenceGuard.cs`
  - `src/Modules/Catalog/CatalogMediaMaintenanceService.cs`
  - `src/Host/HardwareStore.Api/RetailMediaReferenceGuard.cs`
  - `src/Host/HardwareStore.Api/Media/StorefrontMediaReferenceGuard.cs` *(جديد)*
  - `src/Host/HardwareStore.Api/Media/IdentityMediaReferenceGuard.cs` *(جديد)*
  - `src/Host/HardwareStore.Api/Program.cs`
  - `src/Host/HardwareStore.Api/CatalogEndpoints.Products.cs`
- **الاختبارات:** `CatalogMediaSafetyPostgreSqlTests.Media_audit_and_cleanup_protect_banners_articles_avatars_stock_originals_and_order_snapshots_and_record_security_audit` (`CatalogMediaSafetyTests.cs`) + `CatalogTests` + `MediaRulesTests`.
- **النتيجة:** **PASS** — بقيت البانرات (مكتبي + هاتف)، المقالات (منشورة وفي السلة)، الأفاتارات، صور المخزون والتجميعات وملفاتها `.original`، وصور الطلبات التاريخية سليمة 100%؛ حُذف اليتيم الحقيقي فقط وسُجّل `Catalog.MediaCleanup` في `security_audit_events`.
- **المتبقي:** مراجعة مستقلة (`Independent QA`)؛ ويبقى قرار تقييد `media-audit/cleanup` بـ `Step-Up` معلقًا في `DEC-11`.

---

### 2. `P02-BUG-09` [جديد — عالية] — تلف الصور المستطيلة ذات EXIF المدوَّر + خطأ `+1 byte` وتطبيع `RootPath` في `CatalogMediaStorage`
- **السبب الجذري (Root Cause):**
  1. في `SkiaCatalogImageProcessor.ApplyOrientation` كانت قيم `TransX`/`TransY` معكوسة بين `width` و`height` لحالات `SKEncodedOrigin.RightTop` (EXIF 6) و`RightBottom` (EXIF 7) و`LeftBottom` (EXIF 8).
  2. في `ReadBoundedAsync` سمح التعبير `options.MaxUploadBytes + 1L` بتجاوز الحد بمقدار بايت واحد.
  3. في `ResolvePath` لم يُطبَّع `options.RootPath` عبر `Path.GetFullPath`.
- **الأثر:** حفظ صور المنتجات الملتقطة رأسيًا من الهواتف (غير مربعة مع EXIF 6/7/8) مقصوصة أو فارغة جزئيًا؛ وقبول ملف أكبر من الحد ببايت واحد.
- **الإصلاح:** تصحيح الإزاحات الهندسية في `ApplyOrientation` (`RightTop: TransX = height`، `RightBottom: TransX = height, TransY = width`، `LeftBottom: TransY = width`)، وضبط `remaining = options.MaxUploadBytes`، وتطبيع `rootPath` بـ `Path.GetFullPath`.
- **الملفات المعدَّلة:** `src/Modules/Catalog/CatalogMediaStorage.cs`.
- **الاختبارات:** `CatalogTests`: `Image_processor_rotates_non_square_exif_orientations_without_clipping` (للحالات `RightTop`, `RightBottom`, `LeftBottom` بالتحقق من البكسل في الأركان على JPEG `80×40`) + `Local_media_storage_rejects_uploads_exceeding_max_bytes_by_one_byte`.
- **النتيجة:** **PASS**.
- **المتبقي:** مراجعة مستقلة (`Independent QA`).

---

### 3. `P02-BUG-06` — سلامة نسخ وحذف صور المخزون والتجميعات ومنع تسرب الملفات عند فشل الحفظ
- **السبب الجذري (Root Cause):**
  1. أسقط `StockPhotoCopyService` خصائص `AltText`, `ContentHash`, `Width`, `Height`.
  2. نقاط رفع الصور في `RetailEndpoints.StockItems.cs`, `RetailEndpoints.Assemblies.cs`, و`ProfileAvatarEndpoints.cs` لم تحذف الملف المرفوع في `catch` إذا فشل الحفظ في قاعدة البيانات.
  3. نقاط إزالة صورة من قطعة مخزون أو تجميعة كانت تحذف الملفات من القرص مباشرةً دون التحقق من مراجع `order_items.thumbnail_storage_key_snapshot` أو أي حارس آخر.
- **الأثر:** فقدان بيانات الصورة الوصفية والأبعاد عند النسخ، تراكم ملفات يتيمة عند فشل الرفع، وخطر كسر صور الطلبات التاريخية عند إزالة صورة من قطعة مخزون.
- **الإصلاح:**
  - تحديث `StockPhotoCopyService` لحفظ `AltText`, `ContentHash = stored.ContentHash ?? photo.ContentHash`, `Width`, `Height` مع تعيين `IsRealConditionPhoto = false` عمدًا تطبيقًا لقاعدة `docs/01-business.md §3` (حالة قطعة فعلية لا تُنسخ لقطعة أخرى).
  - إضافة `try/catch` لحذف الملف المخزن عند فشل `AddPhotoAsync` في `RetailEndpoints.StockItems.cs` و`RetailEndpoints.Assemblies.cs`، وعند فشل `ReplaceAvatarAsync` في `ProfileAvatarEndpoints.cs`.
  - إنشاء `MediaReferenceDeletion.DeleteUnreferencedPhotoFilesAsync` لفحص كل ملف فرديًا (`StorageKey`, `ThumbnailStorageKey`, `.original`) عبر جميع `IMediaReferenceGuard` وحذف غير المرجعي فقط.
- **الملفات المعدَّلة والمُنشأة:**
  - `src/Host/HardwareStore.Api/Media/StockPhotoCopy.cs`
  - `src/Host/HardwareStore.Api/Media/MediaReferenceDeletion.cs` *(جديد)*
  - `src/Host/HardwareStore.Api/Retail/RetailEndpoints.StockItems.cs`
  - `src/Host/HardwareStore.Api/Retail/RetailEndpoints.Assemblies.cs`
  - `src/Host/HardwareStore.Api/ProfileAvatarEndpoints.cs`
- **الاختبارات:** `CatalogMediaSafetyPostgreSqlTests`: `Stock_photo_copy_preserves_metadata_clears_real_condition_flag_and_supports_webp_fallback` + `Removing_stock_item_photo_preserves_thumbnail_referenced_by_order_snapshot_and_cleans_up_unreferenced_files` + `StockItemPostgreSqlTests` + `AssemblyPostgreSqlTests` + `StaffProfileTests`.
- **النتيجة:** **PASS**.
- **المتبقي:** مراجعة مستقلة (`Independent QA`).

---

### 4. `P02-BUG-02` — إصلاح `ContentMediaService` (`409 Conflict`، مفاتيح `immutable` جديدة، تنظيف الفشل، وحماية `Trash`)
- **السبب الجذري (Root Cause):**
  1. كانت تعارضات `RowVersion` ترمي `CatalogValidationException` (`400`) بدل `CatalogConflictException` (`409`).
  2. `ReplaceImageAsync` كان يستبدل الملف فوق نفس `StorageKey` (`replace: true`) قبل إعادة فحص `RowVersion` في `updateDb`، مما يُفسد الصور المخزنة مؤقتًا برأس `Cache-Control: public, max-age=31536000, immutable` ويدمّر الملف الحي حتى لو فشل التحديث بتعارض.
  3. `UploadAsync` لم ينظف الملفات على القرص عند فشل `SaveChangesAsync`.
  4. `DeleteAsync` و`ListUsagesAsync` فحصا `StorageKey` دون `ThumbnailStorageKey`، كما لم يفحص `ContentMediaTrashSource` حراس المراجع قبل الإزالة النهائية.
- **الأثر:** كسر كاش الصور للمستخدمين بعد الاستبدال، تلف الملف الحي عند تزامن التعديل، استجابة `400` غير مطابقة لعقد التزامن المتفائل، وتسرب ملفات على القرص.
- **الإصلاح:**
  - تحويل جميع تعارضات `RowVersion` و`DbUpdateConcurrencyException` إلى `CatalogConflictException` (`409`).
  - تعديل `LocalCatalogMediaStorage.SaveContentImageAsync` لتوليد `fileId = Guid.CreateVersion7()` جديد دائمًا عند `replace == true` (`overwrite: false`) مع تنظيف الملفات الجديدة عند أي فشل كتابة.
  - تحديث `ContentMediaService.ReplaceImageAsync` لإعادة فحص `RowVersion` داخل `updateDb`، وتحديث `StorageKey`/`ThumbnailStorageKey`/`OriginalStorageKey`، وحذف الملفات الجديدة في `catch` عند الفشل، وحذف الملفات القديمة بعد الحفظ فقط إذا لم تعد مرجعية لأي حارس.
  - إضافة `try/catch` تنظيف الملفات في `UploadAsync`.
  - فحص `StorageKey` و`ThumbnailStorageKey` (بلا تكرار) في `DeleteAsync` و`ListUsagesAsync`، وحقن `IEnumerable<IMediaReferenceGuard>?` في `ContentMediaTrashSource`.
- **الملفات المعدَّلة:**
  - `src/Modules/Catalog/CatalogMediaStorage.cs`
  - `src/Modules/Catalog/ContentMediaService.cs`
  - `src/Modules/Catalog/ContentMediaTrashSource.cs`
- **الاختبارات:** `ContentMediaTests.cs` (تحديث توقعات `409` + اختبار تكامل جديد مع `LocalCatalogMediaStorage` الحقيقي: مفتاح جديد عند الاستبدال، بقاء الملف الحي عند `409`، حفظ الملف القديم المرجعي، تنظيف القرص عند فشل `UploadAsync`).
- **النتيجة:** **PASS** (`ContentMediaPostgreSqlTests 4/4`).
- **المتبقي:** مراجعة مستقلة (`Independent QA`)؛ وتم تحديث ملاحظة التوافق في `frontend-handoff.md`.

---

### 5. `P02-BUG-03` — بث إشعار الكتالوج بعد `WatermarkReapplyJob` وتصحيح مفاتيح `StoreChanges.AffectsCatalogSettings`
- **السبب الجذري (Root Cause):**
  1. لم يكن `WatermarkReapplyJob` يحقن `StoreChanges` أو يبث `StoreChanges.Area.Catalog` بعد تبديل مفاتيح الصور في الخلفية.
  2. كانت `StoreChanges.AffectsCatalogSettings` تقارن `"/store-control"` و`"/languages"` بدل المفاتيح الفعلية `"/controls"` (`StoreControlSettings.Key`) و`"/language"` (`LanguageSettings.Key`).
- **الأثر:** تقادم `StoreReadCache` و`OutputCache` وواجهات SSE بعد إعادة تطبيق العلامة المائية أو تعديل إعدادات التحكم واللغة.
- **الإصلاح:**
  - حقن `StoreChanges` في `WatermarkReapplyJob` وبث `StoreChanges.Area.Catalog` عندما يكون `result.Replaced > 0`.
  - تصحيح `StoreChanges.AffectsCatalogSettings` لتطابق `"/controls"` و`"/language"`.
- **الملفات المعدَّلة:**
  - `src/Host/HardwareStore.Api/Media/WatermarkReapply.cs`
  - `src/Host/HardwareStore.Api/Retail/StoreChanges.cs`
- **الاختبارات:** `CatalogMediaSafetyPostgreSqlTests.Watermark_reapply_job_publishes_catalog_change_when_photos_are_replaced` + `StoreChangesTests` (`AffectsCatalogSettings` لحالات `/controls` و`/language`).
- **النتيجة:** **PASS**.
- **المتبقي:** مراجعة مستقلة (`Independent QA`).

---

### 6. `P02-BUG-04` — تطبيق `LikePattern` في استعلامات البحث عن المنتجات ومكتبة الوسائط
- **السبب الجذري (Root Cause):** تمرير `$"%{term}%"` خامًا إلى `EF.Functions.ILike` في `ProductSearchService` (`SuggestAsync`, `GetProductsAsync`) و`ContentMediaService.ListAsync`.
- **الأثر:** تطابق محارف `%` و`_` كمحارف بدل (`wildcards`) فتُرجع نتائج خاطئة أو شاملة للجدول.
- **الإصلاح:** استخدام `LikePattern.Contains(trimmed)` مع `LikePattern.Escape`.
- **الملفات المعدَّلة:**
  - `src/Modules/Catalog/Features/Products/ProductSearchService.cs`
  - `src/Modules/Catalog/ContentMediaService.cs`
- **الاختبارات:** اختبارات هروب `%` و`_` في `CatalogPostgreSqlTests.cs` و`ContentMediaTests.cs`.
- **النتيجة:** **PASS**.
- **المتبقي:** مراجعة مستقلة (`Independent QA`).

---

### 7. `P02-BUG-05` — مطابقة حد طول `Slug` في الأقسام والماركات (`160` حرفًا → `400` بدل `409`)
- **السبب الجذري (Root Cause):** حد `CatalogValidation.Slug` كان `200` ثابتًا بينما عمودا `categories.slug` و`brands.slug` بحد `160` حرفًا، فكان تجاوز 160 يمر من التحقق ويصطدم بقاعدة البيانات (`22001`) ويُعاد خطأً كـ `409 Conflict`.
- **الأثر:** رمز حالة ورسالة خطأ مضللة للمدير عند إدخال رابط طويل.
- **الإصلاح:** إضافة معامل `maxLength = 200` في `CatalogValidation.Slug` مع التحقق بعد تطبيع `FormKC`، وتمرير `160` في `TaxonomyService` (`SaveCategoryAsync` و`SaveBrandAsync`).
- **الملفات المعدَّلة:**
  - `src/Modules/Catalog/CatalogValidation.cs`
  - `src/Modules/Catalog/Features/Taxonomy/TaxonomyService.cs`
- **الاختبارات:** `CatalogTests.cs` + `CatalogPostgreSqlTests.cs` (رفض 161 حرفًا بـ `400` وقبول 160).
- **النتيجة:** **PASS**.
- **المتبقي:** مراجعة مستقلة (`Independent QA`) + ضبط `maxLength={160}` في نماذج الواجهة موثق في `frontend-handoff.md`.

---

### 8. `P02-BUG-07` — اتساق `NameEn` للمواصفات، واكتمال `CatalogAuditRestore`، وحارس الدورات، وتقوية `409` في خدمات الكتالوج
- **السبب الجذري (Root Cause):**
  1. `CategorySpecService.GetEffectiveSpecsAsync` لم يطبّق `BaseCategorySpecs.WithEnglishName`.
  2. `CatalogAuditRestore` لم يشمل `CatalogCategory.IconKey` و`PriceLabels`.
  3. `CategoryPriceRules.Effective` خلا من حارس دورات `visiting` عند تلقي بيانات فيها دورة آباء.
  4. عدة خدمات (`TaxonomyOrderService`, `TaxonomyImageService`, `CategorySpecService`, `ProductManagementService.SetProductStatusAsync`) لم تُحوّل `DbUpdateConcurrencyException` إلى `CatalogConflictException` (`409`).
- **الأثر:** نقص الترجمة الإنجليزية للمواصفات في endpoint شجرة المواصفات، استرجاع أوديت ناقص للقسم، خطر `StackOverflowException` عند تلف بيانات شجرة، و`500` بدل `409` عند تعارض التزامن.
- **الإصلاح:**
  - تطبيق `BaseCategorySpecs.WithEnglishName` في `CategorySpecService.GetEffectiveSpecsAsync`.
  - إضافة `IconKey` و`PriceLabels` في `CatalogAuditRestore`.
  - إضافة `HashSet<Guid> visiting` في `CategoryPriceRules.Effective`.
  - التقاط `DbUpdateConcurrencyException` وتحويله إلى `CatalogConflictException` (`409`) في الخدمات المذكورة (مع تنظيف الملف الجديد عند تعارض `TaxonomyImageService`).
- **الملفات المعدَّلة:**
  - `src/Modules/Catalog/Features/Taxonomy/CategorySpecService.cs`
  - `src/Modules/Catalog/CatalogAuditRestore.cs`
  - `src/Modules/Catalog/Features/Taxonomy/CategoryPriceRules.cs`
  - `src/Modules/Catalog/Features/Taxonomy/TaxonomyOrderService.cs`
  - `src/Modules/Catalog/Features/Taxonomy/TaxonomyImageService.cs`
  - `src/Modules/Catalog/Features/Products/ProductManagementService.cs`
- **الاختبارات:** `CategorySpecTests.cs`, `CategoryPriceRulesTests.cs` (اختبار الدورة), `CatalogMediaSafetyTests.cs` (استرجاع `IconKey` و`PriceLabels` + `TaxonomyImageService`).
- **النتيجة:** **PASS**.
- **المتبقي:** مراجعة مستقلة (`Independent QA`).

---

### 9. `P02-BUG-08` — تزامن `ProductImageService`، وفحص `Enum.IsDefined`، ومنع حذف/ربط المسارات الخاصة في `Taxonomy`، و`MediaText.Tags`
- **السبب الجذري (Root Cause):**
  1. `ProductImageService`: غياب قفل صف المنتج `FOR UPDATE` (يؤدي لسباق `23505 -> 500` عند الرفع المتوازي)، اصطدام الفهرس الفريد `ux_product_images_one_primary` عند تبديل الصورة الرئيسية لصورة ذات `Id` أصغر في `SaveChangesAsync` واحد، إمكانية ترك منتج بصور بلا صورة رئيسية، وعدم فحص `ThumbnailStorageKey`/`OriginalStorageKey` أو توحيد المعاملة عند الحذف.
  2. `ProductManagementService`: غياب `Enum.IsDefined` لـ `Status` و`Condition`.
  3. `TaxonomyService` + `TaxonomyImageService`: قبول `IconStorageKey`/`LogoStorageKey` خامًا دون رفض `private/` أو `settings/` أو المسارات خارج البادئة، مما كان قد يمكّن من حذف ملف غير تابع عند استبدال الأيقونة/الشعار.
  4. `MediaText.Tags`: غياب تطبيع `FormC` ورفض `<`/`>`.
- **الأثر:** أخطاء `500` تحت التزامن، كسر قاعدة الصورة الرئيسية، قبول قيم enum غير صالحة، وثغرة حذف ملفات غير مصرح بها عبر مفتاح أيقونة/شعار.
- **الإصلاح:**
  - في `ProductImageService`: قفل `SELECT 1 FROM products WHERE id = {productId} FOR UPDATE` داخل معاملة في `AddImageAsync`/`UpdateImageAsync`/`DeleteImageAsync`، حفظ تصفير `IsPrimary = false` قبل تعيين `IsPrimary = true`، منع إزالة الرئيسية إن كانت وحيدة (`400`) وترقية التالية تلقائيًا إن وُجدت، وفحص كل مفاتيح الصورة (`StorageKey`, `ThumbnailStorageKey`, `OriginalStorageKey`) ضد `IMediaReferenceGuard` داخل المعاملة ثم حذف الملفات بعد `CommitAsync` فقط.
  - إضافة `Enum.IsDefined` في `ProductManagementService`.
  - إضافة `CatalogValidation.OptionalPublicAssetKey(value, expectedPrefix, field)` في `CatalogValidation.cs` واستخدامها في `TaxonomyService` (`"categories/"` و`"brands/"`) + حراسة حذف `previous` في `TaxonomyImageService` (التحقق من البادئة وغياب المراجع المشتركة).
  - تطبيع `FormC` ورفض `<`/`>` في `MediaText.Tags`.
  - إضافة الترجمة العربية الفصحى للرسالتين الجديدتين ومفتاح الحقل `"isPrimary"` في `ApiErrorMessages.cs`.
- **الملفات المعدَّلة:**
  - `src/Modules/Catalog/Features/Products/ProductImageService.cs`
  - `src/Modules/Catalog/Features/Products/ProductManagementService.cs`
  - `src/Modules/Catalog/CatalogValidation.cs`
  - `src/Modules/Catalog/Features/Taxonomy/TaxonomyService.cs`
  - `src/Modules/Catalog/Features/Taxonomy/TaxonomyImageService.cs`
  - `src/Modules/Catalog/ContentMediaService.cs`
  - `src/Host/HardwareStore.Api/ApiErrors/ApiErrorMessages.cs`
- **الاختبارات:** `CatalogPostgreSqlTests.cs` (`Task.WhenAll` 4 رفعات متوازية، تبديل الرئيسية إلى `Id` أصغر، منع الصفر-رئيسية، حماية `ThumbnailStorageKey`، `Enum.IsDefined`)، `CatalogMediaSafetyTests.cs` (رفض `private/` و`settings/` و`..` وحماية ملف `settings/` في `TaxonomyImageService`)، `ContentMediaTests.cs` (رفض `<`/`>` في `Tags`)، و`ApiErrorCatalogTests` (`6/6`).
- **النتيجة:** **PASS**.
- **المتبقي:** مراجعة مستقلة (`Independent QA`).

---

### 10. استكمال قرارات المالك المعتمدة في Phase 02 (`DEC-01` و`DEC-11`) والتهيئة المعمارية لـ `FUT-05` (Cloudflare R2 وفصل الفئات)
- **السبب والمرجع:** اعتماد المالك الرسمي لجدول `DEC-01`–`DEC-11` والمتطلبات المستقبلية في `docs/08-codex-neon-delivery-plan.md`.
- **التنفيذ:**
  1. **`DEC-01` (دليل المخازن القديم خلف مفتاح ميزة):** إضافة `Features:LegacyWarehousesEnabled = false` في `appsettings.json` و`LegacyWarehousesOptions` في `Program.cs` ومرشّح `.RequireLegacyWarehousesEnabled()` في `InventoryEndpoints.cs` لإرجاع `404 ProblemDetails` (بالعربية والإنجليزية) افتراضيًا دون حذف الجداول أو البيانات ومع استمرار مخزون البيع الفعلي؛ وتحصين `WarehouseDirectoryService.cs` بـ `LikePattern`.
  2. **`DEC-11` (تقييد وتعليق `media-audit/cleanup`):** قصر `POST /api/v1/admin/catalog/media-audit/cleanup` على المالك (`System.Purge` المصنفة `OwnerOnly`) + `RequireStepUp()` (`X-Step-Up-Code`) + رمز المعاينة المسبقة الإلزامي `PreviewToken` (SHA-256 لقائمة اليتيمة في `CatalogMediaAuditView` مع رفض `400` عند غيابه و`409` عند تغيّر القائمة) + تعليق افتراضي `Catalog:Media:OrphanCleanupEnabled = false` (`409 Conflict`) حتى اعتماد Independent QA وإذن المالك.
  3. **`DEC-11` (بحث وترقيم خادمي للكتالوج المرجعي + علامة مائية لصور المنتجات التجارية):**
     - إضافة `ProductManagementService.GetProductsPageAsync` ونقطة `GET /api/v1/admin/catalog/products/paged` (`PagedResult<ProductSummaryView>` مع هروب `%`/`_`) مع إبقاء `GET /api/v1/admin/catalog/products` دون تغيير لعدم كسر `apps/web/src/features/admin/offers/offers-api.ts`.
     - تمرير `MediaWatermarkSource.ForPhotosAsync` في `CatalogEndpoints.Products.cs` إلى `ProductImageService.AddImageAsync`، وتوسيع `WatermarkReapplyService` ليشمل صور `CatalogProduct` أيضًا (بمفاتيح جديدة `immutable` مع الحفاظ على `.original` والملفات التاريخية).
  4. **`FUT-05` (تهيئة معمارية لـ Cloudflare R2 وفصل فئات الوسائط دون نقل الآن):** إضافة `CatalogMediaCategory` و`CatalogMediaKeys.Classify`/`IsProductMedia`/`IsPublicWebp` في `WatermarkPlacement.cs` و`Catalog:Media:Provider = "Local"` في `CatalogMediaOptions`/`CatalogModuleRegistration.cs` مع فشل مبكر واضح لأي مزود غير مفعّل حاليًا، استعدادًا لمزود R2 القابل للتبديل مع خطة الرجوع في Phase 12.
  5. **مزامنة العقد والترجمة:** تحديث `packages/api-client/openapi.v1.json` بالإضافة غير الكاسرة وإضافة الترجمات العربية الأربع ومفتاح `"previewToken"` في `ApiErrorMessages.cs`.
- **الملفات المعدَّلة:** `appsettings.json`, `Program.cs`, `InventoryEndpoints.cs`, `WarehouseDirectoryService.cs`, `CatalogEndpoints.Products.cs`, `WatermarkReapply.cs`, `ApiErrorMessages.cs`, `WatermarkPlacement.cs`, `CatalogMediaStorage.cs`, `CatalogModuleRegistration.cs`, `CatalogMediaMaintenanceService.cs`, `ProductManagementService.cs`, `ProductImageService.cs`, و`packages/api-client/openapi.v1.json`.
- **الاختبارات:** `CatalogMediaSafetyTests.cs` (`9` اختبارات PG17 شاملة `DEC-01` تعطيل/تفعيل + `DEC-11` 403/StepUp/Suspended/400/409/200 + وسم وإعادة وسم `CatalogProduct` + `/products/paged`)، `CatalogTests.cs` (`11` حالة `CatalogMediaKeys.Classify`), `WarehouseDirectoryTests.cs` (`%` wildcard)، `ApiContractTests` (`4/4`)، `ApiErrorCatalogTests` (`6/6`)، `@mas/api-client` (`5/5`)، و`@mas/web` (`typecheck`, `lint`, `1060/1060` unit).
- **المتبقي:** مراجعة مستقلة (`Independent QA`) قبل رفع Phase 02 إلى `VERIFIED` وقبل الانتقال إلى Phase 03. *(ملاحظة: `WarehouseDirectoryService` متروك دون تعديل تحت `DEC-01`.)*
