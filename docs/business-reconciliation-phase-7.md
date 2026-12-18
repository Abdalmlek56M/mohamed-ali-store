# المرحلة 7 — قواعد الأعمال والمطابقة المالية والمخزنية

تاريخ التنفيذ: 18 ديسمبر 2026 · الفرع المحلي: `codex/fix-store-delivery`.

## نطاق المرحلة (وفق `docs/07-delivery-plan.md` و`docs/01-business.md`)
مراجعة واختبار دورة الوحدة الكاملة من التوريد والاستلام حتى الحجز الذري والبيع والتحصيل والتسليم والضمان، مرورًا بالإلغاء والمرتجعات (الجزئية، اليدوية، ومرتجع المورد)، والجرد الفعلي، والخصومات، والرواتب والمصروفات المتكررة، والشركاء، وتقارير الأعمال والداشبورد — مع التحقق الفعلي من مطابقة أرصدة المخزون والخزن والدفعات قبل وبعد كل عملية، بما فيها التنافس المتزامن وفشل جزء من العملية، على قاعدة **PostgreSQL 17** فعلية.

## المشاكل الحقيقية المكتشفة وما تم إصلاحه

### 1. احتساب أرباح الشركاء المعكوسة (`Reversed`) داخل تقارير الأعمال وصافي ربح الداشبورد
- **الدليل:** عند إرجاع وحدة مموّلة من شريك وفحصها، يقوم `PartnerEarningsPosting.ReverseForReturnAsync` بتحويل حالة الاستحقاق إلى `EarningStatus.Reversed` مع الإبقاء على `Amount` للتاريخ المالي. لكن `BusinessReportRules.Summarize` و`DashboardShopState.PartnerProfitsThisMonthAsync` لم يكونا يستبعدان حالة `Reversed`، مما كان يُنقص صافي ربح المتجر في الداشبورد ويُظهر أرباحًا غير حقيقية للشريك بعد الإرجاع.
- **التعديل:** إضافة شرط `item.Status != EarningStatus.Reversed` في [`BusinessReportRules.cs`](../src/Modules/Retail/Domain/BusinessReportRules.cs) و[`DashboardShopState.cs`](../src/Modules/Retail/Features/Dashboard/DashboardShopState.cs) ليتطابقا مع `PartnerMonthCloseService` و`DashboardShopState.SnapshotAsync`.

### 2. انحراف رسوم وتقسيمات الداشبورد عند تعديل `UpdatedAtUtc` للطلب بعد إتمامه
- **الدليل:** كان `BusinessReportService` ينسب الطلب المكتمل إلى تاريخه التجاري الثابت (`Status:Completed` ثم `Status:Delivered` ثم `CreatedAtUtc`)، بينما كان [`DashboardBreakdowns.cs`](../src/Modules/Retail/Features/Dashboard/DashboardBreakdowns.cs) و[`DashboardService.cs`](../src/Modules/Retail/Features/Dashboard/DashboardService.cs) يعتمدان على `UpdatedAtUtc` القابل للتغير. بالتالي أي مرتجع أو تقييم في شهر لاحق كان ينقل مبيعات الشهر السابق إلى الشهر الحالي في الرسم البياني وتقسيمات الداشبورد، فيتناقض مع بطاقات الـ KPI في نفس الشاشة!
- **التعديل:** توحيد `DashboardBreakdowns.CompletedOrderTimesAsync` و`DailySeriesAsync` و`ByComponentAsync` على نفس التاريخ التجاري الثابت (`OrderBusinessTimeUtc`) بحيث تتطابق بطاقات الـ KPI والـ 30-day Chart والتقسيمات والتقرير المالي بدقة 100%.

### 3. قيد فريد صارم على `order_returns` يمنع إعادة فتح مرتجع بعد رفضه (PostgreSQL 23505)
- **الدليل:** قواعد `ReturnService.CreateReturnAsync` و`CreateManualReturnAsync` تسمح بفتح مرتجع جديد للوحدة إذا كان المرتجع السابق `Rejected`، لكن الفهرس الفريد في قاعدة البيانات `ux_order_returns_item_unit` كان عامًا على `(order_item_id, unit_id)` بدون استثناء `status <> 'Rejected'`، فكان يُسقط العملية بخطأ `PostgresException 23505` (500). كما كانت `OrderService.GetAdminOrderDetailAsync` و`ReturnService.LookupSoldUnitsAsync` تعلّمان `HasReturn = true` حتى للمرتجعات المرفوضة، وتفحص `LookupSoldUnitsAsync` بـ `UnitId` فقط مما كان يعلّم إعادة بيع نفس القطعة في طلب ثانٍ كمرتجعة خطأً!
- **التعديل:**
  - إضافة ترحيل [`M77_OrderReturnsPartialUniqueIndex`](../src/Modules/Retail/Persistence/Migrations/20261218180000_M77_OrderReturnsPartialUniqueIndex.cs) وتحديث [`RetailDbContext.cs`](../src/Modules/Retail/Persistence/RetailDbContext.cs) لتحويل `ux_order_returns_item_unit` إلى فهرس فريد جزئي `WHERE order_item_id IS NOT NULL AND unit_id IS NOT NULL AND status <> 'Rejected'`.
  - تصحيح فحص `HasReturn` في [`OrderService.cs`](../src/Modules/Retail/Features/Sales/OrderService.cs) و[`ReturnService.cs`](../src/Modules/Retail/Features/Sales/ReturnService.cs) ليتطابق مع `(OrderItemId, UnitId)` مع استبعاد `Rejected`.

### 4. منع الصرف المزدوج للرواتب بين الصرف اليدوي والترحيل الشهري التلقائي
- **الدليل:** عند تفعيل `AutoPostMonthly` لموظف، يتم ربط `StaffSalary` بقالب `RecurringExpense`. لو صرف المالك الراتب يدويًا قبل يوم الصرف، لم يكن `StaffPayrollService.PaySalaryAsync` يحدّث `RecurringExpense.LastPostedMonth`، فيقوم المجدول بخصم نفس راتب الشهر مرة ثانية من الخزنة! والعكس صحيح لو تم الترحيل التلقائي أولًا.
- **التعديل:** قفل صف `recurring_expenses` (`FOR UPDATE`) داخل [`StaffPayrollService.cs`](../src/Modules/Retail/Features/Financials/StaffPayrollService.cs) و[`RecurringExpenseService.cs`](../src/Modules/Retail/Features/Financials/RecurringExpenseService.cs)، ومنع الصرف اليدوي بـ `409` إذا كان الشهر قد رُحّل تلقائيًا، وتقديم `LastPostedMonth` تلقائيًا عند الصرف اليدوي لمنع أي خصم مكرر.

### 5. معادلة مطابقة الجرد الفعلي (`Expected == Matched + Missing`) أثناء البيع المتزامن
- **الدليل:** إذا مسح الموظف وحدة متاحة أثناء جلسة جرد مفتوحة ثم بيعت نفس الوحدة قبل إغلاق الجرد، كانت معادلة `StocktakeService` تحسب `Matched` من كل المسحات القديمة وتطرحها من `Available` الحالي، فتنكسر معادلة `ExpectedCount == MatchedCount + MissingCount` ويختلف الرقم الملخص عن جدول النواقص الفعلي.
- **التعديل:** في [`StocktakeService.cs`](../src/Modules/Retail/Features/Inventory/StocktakeService.cs)، حصر `Matched` و`Missing` ضمن تقاطع الوحدات المتاحة حاليًا مع الوحدات الممسوحة بنجاح (`Outcome == Matched`)؛ فتبقى المعادلة `ExpectedCount == MatchedCount + MissingCount` صحيحة رياضيًا في القائمة والتفاصيل والمسح والإغلاق.

### 6. تسلسل الخصم المتزامن لمرتجعات الموردين على نفس فاتورة الشراء
- **الدليل:** `PurchaseService.ApplyReturnDeductionAsync` لم يكن يقفل صف فاتورة الشراء بـ `FOR UPDATE` أثناء خصم `DeductFromOwed`، مما يعرّض فاتورة الشراء لتعارض أو فقدان تسلسل عند تنفيذ مرتجعي مورد متزامنين على نفس الفاتورة.
- **التعديل:** تغليف [`PurchaseService.ApplyReturnDeductionAsync`](../src/Modules/Purchasing/Features/Purchases/PurchaseService.cs) بمعاملة وقفل `SELECT 1 FROM purchases WHERE id = {id} FOR UPDATE` لضمان التسلسل الدقيق والتعويض الآمن في `SupplierReturnCoordinator` إذا تجاوز الخصم المتبقي.

## اختبارات المطابقة والتنافس الجديدة (PostgreSQL 17)
تمت إضافة ملف الاختبارات الشامل [`BusinessReconciliationTests.cs`](../tests/HardwareStore.Api.Tests/BusinessReconciliationTests.cs) (+ اختبار وحدة في [`BusinessReportRulesTests.cs`](../tests/HardwareStore.Api.Tests/BusinessReportRulesTests.cs)) ويشمل 7 سيناريوهات تكامل حقيقية على PostgreSQL 17:
1. **الدورة الكاملة عبر شهرين:** شراء واستلام (مدفوع جزئي من الخزنة + وحدة مموّلة من شريك) ← بيع POS بخصم ودفع مقسّم (كاش + إنستاباي) ← تسليم وضمان ← إتمام ← مرتجع جزئي في الشهر التالي (فحص `Open Box` وإعادة للمخزون) ← التحقق من الخزن، قيمة المخزون، إلغاء ضمان القطعة المرتجعة فقط، عكس استحقاق الشريك، ثبات نسب المبيعات لشهرها الأصلي في التقرير والداشبورد، واستبعاد الاستحقاق المعكوس.
2. **رفض المرتجع ثم إعادة فتحه وإعادة بيع القطعة:** التحقق من تطبيق `M77` وعدم حدوث `23505`، ودقة `HasReturn` بعد الرفض وبعد إعادة بيع نفس القطعة في طلب ثانٍ.
3. **مرتجعات الموردين والتنافس المتزامن:** `RefundToAccount` يرفع الخزنة، وتنفيذ مرتجعي `DeductFromOwed` متزامنين على نفس الفاتورة حيث ينجح واحد فقط ويفشل الثاني مع إعادة وحدته تلقائيًا إلى `Available` عبر التعويض (`CompensateFailedDeductionAsync`).
4. **الجرد الفعلي مع بيع متزامن:** التحقق من معادلة `ExpectedCount == MatchedCount + MissingCount` وتطابق عدد صفوف `MissingUnits` قبل وبعد الإغلاق.
5. **الرواتب والترحيل المتكرر:** منع الصرف المزدوج في الاتجاهين (يدوي ثم تلقائي، وتلقائي ثم يدوي).
6. **سباق آخر وحدة وسباق السحب على المكشوف:** تأكيد طلبين متزامنين على آخر وحدة (واحد فقط ينجح والثاني `409` بدون بيع مزدوج)، وصرف مصروفين متزامنين يتجاوز مجموعهما رصيد الخزنة (واحد فقط ينجح والثاني `409` والرصيد لا ينزل تحت الصفر أبدًا).
7. **الوحدات المستبعدة من قيمة المخزون:** تبقى متاحة وقابلة للبيع دون تضخيم `StockValueAtCost`.

## نتائج التحقق
- `dotnet build` للحل بالكامل: **0 أخطاء، 0 تحذيرات**.
- `PostgreSqlReadinessTests` (تطبيق كل الترحيلات بما فيها `M77` على PostgreSQL 17 فارغة بدون انحراف): **PASS**.
- تشغيل **13 مجموعة اختبار PostgreSQL 17 وعقود API** (`BusinessReconciliationPostgreSqlTests`, `BusinessReportRulesTests`, `DashboardPostgreSqlTests`, `SalesPostgreSqlTests`, `MoneyPostgreSqlTests`, `PartnerPostgreSqlTests`, `ExpensesV2PostgreSqlTests`, `PurchaseIntakePostgreSqlTests`, `RetailCorePostgreSqlTests`, `CouponPostgreSqlTests`, `WarrantyPostgreSqlTests`, `InvoicePostgreSqlTests`, `ApiContractTests`): **179 / 179 PASS (0 Failed, 0 Skipped)**.
- لم تتغير أي عقود API عامة (`ApiContractTests` ناجحة بدون تعديل `openapi.v1.json`) ولا أي قرارات مالية للمالك.

## المخاطر والملاحظات المفتوحة للمالك
- الترحيل الجديد `M77_OrderReturnsPartialUniqueIndex` جاهز وسيُطبّق تلقائيًا عند أول تشغيل بعد التحديث؛ لو كانت هناك بيئة إنتاجية بها بيانات قديمة فالتحويل من فهرس فريد كامل إلى فهرس فريد جزئي آمن تمامًا (أقل تقييدًا ولا يفشل أبدًا على بيانات موجودة).
- لا توجد تغييرات في الواجهة في هذه المرحلة، وجاهزون لمراجعة المالك للانتقال إلى **المرحلة 8 (سلامة البيانات والصلاحيات والتشغيل)**.
