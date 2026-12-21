# جرد تعميم التصميم المعتمد

اعتمد المالك تصميم العمولات مرجعًا لكل الشاشات والقوائم والأزرار والتبويبات والنوافذ. تطبق الأيقونات والألوان والخلفيات ذات الدلالة والمسافات المريحة والحركة القصيرة مع احترام تقليل الحركة. لا ننتظر اعتمادًا آخر للمبدأ. [معايير الفحص](screen-hierarchy.md) و[سجل الدفعات](../delivery-checkpoint.md#shared-visual-rollout).

هذا جرد لنقاط الدخول في الكود، ويشمل صفحات تقنية ومسارات ديناميكية. كل نقطة قد تحتوي على عدة شاشات. لا تعدّ الخانة مكتملة بمجرد أن تستعمل مكوّنًا مشتركًا. سجّل تحت كل نقطة التبويبات والقوائم الفرعية والنوافذ والأدوار والحالات الفارغة والخطأ والتحميل والبيانات الطويلة، وافحص التفاعل واللمس والتركيز والتباين والتكبير والحركة المخفّضة. اربط الدليل عند الإغلاق.

الترتيب بعد الأساس المشترك يبدأ بالكاشير والطلبات ثم المخزون والمنتجات والمشتريات والمالية وبقية الإدارة، ثم الكتالوج والتفاصيل والمجمّع والسلة والشراء والحساب والمحتوى. افحص الشريط العلوي والقائمة الجانبية ومشاركة المنتج والبحث والتصفية وقائمة الهاتف والفوتر ضمن الصفحات المستهلكة. احتفظ بوضوح السعر والصورة وإجراء الشراء، وبسرعة المسح والتحصيل عند الكاشير.

## الإدارة

- [ ] [`admin/[...rest]`](../../apps/web/src/app/%5Blocale%5D/admin/%5B...rest%5D/page.tsx)
- [ ] [`admin/accounts`](../../apps/web/src/app/%5Blocale%5D/admin/accounts/page.tsx)
- [ ] [`admin/articles`](../../apps/web/src/app/%5Blocale%5D/admin/articles/page.tsx)
- [ ] [`admin/audit`](../../apps/web/src/app/%5Blocale%5D/admin/audit/page.tsx)
- [ ] [`admin/banners`](../../apps/web/src/app/%5Blocale%5D/admin/banners/page.tsx)
- [ ] [`admin/brands`](../../apps/web/src/app/%5Blocale%5D/admin/brands/page.tsx)
- [ ] [`admin/builds/[id]`](../../apps/web/src/app/%5Blocale%5D/admin/builds/%5Bid%5D/page.tsx)
- [ ] [`admin/builds`](../../apps/web/src/app/%5Blocale%5D/admin/builds/page.tsx)
- [ ] [`admin/categories`](../../apps/web/src/app/%5Blocale%5D/admin/categories/page.tsx)
- [ ] [`admin/commissions`](../../apps/web/src/app/%5Blocale%5D/admin/commissions/page.tsx) · اعتُمد نموذج القائمة والكشف. تتبقى النوافذ واختبار الدورة الفعلية.
- [ ] [`admin/coupons`](../../apps/web/src/app/%5Blocale%5D/admin/coupons/page.tsx)
- [ ] [`admin/customer-builds`](../../apps/web/src/app/%5Blocale%5D/admin/customer-builds/page.tsx)
- [ ] [`admin/customers/[id]`](../../apps/web/src/app/%5Blocale%5D/admin/customers/%5Bid%5D/page.tsx)
- [ ] [`admin/customers`](../../apps/web/src/app/%5Blocale%5D/admin/customers/page.tsx)
- [ ] [`admin/customizer`](../../apps/web/src/app/%5Blocale%5D/admin/customizer/page.tsx)
- [ ] [`admin/expenses`](../../apps/web/src/app/%5Blocale%5D/admin/expenses/page.tsx)
- [ ] [`admin/faq`](../../apps/web/src/app/%5Blocale%5D/admin/faq/page.tsx)
- [ ] [`admin/inventory/[id]`](../../apps/web/src/app/%5Blocale%5D/admin/inventory/%5Bid%5D/page.tsx)
  - [تفاصيل الصنف والكميات](../delivery-checkpoint.md#p06-stock-batches) شملت العنوان والأقسام والكمية والتكلفة ومعاينة الرصيد والبحث وترقيم صفحات الوحدات. اختُبرت دفعة بسيريالات على الهاتف. المتبقي تجهيزات الطباعة والمسح الفعلية وتجربة الصلاحيات المحدودة وبيانات المتجر الممثلة.
- [ ] [`admin/inventory`](../../apps/web/src/app/%5Blocale%5D/admin/inventory/page.tsx)
  - [دفعة 06](../delivery-checkpoint.md#p06-approved) قدّمت البحث والشراء على التجميعات، وفصلت تحديد الصفوف عن عنوان المنتج. اختُبر فتح الأدوات وإضافة صف ملصق QR والعودة للبحث. الطباعة المادية لم تُختبر.
- [ ] [`admin/offers`](../../apps/web/src/app/%5Blocale%5D/admin/offers/page.tsx)
- [ ] [`admin/orders`](../../apps/web/src/app/%5Blocale%5D/admin/orders/page.tsx)
  - [ملحق 06](../delivery-checkpoint.md#p06-refund) ربط الرد والإلغاء والإعفاء والكاش والتصحيح. تبقى رحلة الشحن الملغى مع الفحص والأدوار المحدودة بعد آخر عقد.
  - [دفعة 06](../delivery-checkpoint.md#p06-approved) رتّبت المرجع والعميل والإجراءات واختبرت مطابقة الدفعة الجزئية مع معاينة الاستلام. ما زال ملحق الإلغاء والإعفاء والتصحيح ينتظر الربط.
- [ ] [`admin`](../../apps/web/src/app/%5Blocale%5D/admin/page.tsx)
- [ ] [`admin/partners`](../../apps/web/src/app/%5Blocale%5D/admin/partners/page.tsx)
- [ ] [`admin/payroll`](../../apps/web/src/app/%5Blocale%5D/admin/payroll/page.tsx)
- [ ] [`admin/policies`](../../apps/web/src/app/%5Blocale%5D/admin/policies/page.tsx)
- [ ] [`admin/pos`](../../apps/web/src/app/%5Blocale%5D/admin/pos/page.tsx)
- [ ] [`admin/purchases/[id]`](../../apps/web/src/app/%5Blocale%5D/admin/purchases/%5Bid%5D/page.tsx)
- [ ] [`admin/purchases/new`](../../apps/web/src/app/%5Blocale%5D/admin/purchases/new/page.tsx)
- [ ] [`admin/purchases`](../../apps/web/src/app/%5Blocale%5D/admin/purchases/page.tsx)
- [ ] [`admin/requests`](../../apps/web/src/app/%5Blocale%5D/admin/requests/page.tsx)
- [ ] [`admin/returns`](../../apps/web/src/app/%5Blocale%5D/admin/returns/page.tsx)
- [ ] [`admin/settings`](../../apps/web/src/app/%5Blocale%5D/admin/settings/page.tsx)
- [ ] [`admin/stock/import`](../../apps/web/src/app/%5Blocale%5D/admin/stock/import/page.tsx)
- [ ] [`admin/stocktake/[id]`](../../apps/web/src/app/%5Blocale%5D/admin/stocktake/%5Bid%5D/page.tsx)
- [ ] [`admin/stocktake`](../../apps/web/src/app/%5Blocale%5D/admin/stocktake/page.tsx)
- [ ] [`admin/suppliers/[id]`](../../apps/web/src/app/%5Blocale%5D/admin/suppliers/%5Bid%5D/page.tsx)
- [ ] [`admin/suppliers`](../../apps/web/src/app/%5Blocale%5D/admin/suppliers/page.tsx)
- [ ] [`admin/system`](../../apps/web/src/app/%5Blocale%5D/admin/system/page.tsx)
- [ ] [`admin/users/[id]`](../../apps/web/src/app/%5Blocale%5D/admin/users/%5Bid%5D/page.tsx)
- [ ] [`admin/users`](../../apps/web/src/app/%5Blocale%5D/admin/users/page.tsx)
- [ ] [`admin/warranties`](../../apps/web/src/app/%5Blocale%5D/admin/warranties/page.tsx)

## الكاشير

- [ ] [`cashier`](../../apps/web/src/app/%5Blocale%5D/cashier/page.tsx)
  - [ملحق 06](../delivery-checkpoint.md#p06-refund) اختبرنا التحصيل النقدي الجزئي بدور مستقل على 360. لا أرصدة في قائمة الخزائن المختصرة. متابعة رفض التسليم عند تغيّر الحالة أثناء العمل.
  - [دفعة الاستلام](../delivery-checkpoint.md#p06-approved) وحّدت ملخص المبالغ مع الإدارة. اختُبر مسار السيريال بموظف. صلاحية التحصيل الجديدة منفصلة وتتطلب عقد الملحق.
  - دفعة [الكاشير 06](../delivery-checkpoint.md#cashier-ux-06) شملت عناوين البيع والبحث والنتائج وأسعار القطعة والسلة والعميل والدفع والاستلام والبحث عن الطلبات. فُحص العرض عند 360 و375 و768 و1440 باللغتين والثيمين. نجح انتقال لوحة المفاتيح وبقاء السلة عند العودة.
  - لا يزال مطلوبًا الفحص ببيانات تشغيلية، ونتائج طلبات طويلة، والتسليم والسيريال والإيصال والخصومات والأدوار المتباينة، وتكبير الشاشة والفحص اليدوي للتباين والماسح الفعلي.

## المتجر

- [ ] [`(store)/[...rest]`](../../apps/web/src/app/%5Blocale%5D/%28store%29/%5B...rest%5D/page.tsx)
- [ ] [`(store)/account/addresses`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/addresses/page.tsx)
- [ ] [`(store)/account/builds`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/builds/page.tsx)
- [ ] [`(store)/account/favourites`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/favourites/page.tsx)
- [ ] [`(store)/account/invoices`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/invoices/page.tsx)
- [ ] [`(store)/account/orders/[id]`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/orders/%5Bid%5D/page.tsx)
- [ ] [`(store)/account`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/page.tsx)
- [ ] [`(store)/account/profile`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/profile/page.tsx)
- [ ] [`(store)/account/requests`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/requests/page.tsx)
- [ ] [`(store)/account/warranties`](../../apps/web/src/app/%5Blocale%5D/%28store%29/account/warranties/page.tsx)
- [ ] [`(store)/b/[token]`](../../apps/web/src/app/%5Blocale%5D/%28store%29/b/%5Btoken%5D/page.tsx)
- [ ] [`(store)/builder`](../../apps/web/src/app/%5Blocale%5D/%28store%29/builder/page.tsx)
- [ ] [`(store)/builder/quote`](../../apps/web/src/app/%5Blocale%5D/%28store%29/builder/quote/page.tsx)
- [ ] [`(store)/builds/[code]`](../../apps/web/src/app/%5Blocale%5D/%28store%29/builds/%5Bcode%5D/page.tsx)
- [ ] [`(store)/builds`](../../apps/web/src/app/%5Blocale%5D/%28store%29/builds/page.tsx)
- [ ] [`(store)/cart`](../../apps/web/src/app/%5Blocale%5D/%28store%29/cart/page.tsx)
- [ ] [`(store)/checkout`](../../apps/web/src/app/%5Blocale%5D/%28store%29/checkout/page.tsx)
- [ ] [`(store)/checkout/success`](../../apps/web/src/app/%5Blocale%5D/%28store%29/checkout/success/page.tsx)
- [ ] [`(store)/customer-builds`](../../apps/web/src/app/%5Blocale%5D/%28store%29/customer-builds/page.tsx)
- [ ] [`(store)/faq`](../../apps/web/src/app/%5Blocale%5D/%28store%29/faq/page.tsx)
- [ ] [`(store)/feedback`](../../apps/web/src/app/%5Blocale%5D/%28store%29/feedback/page.tsx)
- [ ] [`(store)/i/[token]`](../../apps/web/src/app/%5Blocale%5D/%28store%29/i/%5Btoken%5D/page.tsx)
- [ ] [`(store)/login`](../../apps/web/src/app/%5Blocale%5D/%28store%29/login/page.tsx)
- [ ] [`(store)/offers`](../../apps/web/src/app/%5Blocale%5D/%28store%29/offers/page.tsx)
- [ ] [`(store)/p/[slug]`](../../apps/web/src/app/%5Blocale%5D/%28store%29/p/%5Bslug%5D/page.tsx)
- [ ] [`(store)`](../../apps/web/src/app/%5Blocale%5D/%28store%29/page.tsx)
- [ ] [`(store)/policies/[kind]`](../../apps/web/src/app/%5Blocale%5D/%28store%29/policies/%5Bkind%5D/page.tsx)
- [ ] [`(store)/products`](../../apps/web/src/app/%5Blocale%5D/%28store%29/products/page.tsx)
  - [دفعة 06](../delivery-checkpoint.md#p06-approved) فصلت أزرار البطاقة عن الصورة واختبرت التحميل والمعاينة والرجوع والفلاتر بصور توضيحية محلية. يلزم اعتماد صور المتجر وقياس الأداء على بياناته التجريبية الممثلة.
- [ ] [`(store)/services`](../../apps/web/src/app/%5Blocale%5D/%28store%29/services/page.tsx)
- [ ] [`(store)/t/[token]`](../../apps/web/src/app/%5Blocale%5D/%28store%29/t/%5Btoken%5D/page.tsx)
- [ ] [`(store)/warranty`](../../apps/web/src/app/%5Blocale%5D/%28store%29/warranty/page.tsx)

## المعاينة والمسح ودليل المكونات

- [ ] [`kit`](../../apps/web/src/app/%5Blocale%5D/kit/page.tsx)
- [ ] [`scan/[token]`](../../apps/web/src/app/%5Blocale%5D/scan/%5Btoken%5D/page.tsx)
- [ ] [`store-preview`](../../apps/web/src/app/%5Blocale%5D/store-preview/page.tsx)
