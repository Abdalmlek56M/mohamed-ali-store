# المرحلة 6 — إعادة تنظيم الإدارة والكاشير

تاريخ التنفيذ: 18 ديسمبر 2026 · الفرع المحلي: `codex/fix-store-delivery`.

## نطاق المرحلة (وفق `docs/07-delivery-plan.md`)
1. تنظيم قوائم الإدارة بوضوح تحت 5 مجموعات تشغيلية فقط بعد الرئيسية: **المبيعات · المخزون · المال · المحتوى · النظام/الإعدادات** وتخفيف ازدحام الشريط العلوي.
2. تقليل الأزرار المتنافسة في تفاصيل الطلب وإبراز **الإجراء التالي الأساسي الوحيد** المناسب لحالة الطلب وصلاحيات الموظف، مع تجميع الأفعال الثانوية والحساسة داخل قائمة منظّمة (`المزيد`).
3. اختصار رأس الكاشير ونقل المظهر واللغة وروابط المتجر/الإدارة والحساب وتسجيل الخروج إلى قائمة حساب موحّدة، وتسريع مسارات البيع والاستلام والبحث والمرتجع بدعم قارئ الباركود واللمس ولوحة المفاتيح.

## ما تم تعديله ولماذا

### 1. تنظيم قوائم الإدارة وتبسيط الشريط العلوي
- **[`apps/web/src/features/admin/admin-nav.ts`](../../apps/web/src/features/admin/admin-nav.ts)** (+ [`admin-nav.test.ts`](../../apps/web/src/features/admin/admin-nav.test.ts)، [`palette-rules.test.ts`](../../apps/web/src/features/admin/palette/palette-rules.test.ts)):
  - دمج مجموعة `customers` (التي كانت تحوي عنصرًا واحدًا فقط وهو `requests`) داخل مجموعة `sales` بجوار الطلبات والمرتجعات والعملاء؛ ليصبح الشريط الجانبي 5 مجموعات تشغيلية متماسكة (`sales`, `stock`, `money`, `content`, `system`) مع ترتيب المرتجعات مباشرةً بعد الطلبات.
- **[`apps/web/src/features/admin/AdminUserMenu.tsx`](../../apps/web/src/features/admin/AdminUserMenu.tsx) و[`AdminShell.tsx`](../../apps/web/src/features/admin/AdminShell.tsx)**:
  - إضافة مُبدّل اللغة (`العربية` / `English`) داخل قائمة المستخدم مع حفظ تفضيل اللغة عبر `persistLocalePreference`، ودعم خصائص اختيارية (`showDensity`, `extraLinks`, `onBar`) لإعادة استخدام القائمة نفسها في الإدارة والكاشير.
  - إزالة أزرار المظهر واللغة ورابط المتجر المتكررة من الشريط العلوي في `AdminShell` ونقل رابط المتجر إلى `extraLinks` داخل قائمة المستخدم.

### 2. إبراز الإجراء التالي الوحيد في تفاصيل الطلب وقائمة الأفعال الثانوية
- **[`apps/web/src/features/admin/orders/order-rules.ts`](../../apps/web/src/features/admin/orders/order-rules.ts)** (+ [`order-rules.test.ts`](../../apps/web/src/features/admin/orders/order-rules.test.ts)):
  - إضافة دالة نقية ومختبرة `primaryOrderAction(order, perms)` تحدد الإجراء الأساسي الوحيد المميّز بلون `primary`:
    - إذا كان الانتقال للحالة التالية محجوبًا بسبب الدفع (قائمة سوداء أو دفعة مقدّمة مطلوبة) أو الإتمام محجوبًا بسبب رصيد غير مدفوع وللموظف صلاحية `Finance.VerifyPayment` ← يصبح **تسجيل الدفعة (`recordPayment`)** هو الزر الأساسي الوحيد.
    - وإلا عند توفر خطوة تالية غير محجوبة مع صلاحية `Sales.ApproveOrder` ← يصبح **الانتقال للحالة التالية (`advance`)** هو الزر الأساسي الوحيد.
    - وعند `Delivered` بدون عائق مع `Sales.CompleteOrder` ← يصبح **إتمام الطلب (`complete`)** هو الزر الأساسي الوحيد.
- **[`apps/web/src/features/admin/orders/OrderMoreMenu.tsx`](../../apps/web/src/features/admin/orders/OrderMoreMenu.tsx) و[`OrderDetail.tsx`](../../apps/web/src/features/admin/orders/OrderDetail.tsx)**:
  - خفض زر `WhatsApp` في رأس الطلب من `primary` إلى `secondary` لمنع التنافس البصري مع إجراء الحالة/الدفع.
  - إنشاء قائمة `OrderMoreMenu` متوافقة مع لوحة المفاتيح (`Escape` / `ArrowUp` / `ArrowDown`) في رأس الطلب لتجميع الأفعال الثانوية والحساسة: فتح صفحة التتبع، تسجيل تعذّر التواصل مع العميل، الإضافة للقائمة السوداء، وإلغاء الطلب (عبر `ReasonDialog` و`ConfirmDialog`).
  - إزالة النسخ المتكررة من نصوص التبويبات الثابتة في `OrderDetail` واستبدالها بمفاتيح ترجمة في `en.json` / `ar.json`، وحذف الغلافين المنفصلين المتكررين (`OrderUnreachableAction.tsx` و`OrderBlacklistAction.tsx`).
- **[`apps/web/src/features/admin/orders/OrderStatusActions.tsx`](../../apps/web/src/features/admin/orders/OrderStatusActions.tsx) و[`OrderPaymentActions.tsx`](../../apps/web/src/features/admin/orders/OrderPaymentActions.tsx)**:
  - تمرير `isPrimary` بحيث يظهر زر واحد فقط بلون `primary` في كامل درج الطلب، وتجميع خيارات التنازل الاستثنائية (`Waive Deposit` / `Waive Payment`) داخل عنصر `<details>` قابل للطي منعًا للضغط الخاطئ.

### 3. اختصار رأس الكاشير وتسريع البيع والاستلام والبحث والمرتجع
- **[`apps/web/src/features/admin/cashier/CashierScreen.tsx`](../../apps/web/src/features/admin/cashier/CashierScreen.tsx)**:
  - استبدال 6 أزرار متزاحمة في الرأس (الإدارة، المتجر، اللغة، المظهر، اسم المستخدم، تسجيل الخروج) بقائمة `<AdminUserMenu onBar showDensity={false} extraLinks={...} />`، ليقتصر الرأس على: الشعار + شارة الكاشير + ملخص مبيعات اليوم/الاستلام، وعلى الطرف الآخر زر **مرتجع يدوي (`Alt+4`)** وقائمة الحساب.
  - إضافة اختصار لوحة المفاتيح **`Alt+4`** لفتح نافذة المرتجع اليدوي فورًا.
  - إضافة **`BarcodeScanButton`** بجوار حقل البحث في تبويب **بحث الطلبات (`lookup`)** لمسح باركود الإيصال أو رقم الطلب مباشرة وتبديل الفلتر إلى الكل لإظهار النتيجة فورًا.
- **[`apps/web/src/features/admin/pos/pos-shortcuts.ts`](../../apps/web/src/features/admin/pos/pos-shortcuts.ts)** (+ [`pos-shortcuts.test.ts`](../../apps/web/src/features/admin/pos/pos-shortcuts.test.ts)) و**[`Pos.tsx`](../../apps/web/src/features/admin/pos/Pos.tsx)** و**[`PosPayments.tsx`](../../apps/web/src/features/admin/pos/PosPayments.tsx)**:
  - إضافة اختصار **`F8` (`fillCash`)** لتعبئة المبلغ المتبقي نقدًا بضغطة واحدة (حتى أثناء التركيز داخل الحقول) مع إظهار تلميح `<Kbd>F8</Kbd>` داخل زر تعبئة المتبقي وتحديث نافذة اختصارات لوحة المفاتيح (`PosShortcutsDialog`)؛ مما يمكّن إتمام البيع بالكامل دون فأرة (`مسح الباركود ← F8 ← Ctrl+Enter`).
- **[`apps/web/src/features/admin/pos/PosPicker.tsx`](../../apps/web/src/features/admin/pos/PosPicker.tsx)**:
  - تفريغ حقل البحث تلقائيًا وإعادة التركيز على `[data-focus="pos-items"]` بعد نجاح إضافة صنف بالباركود (قارئ USB أو كاميرا) لتسريع المسح المتتالي لعدة قطع دون لمس الفأرة أو مفتاح المسح، مع الإبقاء على النص عند عدم التطابق الفريد لمراجعة النتائج.

## التحقق والاختبارات
- مطابقة الترجمة (`en.json` / `ar.json`): **5625 / 5625** مفتاح (صفر مفاتيح ناقصة).
- `npm run typecheck -w @mas/web`: **0 أخطاء**.
- `npm run lint -w @mas/web` (`--max-warnings 0`): **0 أخطاء، 0 تحذيرات**.
- `npm test -w @mas/web`: **1036 / 1036 ناجح** (بما فيها اختبارات `primaryOrderAction` و`F8 fillCash` و`visibleNav` و`staticEntries` وحراس نظام التصميم `kit-rules`).
- `npm run build -w @mas/web`: **121 / 121 مسار** نجح البناء الإنتاجي بالكامل في `4.3s`.
- لم تتغير أي ملفات Backend أو عقود API في هذه المرحلة.

## المخاطر والملاحظات المفتوحة للمالك
- جميع الاختبارات المذكورة محلية (بناء واختبارات وحدة وLint). تجربة موظف فعلي على مقاس هاتف (`360px`) وشاشة كاشير (`1440px`) مع قارئ باركود حقيقي وطابعة إيصالات تبقى ضمن اختبار الأجهزة في المرحلة 10.
- ننتظر مراجعة المالك واعتماده للانتقال إلى **المرحلة 7 (قواعد الأعمال والمطابقة المالية والمخزنية)**.
