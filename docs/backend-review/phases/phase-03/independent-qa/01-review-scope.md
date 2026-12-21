# 01 — نطاق المراجعة المستقلة — Phase 03 Independent QA Scope

- **المشروع:** Mohamed Ali Computer Store (`codex/fix-store-delivery`)
- **المرحلة الخاضعة للتحقق المستقل:** Phase 03 — الموردون والمشتريات والاستلام والرصيد الدائن وتسوية مرتجعات الشركاء وعمولة القطعة المباشرة (`DEC-12`, `DEC-13`, `DEC-14`, `DEC-15`, `FUT-07`)
- **التاريخ:** 2026-12-19
- **المسؤول عن التحقق المستقل:** Independent QA (Neon Extra)
- **الحالة عند بداية المراجعة:** `FIXED` (بعد الدفعات 1–4 بواسطة Neon Extra وربط الواجهات بواسطة Codex وملاحظات Codex بتاريخ 19 ديسمبر 2026 في `docs/neon-review.md`).

---

## 1. القيود والضوابط المطبّقة خلال المراجعة
- مراجعة مستقلة كاملة للشيفرة والعقود والترحيلات دون الاكتفاء بنتائج الاختبارات السابقة.
- **عدم المساس بـ `apps/web/` نهائيًا** (مسؤولية Codex فقط) — أُجري فحص القراءة فقط للتوافق (`typecheck`, `lint`, `test`, `build`).
- **عدم تنفيذ Commit أو Push أو Deploy** والإبقاء على جميع تعديلات Codex وNeon السابقة محفوظة بالكامل.
- **عدم لمس قاعدة بيانات المتجر الفعلية (`127.0.0.1:5543`)**؛ كافة الاختبارات والتنفيذات والترقيات أُجريت على **PostgreSQL 17 معزول عبر Docker Testcontainers** (`Docker 29.9.2`, المنفذ المحلي `5432` مغلق).
- **عدم اتخاذ أي قرار تجاري نيابة عن المالك** وعدم تعديل أي من القرارات المعتمدة `DEC-01` إلى `DEC-15` أو `FUT-07`.
- **عدم حذف أي اختبار أو إضعاف شروط نجاحه**؛ بل أُضيف ملف اختبارات انحدار شامل جديد (`Phase03IndependentQaTests.cs`).

---

## 2. المحاور التي شملتها المراجعة المستقلة

### أولًا — ملاحظات Codex بتاريخ 19 ديسمبر 2026 (`docs/neon-review.md`)
1. **ارتباط اتفاقات العمولة بسطور المشتريات:** مراجعة `PurchaseService.UpdateAsync` و`PurchaseDraftRules` و`CommissionService.CreateAgreementAsync` و`AccrueForPurchaseReceiptAsync`، وأثر إلغاء المسودة وإلغاء المتبقي، وتزامن حفظ المسودة وإنشاء الاتفاق وضمان الاتساق من الخادم.
2. **مشكلة حد 500 قيد في العمولات:** مراجعة `CommissionService.GetBeneficiaryStatementAsync` و`ListAgreementsAsync`، والتحقق من حساب المجاميع من كامل السجل على الخادم (SQL)، والترقيم الخادمي المنفصل للاستحقاقات والصرف والاتفاقات، والإجماليات مع الفلاتر، وإجمالي مستقل للرصيد الفعلي القابل للصرف (`PayableBalance`)، وتوافق الواجهة الحالية، والمراجع المقروءة للقطعة والاتفاق، واختبارات تتجاوز 500 و1,000 حركة.
3. **موثوقية إنشاء الاتفاق والصرف ومنع التكرار:** مراجعة الـ Idempotency وكشف تعارض الحمولة (`409 IDEMPOTENCY_KEY_CONFLICT`) عبر العمليات الست (إنشاء المستفيد، إنشاء الاتفاق، إلغاء الاتفاق، صرف العمولة، الاستلام الجزئي، استخدام الرصيد الدائن) مع التمييز بين إعادة محاولة نفس العملية وبين إنشاء اتفاق مباشر جديد متعمد لنفس القطعة والمستفيد، ومراجعة الدفعات المالية المتزامنة للمورد والدفعة المقدمة عند الاستلام.
4. **تسوية العمولة بعد المرتجع:** مراجعة الحالات الست (مستحقة لم تُصرف، صُرفت بالكامل، صُرف جزء منها، إرجاع وحدة واحدة من عدة وحدات، أكثر من اتفاق على نفس القطعة، مرتجع المورد بعد استلام جزئي) وفصل الاستحقاق غير المصروف المعكوس عن المبلغ المصروف الفعلي الذي يحتاج مراجعة المالك دون أي خصم تلقائي من الراتب أو مقاصة أو دين.

### ثانيًا — المراجعة المترابطة لكامل Phase 03
- إنشاء وتعديل وإلغاء المشتريات (`PurchaseService`, `PurchaseDraftRules`, `Purchase`, `PurchaseCommissionCoordinator`, `PurchasingEndpoints`).
- الموردون وربط الأشخاص (`SellerService`, `PersonSupplierLinkService`, `SellerPersonLinkService`).
- الاستلام الكامل والجزئي وإلغاء المتبقي والسيريالات والوحدات والمخزون (`PurchaseReceiptService`, `InventoryUnitService`, `BuildPartPurchaseService`, `RequestPurchaseConversion`).
- العربون والمقايضة واعتماد الفاتورة والدفع النقدي/التحويلات/المحافظ واختيار الحساب المالي (`PurchasePaymentService`, `MoneyAccountService`, `MoneyLedger`).
- مرتجعات المورد والرصيد الدائن واستخدامه (`SupplierReturnService`, `SupplierReturnCoordinator`, `SupplierCreditService`).
- تمويل الشركاء وتسويات المرتجعات (`PartnerReturnSettlementRules`, `SupplierReturnService`).
- المستفيدون والاتفاقات والعمولات والاستحقاق والصرف والعكس (`CommissionService`, `CommissionRules`, `RetailEndpoints.Commissions`).
- السجلات المحاسبية والتقارير وسجل التدقيق وإعادة الضبط (`AuditInterceptor`, `PurchasingDataReset`, `RetailDataReset`, `ExportEndpoints`, `BusinessReportService`).
- الضوابط الدفاعية وعزل الصلاحيات وحجب التكلفة والسيريال حسب الدور (`Inventory.ViewCosts`, `Inventory.ViewSerials`, `Finance.Disburse`, `Finance.VerifyPayment`, `Purchasing.PostBill`, `Cache-Control: no-store`).

### ثالثًا — الأداء والاستدامة ضمن نطاق Phase 03
- استعلامات N+1، والترقيم الخادمي، وفهارس PostgreSQL، والـ Projections، و`AsNoTracking`، وحجم الاستجابات والذاكرة، و`CancellationToken`، وحدود المعاملات المالية، والمزامنة بين الموديولات، وتوافق الترحيلات (`M58`–`M61`, `M78`–`M80`) مع البيانات القديمة، وعدم تخزين البيانات المالية الحساسة في Cache غير مناسب.

---

## 3. الملفات المرجعية التي تمت مراجعتها
- `AGENTS.md`, `GEMINI.md`
- `docs/01-business.md`, `docs/02-architecture.md`, `docs/04-engineering-standards.md`, `docs/08-codex-neon-delivery-plan.md`, `docs/09-purchasing-commissions.md`, `docs/neon-review.md`, `docs/delivery-checkpoint.md`
- `docs/backend-review/{06-decisions-required,09-resume-point,10-pre-delivery-followup}.md`
- `docs/backend-review/phases/phase-03/{02-rules-and-traceability,04-independent-review-and-fix-plan,implementation-log,verification-results,frontend-handoff}.md`
- ملفات الإنتاج في `src/Modules/Identity`, `src/Modules/Purchasing`, `src/Modules/Retail`, `src/Host/HardwareStore.Api`
- قراءة فقط لملفات استهلاك العقد في `apps/web/src/features/admin/{commissions,purchases,suppliers,aftersales}/` للتحقق من التوافق وعدم الكسر.
