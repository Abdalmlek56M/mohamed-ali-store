# 05 — مراجعة الأداء والاستدامة — Phase 03 Performance & Sustainability

توثّق هذه المراجعة الفحص الفعلي لاستعلامات SQL، والفهارس، واستهلاك الذاكرة، وحدود المعاملات، والترحيلات ضمن نطاق Phase 03 فقط دون تحسينات معقدة غير مبررة.

---

## 1. استعلامات N+1 والـ Projections و`AsNoTracking`
- **إثراء المراجع المقروءة للعمولات (Zero N+1):**
  - في `CommissionService`: يُحمَّل `ItemCode` و`ItemName` لجميع الوحدات في الصفحة باستعلام دفعي واحد (`WHERE i.id = ANY(@distinct)`).
  - في `PurchaseCommissionCoordinator`: تُحمَّل أكواد الفواتير وأسماء سطور الشراء للصفحة باستعلامين دفعيين (`PurchaseService.GetCommissionReferencesAsync`) مع Projection صريح لعمودين فقط (`SELECT p.id, p.code` و`SELECT p.id, p.model_name, p.condition`) بدل تحميل كامل أعمدة جدول `purchases` الـ 30 — تم التحقق من ذلك من سجل SQL الفعلي أثناء تشغيل اختبارات PG17!
- **`SellerService.ListSummaryAsync` عند `!includeCosts`:** تخطي 3 استعلامات فرعية غير مستخدمة لحساب التكلفة والمديونية عند عدم امتلاك صلاحية التكلفة.
- **`SellerPersonLinkService.ReviewCandidatesAsync`:** إضافة مسار مستهدف عند تمرير `sellerId` (`GetForLinkScanAsync` + `FindCandidatesForSellerAsync`) يتفادى تحميل كامل جدول `persons` وكامل جدول `sellers`.
- **`AsNoTracking()`:** مطبّق على كافة استعلامات القراءة والتجميع وفحوصات الـ Idempotency في `CommissionService`, `PurchaseService`, `SupplierCreditService`, `SupplierReturnService`, `SellerService`, `MoneyAccountService`.

---

## 2. الترقيم الخادمي واستهلاك الذاكرة وحجم الاستجابات
- **كشف المستفيد (`GET /commissions/beneficiaries/{id}/statement`):**
  - أُلغي التحميل بـ `Take(500)` والتجميع في الذاكرة؛ أصبحت الإجماليات تُحسب في PostgreSQL عبر استعلام تجميع واحد `GROUP BY entry_type, status` + استعلام `SUM` غير مفلتر لـ `PayableBalance` + استعلام تجميع واحد للصرف.
  - الترقيم الافتراضي (`entriesPageSize = 50`, `payoutsPageSize = 50`, الحد الأقصى `100` عبر `PageRequest.Of`) يبقي حجم الاستجابة صغيرًا ومستقرًا حتى عند آلاف الحركات (تم إثباته عمليًا على **1,050 قيدًا + 60 صرفًا + 60 اتفاقًا** مع زمن تنفيذ `~1ms` لكل استعلام SQL في PostgreSQL 17).
- **نقاط ترقيم مستقلة جديدة:**
  - `GET /api/v1/admin/retail/commissions/agreements/paged` (`pageSize` افتراضي `25`، أقصى `100`).
  - `GET /api/v1/admin/retail/commissions/beneficiaries/{id}/entries` (`pageSize` افتراضي `50`، أقصى `100`).
  - `GET /api/v1/admin/retail/commissions/beneficiaries/{id}/payouts` (`pageSize` افتراضي `50`، أقصى `100`).
- **سجل الرصيد الدائن (`GET /sellers/{id}/credits`):** تحوّل من تحميل كافة الصفوف في الذاكرة إلى تجميع SQL `GroupBy(EntryType)` + ترقيم خادمي (`page`, `pageSize` افتراضي `50`).
- **مرشحو ربط المورد بالشخص (`GET /sellers/person-link-candidates`):** دعم `sellerId` و`page`/`pageSize` اختياريًا مع الحفاظ على التوافق الخلفي الكامل عند استدعائه بلا معاملات.

---

## 3. الفهارس المضافة في `M61` و`M80`
| الجدول | اسم الفهرس | الأعمدة / الشرط | الاستعلامات المستفيدة |
|---|---|---|---|
| `inventory_units` | `ix_inventory_units_receipt` | `(receipt_id) WHERE receipt_id IS NOT NULL` | استرجاع وحدات الاستلام، استحقاق العمولات، تعويض الاستلام، بحث الوحدات القابلة للمرتجع (`P03-QA-10`) |
| `commission_ledger_entries` | `ix_commission_ledger_beneficiary_created` | `(beneficiary_id, created_at_utc, id)` | الترقيم والتجميع الزمني في كشف المستفيد و`/entries` |
| `commission_ledger_entries` | `ix_commission_ledger_beneficiary_payable` | `(beneficiary_id, created_at_utc, id) WHERE entry_type = 'Accrual' AND status = 'Accrued'` | فهرس جزئي سريع لـ `PayableBalance` واختيار FIFO في `PayoutBeneficiaryAsync` |
| `commission_payouts` | `ix_commission_payouts_beneficiary_occurred` | `(beneficiary_id, occurred_on, created_at_utc, id)` | ترقيم وتجميع مدفوعات العمولة |
| `item_commission_agreements` | `ix_item_commission_agreements_beneficiary_created` | `(beneficiary_id, created_at_utc, id)` | ترقيم قائمة الاتفاقات |
| `item_commission_agreements` | `ix_item_commission_agreements_purchase_status` | `(purchase_id, status)` | فحص السطور المقفلة بالعمولات وإلغاء اتفاقات المسودة |
| `commission_beneficiaries` | `ux_commission_beneficiaries_idempotency` | `(idempotency_key) UNIQUE WHERE idempotency_key IS NOT NULL` | منع تكرار إنشاء المستفيد عند إعادة المحاولة |
| `item_commission_agreements` | `ux_item_commission_agreements_idempotency` | `(idempotency_key) UNIQUE WHERE idempotency_key IS NOT NULL` | منع تكرار إنشاء الاتفاق عند إعادة المحاولة |
| `supplier_returns` | `ix_supplier_returns_seller_created` | `(seller_id, created_at_utc, id)` | ترقيم وإجماليات مرتجعات مورد محدد |
| `supplier_returns` | `ix_supplier_returns_created` | `(created_at_utc, id)` | ترقيم صفحة مرتجعات الموردين العامة |
| `supplier_credit_entries` | `ix_supplier_credit_entries_seller_created` (`M61`) | `(seller_id, created_at_utc, id)` | ترقيم وتجميع سجل الرصيد الدائن للمورد |

---

## 4. حدود المعاملات المالية والمزامنة و`CancellationToken` وCache
- **حدود المعاملات والتزامن العابر للموديولات:**
  - داخل كل موديول: أقفال صفوف `FOR UPDATE` (`purchases`, `sellers`, `inventory_units`, `money_accounts`, `commission_beneficiaries`, `partners`).
  - عبر الموديولات (`Purchasing ↔ Retail ↔ Identity`): أقفال PostgreSQL الاستشارية (`pg_advisory_lock`/`pg_advisory_unlock`) على اتصال مخصص في `PurchaseCommissionCoordinator`, `PurchaseReceiptService`, `PurchasePaymentService`, `SellerPersonLinkService` + تعويضات متتبّعة وآمنة ومفاتيح حتمية، مما يمنع أي خصم مزدوج أو تداخل تعديل مسودة مع إنشاء اتفاق أو إنشاء شخص يتيم.
  - تم التحقق من إصلاح سباق TOCTOU في `ReversePurchaseCommissionsForSupplierReturnInTxAsync` بقفل المستفيدين قبل تحميل الاستحقاقات.
- **`CancellationToken`:** مُمرَّر في كل استعلام وحفظ وقفل في خدمات Phase 03، بينما تستخدم مسارات التعويض والـ Rollback صراحةً `CancellationToken.None` حتى لا يُلغى التعويض المالي عند انقطاع اتصال العميل.
- **توافق الترحيلات مع البيانات القديمة:**
  - `M61` و`M80` إضافيان بالكامل (`nullable` columns أو `DEFAULT 0`, فهارس فقط، دون حذف أو تغيير أعمدة قائمة).
  - يتضمن `M80` تعبئة خلفية (`UPDATE ... FROM`) تملأ `reversed_paid_amount` بدقة من `orig.paid_amount` لأي سجلات `ReversedAfterPayoutReview` موجودة من `M79` — وتم إثباتها عمليًا باختبار ترقية فعلي من `M79 → M80` على PG17.
- **سياسة الـ Cache:** جميع نقاط القراءة المالية والإدارية في Phase 03 (بما فيها النقاط المرقّمة الثلاث الجديدة `/agreements/paged`, `/entries`, `/payouts`) تفرض `Cache-Control: no-store` ولا تستخدم Output Caching؛ والـ Output Cache مقصور على الكتالوج العام فقط ويُبطَل تلقائيًا عبر `StoreChanges` عند الاستلام والمرتجع.
