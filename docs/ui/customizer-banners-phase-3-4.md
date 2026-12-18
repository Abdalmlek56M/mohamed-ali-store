# المرحلتان الثالثة والرابعة — محرر تخصيص المتجر والبانرات وصور المنتجات

تحديث 18 ديسمبر 2026 على الفرع المحلي `codex/fix-store-delivery`.

## المرحلة 3 — تخصيص المتجر من مكان واحد (`/admin/customizer`)

### الباك إند وقاعدة البيانات (`M76_StorefrontCustomizerAndBanners`)
- **`StorefrontLayoutConfig`** (`src/Modules/Storefront/Domain/Layout/StorefrontLayoutConfig.cs`): نموذج موحد ومدقق للتخصيص يشمل:
  - **الرأس والقوائم (`Header`):** إظهار/إخفاء الشريط العلوي، تثبيت الرأس أثناء التمرير، شريط إعلان علوي ثنائي اللغة، وترتيب وإظهار/إخفاء روابط القائمة الرئيسية.
  - **الرئيسية والأقسام (`Homepage`):** تخطيط الهيرو المكتبي (`split` / `fullSlider` / `static` / `collage`) + تخطيط مستقل للهاتف (`inherit` / `fullSlider` / `static`)، عدد أعمدة شريط الإعلانات للمكتبي والهاتف، وترتيب الأقسام الافتراضية + إضافة حتى 12 قسم منتجات مخصص (`productCollection`) بإعدادات مستقلة لكل قسم: الظهور للمكتبي والهاتف، العنوان بالعربية والإنجليزية، مصدر تلقائي أو حسب قسم أو اختيار يدوي (حتى 24 منتجًا)، تصفية الحالة (جديد/مستعمل/الكل)، عدد العناصر (2–24)، عدد الأعمدة للمكتبي (2–6) وللهاتف (1–2)، وشكل العرض (`rail` / `grid` / `compact`).
  - **البطاقات والكتالوج (`Catalog`):** النمط الافتراضي (`grid` / `compact`)، إظهار المواصفات، إظهار العلامة التجارية، تفعيل العرض السريع، وعدد الأعمدة للمكتبي (3–5) وللهاتف (1–2).
  - **التذييل (`Footer`):** إظهار/إخفاء بيانات التواصل، وسائل الدفع، روابط التواصل الاجتماعي، ووصف مخصص بالعربية والإنجليزية.
- **عزل المسودة والنشر الواعي والرجوع لإصدار سابق (`StorefrontCustomizerService`):**
  - جدول `storefront_layout_state` (نسخة منشورة + مسودة اختيارية + قفل تزامن `row_version`) وجدول `storefront_layout_revisions` (ملحق فقط `append-only` لتاريخ الإصدارات).
  - المسودة معزولة تمامًا عن الزوار ولا تُبطل ذاكرة الكاش العامة (`StoreChanges.Affected` يعيد `None` لحفظ/تجاهل المسودة، و`Settings | Content` للنشر والرجوع فقط).
  - معاينة المسودة عبر مسار محمي منفصل `GET /api/v1/storefront/layout/preview` (بصلاحية `System.StoreSettings` أو `Storefront.PreviewMaintenance` مع `Cache-Control: no-store`) لتفادي أي تسرب إلى OutputCache.
  - تسجيل أمني تلقائي في `security_audit_events` عند حفظ المسودة (`Storefront.LayoutDraftSaved`)، تجاهلها (`Storefront.LayoutDraftDiscarded`)، النشر (`Storefront.LayoutPublished`)، والرجوع (`Storefront.LayoutRolledBack`).
- **نقطة جلب البطاقات اليدوية:** `GET /api/v1/store/items/cards?code=...` (حتى 24 رمزًا بالترتيب المختار، مع إثراء العروض النشطة وكاش `public-catalog`).

### الواجهة والمحرر الموحد
- **شاشة `/admin/customizer` (`CustomizerScreen.tsx` + `SectionInspector.tsx`):**
  - 5 تبويبات: **الرئيسية والأقسام** · **الرأس والقوائم** · **البطاقات** · **التذييل** · **مركز إعدادات المتجر** (روابط سريعة للهوية والشعارات والبانرات والتجميعات والعروض والفواتير والعلامة المائية).
  - سحب وإفلات عبر `DragSort` + أزرار واختصارات لوحة المفاتيح (`ArrowUp`/`ArrowDown`).
  - معاينة حية متعددة المقاسات (`هاتف 375px` · `لوحي 768px` · `مكتبي 100%`) وتبديل اللغة (`AR`/`EN`)، مع شريط واضح لوضع معاينة المسودة داخل الصفحة.
  - نافذة **نشر واعٍ** بملاحظة اختيارية + درج **تاريخ الإصدارات والاستعادة** بضغطة واحدة.
- ربط `SiteFrame` و`SiteHeader` و`HomeHero` و`page.tsx` و`products/page.tsx` و`StoreProductCard` بجميع إعدادات التخطيط الحية ومسودة المعاينة (`?preview=draft`).

---

## المرحلة 4 — استوديو البانرات وصور المنتجات

### استوديو البانرات (`/admin/banners`)
- **ترقية قاعدة البيانات والـAPI (`Banners.cs`, `BannerEndpoints.cs`):**
  - توسيع المواضع إلى `hero` / `strip` / `side` / `section` (مع دعم بطاقات الهيرو الجانبية وبانرات أقسام المنتجات في الصفحة الرئيسية).
  - دعم تصميم منفصل للهاتف (`mobile_image_storage_key`) مع مساري `PUT`/`DELETE /api/v1/admin/content/banners/{id}/mobile-image` وحذف الصورتين تلقائيًا عند حذف البانر.
  - حفظ نقاط التركيز المنفصلة للمكتبي والهاتف (`focal_x`, `focal_y`, `mobile_focal_x`, `mobile_focal_y`)، وطريقة عرض التصميم (`cover` / `contain`)، ودرجة تباين شريط النص (`none` / `auto` / `strong`).
- **استوديو القص ونقطة التركيز والمعاينة الحية (`BannerCropModal.tsx`, `BannersScreen.tsx`, `PromoBanner.tsx`):**
  - دليل المقاسات المعتمد مباشرًا حسب الموضع (`1920×640` / `1440×720`، `1080×1080` / `900×600`، `1920×320` / `1080×400`، `1440×480`) مع تنبيه تلقائي عند صغر الدقة أو اختلاف نسبة الأبعاد.
  - نافذة قص وتكبير وتحديد نقطة التركيز بالنقر قبل الرفع، مع دعم اللصق من الحافظة (`PasteImageButton` / `useImagePaste`).
  - معاينة حقيقية متعددة المقاسات (مكتبي / هاتف 375px) وباللغتين قبل تفعيل البانر (البانر الجديد يبدأ غير مفعّل كمسودة آمنة).
  - فلترة حسب الموضع + سحب وإفلات (`DragSort`) وأسهم الترتيب.

### خط رفع وإدارة صور المنتجات (لمسار 30 منتج/يوم من الهاتف)
- **الباك إند (`CatalogMediaStorage.cs`, `StockEntities.cs`, `StockItemAdminService.cs`, `AssemblyService.cs`, `WatermarkReapply.cs`):**
  - حساب بصمة `SHA-256` للصورة الأصلية وحفظ `width` و`height` و`contentHash` و`altText` و`isRealConditionPhoto` داخل `StockItemPhoto` (متوافق 100% مع الصور القديمة ومصان عند إعادة تطبيق العلامة المائية).
  - مسار تحديث تفاصيل الصورة: `PUT /api/v1/admin/retail/stock-items/{id}/photos/meta` و`PUT /api/v1/admin/retail/assemblies/{id}/photos/meta`.
  - الإبقاء على التحويل التلقائي لـ`WebP` حتى `2000×2000` ومصغرة `480px` مع حفظ الأصل وتطبيق العلامة المائية على المعروضة فقط.
- **الواجهة (`PhotoGallery.tsx`, `photo-upload-rules.ts`, `ProductGallery.tsx`):**
  - رفع متعدد (`multiple`) + سحب وإفلات مع طابور رفع متوازي (صورتين معًا ليناسب شبكات الهاتف)، شريط تقدم، وزر **إعادة محاولة الفاشل** بضغطة واحدة.
  - كشف فوري للصور المكررة بالبصمة (`SHA-256`) مع خيار تجاهل المكرر أو الرفع على أي حال، وتنبيه للصور الأقل من `600px`.
  - خيار **"صورة حقيقية للقطعة"** مفعّل افتراضيًا للقطع المستعملة مع شارة واضحة للعميل في معرض صفحة المنتج (`ProductGallery.tsx`)، ومحرر سريع للنص البديل (`Alt Text`)، ومعاينة بالتكبير (`Zoom`).

---

## التحقق والاختبارات
- **`dotnet build`**: 0 أخطاء، 0 تحذيرات.
- **اختبارات الباك إند وPostgreSQL 17:** **49 / 49 PASS** (`StorefrontCustomizerRulesTests`, `StorefrontCustomizerPostgreSqlTests`, `StoreSettingsPostgreSqlTests`, `StoreChangesTests`, `StockItemTests`, `ApiContractTests`, `SecurityHardeningPostgreSqlTests`).
- **عقد OpenAPI والعميل `@mas/api-client`:** متزامن بالكامل، `typecheck` + **5 / 5 PASS**.
- **تطابق الترجمة `en.json` / `ar.json`:** **5606 / 5606** مفتاح (0 مفقود في أي لغة).
- **`npm run typecheck -w @mas/web`:** 0 أخطاء.
- **`npm run lint -w @mas/web`:** 0 أخطاء، 0 تحذيرات.
- **`npm test -w @mas/web`:** **1033 / 1033 PASS** (بما فيها اختبارات `customizer-rules.test.ts` و`banner-rules.test.ts` و`photo-upload-rules.test.ts` وحراس نظام التصميم `kit-rules.test.ts`).
- **`npm run build -w @mas/web`:** بناء 121 صفحة إنتاجية بنجاح.

## نقطة الاستئناف والملاحظات المفتوحة
- لم يتم النشر أو تعديل أي بيانات حقيقية (عمل محلي فقط على `codex/fix-store-delivery`).
- **التحقق الحي على هاتف فعلي (المرحلة 5 و10):** يُنصح بتجربة رفع 10 صور متتالية من هاتف الموظف على شبكة 4G ومعاينة البانرات والـCustomizer بعد تشغيل النسخة المحلية.
- المرحلة التالية جاهزة للانطلاق بعد مراجعة المالك: **المرحلة 5 — رحلة المشتري والـPC Builder**.
