# تقرير التحقق المستقل وضمان الجودة — Phase 02 Independent Verification

- **المرحلة:** Phase 02 — الكتالوج والأقسام والمواصفات والمنتجات والصور والعلامة المائية وموديول المخازن (`P02-BUG-01`–`09`, `P02-GAP-01`, `DEC-01`, `DEC-11`, وتهيئة `FUT-05`)
- **تاريخ التحقق المستقل:** 2026-12-18
- **الدور:** Independent Quality Assurance (مراجعة مستقلة كاملة لجميع الملفات الـ `42` في `Re-review Required` عبر `git diff` وفحص الكود المصدري والتدقيق المتقاطع عبر كل الموديولات، وتشغيل الاختبارات مستقلًا في بيئة معزولة — دون اعتبار تقرير المنفّذ السابق دليلًا كافيًا بمفرده).
- **الحالة النهائية للمرحلة:** **`VERIFIED` *(جاهزة للانتقال إلى Phase 03 مع ملاحظات غير حاجزة وبندين فرعيين مصنَّفَين `PARTIALLY VERIFIED` في `10-pre-delivery-followup.md` وإبقاء `Catalog:Media:OrphanCleanupEnabled = false` لحين إذن المالك وربط Codex)***
- **الالتزام بضوابط التنفيذ:**
  - **`0` تعديلات على الكود الإنتاجي أو الاختبارات أو الترحيلات أو `packages/` أو `apps/web/`.**
  - **`0` عمليات `commit` أو `push` أو `deploy`؛ `0` بدء لـ Phase 03.**
  - **حفظ كامل تعديلات Codex وNeon وPhase 01 وPhase 02 السابقة دون أي مساس.**
  - **عزل تام عن بيانات المتجر الأصلية:** التحقق من إيقاف `127.0.0.1:5432` (`PORT_5432_OPEN=False`) وتشغيل جميع اختبارات التكامل على حاويات Docker `postgres:17-alpine` مؤقتة ووسائط مؤقتة تحت `Path.GetTempPath()` فقط.

---

## 1. الخلاصة التنفيذية وتوصية الانتقال إلى Phase 03

1. **سلامة نطاق التعديلات (`Re-review Required` — `42/42` ملفًا):**
   - جرد مستقل لـ `git status --short -- src/ tests/ packages/` أظهر `80` ملفًا معدّلًا/جديدًا بالضبط: `3` ملفات `Builder*` مسبقة قبل Phase 00 + `36` ملفًا لـ Phase 01 + `42` ملفًا لـ Phase 02 − `1` ملف مشترك (`ApiErrorMessages.cs`) = **`80/80` مطابقة تامة (`0` ملفات خارج النطاق، `0` تعديلات على `apps/web/` أو `Migrations`)**.
2. **التحقيق في اختلاف عدد الاختبارات (`258` في الجولة الأولى مقابل `208` في الجولة الأخيرة):**
   - **النتيجة المؤكدة بالدليل:** **لم يُحذَف أي اختبار (`0` حالات `[Fact]`/`[Theory]`/`[InlineData]` محذوفة) ولم تُضعَف أي تحققات** (التعديلان الوحيدان على Assertions سابقة في كامل `tests/` كانا ترقيتين صارمتين: `400 -> 409` في `ContentMediaTests.cs` و`ArgumentException -> AuditException` في `SecurityAuditQueryTests.cs` بـ Phase 01). بل ارتفع إجمالي الجناح الخلفي المكتشَف فعليًا عبر `QaXunitRunner --list` إلى **`1,442` حالة xUnit عبر `137` فئة اختبار** (`+32` حالة عن Phase 01).
   - **سبب الفرق بالضبط:** الجولة الثانية (`208` اختبارًا عبر `29` فئة) نفّذت مجموعة فرعية أصغر بعد تعديلات `DEC-01`/`DEC-11`/`FUT-05` مقارنة بالجولة الأولى (`258`):
     - في **Batch 2 (تكامل Phase 02 الأساسي):** ارتفع العدد فعليًا من `50` إلى **`53`** (`+3` اختبارات جديدة في `CatalogMediaSafetyPostgreSqlTests`: `6 -> 9`).
     - في **Batch 3 (التكامل العابر للموديولات):** شغّلت الجولة الثانية `7` فئات (`51` حالة) وتركت **`9` فئات (`49` حالة)** كانت ضمن `Batch 3A + 3B` (`100` حالة) في الجولة الأولى (`AuditLogTests 15`, `StaffProfileTests 8`, `PreviewInitializationPostgreSqlTests 2`, `ReviewsAndOffersPostgreSqlTests 2`, `ContentCmsPostgreSqlTests 2`, `ContentV2PostgreSqlTests 7`, `PriceOptionPostgreSqlTests 2`, `StoreSettingsPostgreSqlTests 9`, `StorefrontCustomizerPostgreSqlTests 2`).
     - في **Batch 1 (الوحدة والعقد):** شغّلت الجولة الثانية قائمة مختلفة من `13` فئة (`104` حالات) مقابل `108` في الجولة الأولى رغم إضافة `11` حالة لـ `CatalogMediaKeys.Classify` (فجوة `15` حالة وحدة لم يُعَد تشغيلها بعد `DEC-01`/`DEC-11`).
   - **المعالجة في هذه الجولة المستقلة:** أُعيد تشغيل **كامل التغطية الموحّدة** (كل ما شُغّل في الجولة الأولى + كل ما شُغّل في الجولة الثانية + فئات إضافية) بعد آخر تعديل بواقع **`299 / 299 PASSED` (`0 Failed`, `0 Skipped`)** عبر `42` فئة اختبار، فأُغلقت فجوة عدم إعادة التشغيل كليًا.
3. **التحقق التنفيذي المستقل المعزول:**
   - `dotnet build HARDWARE_STORE.slnx --no-incremental`: **PASS (`0 Warning(s)`, `0 Error(s)`, `38.31s`)**.
   - **QA Batch 1 (وحدة + عقد + حراس — `17` فئة):** **`146 / 146 PASSED`** (`ApiContractTests 4/4`, `ApiErrorCatalogTests 6/6`, `PermissionLiteralsTests 1/1`, `CatalogMediaStorageTests 20/20`, `StoreChangesTests 27/27`, ...).
   - **QA Batch 2 (تكامل Phase 02 الأساسي PG17 — `9` فئات):** **`53 / 53 PASSED`** (`CatalogMediaSafetyPostgreSqlTests 9/9`, `CatalogPostgreSqlTests 11/11`, `ContentMediaPostgreSqlTests 4/4`, `MediaPostgreSqlTests 8/8`, ...).
   - **QA Batch 3A (انحدار عابر — دفعة الجولة الثانية PG17 — `7` فئات):** **`51 / 51 PASSED`**.
   - **QA Batch 3B (انحدار عابر — الفئات التسع غير المعاد تشغيلها في الجولة الثانية PG17 — `9` فئات):** **`49 / 49 PASSED`**.
   - **عقد API والواجهة:** `@mas/api-client` (`openapi-typescript` + `tsc` `0` + **`5/5`**) · `@mas/web` (`tsc` `0`, `eslint --max-warnings 0` `0`, **`1060/1060`** unit, `next build` **`123/123`** مسارًا) · `git diff --check`: **`exit 0`**.
4. **التوصية الرسمية بشأن الانتقال إلى Phase 03:**
   - **التوصية: نعم — جاهز للانتقال إلى Phase 03 (`GO`) عند توجيه المالك.**
   - **`0` بنود `FAILED`.** جميع العيوب الحرجة والعالية (`P02-BUG-01`, `P02-BUG-09`, `P02-BUG-06`, `P02-BUG-03`, `P02-BUG-04`, `P02-BUG-05`, `P02-BUG-08`) وقرارا المالك (`DEC-01`, `DEC-11`) وتهيئة `FUT-05` المعمارية **مُتحقَّق منها (`VERIFIED`)**.
   - البندان الفرعيان المصنَّفان **`PARTIALLY VERIFIED`** (اختبار مباشر لحارس `ContentMediaTrashSource.BeforePurgeAsync` ضمن `P02-BUG-02`، واختبارات حقن تزامن مباشرة لأفرع `DbUpdateConcurrencyException` الأربعة ضمن `P02-BUG-07`)، وملاحظة تكرار القسم `10` في `implementation-log.md`، هي **ملاحظات غير حاجزة** ومُسجَّلة بوضوح في `10-pre-delivery-followup.md`.
   - **شرط تشغيلي إلزامي مستمر:** إبقاء `Catalog:Media:OrphanCleanupEnabled = false` وعدم ربط زر التنظيف في `apps/web` حتى إذن المالك وتنسيق Codex (`A06`/`A07`). **لا تبدأ Phase 03 تلقائيًا الآن.**

---

## 2. تصنيف جميع البنود والقرارات في Phase 02 (`VERIFIED` / `PARTIALLY VERIFIED` / `FAILED` / `NEEDS DECISION`)

| المعرّف / المحور | الوصف المختصر | التصنيف المستقل | الدليل الفعلي المرصود (Code Audit + Isolated Test Evidence) |
|---|---|---|---|
| **`P02-BUG-01`** | حماية الوسائط الحية وملفات `.original` والمراجع التاريخية في `AuditAsync` و`CleanupOrphansAsync` + أوديت `Catalog.MediaCleanup` | **`VERIFIED`** | جرد مستقل لكل كيانات `ISoftDeletable` الـ `4` في المشروع (لا يوجد حذف ناعم على `StockItems`/`Assemblies`/`StoreBanners`؛ بينما `ContentMediaAsset` و`ContentArticle` يستخدمان `IgnoreQueryFilters()`) ولكل مواقع `Save*Image*` الـ `14` في `src/`. تأكدت تغطية `StorefrontMediaReferenceGuard` (بانرات مكتبي+هاتف، مقالات شاملة السلة عبر `ArticleBlockRules.ImageKeys`، شعارات الإعدادات)، و`IdentityMediaReferenceGuard` (`AvatarStorageKey`)، و`RetailMediaReferenceGuard` (`StockItems` عبر العمود المحسوب المخزّن `photo_count`، `Assemblies`، `OrderItems.ThumbnailStorageKeySnapshot`، وربط `.original -> .webp`)، واستثناء `private/` و`settings/`، ووجود `count`/`filesDeleted` ضمن `SecurityAuditQueryService.AllowedMetadataKeys`. دليل التشغيل: `CatalogMediaSafetyPostgreSqlTests` (`9/9`), `MediaPostgreSqlTests` (`8/8`), `MediaRulesTests` (`18/18`), `SecurityAuditQueryPostgreSqlTests` (`2/2`). *(ملاحظة دفاعية غير حاجزة: `P02-QA-OBS-02` حول الحمل الزائد 1-arg `CleanupOrphansAsync(ct)` بلا مستدعين في `src/`).* |
| **`P02-BUG-02`** | `ContentMediaService`: `409 Conflict` لتعارض `RowVersion`، مفتاح `immutable` جديد عند `ReplaceImageAsync`، تنظيف `UploadAsync` عند الفشل، فحص `ThumbnailStorageKey`، وحماية `ContentMediaTrashSource` | **`PARTIALLY VERIFIED`** *(الأساس `VERIFIED`؛ ينقص اختبار مباشر لمسار `TrashPurge` فقط — غير حاجز)* | **مُتحقَّق بالكامل (`VERIFIED`):** تحويل `RowVersion`/`DbUpdateConcurrencyException` إلى `409`، وتوليد `Guid.CreateVersion7()` جديد (`overwrite: false`) في `SaveContentImageAsync`، وإعادة فحص `RowVersion` في `updateDb`، وحفظ القديم عند وجود مرجع، وتنظيف القرص عند فشل `UploadAsync` (`ContentMediaPostgreSqlTests 4/4 PASSED`).<br>**غير مختبَر مباشرًا (`UNVERIFIED SUB-PATH`):** فرع حارس المراجع الجديد في `ContentMediaTrashSource.BeforePurgeAsync` لم يُختبَر باختبار تكامل مباشر (`TrashTests` يغطي `article`/`faq`/`blacklist` فقط)، كما لم تُختبَر أفرع `DbUpdateConcurrencyException` بسباق متوازٍ. سُجِّل في `10-pre-delivery-followup.md` (`P02-QA-OBS-04`). |
| **`P02-BUG-03`** | بث `StoreChanges.Area.Catalog` بعد `WatermarkReapplyJob` + تصحيح `StoreChanges.AffectsCatalogSettings` (`/controls`, `/language`) | **`VERIFIED`** | تأكدنا من `Program.cs:51-76` أن `OutputCache("public-catalog")` و`StoreReadCache` مرتبطان مباشرة بـ `StoreChanges.CatalogKey`، فبث `Area.Catalog` عند `result.Replaced > 0` يبطل الكاشين معًا ويبث عبر SSE. دليل التشغيل: `CatalogMediaSafetyPostgreSqlTests.WatermarkReapplyJob_publishes_catalog_store_change_when_photos_are_replaced` (`PASS`) + `StoreChangesTests` (`27/27 PASS`). |
| **`P02-BUG-04`** | تطبيق `LikePattern` في `ProductSearchService`, `ContentMediaService`, و`WarehouseDirectoryService` | **`VERIFIED`** | فحص مباشر لكل `EF.Functions.ILike` في الملفات الثلاثة + `ProductManagementService.GetProductsPageAsync`. دليل التشغيل: `CatalogPostgreSqlTests` (`11/11`), `ContentMediaPostgreSqlTests` (`4/4`), `WarehouseDirectoryPostgreSqlTests` (`2/2`), `CatalogMediaSafetyPostgreSqlTests` (`/products/paged?search=%25`), `LikePatternTests` (`7/7`). |
| **`P02-BUG-05`** | مطابقة حد طول `Slug` للأقسام والماركات (`160` بعد `FormKC` → `400` بدل `409`) | **`VERIFIED`** | `CatalogValidation.Slug(value, 160)` يفحص الطول بعد `FormKC` في `TaxonomyService` (`SaveCategoryAsync`/`SaveBrandAsync`). دليل التشغيل: `CatalogValidationTests` (`10/10`) + `CatalogPostgreSqlTests` (`Category_and_brand_slugs_over_160_chars_fail_with_400_validation_not_409`). |
| **`P02-BUG-06`** | سلامة نسخ وحذف صور المخزون والتجميعات ومنع تسرب الملفات عند فشل الرفع | **`VERIFIED`** | فحص مباشر لقواعد العمل (`docs/01-business.md §3`): تصفير `IsRealConditionPhoto = false` عند النسخ في `StockPhotoCopyService` **سليم ومطابق للقواعد التجارية** مع حفظ `AltText`/`ContentHash`/`Width`/`Height`. تم التحقق من `MediaReferenceDeletion` لحماية `OrderItems.ThumbnailStorageKeySnapshot` ومن `catch` التنظيف في `RetailEndpoints.StockItems`, `RetailEndpoints.Assemblies`, و`ProfileAvatarEndpoints`. دليل التشغيل: `CatalogMediaSafetyPostgreSqlTests` (`9/9`), `StockItemPostgreSqlTests` (`19/19`), `AssemblyPostgreSqlTests` (`13/13`), `StaffProfileTests` (`8/8`). *(ملاحظتان دفاعيتان غير حاجزتين: `P02-QA-OBS-01` و`P02-QA-OBS-05`، كما أن فرع `catch` في `ProfileAvatarEndpoints` و`Assemblies` متحقق منه بمراجعة الكود لا بحقن فشل مباشر).* |
| **`P02-BUG-07`** | `WithEnglishName` في `CategorySpecService` + `IconKey`/`PriceLabels` في `CatalogAuditRestore` + حارس دورات `CategoryPriceRules` + `DbUpdateConcurrencyException -> 409` | **`PARTIALLY VERIFIED`** *(3/4 `VERIFIED` بالكامل؛ أفرع التزامن الأربعة مُراجعة كودًا فقط — غير حاجز)* | **مُتحقَّق بالكامل (`VERIFIED`):** `WithEnglishName` (`CategorySpecPostgreSqlTests 4/4`), استرجاع `IconKey`/`PriceLabels` (`CatalogMediaSafetyPostgreSqlTests`), حارس الدورات `visiting` (`CategoryPriceRulesTests 5/5`).<br>**غير مختبَر مباشرًا (`UNVERIFIED SUB-PATH`):** أفرع `catch (DbUpdateConcurrencyException)` الجديدة في `TaxonomyOrderService`, `TaxonomyImageService`, `CategorySpecService`, `ProductManagementService.SetProductStatusAsync` سليمة كودًا لكن دون اختبارات حقن تزامن مباشرة. سُجِّل في `10-pre-delivery-followup.md` (`P02-QA-OBS-06`). |
| **`P02-BUG-08`** | تزامن `ProductImageService` (`FOR UPDATE` + حفظ `IsPrimary` على خطوتين + منع الصفر-رئيسية + فحص المصغرة) + `Enum.IsDefined` + حظر `private/`/`settings/` في `Taxonomy` + `MediaText.Tags` | **`VERIFIED`** | فحص مباشر للمعاملات والأقفال و`CatalogValidation.OptionalPublicAssetKey` وحارس حذف البادئة والمراجع في `TaxonomyImageService` وتطبيع `FormC` ورفض `<`/`>` في `MediaText.Tags`. دليل التشغيل: `CatalogPostgreSqlTests` (`Task.WhenAll` 4 رفعات متوازية + تبديل الرئيسية لأصغر `Id` + منع الصفر-رئيسية + حماية المصغرة + `Enum.IsDefined`), `CatalogMediaSafetyPostgreSqlTests`, `ContentMediaPostgreSqlTests`, `ApiErrorCatalogTests` (`6/6`). |
| **`P02-BUG-09`** | تصحيح إزاحات تدوير EXIF للصور المستطيلة (`RightTop`/`RightBottom`/`LeftBottom`) + خطأ `+1 byte` + تطبيع `RootPath` | **`VERIFIED`** | تحقق رياضي مستقل من مصفوفات `SKMatrix` (`width = source.Height`, `height = source.Width` في `ApplyOrientation`) + `remaining = options.MaxUploadBytes` + `Path.GetFullPath`. دليل التشغيل: `CatalogMediaStorageTests` (`20/20 PASSED` شاملة فحص البكسل الفعلي لـ EXIF 6/7/8 على `80×40` ورفض `MaxUploadBytes + 1`). |
| **`P02-GAP-01`** | إغلاق فجوات اختبارات Phase 02 + تدقيق فرق `258 vs 208` | **`VERIFIED`** | `0` اختبارات محذوفة أو مُضعَفة، `+32` حالة xUnit جديدة (`1,442` إجمالي)، وإعادة تشغيل مستقل لـ **`299/299`** (شاملة كافة الفئات التسع غير المعاد تشغيلها في الجولة الثانية). |
| **`DEC-01`** | تعطيل `/api/v1/admin/inventory/warehouses*` خلف `Features:LegacyWarehousesEnabled = false` (`404`) دون حذف جداول/بيانات + `LikePattern` + استمرار مخزون البيع الفعلي | **`VERIFIED`** *(لنطاق Phase 02؛ تأكيد عدم الاعتماد في Phase 04 مفتوح كما هو مخطط)* | `appsettings.json` (`false`), `Program.cs`, `InventoryEndpoints.cs` (المسارات الأربعة تعيد `404 ProblemDetails` بالعربية والإنجليزية عند التعطيل وتعمل عند التفعيل مع الحفاظ على الجداول والبيانات), `WarehouseDirectoryService.cs` (`LikePattern`). دليل التشغيل: `CatalogMediaSafetyPostgreSqlTests` + `WarehouseDirectoryPostgreSqlTests` (`2/2`) + `StockItemPostgreSqlTests` (`19/19`). |
| **`DEC-11`** | استقلال `CatalogProduct` + `/products/paged` + علامة مائية وإعادة تطبيق لصور `CatalogProduct` + تقييد وتعليق `media-audit/cleanup` + توافق عقد API | **`VERIFIED`** *(للخلفية؛ يبقى `OrphanCleanupEnabled = false` وربط الواجهة مع Codex في `10-pre-delivery-followup.md`)* | `GET /products/paged` يعمل ببحث وترقيم وهروب `%`/`_` مع بقاء `GET /products` سليمًا لـ `apps/web/src/features/admin/offers/offers-api.ts:17`. صور `CatalogProduct` تُوسَم وتحفظ `.original` وتدور بمفاتيح `immutable` جديدة في `WatermarkReapplyService`. نقطة `POST /media-audit/cleanup` مقيدة بـ 4 طبقات: `System.Purge` (`OwnerOnly` في `PermissionCatalog.cs:26`), `RequireStepUp()`, `OrphanCleanupEnabled = false` (`409`), و`PreviewToken` (`400`/`409`). عقد OpenAPI متزامن وغير كاسر (`ApiContractTests 4/4`, `@mas/api-client 5/5`, `@mas/web` `typecheck/lint/1060 unit/build 123/123`). |
| **`FUT-05`** *(تهيئة Phase 02)* | تهيئة معمارية لـ Cloudflare R2 (`CatalogMediaCategory`, `CatalogMediaKeys.Classify`, `Catalog:Media:Provider = "Local"`) دون نقل أو حذف الآن | **`VERIFIED`** *(للتهيئة المعمارية؛ التنفيذ والنقل في Phase 12)* | `CatalogMediaStorageTests` (`11` حالة `[InlineData]` ناجحة)، وفشل مبكر واضح في `CatalogModuleRegistration` لأي مزود غير `"Local"`. *(ملاحظة غير حاجزة `P02-QA-OBS-03`: تقوية `IsPublicWebp` ضد `..`/`\` قبل اعتمادها كبوابة أمنية في Phase 12).* |
| **جودة توثيق المنفّذ** | اتساق `implementation-log.md` و`04-independent-review-and-fix-plan.md` مع الكود النهائي | **`PARTIALLY VERIFIED`** *(عيب توثيقي فقط — صفر أثر على الكود)* | رُصد تكرار الفقرة `### 10.` **ست مرات** في `implementation-log.md` (الأسطر `76, 114, 170, 199, 253, 296`)، وبقاء ملاحظتين قديمتين من قبل اعتماد القرارات (السطران `58` و`211`، ومثلهما في `04-independent-review-and-fix-plan.md:28,33`)، وخلط لفظي في تسمية المتغير المحلي `TransX = height` (المقصود `source.Height` بينما المتغير المحلي في الكود هو `width` وهو صحيح رياضيًا). |
| **`FUT-03` / مدد `DEC-10` و`FUT-06` وحدود `DEC-08`** | البنود التي تتطلب قرارًا مستقلًا من المالك (كلمات المرور `CR`، المدد الرقمية، الحدود الرقمية) | **`NEEDS DECISION`** | تم التحقق من `0` تعديلات مصادقة أو جدولة نسخ احتياطي أو حذف بيانات مؤقتة في Phase 02؛ تبقى جميعها معلقة بقرار مستقل من المالك خارج Phase 02. |

---

## 3. سجل المراجعة المستقلة لقائمة `Re-review Required` (`42 / 42` ملفًا)

### أ. ملفات `Host` (`15` ملفًا في `src/Host/HardwareStore.Api/`)
| # | الملف | النطاق | حكم المراجعة المستقلة |
|---|---|---|---|
| 1 | `appsettings.json` | `DEC-01`, `DEC-11`, `FUT-05` | `VERIFIED` (`Provider="Local"`, `OrphanCleanupEnabled=false`, `LegacyWarehousesEnabled=false`) |
| 2 | `ApiErrors/ApiErrorMessages.cs` | `P02-BUG-08`, `DEC-01`, `DEC-11` | `VERIFIED` (جميع الرسائل العربية الفصحى الجديدة وحقلا `isPrimary`/`previewToken` + `ApiErrorCatalogTests 6/6`) |
| 3 | `CatalogEndpoints.Products.cs` | `P02-BUG-01`, `DEC-11` | `VERIFIED` (`/products/paged`, `System.Purge`+`RequireStepUp`+`OrphanCleanupEnabled`+`PreviewToken`, أوديت `Catalog.MediaCleanup`, تمرير العلامة المائية؛ ملاحظة ثانوية `ParseProductStatus` بلا `.Trim()`) |
| 4 | `InventoryEndpoints.cs` | `DEC-01` | `VERIFIED` (`RequireLegacyWarehousesEnabled` على المسارات الأربعة → `404 ProblemDetails`) |
| 5 | `Media/IdentityMediaReferenceGuard.cs` *(جديد)* | `P02-BUG-01` | `VERIFIED` (حماية `UserAccounts.AvatarStorageKey` في `FindReferencesAsync` و`GetReferencedKeysAsync`) |
| 6 | `Media/MediaReferenceDeletion.cs` *(جديد)* | `P02-BUG-06` | `VERIFIED` (حذف فردي لكل ملف غير مرجعي فقط؛ ملاحظة غير حاجزة `P02-QA-OBS-01`) |
| 7 | `Media/StockPhotoCopy.cs` | `P02-BUG-06` | `VERIFIED` (حفظ `AltText`/`ContentHash`/`Width`/`Height` وتصفير `IsRealConditionPhoto = false` وفق `01-business.md §3`؛ ملاحظة `P02-QA-OBS-05`) |
| 8 | `Media/StorefrontMediaReferenceGuard.cs` *(جديد)* | `P02-BUG-01` | `VERIFIED` (البانرات مكتبي+هاتف، المقالات شاملة السلة `IgnoreQueryFilters()` و`ArticleBlockRules.ImageKeys`، وشعارات `StoreSettings`) |
| 9 | `Media/WatermarkReapply.cs` | `P02-BUG-03`, `DEC-11` | `VERIFIED` (توسيع لصور `CatalogProduct` بمفاتيح `immutable` جديدة + بث `StoreChanges.Area.Catalog` في `WatermarkReapplyJob`) |
| 10 | `ProfileAvatarEndpoints.cs` | `P02-BUG-06` | `VERIFIED` (تنظيف `storageKey` الجديد في `catch` عند فشل `ReplaceAvatarAsync`؛ `StaffProfileTests 8/8`) |
| 11 | `Program.cs` | `P02-BUG-01`, `DEC-01` | `VERIFIED` (تسجيل `LegacyWarehousesOptions` و`StorefrontMediaReferenceGuard` و`IdentityMediaReferenceGuard`) |
| 12 | `Retail/RetailEndpoints.Assemblies.cs` | `P02-BUG-06` | `VERIFIED` (تنظيف الرفع في `catch` + `MediaReferenceDeletion` عند الحذف؛ `AssemblyPostgreSqlTests 13/13`) |
| 13 | `Retail/RetailEndpoints.StockItems.cs` | `P02-BUG-06` | `VERIFIED` (تنظيف الرفع في `catch` + `MediaReferenceDeletion` عند الحذف؛ `StockItemPostgreSqlTests 19/19`) |
| 14 | `Retail/StoreChanges.cs` | `P02-BUG-03` | `VERIFIED` (تصحيح `AffectsCatalogSettings` لـ `"/controls"` و`"/language"`؛ `StoreChangesTests 27/27`) |
| 15 | `RetailMediaReferenceGuard.cs` | `P02-BUG-01` | `VERIFIED` (`StockItems` عبر `photo_count` المحسوب، `Assemblies`، `OrderItems.ThumbnailStorageKeySnapshot`، وربط `.original -> .webp`) |

### ب. ملفات `Modules/Catalog` (`17` ملفًا) + `Modules/Inventory` (`1` ملف) + عقد OpenAPI (`1` ملف)
| # | الملف | النطاق | حكم المراجعة المستقلة |
|---|---|---|---|
| 16 | `src/Modules/Catalog/CatalogAuditRestore.cs` | `P02-BUG-07` | `VERIFIED` (`IconKey`, `PriceLabels`) |
| 17 | `src/Modules/Catalog/CatalogMediaMaintenanceService.cs` | `P02-BUG-01`, `DEC-11` | `VERIFIED` (`BuildAuditAsync`, `ComputePreviewToken`, `IsReferencedFile`, التحقق المزدوج؛ ملاحظة دفاعية `P02-QA-OBS-02`) |
| 18 | `src/Modules/Catalog/CatalogMediaReferenceGuard.cs` | `P02-BUG-01` | `VERIFIED` (إضافة `GetReferencedKeysAsync` بتنفيذ افتراضي متوافق للخلف) |
| 19 | `src/Modules/Catalog/CatalogMediaStorage.cs` | `P02-BUG-02`, `09`, `DEC-11`, `FUT-05` | `VERIFIED` (`ApplyOrientation` مصحّحة رياضيًا، `remaining = MaxUploadBytes`، `ResolvePath` مطبّع، `SaveContentImageAsync` بمفتاح `immutable` جديد، وخيارات `Provider`/`OrphanCleanupEnabled`) |
| 20 | `src/Modules/Catalog/CatalogModuleRegistration.cs` | `DEC-11`, `FUT-05` | `VERIFIED` (قراءة `OrphanCleanupEnabled` افتراضيًا `false` + رفض مبكر لأي `Provider` غير `"Local"`) |
| 21 | `src/Modules/Catalog/CatalogValidation.cs` | `P02-BUG-05`, `08` | `VERIFIED` (`Slug` مع `maxLength` بعد `FormKC` + `OptionalPublicAssetKey`) |
| 22 | `src/Modules/Catalog/ContentMediaService.cs` | `P02-BUG-02`, `04`, `08` | `VERIFIED` (`LikePattern`, `409`, `immutable` replace, تنظيف `UploadAsync`, `MediaText.Tags`, فحص المصغرة) |
| 23 | `src/Modules/Catalog/ContentMediaTrashSource.cs` | `P02-BUG-02` | `PARTIALLY VERIFIED` (المنطق سليم ومبني؛ ينقصه اختبار تكامل مباشر لحالة `BeforePurgeAsync` مع مرجع حي — `P02-QA-OBS-04`) |
| 24 | `src/Modules/Catalog/Features/Products/ProductImageService.cs` | `P02-BUG-08`, `DEC-11` | `VERIFIED` (`FOR UPDATE`, خطوتان لـ `ux_product_images_one_primary`, منع الصفر-رئيسية, فحص المصغرة, دعم العلامة المائية وإعادة التطبيق) |
| 25 | `src/Modules/Catalog/Features/Products/ProductManagementService.cs` | `P02-BUG-07`, `08`, `DEC-11` | `PARTIALLY VERIFIED` (`GetProductsPageAsync` و`Enum.IsDefined` **`VERIFIED`**؛ فرع `DbUpdateConcurrencyException` في `SetProductStatusAsync` مُراجع كودًا فقط — `P02-QA-OBS-06`) |
| 26 | `src/Modules/Catalog/Features/Products/ProductSearchService.cs` | `P02-BUG-04` | `VERIFIED` (`LikePattern.Contains` + `LikePattern.Escape`) |
| 27 | `src/Modules/Catalog/Features/Taxonomy/CategoryPriceRules.cs` | `P02-BUG-07` | `VERIFIED` (حارس الدورات `visiting` + `CategoryPriceRulesTests 5/5`) |
| 28 | `src/Modules/Catalog/Features/Taxonomy/CategorySpecService.cs` | `P02-BUG-07` | `PARTIALLY VERIFIED` (`WithEnglishName` **`VERIFIED`**؛ فرع `DbUpdateConcurrencyException` مُراجع كودًا فقط — `P02-QA-OBS-06`) |
| 29 | `src/Modules/Catalog/Features/Taxonomy/TaxonomyImageService.cs` | `P02-BUG-07`, `08` | `PARTIALLY VERIFIED` (حماية البادئة والمراجع وتنظيف الفشل **`VERIFIED`**؛ أفرع `DbUpdateConcurrencyException` مُراجعة كودًا فقط — `P02-QA-OBS-06`) |
| 30 | `src/Modules/Catalog/Features/Taxonomy/TaxonomyOrderService.cs` | `P02-BUG-07` | `PARTIALLY VERIFIED` (أفرع `DbUpdateConcurrencyException -> 409` سليمة كودًا؛ `TaxonomyOrderTests 6/6` ناجحة؛ ينقص اختبار حقن تزامن مباشر — `P02-QA-OBS-06`) |
| 31 | `src/Modules/Catalog/Features/Taxonomy/TaxonomyService.cs` | `P02-BUG-05`, `08` | `VERIFIED` (`Slug(..., 160)` و`OptionalPublicAssetKey` للبادئتين `categories/` و`brands/`) |
| 32 | `src/Modules/Catalog/WatermarkPlacement.cs` | `P02-BUG-01`, `FUT-05` | `VERIFIED` (`TryGetOriginalKey`, `TryGetWebpKeyForOriginal`, `CatalogMediaCategory`, `Classify`/`IsProductMedia`/`IsPublicWebp`؛ ملاحظة `P02-QA-OBS-03`) |
| 33 | `src/Modules/Inventory/WarehouseDirectoryService.cs` | `DEC-01` | `VERIFIED` (`LikePattern` دون مساس بالجداول/البيانات؛ `WarehouseDirectoryPostgreSqlTests 2/2`) |
| 34 | `packages/api-client/openapi.v1.json` | `DEC-11` | `VERIFIED` (تحديث إضافي غير كاسر لـ `/products/paged` و`previewToken` و`System.Purge`+`Step-Up` على `/media-audit/cleanup`؛ `ApiContractTests 4/4` و`@mas/api-client 5/5` و`@mas/web` سليمة 100%) |

### ج. ملفات الاختبارات (`8` ملفات في `tests/HardwareStore.Api.Tests/`) — جميعها مُراجعة ومُشغَّلة مستقلاً
| # | الملف | النتيجة المستقلة | التقييم |
|---|---|---|---|
| 35 | `CatalogMediaSafetyTests.cs` *(جديد)* | **`9 / 9 PASSED`** (PG17) | `VERIFIED` |
| 36 | `CatalogPostgreSqlTests.cs` | **`11 / 11 PASSED`** (PG17) | `VERIFIED` |
| 37 | `CatalogTests.cs` (`CatalogModelTests 3`, `CatalogValidationTests 10`, `CatalogMediaStorageTests 20`) | **`33 / 33 PASSED`** | `VERIFIED` |
| 38 | `CategoryPriceRulesTests.cs` | **`5 / 5 PASSED`** | `VERIFIED` |
| 39 | `CategorySpecTests.cs` (`CategorySpecPostgreSqlTests 4`, `StoreSpecFilterPostgreSqlTests 1`) | **`5 / 5 PASSED`** (PG17) | `VERIFIED` |
| 40 | `ContentMediaTests.cs` | **`4 / 4 PASSED`** (PG17) | `VERIFIED` |
| 41 | `StoreChangesTests.cs` | **`27 / 27 PASSED`** | `VERIFIED` |
| 42 | `WarehouseDirectoryTests.cs` | **`2 / 2 PASSED`** (PG17) | `VERIFIED` |

---

## 4. أدلة التشغيل المستقل المعزول (2026-12-18)

| الفحص / الحزمة | الأمر / النطاق | النتيجة الفعلية المرصودة |
|---|---|---|
| **عزل قاعدة البيانات الأصلية** | `Test-NetConnection 127.0.0.1 -Port 5432` | **`PORT_5432_OPEN=False`** (قاعدة المتجر الأصلية متوقفة تمامًا) |
| **Clean Build** | `dotnet build HARDWARE_STORE.slnx --no-incremental` | **PASS** — **`0 Warning(s)`, `0 Error(s)`** (`38.31s`) |
| **Default `dotnet test` Probe** | `dotnet test ... --no-build --filter BusinessDayTests` | **قيد Windows مؤكد:** `Win32Exception (5): Access is denied` داخل `testhost` `OpenProcess` |
| **Test Discovery Audit** | `QaXunitRunner ... --list` (مشغّل xUnit v2 مستقل في `scratch`) | **`TOTAL_CLASSES=137`**, **`TOTAL_CASES=1442`** (تطابق تام؛ `0` اختبارات محذوفة) |
| **QA Batch 1 (Unit + Guards + Contract — 17 فئة)** | `ApiContractTests (4)`, `ApiErrorCatalogTests (6)`, `PermissionLiteralsTests (1)`, `CatalogModelTests (3)`, `CatalogValidationTests (10)`, `CatalogMediaStorageTests (20)`, `MediaRulesTests (18)`, `CategorySpecSchemaTests (9)`, `BaseCategorySpecsTests (4)`, `CategoryPriceRulesTests (5)`, `CategoryIconsTests (5)`, `YouTubeUrlTests (14)`, `StoreChangesTests (27)`, `LikePatternTests (7)`, `PriceOptionRuleTests (4)`, `TrashRulesTests (3)`, `PreviewInitializationTests (6)` | **PASS — `146 / 146`** (`0 Failed`, `0 Skipped`) |
| **QA Batch 2 (Phase 02 Core PG17 — 9 فئات)** | `BaseCatalogPostgreSqlTests (8)`, `CatalogMediaSafetyPostgreSqlTests (9)`, `CatalogPostgreSqlTests (11)`, `CategorySpecPostgreSqlTests (4)`, `ContentMediaPostgreSqlTests (4)`, `MediaPostgreSqlTests (8)`, `StoreSpecFilterPostgreSqlTests (1)`, `TaxonomyOrderTests (6)`, `WarehouseDirectoryPostgreSqlTests (2)` | **PASS — `53 / 53`** (`0 Failed`, `0 Skipped`) على Docker `29.9.2` (`postgres:17-alpine`) |
| **QA Batch 3A (Cross-Module PG17 — 7 فئات)** | `AssemblyPostgreSqlTests (13)`, `AuditInterceptorTests (4)`, `DataResetTests (5)`, `SecurityAuditQueryPostgreSqlTests (2)`, `StepUpTests (2)`, `StockItemPostgreSqlTests (19)`, `TrashTests (6)` | **PASS — `51 / 51`** (`0 Failed`, `0 Skipped`) |
| **QA Batch 3B (Cross-Module PG17 غير المعاد تشغيلها في الجولة الثانية — 9 فئات)** | `AuditLogTests (15)`, `ContentCmsPostgreSqlTests (2)`, `ContentV2PostgreSqlTests (7)`, `PreviewInitializationPostgreSqlTests (2)`, `PriceOptionPostgreSqlTests (2)`, `ReviewsAndOffersPostgreSqlTests (2)`, `StaffProfileTests (8)`, `StoreSettingsPostgreSqlTests (9)`, `StorefrontCustomizerPostgreSqlTests (2)` | **PASS — `49 / 49`** (`0 Failed`, `0 Skipped`) |
| **إجمالي اختبارات الخلفية المستقلة** | `42` فئة اختبار (تغطية شاملة لما فوق الجولتين `258` و`208`) | **PASS — `299 / 299`** (`0 Failed`, `0 Skipped`) |
| **API Client** | `npm run typecheck -w @mas/api-client` + `npm test -w @mas/api-client` | **PASS** — توليد `schema.d.ts` + `tsc 0` + **`5 / 5`** |
| **Frontend Non-Regression (`@mas/web`)** | `typecheck` + `eslint --max-warnings 0` + `npm test` + `npm run build` | **PASS** — `0` أخطاء، `0` تحذيرات، **`1060 / 1060`** unit، بناء إنتاج **`123 / 123`** مسارًا |
| **Diff Hygiene** | `git diff --check -- src/ tests/ packages/ docs/backend-review/` | **PASS** (`exit 0`) |

---

## 5. الحالات غير المختبَرة مباشرًا والملاحظات الهندسية غير الحاجزة

1. **`P02-QA-OBS-01` (غير حاجز — `MediaReferenceDeletion.cs`):** يفحص كل `IMediaReferenceGuard` (`Retail`, `Storefront`, `Identity`) دون فحص `CatalogDbContext` (`ProductImages`/`ContentMediaAssets`). لا خطر حاليًا لأن `StockItem`/`Assembly` تنشئ مفاتيح فريدة تحت `products/{ownerId}/{newGuid}.webp`، لكن يُفضَّل شمل `CatalogDbContext` لو سُمح بمشاركة المفاتيح مستقبلًا.
2. **`P02-QA-OBS-02` (غير حاجز — `CatalogMediaMaintenanceService.cs:31-33`):** الحمل الزائد `CleanupOrphansAsync(CancellationToken)` يسمح بتخطي `PreviewToken` و`OrphanCleanupEnabled` لو استُدعي من C# مباشرة (تم التحقق من وجود `0` مستدعين له في `src/` حاليًا). يُفضَّل نقل فحص `options.OrphanCleanupEnabled` إلى داخل الخدمة كدفاع بالعمق.
3. **`P02-QA-OBS-03` (غير حاجز — `WatermarkPlacement.cs:117`):** `CatalogMediaKeys.IsPublicWebp` لا ترفض `..` أو `\` حاليًا؛ ليست مستخدَمة كبوابة أمنية الآن (`ResolvePath` و`OptionalPublicAssetKey` ترفض التجاوز)، لكن يجب تحصينها قبل استخدامها في مزود R2 بـ Phase 12.
4. **`P02-QA-OBS-04` (حالة غير مختبَرة مباشرًا — `P02-BUG-02`):** فرع حماية المراجع في `ContentMediaTrashSource.BeforePurgeAsync` (`ContentMediaTrashSource.cs:25-51`) سليم كودًا لكنه يفتقر لاختبار تكامل مباشر لتطهير أصل وسائط من السلة أثناء وجود مرجع خارجي.
5. **`P02-QA-OBS-05` (غير حاجز — `StockPhotoCopy.cs:24`):** استدعاء `CatalogMediaKeys.OriginalKeyFor(photo.StorageKey)` يقع قبل كتلة `try` (آمن مع بيانات `.webp` السليمة، ويُحسَّن نقله داخل `try` أو استخدام `TryGetOriginalKey`). كما أن فرع `catch` في `ProfileAvatarEndpoints.cs` و`RetailEndpoints.Assemblies.cs` لم يُختبَر بحقن فشل مباشر (بينما مسار `StockItems` مختبَر بالكامل).
6. **`P02-QA-OBS-06` (حالة غير مختبَرة مباشرًا — `P02-BUG-07`):** أفرع `catch (DbUpdateConcurrencyException)` الجديدة في `TaxonomyOrderService`, `TaxonomyImageService`, `CategorySpecService`, `ProductManagementService.SetProductStatusAsync` (وكذلك في `ContentMediaService`) سليمة كودًا ولم تُختبَر بسباق تزامن متوازٍ مباشر.
7. **ملاحظة توثيقية غير حاجزة:** تكرار الفقرة `### 10.` ست مرات وبقاء سطرين قديمين في `phases/phase-02/implementation-log.md` (دون أي مساس بكود الإنتاج).
8. **اختبارات غير مُشغَّلة في هذه الجولة (خارج نطاق Phase 02):** اختبارات المراحل 03–11 الأخرى غير المرتبطة بالكتالوج/الوسائط (مثل `SalesPostgreSqlTests`, `WarrantyPostgreSqlTests`, `InvoicePostgreSqlTests`, `MoneyPostgreSqlTests`, `PartnerPostgreSqlTests`) واختبارات Playwright E2E على المتصفح — تُغطَّى في مراحلها المخصصة وPhase 12.
