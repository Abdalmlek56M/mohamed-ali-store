# نتائج التحقق والاختبار الفعلي — Phase 02 Verification Results

- **المرحلة:** Phase 02 — الكتالوج والأقسام والمواصفات والمنتجات والصور والعلامة المائية وموديول المخازن (`P02-BUG-01`–`09`, `P02-GAP-01`, `DEC-01`, `DEC-11`, وتهيئة `FUT-05`)
- **تاريخ التنفيذ والتحقق:** 2026-12-18 *(مُحدَّث بعد استكمال بنود `DEC-01` و`DEC-11` وتهيئة `FUT-05` المعمارية ومزامنة OpenAPI)*
- **الحالة المعتمدة بعد هذه النتائج:** **`FIXED`** *(لا تُرفع المرحلة إلى `VERIFIED` ولا يُنتقل إلى Phase 03 إلا بعد إتمام جولة التحقق المستقل `Independent QA`)*.
- **البيئة المعزولة (بيانات تجريبية فقط):**
  - Docker Desktop (`Engine 29.9.2`, `DOCKER_HOST=npipe://./pipe/dockerDesktopLinuxEngine`) مع حاويات Testcontainers `postgres:17-alpine` مؤقتة تُحذف تلقائيًا عقب كل مجموعة اختبار.
  - تخزين وسائط معزول تحت `Path.GetTempPath()` فقط؛ **لم تُشغَّل أي عملية تنظيف أو حذف أو اختبار على قاعدة البيانات الأصلية (`127.0.0.1:5432` متوقف تمامًا) ولا على `App_Data/catalog-media`**.
  - مشغّل xUnit v2 داخل العملية (`XunitInProcRunner` خارج المستودع في مجلد `scratch` لتجاوز قيد Windows `Win32Exception 5: Access is denied` في `testhost`).

---

## 1. ملخص البوابات بعد آخر تعديل (`DEC-01` + `DEC-11` + `FUT-05`)

| البوابة | الأمر / النطاق | النتيجة | الملاحظات |
|---|---|---|---|
| **Build (.NET Solution)** | `dotnet build HARDWARE_STORE.slnx` | **PASS** (`0` Errors, `0` Warnings) | مع `TreatWarningsAsErrors=true` و`EnforceCodeStyleInBuild=true` |
| **API Contract Validation** | `ApiContractTests` (`4/4`) + فحص `git diff packages/api-client/openapi.v1.json` | **PASS** (`4/4`) | تحديث إضافي غير كاسر لـ `DEC-11` فقط (`/products/paged`, `previewToken`, `System.Purge` + `Step-Up` على `/media-audit/cleanup`)؛ صفر كسر لأي مسار مستهلَك في `apps/web` |
| **Arabic Error Catalog & RBAC Guards** | `ApiErrorCatalogTests` (`6/6`) + `PermissionLiteralsTests` (`1/1`) | **PASS** (`7/7`) | تحقق جميع الترجمات العربية الجديدة (بما فيها رسائل `DEC-01`/`DEC-11` وحقل `previewToken`) |
| **Batch 1 — Unit + Guards + Contract** | `13` فئة اختبار وحدة وعقد | **PASS** (`104/104`, `0` Failed, `0` Skipped) | تشمل `CatalogTests` (تدوير EXIF `RightTop`/`RightBottom`/`LeftBottom`، `+1 byte`، `Slug 160`، و`11` حالة `CatalogMediaKeys.Classify` لـ `FUT-05`)، `StoreChangesTests`، `CategoryPriceRulesTests`، `MediaRulesTests`، `ApiContractTests`، `ApiErrorCatalogTests`، `PermissionLiteralsTests` |
| **Batch 2 — Phase 02 Core Integration (PostgreSQL 17)** | `9` فئات تكامل Phase 02 | **PASS** (`53/53`, `0` Failed, `0` Skipped) | تشمل `CatalogMediaSafetyPostgreSqlTests` *(جديد `9/9`: حماية الوسائط + `DEC-01` + `DEC-11` 403/StepUp/Suspended/400/409/200 + وسم `CatalogProduct` + `/products/paged`)*، `CatalogPostgreSqlTests` (`11/11`)، `ContentMediaPostgreSqlTests` (`4/4`)، `MediaPostgreSqlTests` (`8/8`)، `CategorySpecPostgreSqlTests` (`4/4`)، `StoreSpecFilterPostgreSqlTests` (`1/1`)، `TaxonomyOrderTests` (`6/6`)، `BaseCatalogPostgreSqlTests` (`8/8`)، `WarehouseDirectoryPostgreSqlTests` (`2/2` + هروب `%`) |
| **Batch 3 — Post-DEC Cross-Module Regression (PostgreSQL 17)** | `7` فئات تكامل عابرة للموديولات | **PASS** (`51/51`, `0` Failed, `0` Skipped) | `AuditInterceptorTests` (`4/4`), `TrashTests` (`6/6`), `DataResetTests` (`5/5`), `SecurityAuditQueryPostgreSqlTests` (`2/2`), `StepUpTests` (`2/2`), `StockItemPostgreSqlTests` (`19/19`), `AssemblyPostgreSqlTests` (`13/13`) |
| **API Client Generation & Tests** | `npm run typecheck -w @mas/api-client` + `npm test -w @mas/api-client` | **PASS** (`0` errors, `5/5`) | توليد `schema.d.ts` من `openapi.v1.json` المحدّث بنجاح تام |
| **Frontend Non-Regression Guard (`@mas/web`)** | `typecheck` + `eslint --max-warnings 0` + `npm test` | **PASS** (`0` errors, `0` warnings, `1060/1060` unit) | `0` تعديلات على `apps/web/`؛ جميع تعديلات Codex محفوظة ومتوافقة 100% مع العقد المحدّث |
| **Diff Hygiene** | `git diff --check -- src/ tests/ packages/ docs/backend-review/` | **PASS** (`exit 0`) | صفر مسافات زائدة أو علامات تعارض |

**إجمالي اختبارات الخلفية المنفَّذة بعد آخر تعديل (`DEC-01`/`DEC-11`/`FUT-05`):** **`208 / 208 PASSED` (`0 FAILED`, `0 SKIPPED`)** عبر `29` فئة اختبار (إضافةً إلى `65` حالة عابرة للموديولات نُفّذت ونجحت في الموجة الأولى لـ Phase 02: `AuditLogTests 15/15`, `StaffProfileTests 8/8`, `PreviewInitializationPostgreSqlTests 2/2`, `ReviewsAndOffersPostgreSqlTests 2/2`, `ContentCmsPostgreSqlTests`, `ContentV2PostgreSqlTests`, `PriceOptionTests`, `StoreSettingsPostgreSqlTests`). إجمالي الحالات المكتشفة في الجناح الخلفي ارتفع إلى **`1,442` حالة xUnit** (`1,007` `[Fact]`/`[Theory]`, `+18` عن Phase 01).

---

## 2. تفصيل ما أثبتته اختبارات Phase 02 الجديدة والموسّعة

1. **`CatalogMediaSafetyTests.cs` *(جديد — `9/9 PASSED` على PostgreSQL 17)*:**
   - **`P02-BUG-01` + `DEC-11` (تنظيف الوسائط):** إثبات رفض الموظف غير المالك (`403`)، ورفض المالك بلا `X-Step-Up-Code` (`403`)، وتعليق التنظيف افتراضيًا عند `OrphanCleanupEnabled = false` (`409 Conflict`)، ورفض غياب `previewToken` (`400`) ورمز المعاينة القديم (`409`)؛ وعند تفعيله في الاختبار المعزول بالمالك + `Step-Up` + `previewToken` صحيح تُحذف اليتيمة الحقيقية الأقدم من 30 دقيقة فقط وتبقى البانرات (مكتبي+هاتف) والمقالات (منشورة وفي السلة) والأفاتارات والشعارات والملفات الخاصة و`.original` وصور الطلبات التاريخية سليمة 100% مع تسجيل `Catalog.MediaCleanup` في `security_audit_events`.
   - **`DEC-01` (دليل المخازن القديم):** إثبات إرجاع `404 ProblemDetails` (بالإنجليزية والعربية) افتراضيًا عند `Features:LegacyWarehousesEnabled = false` مع بقاء `stock-items` تعمل طبيعيًا؛ وإثبات نجاح الإنشاء والقراءة وهروب `%` عند `Features:LegacyWarehousesEnabled = true` دون حذف أي جدول أو بيانات.
   - **`DEC-11` (`CatalogProduct` العلامة المائية + `/products/paged`):** إثبات وسم صور `CatalogProduct` عند الرفع وحفظ `.original` نظيف وإعادة التوليد بمفاتيح جديدة `immutable` عبر `WatermarkReapplyService`؛ وإثبات البحث والترقيم وهروب `%` في `GET /api/v1/admin/catalog/products/paged` مع بقاء `GET /api/v1/admin/catalog/products` يعمل بلا كسر.
   - **`P02-BUG-06`, `P02-BUG-03`, `P02-BUG-07`, `P02-BUG-08`:** `StockPhotoCopyService` (تصفير `IsRealConditionPhoto = false` وحفظ الميتاداتا والسقوط الآمن لـ `.webp`)، وحفظ مصغرة الطلب التاريخي عند حذف صورة قطعة/تجميعة، وبث `StoreChanges.Area.Catalog` في `WatermarkReapplyJob`، واسترجاع `IconKey`/`PriceLabels` في `CatalogAuditRestore`، ورفض `private/`/`settings/` وتكامل `TaxonomyImageService`.
2. **`CatalogTests.cs`:** `11` حالة وحدة لـ `CatalogMediaKeys.Classify`/`IsProductMedia`/`IsPublicWebp` (`FUT-05`)، وتدوير EXIF `RightTop`/`RightBottom`/`LeftBottom` بالبكسل الفعلي (`P02-BUG-09`)، ورفض `+1 byte`، وحد `Slug 160`.
3. **`CatalogPostgreSqlTests.cs` (`11/11`), `ContentMediaTests.cs` (`4/4`), `WarehouseDirectoryTests.cs` (`2/2`), `CategorySpecTests.cs`, `CategoryPriceRulesTests.cs`, `StoreChangesTests.cs`:** كلها `PASS` بعد آخر تعديل.

---

## 3. الخطوة التالية الإلزامية قبل Phase 03

- **لا يُنتقَل إلى Phase 03** قبل إجراء جولة **Independent QA** لمراجعة الـ `42` ملفًا في سجل `Re-review Required` وإعادة التحقق التشغيلي المستقل لإصلاحات Phase 02 (`P02-BUG-01`–`09` + `P02-GAP-01` + `DEC-01` + `DEC-11` + تهيئة `FUT-05`).
