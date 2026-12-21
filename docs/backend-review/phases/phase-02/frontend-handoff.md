# متطلبات وملاحظات تسليم الواجهة الأمامية لـ Codex — Phase 02 Frontend Handoff

- **المرحلة:** Phase 02 — الكتالوج والأقسام والمواصفات والمنتجات والصور والعلامة المائية وموديول المخازن
- **تاريخ التحديث:** 2026-12-18 *(مُحدَّث بعد اعتماد المالك الرسمي لـ `DEC-01`–`DEC-11` وتنفيذ بنود Phase 02 الخلفية ومزامنة `openapi.v1.json` — الحالة الحالية `FIXED` بانتظار `Independent QA`)*
- **الجمهور المستهدف:** Codex (مسؤول تصميم الواجهة وتجربة الاستخدام في `apps/web/`)
- **ملاحظة نطاق وعقد API:**
  - **`0` تعديلات على `apps/web/`**؛ جميع تعديلات Codex السابقة محفوظة بالكامل وتم التحقق من عدم انحدار `@mas/web` (`typecheck`, `lint`, `1060/1060` unit) بعد تحديث العقد.
  - **تم تحديث [`packages/api-client/openapi.v1.json`](../../../packages/api-client/openapi.v1.json) بتحديثات إضافية غير كاسرة (`non-breaking`)** لـ `DEC-11` فقط (تفاصيلها في الجدول أدناه)، وتم التحقق من توليد `schema.d.ts` ونجاح `@mas/api-client` (`5/5`) و`ApiContractTests` (`4/4`).

---

## 1. ملخص تحديثات عقد API (`openapi.v1.json`) في Phase 02 بعد اعتماد `DEC-01` و`DEC-11`

| المسار / المخطط | العقد السابق | العقد الجديد (متزامن في `openapi.v1.json`) | التوافق مع `apps/web/` الحالي |
|---|---|---|---|
| `GET /api/v1/admin/catalog/products/paged` *(جديد — `DEC-11`)* | غير موجود (كان يوجد فقط `GET /api/v1/admin/catalog/products` بلا ترقيم) | مسار إداري جديد للبحث والترقيم الخادمي (`search`, `categoryId`, `brandId`, `status`, `page`, `pageSize` → `PagedResult<ProductSummaryView>` بصلاحية `Catalog.View`) مع هروب `%`/`_`. | **متوافق 100% (إضافي):** أُبقي `GET /api/v1/admin/catalog/products` (`ProductSummaryView[]`) كما هو لئلا تنكسر شاشة العروض (`offers-api.ts:17` / `Offers.tsx:32`) أثناء توقف Codex. عند استئناف Codex يُنقل `offers-api.ts` إلى `/products/paged`. |
| `GET /api/v1/admin/catalog/media-audit` (`CatalogMediaAuditView`) | `{ referencedKeyCount, storedFileCount, missingStorageKeys, orphanStorageKeys }` | أُضيف الحقل `previewToken` (`string \| null`) — بصمة SHA-256 لقائمة اليتيمة للمعاينة المسبقة الإلزامية قبل التنظيف (`DEC-11`). | **لا مستهلك حالي في `apps/web/`.** |
| `POST /api/v1/admin/catalog/media-audit/cleanup` (`DEC-11`) | صلاحية `Catalog.ManageMedia`، بلا `Step-Up`، بلا جسم طلب | **صلاحية `System.Purge` (`OwnerOnly`) + `X-Step-Up-Code` (`RequireStepUp`) + جسم طلب إلزامي `CatalogMediaCleanupRequest { previewToken }`** + تعليق خادمي افتراضي (`Catalog:Media:OrphanCleanupEnabled = false` → `409 Conflict`) لحين اعتماد Independent QA. | **لا مستهلك حالي في `apps/web/`.** يُحظر ربطه قبل اعتماد Independent QA وتفعيل المفتاح بإذن المالك. |
| `/api/v1/admin/inventory/warehouses*` (`DEC-01`) | نقاط نشطة افتراضيًا | معطّلة افتراضيًا خلف مفتاح الميزة `Features:LegacyWarehousesEnabled = false` (`404 ProblemDetails` بالعربية والإنجليزية) مع بقاء الجداول والبيانات بلا حذف واستمرار مخزون البيع الفعلي (`stock-items`). | **لا مستهلك حالي في `apps/web/`.** لا تُبنَ أي شاشة للمخازن القديمة. |

---

## 2. قيود أمان حرجة وتنسيق الشاشات عند استئناف Codex

1. **تنظيف الوسائط اليتيمة (`POST /api/v1/admin/catalog/media-audit/cleanup` — `DEC-11`):**
   - تم إغلاق `P02-BUG-01` وتأمين النقطة خادميًا بـ 4 طبقات: (أ) تعليق افتراضي `Catalog:Media:OrphanCleanupEnabled = false`؛ (ب) قصرها على المالك (`System.Purge` — `OwnerOnly`)؛ (ج) تأكيد إضافي `X-Step-Up-Code`؛ (د) رمز معاينة مسبقة `previewToken` يطابق قائمة اليتيمة الحالية (ويرفض `409` عند تغيّرها).
   - عند بناء الواجهة لاحقًا بعد `Independent QA` وإذن المالك: عرض نتائج `GET /media-audit` للمالك أولًا للمعاينة المسبقة، ثم طلب كود `Step-Up`، ثم إرسال `{ previewToken }` إلى `POST /media-audit/cleanup`.
2. **مكتبة وسائط المحتوى داخل المحرر (`DEC-11` — `A06` / `A07`):**
   - يبني Codex مكتبة الوسائط داخل محرر المتجر باستخدام `/api/v1/admin/media/assets*`:
     - التعامل مع **`409 Conflict`** عند تعارض `rowVersion` (بدل `400`).
     - تحديث رابط الصورة فورًا بالـ `storageKey` الجديد العائد من `POST /{id}/replace` (احترامًا لكاش `immutable`).
     - تذكير مستقبلي (`FUT-05`): سيجري لاحقًا في Phase 11/12 فصل صور المنتجات التجارية عن باقي الوسائط وقصر العلامة المائية على صور المنتجات وحدها استعدادًا لـ Cloudflare R2.
3. **دليل المخازن القديم (`DEC-01`):** معطّل افتراضيًا خلف مفتاح ميزة — لا تُبنَ له أي شاشة في `apps/web/`.

---

## 3. نقاط التوافق وتأثير إصلاحات Phase 02 الخلفية على الواجهة

| البند | حالة الباك إند | المسار / الملف الأمامي المرتبط | الأثر / المطلوب في الواجهة (Codex) | الأولوية |
|---|---|---|---|---|
| **البحث والترقيم الخادمي لمنتجات الكتالوج (`DEC-11`)** | `FIXED` *(بانتظار QA)* | `apps/web/src/features/admin/offers/offers-api.ts:17` | الانتقال من `GET /api/v1/admin/catalog/products` غير المرقّمة إلى `GET /api/v1/admin/catalog/products/paged` مع البحث والترقيم قبل التوسع (`25k`–`100k` منتج في `DEC-07`). | متوسطة |
| **حد طول الـ `Slug` في الأقسام والماركات (`P02-BUG-05`)** | `FIXED` *(بانتظار QA)* | `apps/web/src/features/admin/categories/CategoryForm.tsx` و`brands/` | ضبط `maxLength={160}` لحقل `slug` ليتطابق مع التحقق الخادمي (`400 Validation` بدل `409`). | متوسطة |
| **قيود مسارات الصور في حفظ القسم/الماركة (`P02-BUG-08`)** | `FIXED` *(بانتظار QA)* | نماذج الأقسام والماركات (`PUT /categories/{id}`, `PUT /brands/{id}`) | يرفض الباك إند (`400`) أي مفتاح خارج البادئة (`categories/` أو `brands/`) أو غير `.webp` أو يشير إلى `private/`/`settings/`. تحديث `rowVersion` المحلي فور نجاح `POST/DELETE /image` أو `/logo`. | متوسطة |
| **العلامة المائية على صور المنتجات التجارية (`DEC-11` + `P02-BUG-03`)** | `FIXED` *(بانتظار QA)* | `settings-api.ts:88` (`watermark/reapply`) وشاشات المنتجات/المخزون | أصبحت صور `CatalogProduct` تُوسَم أيضًا بالعلامة المائية وفق الإعدادات (مع حفظ `.original` نظيف) وتُعاد معالجتها في `WatermarkReapplyService` مع بث `StoreChanges.Area.Catalog` عبر SSE. | منخفضة |
| **مسميات المواصفات الإنجليزية (`P02-BUG-07`)** | `FIXED` *(بانتظار QA)* | `apps/web/src/features/admin/categories/categories-api.ts:26` | `GET /api/v1/catalog/categories/{id}/specs` يعيد الآن `nameEn` متسقًا مع شجرة الأقسام (وأُبقي متاحًا للأقسام غير النشطة عمدًا لاستخدام نماذج الإدارة). | منخفضة |

---

## 4. بنود تنسيق من `docs/neon-review.md` و`FUT-05`

1. **`A03-CAT-02` (`recommended_psu_w` + `MA-0063`/`MA-0064`):** عقد `CategorySpecSchema` يدعم `recommended_psu_w` (`Number`, `W`) بلا تغيير OpenAPI، لكنه غير معرّف في `BaseCategorySpecs.BySlug["graphics-cards"]` بعد؛ يُنسّق مع المالك وCodex دون تخمين أرقام.
2. **`A01-QA-01` (`PreviewDemoSeeder.Stock`):** يظل شرط عدم نشر قطع بلا صور محميًا (`PreviewInitializationTests`)؛ يُنسّق تجهيز صور معاينة تجريبية لـ E2E فقط.
3. **`A03-CAT-01` (صور `AMD Ryzen 5 5600`):** عيب بيانات متجر محلية لا كود؛ تُراجع بصريًا مع المالك و`A07` قبل الإطلاق (`DEC-05`).
4. **`FUT-05` (تهيئة Cloudflare R2 وفصل الفئات):** أضاف الباك إند في Phase 02 تصنيف `CatalogMediaCategory` و`Catalog:Media:Provider = "Local"` كتهيئة معمارية فقط؛ تبقى روابط `/api/v1/catalog/media/{storageKey}` وكاش `immutable` دون أي تغيير الآن، ويُنسّق التحويل التجريبي إلى R2 وخطة الرجوع في Phase 12.
