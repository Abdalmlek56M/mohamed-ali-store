# المرحلة الثانية — توحيد نظام التصميم وإزالة المكونات القديمة

تحديث 18 ديسمبر 2026 على الفرع المحلي `codex/fix-store-delivery`. المرجع هو [الخطة الكاملة](../07-delivery-plan.md) و[نظام التصميم المعتمد](design-system.md).

## 1. جرد ما قبل التعديل وما تم ترحيله وحذفه

قبل هذه الجولة كان مجلد `apps/web/src/components/ui/` يحتوي على **25 ملفًا** قديمًا من المرحلة الانتقالية (`brief.md §4.1`) مع **126 استيرادًا** لأيقونات SVG مرسومة يدويًا بسمك `2px`، و**103 استخدامات** لكلاسات وتوكنز CSS قديمة (`bg-panel`, `bg-canvas`, `border-line`, `text-fg`, `text-muted`, `text-error-text`, `text-danger-text`, `bg-carbon`, `bg-paper`, `border-input-line`, `rounded-card`, `tag-cut`, وغيرها)، وقرابة **500 سطر** من التوكنز والكلاسات الميتة في `apps/web/src/app/globals.css`.

### ما ترحّل وما حُذف وسببه
- **توحيد الأيقونات بالكامل على `lucide-react` (`strokeWidth = ICON_STROKE = 1.6`):**
  - استبدال `components/ui/icons.tsx` (707 أسطر SVG يدوية) بوحدة نظيفة [components/ds/icons.tsx](../../apps/web/src/components/ds/icons.tsx) مبنية بالكامل على `lucide-react` (مع قلب أسهم RTL تلقائيًا عبر `rtl:-scale-x-100`).
  - ترحيل `category-icon.tsx` إلى [components/ds/CategoryIcon.tsx](../../apps/web/src/components/ds/CategoryIcon.tsx) باستخدام أيقونات `lucide-react` (بما فيها `Gpu` و`Cpu` و`CircuitBoard` و`PcCase` و`MemoryStick`) ونقل اختبارها إلى `src/lib/category-icon-rules.test.ts`.
  - تحديث **127 ملفًا** وحذف الملفات الأربعة القديمة.
- **توحيد مكونات `components/ds/` وحذف بدائل `ui/`:**
  - إضافة خاصية `mono` في [components/ds/BrandLogo.tsx](../../apps/web/src/components/ds/BrandLogo.tsx) للفواتير والتقارير المطبوعة بالأبيض والأسود، وترحيل `MaintenanceScreen` و`InvoiceHeader` و`ExportPrintSheet` إليه (مع احترام قاعدة عدم ترجمة `"Mohamed Ali Computer Store"` في اللغتين) وحذف `ui/Logo.tsx`.
  - ترحيل `CopyImageButton` و`PrintButton` إلى `ds/Button` + `lucide-react` وحذف `ui/Button.tsx`.
  - إنشاء [components/ds/ConditionBadge.tsx](../../apps/web/src/components/ds/ConditionBadge.tsx) و[components/ds/StatusBadge.tsx](../../apps/web/src/components/ds/StatusBadge.tsx) (+ `status-badge-rules.ts` واختباراته) مبنيين مباشرة على `ds/Badge` (إزالة قص الزاوية المائل `.tag-cut-*` عن شاشات الإدارة وفق `design-system.md §4`).
  - ترحيل `Card` إلى [components/ds/Card.tsx](../../apps/web/src/components/ds/Card.tsx) بتوكنز DS الخالصة (`font-display text-h3 text-text`).
  - ترحيل `QuickEditSheet` إلى `ds/Drawer`، و`StockPanels` إلى `ds/Badge`، و`InvoicePreview` إلى `<dl>` دلالي نظيف، و`toast-queue.ts` لتعريف `ToastTone` محليًا.
  - حذف 13 ملفًا قديمًا (`Logo`, `Button`, `ConditionBadge`, `StatusBadge`, `status-badge-rules` + اختباره, `Card`, `ModalSheet`, `Sheet`, `StockDot`, `InfoGrid`, `CopyButton`, `toast-class`).
- **حقول النماذج الإدارية وإغلاق `components/ui/` نهائيًا:**
  - إعادة بناء [TextField.tsx](../../apps/web/src/features/admin/kit/TextField.tsx) و[TextAreaField.tsx](../../apps/web/src/features/admin/kit/TextAreaField.tsx) و[SelectField.tsx](../../apps/web/src/features/admin/kit/SelectField.tsx) داخل `features/admin/kit/` بتوكنز DS الخالصة وأيقونات `lucide-react` و`ds/IconButton`، وتحديث **75 ملفًا** إداريًا.
  - نقل [kit-rules.test.ts](../../apps/web/src/components/ds/kit-rules.test.ts) إلى `components/ds/` وترقيته ليمنع تلقائيًا أي استيراد مستقبلي من `@/components/ui/` أو أي توكن CSS قديم.
  - **حذف مجلد `apps/web/src/components/ui/` بالكامل (0 ملفات متبقية).**
- **تنظيف `globals.css` وتوكنز الألوان:**
  - استبدال كل الـ**103** استخدامات المتبقية لتوكنز CSS القديمة عبر **51 ملفًا** (بما فيها شاشات الفواتير `InvoiceBlock` / `InvoiceLines` / `InvoiceSheet` / `InvoiceTotals` وصفحة `admin/not-found.tsx` و`DocumentFrame.tsx`).
  - إزالة ~**500 سطر** من المتغيرات والكلاسات الميتة من [globals.css](../../apps/web/src/app/globals.css) (`--canvas`, `--panel`, `--orange*`, `--paper`, `--carbon`, `--ink`, `.ticket-frame`, `.tag-cut-*`, `.tab-diagonal-active`, `.diagonal-divider`, `.btn-off*`, `.choice-card`, `.chip`, `.status-dot`, `.surface-strong`, `.accent-strong`)، وتوحيد `.doc-paper` و`@media print` على التوكنز الدلالية فقط.
  - يسهّل ذلك تخصيص الألوان والهوية لأي متجر جديد في المرحلة 9 بتعديل كتلة التوكنز الأساسية في `globals.css` فقط.

## 2. نتائج التحقق
- **تطابق الترجمة (`en.json` و`ar.json`):** تطابق **100%** (`5391` مفتاحًا في كل لغة، صفر مفاتيح ناقصة أو زائدة).
- **فحص الأنواع وESLint:** `npm run typecheck -w @mas/web` (`0` أخطاء)، `npm run lint -w @mas/web` (`--max-warnings 0`: `0` أخطاء و`0` تحذيرات).
- **الاختبارات الآلية:** `npm test -w @mas/web` (**1024 / 1024** نجاح، شاملة قواعد الحماية الجديدة في `components/ds/kit-rules.test.ts`).
- **بناء الإنتاج:** `npm run build -w @mas/web` (**119 / 119** صفحة في `626 ms`).

## 3. طريقة الرجوع والملاحظات المفتوحة
- **طريقة الرجوع:** التراجع عن commit المرحلة الثانية على الفرع `codex/fix-store-delivery` يعيد النظام نظيفًا لنهاية المرحلة الأولى (`6414a1b`) دون أي أثر على قاعدة البيانات.
- **ملاحظات للمراحل اللاحقة:** الفحص البصري الحي على أجهزة فعلية ومقاسات 360 و1440 باللغتين والمظهرين وطابعة A4 الفعلية يكتمل في المرحلة 10، كما يبقى تنظيم قوائم الإدارة ورأس الكاشير في المرحلة 6.
