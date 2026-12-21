# التحقق المستقل وضمان الجودة — Phase 05 Independent QA (الأساسية + ملحق القرارات الخمسة)

- **المرحلة:** Phase 05 — التسعير والعروض (`DEC-02`)، الكوبونات، السلة (`DEC-06`)، PC Builder، وملحق القرارات المعتمدة `P05-DEC-01 .. P05-DEC-05`
- **المراجع المستقل:** Neon Extra *(جلسة مراجعة مستقلة عن المنفّذ السابق)*
- **التاريخ:** 2026-12-19
- **الحالة بعد التحقق المستقل:** **`FIXED` (غير معتمدة `NOT VERIFIED` — محجوزة بسبب مانعَين جوهريين `P05-QA-01` و`P05-QA-02` + عيبين إضافيين `P05-QA-03` و`P05-QA-04`)** *(توقف تام قبل Phase 06؛ `0` تعديلات على `src/` أو `apps/web/` أو `packages/` أو ملفات Codex أو الاختبارات القديمة أو قاعدة المتجر `5543`)*

---

## 1. خط الأساس، العزل البيئي، ومطابقة مراجع القرارات

### 1.1 خط أساس Git وبيئة الاختبار المعزولة
| البند | القيمة المرصودة فعليًا |
|---|---|
| **الفرع الحالي** | `codex/fix-store-delivery` |
| **`HEAD`** | `a0b2fe16adf78f002da0e19d2c29625e2c1a56cd` |
| **حالة `git status --porcelain` عند بدء المراجعة** | `588` مسارًا (`435` متتبعًا معدّلًا + `153` غير متتبع): `apps/web = 308` (أعمال Codex المتوازية — محفوظة بلا مساس)، `src = 212`، `tests = 48`، `docs/other = 16`، `docs/backend-review = 1` (مجلد غير متتبع)، `packages = 1` (`openapi.v1.json`)، `root = 2` (`GEMINI.md`, `HARDWARE_STORE.slnx`). |
| **الترحيلات المعنية بـ Phase 05 والملحق** | `Identity`: `20261219200000_M71_ApproveBelowCostOfferPermission` · `Storefront`: `20261219200001_M77_OfferBelowCostApprovals` · `Retail`: `20261219180001_M82_OrderItemOfferSnapshots` و`20261219200002_M83_CouponOfferStackingAndStockItemPriceLabels`. |
| **ملفات اختبارات Phase 05 القائمة** | `Phase05PricingAndOffersTests.cs`, `Phase05CouponsTests.cs`, `Phase05CartAndDec06Tests.cs`, `Phase05PcBuilderTests.cs`, `Phase05AddendumUnitTests.cs`, `Phase05AddendumPostgreSqlTests.cs` *(محفوظة بلا تعديل أو تخفيف)*. |
| **بيئة Docker وPostgreSQL 17 المعزولة** | Docker Desktop `29.9.2` · `PORT_5432_OPEN=False` · حاوية المتجر الحية `mohamedalistore-postgres-1` على `127.0.0.1:5543` (`PORT_5543_OPEN=True`, `Up 2 days (healthy)`) — **معزولة تمامًا ولم تُمس (`0` استعلامات/ترحيلات عليها)**. جميع اختبارات التكامل تعمل على حاويات `postgres:17-alpine` مؤقتة تنشئها `Testcontainers` ببيانات اصطناعية وتُحذف تلقائيًا. |
| **العمليات الممنوعة (التزام 100%)** | `0` Commit · `0` Push · `0` Deploy · `0` تعديل في `src/` أو `apps/web/` أو `packages/` · `0` تشغيل لبناء الواجهة `apps/web` أو اختبارات حمل متوازية · `0` تسجيل أسرار أو أكواد دخول أو بيانات عملاء. |

### 1.2 مطابقة مراجع القرارات ورصد الاختلافات التوثيقية
1. **`DEC-02` في `docs/08-codex-neon-delivery-plan.md` مقابل المرجع التنفيذي:**
   - **النص المعتمد:** «تصحيح توثيق العروض وتثبيت السعر الأصلي وسعر العرض والخصم ومرجع العرض وتاريخه وقت الشراء في السطر، ومطابقة المرتجعات والتحليلات» (موسوم `P05-DEC02` في `01-rules-and-traceability.md` و`10-pre-delivery-followup.md`).
   - **اختلاف توثيقي مرصود:** قام Codex في متابعته المتوازية (`docs/delivery-checkpoint.md:602`) بتحديث نص **Decision 49** في `docs/02-architecture.md:163` فعليًا ليصف لقطات عروض الأسطر الجديدة (`M82/M83`) وعدم إعادة تكوين تاريخ الطلبات القديمة، بينما ما زالت ملفات الخلفية (`09-resume-point.md:40`, `03-package-reports.md:16-20`, `10-pre-delivery-followup.md:84`) تشير إلى أن مزامنة نص `Decision 49` في `docs/02-architecture.md` لم تتم بعد. يُعتمد النص المحدّث في `docs/02-architecture.md:163` وتُزال حالة الانتظار عنها في السجلات.
2. **`DEC-06` في `docs/08-codex-neon-delivery-plan.md` مقابل `P05-DEC-05`:**
   - **النص المعتمد في `DEC-06`:** «إعادة تسعير السلة فور فقد شرط الباقة مثل نفاد اللوحة، مع تنبيه العميل وتحقيق السعر النهائي على الخادم» (موسوم `P05-DEC06` في Phase 05، بينما جزء إزالة `Common.Application` أُغلق في Phase 03، وإبقاء الشركاء مخفيين مستمر حتى Phase 09).
   - **النص المعتمد في `docs/neon-phase05-owner.md` (`P05-DEC-01 .. P05-DEC-05` + توضيح `P05-DEC-04` الملزم):** يغطي 5 قرارات تجارية مكملة لـ Phase 05: عروض POS التلقائية (`P05-DEC-01`)، نطاق العروض الزمنية وتأجيل القسم/المتجر/الكمية (`P05-DEC-02`)، أفضل سعر + منع تداخل الكوبون افتراضيًا + حماية تكلفة كل قطعة + عروض المالك بخسارة محددة النطاق (`P05-DEC-03`)، الضيف بلا حساب/بريد اختياري + تطابق الهاتف/الحساب الاختياري وعزل هوية الكاشير وإعادة التقييم عند تصحيح الهاتف (`P05-DEC-04`)، واشتراط اللوحة الأم 1:1 لـ `WithBoard` + هرمية التسميات وخيارات الصنف (`P05-DEC-05`).
   - **اختلاف ترقيم مرصود:** توجد سلسلتان متوازيتان للترقيم: قرارات الخطة العامة `DEC-02`/`DEC-06` مقابل قرارات ملحق المرحلة الخامسة `P05-DEC-01..05`. اعتُمد نص كل قرار ذاته مرجعًا حاكمًا دون خلط بين السلسلتين.
3. **نتيجة Codex في `docs/delivery-checkpoint.md#resume-phase05-web-final`:**
   - أكمل Codex ربط الواجهة على عقد `M83` محليًا (`17/17` Playwright على نسخة محلية منفصلة + `1,119` وحدة)، وصرّح بوضوح أن تلك النتائج لا ترفع الخلفية من `FIXED` إلى `VERIFIED` وأن التحقق المستقل للخلفية ما زال مطلوبًا (خصوصًا عدم انتقال اعتماد الخسارة لوحدات جديدة، رفض تغيّر النطاق والتكلفة، الصلاحيات، تزامن الكوبونات والطلبات، الإلغاء، وآثار التقارير)، وأن `P05-COORD-01` (`docs/p05-coord-01-receiving.md`) منفصل خارج Phase 05، وأن `P05-FIN-01..03` بانتظار المالك.

---

## 2. مصفوفة القواعد المرجعية (المصدر والنتيجة المتوقعة قبل مقارنة التنفيذ والأدلة)

| المعرّف | الباقة | المصدر الحاكم | النتيجة المتوقعة قبل فحص التنفيذ | التنفيذ المقارَن | الاختبار والدليل المستقل | الحكم |
|---|---|---|---|---|---|---|
| **QA-R01** | البناء والعقود | `AGENTS.md`, `04-engineering-standards.md` | بناء `.NET` بنجاح (`0` أخطاء، `0` تحذيرات)، تطابق `openapi.v1.json` مع الكود دون إعادة كتابة، وتطابق `schema.d.ts` مع نسخة مؤقتة مولّدة، ونجاح `tsc` واختبارات `@mas/api-client`. | `HARDWARE_STORE.slnx`, `packages/api-client/*` | `dotnet build --no-incremental --no-restore` (`0/0`) · `ApiContractTests 4/4` · `SHA-256` `schema.d.ts` `100%` · `tsc 0` · `@mas/api-client 5/5` | **`PASS`** |
| **QA-R02** | الترحيلات | `01-business.md`, `DEC-02`, `P05-DEC-03/05` | نجاح `M71` (`Identity`), `M77` (`Storefront`), `M82` و`M83` (`Retail`) على قاعدة جديدة وعلى ترقية بيانات قديمة بلا `HasPendingModelChanges`، مع قيم افتراضية آمنة (`allow_with_offers=false`, `below_cost_approved=false`, `price_labels=NULL`, منح `Sales.ApproveBelowCostOffer` لـ `Owner` فقط) وعدم اختلاق تفاصيل عرض/اعتماد للطلبات القديمة. | `M71`, `M77`, `M82`, `M83` | `Phase05IndependentCoreQaTests.Independent_Migrations_fresh_and_upgrade_M71_M77_M82_M83_*` (`PASS`) + `Phase05AddendumPostgreSqlTests.Migrations_M71_M77_M83_*` (`PASS`) + `Phase05PricingAndOffersTests.M81_to_M82_*` (`PASS`) | **`PASS`** |
| **QA-R03** | باقة 1: التسعير والعروض | `01-business.md §3,§11`, `DEC-02`, `P05-DEC-01/02/03` | تطابق السعر والعرض عبر الكتالوج والتفاصيل والمجمّع والسلة والطلب وعرض السعر والكاشير؛ اختيار أفضل سعر مؤهل دون رفع `InBuild`/`WithBoard`؛ حدود نصف مفتوحة `[Starts, Ends)`؛ تقريب عادل؛ فصل خصم العرض الرسمي عن اليدوي وسقف الموظف. | `Offers.cs`, `OfferPriceFloor.cs`, `OrderDrafting.cs`, `PosService.cs`, `CartEvaluationService.cs`, `QuoteService.cs`, `BuilderService.cs`, `RetailEndpoints.*` | `Phase05IndependentCoreQaTests.Independent_Pkg1_*` (`PASS`) · **لكن** `Defect_P05_QA_03_*` أثبت تباين `/builder/check` (`1800`) عن `/builder/quote` والسلة (`2400`) عند `qty = 2` بتكاليف مختلفة (`P05-QA-03`) | **`FAIL` (`P05-QA-03` متوسط)** |
| **QA-R04** | باقة 1: السعر اليدوي في POS | `P05-DEC-01`, `neon-phase05-independent-qa.md` | في POS: عند `salePrice == null` يطبّق العرض تلقائيًا؛ وعند إدخال `salePrice` يدويًا — **حتى لو ساوى السعر المعلن** — يُلغى العرض التلقائي ولا تُسجّل لقطة عرض رسمي زائفة. | `OrderDrafting.cs:178-192,243-278`, `PosService.cs` | `Phase05IndependentCoreQaTests.Independent_Pkg1_*` (`salePrice = null → 700, OfferId != null` مقابل `salePrice = 1000 == shown → 1000, OfferId = null, DiscountAmount = 0`) | **`PASS`** |
| **QA-R05** | باقة 1: ثبات اللقطة بعد التعديل/الانتهاء | `DEC-02`, `P05-DEC-01` | تثبيت `OriginalUnitPrice`, `OfferUnitPrice`, `OfferDiscountAmount`, `OfferId`, `OfferTitleAr/En`, `OfferAppliedAtUtc` في الطلب والفاتورة والتقارير والداشبورد دون تأثر بتعديل العرض أو انتهائه أو إلغائه لاحقًا. | `OrderDrafting.cs`, `OrderMapping.cs`, `InvoiceService.cs`, `DashboardBreakdowns.cs`, `BusinessReportService.cs` | `Phase05IndependentCoreQaTests.Independent_Pkg1_*` (إلغاء النشر + تعديل العنوان/السعر + إلغاء العرض → ثبات Order وInvoice وTracking) + `Independent_Pkg6_*` (تطابق Reports وDashboard بعد انتهاء العرض) | **`PASS`** |
| **QA-R06** | باقة 2: صلاحيات وتدقيق اعتماد الخسارة | `P05-DEC-03`, `AGENTS.md` | حصر المسودة والمعاينة والاعتماد بصلاحية `Sales.ApproveBelowCostOffer` (`OwnerOnly` لا تُمنح لغير `Owner`) + `Inventory.ViewCosts` للمعاينة + `X-Step-Up-Code` للاعتماد + تسجيل `Offer.BelowCostApproved` في `security_audit_events` وسجل الأعمال `audit_entries`؛ الاعتماد لا ينشر المسودة. | `PermissionCatalog.cs`, `OfferEndpoints.cs`, `Offers.cs`, `SecurityAuditQueryService.cs` | `Phase05IndependentCoreQaTests.Independent_Pkg2_*` (`PASS`: رفض منح `OwnerOnly` في `POST/PUT /roles` بـ `409`، رفض المدير ذي `OverrideMinimumPrice` بـ `403`، بقاء الحالة `Draft` بعد الاعتماد، وكتابة `security_audit_events` + `audit_entries` `Storefront/offers` معًا) | **`PASS`** |
| **QA-R07** | باقة 2: حراس تغيّر النسخة والتكلفة والنطاق وعزل الاستثناء | `P05-DEC-03`, `neon-phase05-independent-qa.md` | أي تغيّر في `rowVersion` أو التكلفة أو الوحدات/النطاق يتطلب معاينة واعتمادًا جديدًا؛ ولا يمتد الاستثناء لوحدات جديدة (Restock أو سباق تأكيد أونلاين) أو لكوبون أو لخصم يدوي للموظف؛ وإبراز تحذير وحدات الشريك دون حسم `P05-FIN-01`. | `Offers.cs`, `OrderDrafting.cs`, `OrderStatusService.cs`, `PosService.cs`, `BuilderService.cs` | **إخفاق مانع:** `Defect_P05_QA_01` (`200` بدل `409` بعد Restock 3 وحدات شريك + ارتفاع التعرض `100→1900`) · `Defect_P05_QA_01b` (`200` على النشر بعد ارتفاع تكلفة وحدة معتمدة `1000→1400`) · `Defect_P05_QA_02` (`200` على تأكيد طلب أونلاين ثانٍ يسحب وحدة Restock غير معتمدة بخسارة `-200`) | **`FAIL` (`P05-QA-01` & `P05-QA-02` — مانعان)** |
| **QA-R08** | باقة 3: تداخل الكوبون وحماية التكلفة | `01-business.md §11`, `P05-DEC-03` | منع تداخل الكوبون مع العرض افتراضيًا (`allow_with_offers=false`: `NotCombinableWithOffers` لكل-عرض، واستبعاد سطور العرض في السلة المختلطة) مع التفعيل الصريح؛ `MinOrderTotal` وصافي السطر والتقريب بلا سطور سالبة ولا خرق لتكلفة أي وحدة ولا تسريب للتكلفة (`DiscountNotAllowed`). | `CouponRules.cs`, `CouponRedemption.cs`, `OrderDrafting.cs` | `Phase05IndependentFlowAndDownstreamQaTests.Independent_Pkg3_*` (`PASS`: `MinOrderTotal` على الصافي المؤهل غير المشمول بالعرض فقط) + `Phase05AddendumPostgreSqlTests.P05_DEC_03_*` + `Phase05CouponsTests` (`5/5`) | **`PASS`** |
| **QA-R09** | باقة 3: الضيف وهوية الكوبون وتصحيح الهاتف | `P05-DEC-04` (والتوضيح الملزم) | الشراء كضيف دون حساب أو بريد؛ لا إنشاء حساب تلقائي؛ `OncePerCustomer` بتطابق الهاتف الموحّد (كل صيغ الهاتف المصري) أو الحساب الاختياري للمسجل أونلاين؛ عدم استخدام هوية الكاشير في POS أو `channel=Store`؛ تصحيح الهاتف يبطل معاينة الكوبون ويعيد التقييم حتى مع ثبات إجمالي السطور ويرفض `409 PRICE_CHANGED` دون أثر مالي/مخزني. | `OrderRules.cs`, `CouponRedemption.cs`, `CartEvaluationService.cs`, `PosService.cs`, `OrderService.cs`, `RetailEndpoints.Coupons.cs` | `Phase05IndependentFlowAndDownstreamQaTests.Independent_Pkg3_*` (`PASS`: ضيف ببريد `""` و`0` حسابات منشأة، `ReevaluatedForPhone` حتى مع ثبات الإجمالي والخصم، `AlreadyUsed` عند التبديل لرقم مستخدم، و`409 PRICE_CHANGED` في Checkout وPOS مع تطابق `DbCounts` قبل وبعد `100%`) + `Phase05AddendumPostgreSqlTests.P05_DEC_04_*` | **`PASS`** |
| **QA-R10** | باقة 4: الاتساق والتزامن والتراجع والإلغاء | `01-business.md §5`, `DEC-06`, `P05-DEC-04` | تعارض بيع آخر وحدة وآخر استخدام كوبون ينجح لواحد فقط بلا أثر جزئي أو `500`؛ إعادة المحاولة بعد `409` والفشل والتراجع والإلغاء تضبط أعداد الطلبات والحجوزات وحركات المخزون والمدفوعات واستهلاك الكوبون بدقة؛ المعاينات قراءة فقط لا تخصم ولا تحجز ولا تستهلك. | `OrderStockAllocator.cs`, `CouponRedemption.cs`, `CouponService.cs`, `OrderService.cs`, `PosService.cs`, `CartEvaluationService.cs` | `Phase05IndependentFlowAndDownstreamQaTests.Independent_Pkg4_*` (`PASS`: سباق 4 POS لآخر وحدة `1/4`، سباق 4 تأكيد أونلاين لآخر وحدة `1/4`، سباق 6 Online+POS لـ `MaxUses=1` `1/6`، إلغاء العميل وإلغاء انتهاء الحجز التلقائي، وثبات `DbCounts` لـ 4 نقاط معاينة) *(مع مراعاة `P05-QA-02` على فحص التكلفة عند التأكيد)* | **`PASS` *(عدا `P05-QA-02` المدوّن في QA-R07)*** |
| **QA-R11** | باقة 5: شروط `WithBoard` 1:1 و`InBuild` وهرمية التسميات | `DEC-06`, `P05-DEC-05` | اشتراط لوحة مؤهلة 1:1 لـ `WithBoard` (انقسام 3 وحدات + لوحة إلى `1 WithBoard + 2 Alone`، وإزالة غير القابل منفردًا `RemovedWithBoardOnly`، وتبدل الأهلية بين المعاينة والطلب وعرض السعر `400 WITH_BOARD_CONDITION_LOST`)؛ تمييز `WithBoard` عن `InBuild` (`CPU+BOARD`)؛ أولوية `Item → Category → Parent → Store → Default` والرجوع للموروث بالعربية والإنجليزية دون تغيير القواعد بتغيير النص. | `PriceTierLabels.cs`, `OrderRules.cs`, `OrderDrafting.cs`, `CartEvaluationService.cs`, `QuoteService.cs`, `StockItemAdminService.cs`, `CatalogPriceOptionSource.cs` | `Phase05IndependentFlowAndDownstreamQaTests.Independent_Pkg5_*` (`PASS`: تمييز `WithBoard` عن `InBuild` + تعطيل الصنف لخيار مفعل في القسم) + `Phase05AddendumPostgreSqlTests.P05_DEC_05_*` (`PASS`) · **لكن** `Defect_P05_QA_04` أثبت فقد `QuantityReduced` عند اجتماع قص المخزون مع انقسام `WithBoard` | **`FAIL` (`P05-QA-04` منخفض–متوسط)** |
| **QA-R12** | باقة 5: قواعد PC Builder | `01-business.md §3`, `02-architecture.md D25,D51` | التوافق والطاقة (`>80%` تحذير `canOrder=true`, `>100%` منع `canOrder=false`), المواصفات الناقصة/الفواصل الفارغة/`0W`, حدود الخانات والتكرار و`from-build`, البدائل، الحفظ والمشاركة والخصوصية والمراجعة ومرونة إزالة القسم. | `BuilderRules.cs`, `BuilderService.cs`, `BuilderItemService.cs`, `SavedBuildService.cs`, `CommunityBuildService.cs` | `Phase05IndependentFlowAndDownstreamQaTests.Independent_Pkg5_*` (`PASS`: 80% ok / 81% warning `canOrder=true` / `0W` PSU / `---` / حد 3 SSD / Private→Public→Moderation→Gallery→Heart→View→StaleSlot) + `BuilderTests 34/34` + `BuilderMigrationTests 2/2` + `Phase05PcBuilderTests 4/4` *(مع `P05-QA-03` المدوّن في QA-R03)* | **`PASS` *(عدا `P05-QA-03` المدوّن في QA-R03)*** |
| **QA-R13** | باقة 6: أثر القواعد على المرتجع والتقارير والعمولة + فصل الحدود | `DEC-02`, `02-decisions-p05.md`, `p05-coord-01-receiving.md` | مطابقة المرتجع (الحد الأقصى لصافي الوحدة بعد العرض والكوبون) والتقرير/الداشبورد والعمولات ضمن حدود Phase 05؛ إبقاء `P05-FIN-01..03` وقرارات 03 معلّقة للمالك بلا اختراع؛ وفصل `P05-COORD-01` خارج نتائج 05 دون تنفيذها. | `ReturnService.cs`, `BusinessReportService.cs`, `DashboardBreakdowns.cs`, `PartnerEarningsPosting.cs`, `CommissionRules.cs` | `Phase05IndependentFlowAndDownstreamQaTests.Independent_Pkg6_*` (`PASS`: تطابق `BusinessReport` و`Dashboard` قبل وبعد المرتجع الجزئي للعرض+الكوبون `1080/630/300/150` + رفض `631 > 630` + رصد `CommissionRules` دون اختراع `P05-FIN-02/03`) + `Independent_Pkg2_*` (رصد `PartnerEarnings` دون اختراع `P05-FIN-01`) | **`PASS`** |

---

## 3. نتائج البناء، العقود، وإعادة تشغيل اختبارات النطاق الموثق (مستقلًا)

### 3.1 البناء والعقد والعميل (`@mas/api-client` — بدون تعديل `packages/`)
1. **البناء النظيف:** `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore` → **PASS (`0 Warning(s)`, `0 Error(s)`, `39.08s`)**.
2. **فحص `dotnet test` (قيد Windows `testhost`):** شُغّل `dotnet test tests/HardwareStore.Api.Tests/HardwareStore.Api.Tests.csproj --no-build --filter "FullyQualifiedName~BusinessDayTests"` فأخفق داخل `testhost` بخطأ `System.ComponentModel.Win32Exception (5): Access is denied` في `ProcessManager.OpenProcess`. اعتُمد البديل الموثق: مشغّل xUnit v2 داخل العملية مؤقت خارج المستودع (`%TEMP%\qa-p05-xunit-runner` بدون `<ProjectReference>`، تنفيذ تسلسلي `MaxParallelThreads=1`) مع حذفه كاملًا بعد انتهاء الجولة.
3. **اكتشاف الاختبارات (`--list` قبل إضافة أي اختبارات مستقلة جديدة):** `DISCOVERED_TOTAL = 1,540` · `UNIQUE_IDS = 1,540` · `CLASSES = 154` *(ملاحظة: يميَّز الاكتشاف عن التنفيذ؛ التشغيل المحدد أدناه لا يُعدّ تشغيلًا كاملًا لجميع الـ `1,540` حالة)*.
4. **عقد OpenAPI والعميل المولَّد (`packages/api-client` — مقارنة على نسخة مؤقتة فقط):**
   - `ApiContractTests` (بدون `UPDATE_API_CONTRACT`): **`4 / 4 PASSED`** (`packages/api-client/openapi.v1.json` مطابق تمامًا لمخرجات الكود).
   - إعادة توليد مؤقتة عبر `npx --prefix packages/api-client openapi-typescript packages/api-client/openapi.v1.json --output %TEMP%\qa-p05-schema.d.ts`: **تطابق SHA-256 بنسبة 100%** (`5A10EF7CAF7B659587C95E6FDD96D48EB0800F8A66AA6BD33C3DDFFE178FF491`) مع `packages/api-client/src/generated/schema.d.ts` ثم حُذف الملف المؤقت.
   - فحص الأنواع دون تعديل ملفات: `npx --prefix packages/api-client tsc --noEmit -p packages/api-client/tsconfig.json` → **PASS (`exit 0`)**.
   - اختبارات العميل: `npm test -w @mas/api-client` → **`5 / 5 PASSED`** (`180.57ms`).

### 3.2 إعادة تشغيل النطاق الموثق (جولات محددة النطاق وليست تشغيلًا كاملًا لجميع حالات المستودع)
- **الدفعة A (وحدة + عقد OpenAPI + ترجمة + صلاحيات — `18` فئة، بدون `UPDATE_API_CONTRACT`):** **`344 / 344 UNIQUE PASSED`** (`0 Failed`, `0 Skipped`, `0 Errors`, `6.08s`).
- **الدفعة B (Phase 05 الأساسية + الملحق PG17 — `5` فئات: `Phase05AddendumPostgreSqlTests` `6/6`، `Phase05PricingAndOffersTests` `4/4`، `Phase05CouponsTests` `5/5`، `Phase05CartAndDec06Tests` `3/3`، `Phase05PcBuilderTests` `4/4`):** **`22 / 22 UNIQUE PASSED`** (`0 Failed`, `0 Skipped`, `0 Errors`, `132.64s`).
- **الدفعة C (انحدار Retail/Storefront/Builder PG17 + `BuilderTests` — `9` فئات: `BuilderMigrationTests` `2/2`، `BuilderTests` `34/34`، `CouponPostgreSqlTests` `6/6`، `InvoicePostgreSqlTests` `21/21`، `PriceOptionPostgreSqlTests` `2/2`، `ReviewsAndOffersPostgreSqlTests` `2/2`، `SalesPostgreSqlTests` `39/39`، `StockItemPostgreSqlTests` `19/19`، `StoreSettingsPostgreSqlTests` `9/9`):** **`134 / 134 UNIQUE PASSED`** (`0 Failed`, `0 Skipped`, `0 Errors`, `500.40s`).
- **الدفعة D (انحدار AuthMatrix/Identity/StepUp/Audit/Dashboard/Partners/Commissions/Phase 04 PG17 — `9` فئات: `DashboardPostgreSqlTests` `8/8`، `IdentityAdministrationPostgreSqlTests` `12/12`، `PartnerPostgreSqlTests` `11/11`، `Phase04IndependentQaAndOwnerAddendumTests` `6/6`، `Phase04SerialsAndInvoiceSnapshotTests` `5/5`، `RetailAuthorizationMatrixTests` `8/8`، `SecurityAuditQueryPostgreSqlTests` `2/2`، `StepUpTests` `2/2`، `SupplierCreditPartnerAndCommissionTests` `4/4`):** **`58 / 58 UNIQUE PASSED`** (`0 Failed`, `0 Skipped`, `0 Errors`, `226.55s`).
- **إجمالي إعادة تشغيل خط الأساس الموثق (`41` فئة xUnit فريدة بلا تكرار):** **`558 / 558 UNIQUE PASSED`** (`0 Failed`, `0 Skipped`, `0 Errors`) — يطابق كامل الـ `524 / 524` الموثقة سابقًا (`40` فئة) مضافًا إليها `BuilderTests` (`34 / 34`). *(تمييز صريح: هذا تشغيل محدد النطاق وليس تشغيلًا كاملًا لجميع الـ `1,540` حالة الأساسية أو `1,552` بعد إضافة اختبارات QA)*.

### 3.3 الاختبارات المستقلة الجديدة المُضافة في هذه الجولة (`tests/HardwareStore.Api.Tests/Phase05Independent*.cs`)
- **اكتشاف xUnit بعد إضافة الملفين الجديدين:** `DISCOVERED_TOTAL = 1,552` · `UNIQUE_IDS = 1,552` · `CLASSES = 156` (`+12` اختبار تكامل جديد على PostgreSQL 17 معزول فوق `1,540`، وبـ `0` تعديلات أو تخفيف للاختبارات القديمة؛ `dotnet build HARDWARE_STORE.slnx --no-restore` → `0 Warning(s), 0 Error(s)`).
- **نتائج التشغيل المستقل على PostgreSQL 17 معزول (`12` اختبارًا فريدًا — `7 PASS` للتحقق الوظيفي المستقل + `5 FAIL` لإعادة إنتاج العيوب الـ 4 الموثقة في §4.1):**
  1. **`Phase05IndependentCoreQaTests.cs` (`7` اختبارات — `3 PASS`, `4 FAIL`، المدة `50.17s`):**
     - `Independent_Migrations_fresh_and_upgrade_M71_M77_M82_M83_preserve_legacy_data_and_seed_owner_only_permission` → **`PASS`**
     - `Independent_Pkg1_Pricing_and_offers_cross_surface_parity_POS_manual_equal_shown_time_boundaries_and_snapshot_immutability` → **`PASS`**
     - `Independent_Pkg2_Below_cost_governance_owner_only_role_block_approval_stays_draft_dual_audit_and_partner_impact` → **`PASS`**
     - `Defect_P05_QA_01_below_cost_approval_must_reject_stale_preview_after_unit_cost_or_inventory_change_and_reject_publish_after_cost_rise` → **`FAIL` (إثبات `P05-QA-01` — مانع)**
     - `Defect_P05_QA_01b_below_cost_publish_must_reject_when_approved_unit_cost_rises_after_approval` → **`FAIL` (إثبات `P05-QA-01` الشق الثاني — مانع)**
     - `Defect_P05_QA_02_online_order_confirmation_must_not_claim_unapproved_restocked_unit_for_below_cost_offer_or_higher_cost_unit` → **`FAIL` (إثبات `P05-QA-02` — مانع)**
     - `Defect_P05_QA_03_builder_check_multi_unit_total_must_match_cart_and_quote_when_second_unit_is_unapproved_or_above_offer_cost` → **`FAIL` (إثبات `P05-QA-03` — متوسط)**
  2. **`Phase05IndependentFlowAndDownstreamQaTests.cs` (`5` اختبارات — `4 PASS`, `1 FAIL`، ضمن جولة `79.49s`):**
     - `Independent_Pkg3_Coupons_min_order_on_eligible_non_offer_subtotal_guest_blank_email_and_phone_correction_when_subtotal_unchanged` → **`PASS`**
     - `Independent_Pkg4_Concurrency_races_cancel_auto_release_and_readonly_previews_preserve_exact_db_counts` → **`PASS`**
     - `Independent_Pkg5_WithBoard_vs_InBuild_item_override_disabling_category_option_and_PcBuilder_boundaries` → **`PASS`**
     - `Independent_Pkg6_Downstream_returns_business_report_dashboard_and_commissions_match_post_offer_and_coupon_net` → **`PASS`**
     - `Defect_P05_QA_04_cart_evaluation_must_preserve_quantity_reduced_when_stock_cap_and_partial_with_board_split_both_occur` → **`FAIL` (إثبات `P05-QA-04` — منخفض–متوسط)**

---

## 4. سجل العيوب والاختلافات والملاحظات المكتشفة مستقلًا (معزولًا عن قرارات المالك ونقص الأدلة)

> **التصنيف المنهجي الصارم:** تُفصل أدناه **(أ) عيوب التنفيذ الفعلية في الكود الإنتاجي** (مُثبتة بالتنفيذ المباشر على PostgreSQL 17 معزول)، عن **(ب) الملاحظات الهندسية والتوثيقية غير الحاجزة**، عن **(ج) قرارات المالك المالية المفتوحة (`P05-FIN-01..03` وقرارات Phase 03)**، عن **(د) بند التنسيق الخارجي (`P05-COORD-01`)**.

### 4.1 عيوب التنفيذ الفعلية (مُثبتة باختبارات مستقلة فاشلة عن قصد في `Phase05Independent*.cs`)

#### 1. **`P05-QA-01` — [حرج / مانع `HIGH / BLOCKER`] — الباقة 2 (اعتماد الخسارة): بصمة النطاق `ScopeHash` لا تشمل تكلفة الوحدات أو المخزون، ويمكن تجاوزها، والنشر لا يرفض ارتفاع تكلفة وحدة معتمدة**
- **الملف والأسطر:**
  - `src/Modules/Storefront/Offers.cs:666-670` (`ApproveBelowCostAsync` يتجاهل فحص `ScopeHash` إذا كانت `request.ScopeHash` فارغة/مُغفلة)
  - `src/Modules/Storefront/Offers.cs:893-906` و`992` (`ComputeDefinitionScopeHash` يبني البصمة من `offer.Id | StartsAtUtc | EndsAtUtc | (ItemKind:ProductId:OfferPrice)` فقط، دون تضمين معرّفات الوحدات المتاحة أو تكلفتها أو عددها أو علامة تمويل الشريك)
  - `src/Modules/Storefront/Offers.cs:814-847` (`EnsurePublishableTargetsAsync` و`AllBelowCostUnitsApproved` تفحصان وجود معرّف الوحدة في `approved_unit_ids` فقط ولا تتحققان من عدم ارتفاع `u.AcquisitionCost` فوق `item.ApprovedUnitCostSnapshot`)
- **المطلوب (`P05-DEC-03` + تكليف التحقق المستقل باقة 2):** أي تغيّر في التكلفة أو عدد/نطاق الوحدات أو كونها ممولة بشريك بين `GET /below-cost-preview` و`POST /approve-below-cost` (أو بين الاعتماد و`POST /publish`) يجب أن يُبطل المعاينة/الاعتماد السابق ويفرض معاينة واعتمادًا جديدًا (بل إن نص الخطأ نفسه في `Offers.cs:669` يعد بذلك حرفيًا: *"The offer or its unit costs changed since you previewed the impact. Reload the preview and approve again."*).
- **الفعلي المرصود:**
  1. **(أ) تغيّر الوحدات/التكلفة قبل الاعتماد:** عاين المالك وحدة واحدة بتكلفة `1000` وسعر عرض `900` (`totalAffectedUnits = 1`, `totalMaxExposure = 100`, `hasPartnerFinancedUnits = false`, `scopeHash = H1`). قبل الاعتماد أُضيفت `3` وحدات جديدة مموّلة بشريك بتكلفة `1500` (فقفز التعرض الأقصى من `100` إلى **`1,900` ج.م** وتغيّر `hasPartnerFinancedUnits` إلى `true`). عند إرسال `POST /approve-below-cost` ببصمة المعاينة القديمة `H1` أعاد الخادم **`200 OK`** (بدل `409 Conflict`) وجمّد الوحدات الأربع جميعًا بما فيها الثلاث غير المعاينة في `approved_unit_ids`!
  2. **(ب) ارتفاع تكلفة وحدة معتمدة قبل النشر:** بعد اعتماد وحدة واحدة بتكلفة `1000` (خسارة متوقعة `100`)، ارتفعت `acquisition_cost` للوحدة نفسها إلى `1400` (خسارة `500`) قبل النشر؛ عند استدعاء `POST /publish` نجح النشر بـ **`200 OK`** (بدل `400/409`)!
  3. **(ج) تجاوز البصمة عند الإغفال:** في `Offers.cs:666`، شرط `if (!string.IsNullOrWhiteSpace(request.ScopeHash) && ...)` يسمح بإرسال `scopeHash: null` أو `""` وتخطي التحقق تمامًا.
- **الأثر:** خطر مالي وحوكمي مباشر — يمكن للمالك اعتماد خسارة فعلية أكبر بأضعاف مما عاينه أو تشمل وحدات شريك لم تظهر في المعاينة، ويُكسر تعهد `P05-DEC-03` بتجميد النطاق والتكلفة المعاينة.
- **دليل الاختبار المستقل (PG17):**
  - `Phase05IndependentCoreQaTests.Defect_P05_QA_01_below_cost_approval_must_reject_stale_preview_after_unit_cost_or_inventory_change_and_reject_publish_after_cost_rise` → **FAIL (مُثبَت: `Expected: Conflict`, `Actual: OK`)**.
  - `Phase05IndependentCoreQaTests.Defect_P05_QA_01b_below_cost_publish_must_reject_when_approved_unit_cost_rises_after_approval` → **FAIL (مُثبَت: `Expected 400/409 when approved unit cost increased before publish, got 200`)**.
- **التوصية:**
  1. تضمين لقطة مرتّبة لـ `(UnitId, AcquisitionCost, PartnerId)` لكل هدف داخل `ScopeHash` المعاينة والاعتماد (مع إلزام إرسال `scopeHash` غير فارغ في `POST /approve-below-cost`).
  2. في `AllBelowCostUnitsApproved` / `EnsurePublishableTargetsAsync` (وكذلك `ResolveActiveBelowCostScope`) التحقق من عدم ارتفاع `u.AcquisitionCost` عن التكلفة المعتمدة للوحدة/السقف المعتمد (`ApprovedUnitCostSnapshot`) ورفض النشر بـ `400 BELOW_COST_APPROVAL_REQUIRED` أو `409` عند الزيادة.
- **الجهة المسؤولة:** فريق الباك إند (Neon Extra — جولة إصلاح لاحقة) + مراجعة توافق `scopeHash` الإلزامي مع Codex إن لم تكن الواجهة ترسله بالفعل *(واجهة Codex ترسل `scopeHash` من المعاينة بالفعل)*.

---

#### 2. **`P05-QA-02` — [حرج / مانع `HIGH / BLOCKER`] — الباقتان 2 و4 (عزل اعتماد الخسارة والاتساق): تأكيد الطلب الأونلاين (`New → Confirmed`) يسحب وحدات Restock غير معتمدة أو أعلى تكلفة دون إعادة فحص حد التكلفة أو `approved_unit_ids`**
- **الملف والأسطر:**
  - `src/Modules/Retail/Features/Sales/OrderStatusService.cs:33-40` (`UpdateStatusAsync` عند `next == OrderStatus.Confirmed` يستدعي `OrderStockAllocator.ClaimAsync` دون أي فحص لاحق للوحدات المسحوبة فعليًا، بعكس `PosService.cs:195-197` الذي يستدعي `OrderDrafting.EnsureClaimedComponentsAboveFloor` بعد `ClaimAsync`)
  - `src/Modules/Retail/Features/Sales/OrderStockAllocator.cs:146-165` (`ClaimStockLineAsync` يسحب أقدم وحدات `Available` بترتيب FIFO دون التحقق من انتمائها إلى `approved_unit_ids` أو تحقق `net >= unit.AcquisitionCost`)
- **المطلوب (`P05-DEC-03` + تكليف التحقق المستقل باقتا 2 و4):** اعتماد الخسارة محصور حصريًا بالوحدات المجمّدة في `approved_unit_ids` ولا يمتد أبدًا إلى وحدات مضافة لاحقًا (Restock)، وقاعدة حماية تكلفة كل قطعة (`net >= cost`) يجب أن تنطبق على الوحدات المخصومة فعليًا عند التأكيد.
- **الفعلي المرصود:**
  - وُجدت وحدة واحدة معتمدة للخسارة `U1` (تكلفة `1000`، عرض `800`)، ثم أُضيفت وحدة جديدة `U2` عبر Restock (تكلفة `1000`، **ليست** ضمن `approved_unit_ids`).
  - لأن الطلب الأونلاين في حالة `New` لا يحجز المخزون، أنشأ العميل A والعميل B طلبين متتاليين (`qty = 1`) بينما `U1` ما زالت `Available`، فمرّ الاثنان عبر محاكاة FIFO على `U1` وحصل كل منهما على `OfferPrice = 800`.
  - عند تأكيد الطلب A (`New → Confirmed`) سحب الخادم `U1` (المعتمدة) بنجاح. وعند تأكيد الطلب B (`New → Confirmed`) سحب الخادم **`U2` (وحدة Restock الجديدة غير المعتمدة!)** ونجح التأكيد بـ **`200 OK`** (بدل `409 Conflict`) وتحوّلت `U2` إلى `Sold` بسعر `800` وخسارة `-200` ج.م بلا موافقة المالك!
  - *(ملاحظة توسّع):* الثغرة نفسها تسمح أيضًا ببيع وحدة أعلى تكلفة بخسارة صامتة حتى مع عرض عادي أو كوبون إذا وُجدت `U1` (تكلفة `800`) و`U2` (تكلفة `1200`) فأنشأ طلبان `New` على محاكاة `U1` بسعر `900` ثم سحب الثاني `U2` عند التأكيد!
- **الأثر:** خرق مباشر لعزل اعتماد الخسارة (`P05-DEC-03`) ولحماية تكلفة كل قطعة على قناة المتجر الإلكتروني، بما يؤدي إلى خسارة مالية حقيقية على وحدات جديدة غير مشمولة بالاعتماد.
- **دليل الاختبار المستقل (PG17):**
  - `Phase05IndependentCoreQaTests.Defect_P05_QA_02_online_order_confirmation_must_not_claim_unapproved_restocked_unit_for_below_cost_offer_or_higher_cost_unit` → **FAIL (مُثبَت: `Expected: Conflict`, `Actual: OK` وتحوّل `U2` إلى `Sold` بخسارة `-200`)**.
- **التوصية:**
  - عند `OrderStatus.Confirmed` داخل `OrderStatusService.UpdateStatusAsync` (بعد `OrderStockAllocator.ClaimAsync` وقبل `CommitAsync`)، التحقق من كل `OrderItemComponent` مسحوب فعليًا: إما `RevenueAmount - DiscountAmount >= CostAmount`، أو وجود عرض بخسارة معتمد للسطر (`item.OfferId != null`) تضمّن `approved_unit_ids` معرّف الوحدة المسحوبة وسعرها ضمن الحد المعتمد؛ وإلا التراجع وإرجاع `409 Conflict` بكود واضح (مع إتاحة قرار المالك/إعادة التسعير للطلب المتعذر).
- **الجهة المسؤولة:** فريق الباك إند (Neon Extra — جولة إصلاح لاحقة).

---

#### 3. **`P05-QA-03` — [متوسط `MEDIUM`] — الباقتان 1 و5 (تطابق الأسعار في PC Builder): `/api/v1/builder/check` يختلف عن `/builder/quote` و`/store/cart/evaluate` و`/orders` عند اختيار كمية `> 1` بتكاليف مختلفة أو اعتماد جزئي للخسارة**
- **الملف والأسطر:**
  - `src/Host/HardwareStore.Api/Builder/BuilderService.cs:147-155` (`WithActiveOffer`)
  - `src/Modules/Retail/Features/StockItems/BuilderItemService.cs:135-136` (يجلب `MinCost` فقط ولا يفحص تكاليف وحدات FIFO بالكمية `entry.Quantity` ولا عدد الوحدات داخل `match.ApprovedUnitIds`)
- **المطلوب (`P05-DEC-03` + باقة 1):** تطابق السعر المعروض في PC Builder مع السلة وعرض السعر والدفع دون تمديد العرض/الاستثناء لوحدات أعلى تكلفة أو غير معتمدة.
- **الفعلي المرصود:**
  - صنف RAM بسعر `1200`، وعرض نشط `900`، لديه وحدة 1 بتكلفة `800` ثم أُضيفت وحدة 2 بتكلفة `950` (أعلى من العرض).
  - عند طلب `quantity = 2`: حسب `/store/cart/evaluate` و`/builder/quote` الإجمالي **`2,400`** (رفض العرض لأن الوحدة الثانية تكلفتها `950 > 900`)، بينما أعاد `/builder/check` الإجمالي **`1,800`** (`900 × 2`)! ويحدث التناقض نفسه لـ `qty = 2` مع وحدة واحدة معتمدة للخسارة + وحدة Restock غير معتمدة.
- **الأثر:** يرى العميل في شاشة المجمّع سعرًا أقل بـ `600` ج.م ثم يُفاجأ بارتفاع السعر عند الضغط على «عرض سعر» أو النقل للسلة.
- **دليل الاختبار المستقل (PG17):**
  - `Phase05IndependentCoreQaTests.Defect_P05_QA_03_builder_check_multi_unit_total_must_match_cart_and_quote_when_second_unit_is_unapproved_or_above_offer_cost` → **FAIL (مُثبَت: `Expected: 2400.00`, `Actual: 1800.00`)**.
- **التوصية:** تمرير تكاليف أول `entry.Quantity` وحدة متاحة (FIFO) ومعرّفاتها إلى `BuilderService.EvaluateAsync` وتطبيق نفس قاعدة `OrderDrafting.IsOfferEligibleForUnits` بحيث يتطابق `/builder/check` مع `/builder/quote` و`/store/cart/evaluate` 100%.
- **الجهة المسؤولة:** فريق الباك إند (Neon Extra).

---

#### 4. **`P05-QA-04` — [منخفض–متوسط `LOW-MEDIUM`] — الباقة 5 (السلة و`WithBoard`): اختفاء سبب `QuantityReduced` وفقدان `RequestedQuantity` الأصلي عند اجتماع قص المخزون مع الانقسام الجزئي لـ `WithBoard`**
- **الملف والأسطر:** `src/Modules/Retail/Features/Sales/CartEvaluationService.cs:354-386`
- **المطلوب (`DEC-06` + `P05-DEC-05` + باقة 5):** عند تغيّر السلة بسبب نقص المخزون وفقدان تغطية اللوحة معًا، يجب إبلاغ العميل بجميع أسباب التغيير بدقة دون إسقاط سبب تقليص الكمية.
- **الفعلي المرصود:** طلب العميل `quantity = 3` لـ RAM بسعر `WithBoard` مع لوحة واحدة فقط وتوفر قطعتين فقط في المخزون (`stock.QuantityReduced = true`, `3 → 2`). عند الانقسام إلى شريحة مغطاة (`coveredQty = 1`, `WithBoard`) وشريحة غير مغطاة (`uncoveredQty = 1`, `Alone`)، يحسب الكود `QuantityReduced = uncoveredQty == 0 && stock.QuantityReduced` (`false`) على الشريحة الأولى و`coveredQty == 0 && stock.QuantityReduced` (`false`) على الشريحة الثانية، ويضبط `RequestedQuantity = 1` على كلتيهما (مجموع `2` بدل `3`)؛ فيختفي `CartChangeReason.QuantityReduced` كليًا من استجابة السلة!
- **الأثر:** لا يظهر للعميل في السلة تنبيه بأن الكمية المطلوبة قُلّصت من `3` إلى `2` بسبب المخزون (يرى فقط انتقال قطعة واحدة من `WithBoard` إلى `Alone`).
- **دليل الاختبار المستقل (PG17):**
  - `Phase05IndependentFlowAndDownstreamQaTests.Defect_P05_QA_04_cart_evaluation_must_preserve_quantity_reduced_when_stock_cap_and_partial_with_board_split_both_occur` → **FAIL (مُثبَت: مجموع `RequestedQuantity = 2` بدل `3` و`QuantityReduced` غائب عن الشريحتين)**.
- **التوصية:** إلحاق الكمية المقتطعة و`QuantityReduced` بالشريحة غير المغطاة (أو بالشريحتين وفق عقد الواجهة) بحيث يبقى `Σ RequestedQuantity == stock.Request.RequestedQuantity` ويظهر `CartChangeReason.QuantityReduced`.
- **الجهة المسؤولة:** فريق الباك إند (Neon Extra).

---

### 4.2 ملاحظات هندسية وتوثيقية غير حاجزة (Observations)
1. **`P05-QA-OBS-01` (تعدد العروض النشطة على نفس الصنف — `Offers.cs:418, 468-473`):** يحتفظ `PreferLowerPrice` بعرض واحد فقط (الأرخص) لكل هدف. إذا كان العرض A (`900`, معتمد بخسارة على `U1` فقط) أرخص من العرض B (`1100`, صالح لكل الوحدات `U1+U2`)، فعند شراء `qty = 2` يُرفض العرض A للوحدة الثانية دون رجوع تلقائي للعرض B فيُحتسب السعر العادي `1200`. حالة حافة نادرة موثقة للتحسين المستقبلي.
2. **`P05-QA-OBS-02` (`CartEvaluationService.cs:370` — إشارة `withBoardConditionLost` زائدة على صنف `InBuild`):** إذا طلب العميل صنفًا (`Alone=false, WithBoard=true, InBuild=true`) بخيار `InBuild` وفُقد شرط الباقة مع `0` لوحات، يُحذف الصنف بشكل صحيح بـ `RemovedBundleOnly`، لكن تُفعَّل أيضًا `withBoardConditionLost = true` رغم أن العميل لم يطلب `WithBoard`.
3. **`P05-QA-OBS-03` (اختلاف توثيقي مُصلَح خارجيًا — `Decision 49`):** حدّث Codex بالفعل نص **Decision 49** في `docs/02-architecture.md:163` ليطابق `M82/M83`، بينما ما زالت `09-resume-point.md:40` و`03-package-reports.md:16-20` و`10-pre-delivery-followup.md:84` تشير إلى أنه لم يُحدَّث بعد. تم تحديث `09-resume-point.md` و`10-pre-delivery-followup.md` في هذه الجولة.
4. **`P05-QA-OBS-04` (تغطية `audit_entries` في اختبارات المنفّذ السابق):** استبدل `Phase05AddendumPostgreSqlTests.cs:54-59` مصانع `AddAuditedDbContextFactory` بمصانع غير مدقّقة (`AddDbContextFactory`)، فكان سجل التدقيق التجاري `audit_entries` لتعديل العروض غير مختبَر فعليًا رغم تفعيله في الإنتاج (`StorefrontPersistenceRegistration.cs:18`). تم سد فجوة الدليل هذه بالكامل في `Phase05IndependentCoreQaTests` (حيث يعمل `AuditSaveChangesInterceptor` ويكتب صفوف `Module="Storefront", Entity="offers"` في `audit_entries`).
5. **`P05-QA-OBS-05` (ملاحظة سلوك `PosService.cs:152-154` لصلاحية `Sales.OverrideMinimumPrice`):** حامِلو صلاحية تجاوز الحد الأدنى اليدوية (`Sales.OverrideMinimumPrice`) لا يزال بوسعهم منح خصم يدوي إضافي في POS حتى فوق عرض أقل من التكلفة (بينما يُمنع الكاشير بـ `403` وتُمنع الكوبونات دائمًا بـ `DiscountNotAllowed`). هذا متسق مع `P05-DEC-03` («تبقى صلاحية تجاوز الحد الأدنى اليدوية محصورة بـ `Sales.OverrideMinimumPrice`») وموثق للمراجعة فقط.

---

### 4.3 الفصل الصريح عن قرارات المالك وبنود التنسيق الخارجي
- **قرارات المالك المالية المفتوحة (`NEEDS DECISION` — لم تُخترَع ولم تُعدَّل):**
  1. **`P05-FIN-01`:** مشاركة الشريك في خسارة عرض المالك المعتمد بخسارة عند `LossSharingEnabled = true` *(أُثبت فعليًا في `Phase05IndependentCoreQaTests` أن السلوك المحافظ الحالي يسجّل تسوية سالبة `-40` على الشريك بنسبة `40%` من خسارة `-100` بينما ينبّه `below-cost-preview` المالك بـ `hasPartnerFinancedUnits = true`؛ بانتظار قرار المالك)*.
  2. **`P05-FIN-02`:** مرتجع جزئي يُفقد الطلب شرط `MinOrderTotal` للكوبون أو شرط `WithBoard`/`InBuild` *(أُثبت في `Phase05IndependentFlowAndDownstreamQaTests` أن `ReturnService` يحد الاسترداد عند صافي الوحدة المدفوع `630` بلا Clawback؛ بانتظار قرار المالك)*.
  3. **`P05-FIN-03`:** عمولة `SaleFixedAmount` (`FUT-07`) عند بيع قطعة بعرض أقل من التكلفة *(أُثبت في `Phase05IndependentFlowAndDownstreamQaTests` أن `PurchaseProfitPercent` يعطي `0` و`SaleNetPercent` يحسب على الصافي بعد الخصم و`SaleFixedAmount` يبقى ثابتًا؛ بانتظار قرار المالك)*.
  4. **قرارات Phase 03 الفرعية المفتوحة الخمسة** في `docs/backend-review/phases/phase-03/independent-qa/06-remaining-decisions.md` — بقيت معلّقة للمالك بالكامل دون مساس.
- **بند التنسيق الخارجي المنفصل عن Phase 05 (`P05-COORD-01`):**
  - مقترح `TargetStockItemId` في المشتريات والاستيراد (`docs/p05-coord-01-receiving.md`) منفصل تمامًا عن نتائج Phase 05 ولم يُنفَّذ هنا (الـ `RestockAsync` يعمل على نفس `StockItem` كما هو مثبت، ومقترح ربط فواتير الشراء والاستيراد يبقى قرارًا وتنسيقًا مستقلًا مع Codex).
- **البند السابق المؤجّل خارج نطاق Phase 05 (`P08-TEST-01`):** اختبار `WarrantyTests.cs:173` يبقى مؤجّلًا لـ Phase 08 كما هو موثّق.

---

## 5. ملخص باقات القبول الست وما لم يُختبر

### 5.1 ملخص نتائج الباقات الست
| الباقة | النطاق المختبَر مستقلًا | نتيجة الاختبار | العيوب / الملاحظات |
|---|---|---|---|
| **الترحيلات (`M71`, `M77`, `M82`, `M83`)** | قاعدة جديدة + ترقية من `M70`/`M76`/`M81` ببيانات اصطناعية غنية (`Owner` + دور مخصص + عروض مسودة ومنشورة + كوبون + صنف + طلب وفاتورة قديمة) | **`PASS`** | صفر `HasPendingModelChanges`؛ القيم الافتراضية آمنة؛ صفر اختلاق تاريخ للطلبات القديمة؛ `Sales.ApproveBelowCostOffer` لـ `Owner` فقط. |
| **باقة 1: التسعير والعروض** | تطابق الكتالوج/البطاقات/التفاصيل/المجمّع/السلة/الطلب/عرض السعر/الكاشير؛ `salePrice=null` مقابل `salePrice == shownPrice` في POS؛ حدود `[StartsAt, EndsAt)`؛ فصل الخصم الرسمي عن سقف الموظف؛ ثبات لقطة الطلب والفاتورة والتقارير بعد تعديل/إلغاء/انتهاء العرض. | **`FAIL` (غير مانع — متوسط)** | **`P05-QA-03`** (`MEDIUM`): `/builder/check` يختلف عن `/builder/quote` و`/store/cart/evaluate` عند `qty > 1` بتكاليف مختلطة (`1800` مقابل `2400`). بقية قواعد الباقة 1 ناجحة بالأدلة. |
| **باقة 2: اعتماد الخسارة (`P05-DEC-03`)** | صلاحيات `OwnerOnly` ورفض منحها لدور مخصص (`POST/PUT /roles`)؛ منع غير المالك حتى مع `OverrideMinimumPrice`؛ `below-cost-preview`؛ Step-Up؛ بقاء العرض `Draft` بعد الاعتماد؛ تسجيل `security_audit_events` + `audit_entries` معًا؛ حراس `rowVersion`/التكلفة/الوحدات/النشر؛ وعزل الاستثناء عن Restock والكوبون والكاشير وتأكيد الأونلاين؛ ورصد أثر تمويل الشريك. | **`FAIL` (مانعان جوهريان)** | **`P05-QA-01`** (`HIGH / BLOCKER`): `ScopeHash` يتجاهل تغيّر الوحدات/التكلفة والشريك قبل الاعتماد (وتُتخطى البصمة عند إغفالها)، والنشر يقبل ارتفاع تكلفة وحدة معتمدة. **`P05-QA-02`** (`HIGH / BLOCKER`): تأكيد الطلب الأونلاين (`New → Confirmed`) يسحب وحدة Restock غير معتمدة بخسارة `-200` بلا فحص تكلفة أو `approved_unit_ids`. |
| **باقة 3: الكوبونات والضيف وهوية العميل** | `allowWithOffers=false` افتراضيًا + `NotCombinableWithOffers` + `MinOrderTotal` على الصافي المؤهل غير المشمول بالعرض؛ التفعيل الصريح `allowWithOffers=true`؛ حماية تكلفة كل قطعة وإعادة التوزيع و`DiscountNotAllowed` بلا كشف تكلفة؛ ضيف بلا حساب أو بريد (`null` و`""`, `0` حسابات جديدة)؛ `OncePerCustomer` بالهاتف الموحّد (كل صيغ الهاتف المصري) أو الحساب أونلاين مع عزل الكاشير في POS و`channel=Store`؛ تصحيح الهاتف (`ReevaluatedForPhone` حتى مع ثبات الإجمالي و`AlreadyUsed`) و`409 PRICE_CHANGED` بصفر أثر في قاعدة البيانات. | **`PASS`** | كل اختبارات الباقة 3 المستقلة وخط الأساس ناجحة بالكامل. |
| **باقة 4: الاتساق والتزامن والتراجع والإلغاء** | سباق `Task.WhenAll` لـ `4` مبيعات POS لآخر وحدة (`1/4` نجاح + `3/4` `409`)؛ سباق `4` تأكيدات أونلاين لآخر وحدة (`1/4` + `3/4` `409`)؛ سباق `6` عمليات Online+POS لـ `MaxUses=1` (`1/6` + `5/6` `UsedUp`)؛ سباق `6` صيغ هاتف لـ `OncePerCustomer` (`1/6`)؛ فشل `409` وإعادة المحاولة؛ إلغاء العميل؛ إلغاء الإدارة؛ وانتهاء الحجز التلقائي؛ وثبات عدادات DB (`orders`, `order_items`, `order_item_components`, `inventory_units`, `order_payments`, `money_movements`, `user_accounts`) عبر 4 نقاط معاينة. | **`PASS` *(عدا ثغرة `P05-QA-02` عند تأكيد الأونلاين المدوّنة في باقة 2)*** | أعداد الطلبات والحجوزات والمخزون والمدفوعات واستهلاك الكوبون مضبوطة بالكامل؛ والملاحظة الوحيدة هي غياب فحص التكلفة/الوحدات المعتمدة داخل `OrderStatusService.UpdateStatusAsync` (`P05-QA-02`). |
| **باقة 5: الشروط (`WithBoard` 1:1 / `InBuild`) والهرمية والمجمّع** | `WithBoard` 1:1 (انقسام `3 → 1+2`، إزالة `RemovedWithBoardOnly`، رفض `400 WITH_BOARD_CONDITION_LOST` في Checkout وQuote)؛ تمييز `WithBoard` عن `InBuild`؛ تعطيل/تفعيل خيارات السعر على الصنف متجاوزًا القسم؛ هرمية التسميات `Item → Category → Parent → Store → Default` والرجوع للموروث بالعربية والإنجليزية؛ وقواعد PC Builder (حدود الطاقة `80%`/`81%`/`0W`، المواصفات الفارغة `---`، حد `3` SSD، الحفظ/الخصوصية/المراجعة/المعرض/التفاعل/المشاهدات/إزالة القسم). | **`FAIL` (غير مانع — منخفض–متوسط)** | **`P05-QA-04`** (`LOW-MEDIUM`): اختفاء سبب `QuantityReduced` ومجموع `RequestedQuantity` الأصلي عند اجتماع قص المخزون مع انقسام `WithBoard`. وملاحظة `P05-QA-OBS-02` غير الحاجزة. |
| **باقة 6: الأثر اللاحق ضمن حدود 05 وفصل الحدود** | المرتجع الجزئي بحد أقصى لصافي الوحدة بعد العرض والكوبون (`630`، رفض `631`) بلا Clawback؛ تطابق `BusinessReport` و`Dashboard` قبل وبعد انتهاء العرض وبعد المرتجع (`1080 / 630 / 300 / 150`)؛ رصد `CommissionRules` (`PurchaseProfitPercent = 0`, `SaleNetPercent = 45`, `SaleFixedAmount = 50`)؛ ورصد `PartnerEarnings` (`-40`) دون حسم `P05-FIN-01..03`؛ وفصل `P05-COORD-01` وقرارات 03 المعلّقة. | **`PASS`** | منضبطة بالكامل ضمن حدود Phase 05 دون اختراع أي سياسة مالية. |

### 5.2 ما لم يُختبر صراحةً في هذه الجولة (Scope Exclusions — موثّق بشفافية)
1. **تشغيل شامل لجميع حالات المستودع (`1,552` حالة):** نُفّذت جولة محددة النطاق تغطي البناء النظيف الكامل وعقد OpenAPI والعميل المولّد و`41` فئة اختبار خط أساس + `2` فئتين مستقلتين جديدتين (`12` حالة)، ولا تُعدّ تشغيلًا كاملًا لبقية الفئات خارج نطاق Phase 05 (مراحل 01/02/03/08/10/11/12).
2. **الواجهة الأمامية `apps/web/` (بناء Next.js أو Playwright):** لم تُعدَّل ولم تُشغَّل بالتوازي مع Codex التزامًا بتكليف الجولة؛ تغطي جولة Codex المنفصلة (`docs/delivery-checkpoint.md#resume-phase05-web-final`) ربط الواجهة محليًا، وتبقى مطابقة السلوك بعد إصلاح `P05-QA-01..04` مطلوبة لاحقًا.
3. **اختبارات الحمل المتوازية (`Load / Stress Testing`) أو اختبار قاعدة المتجر الحية (`127.0.0.1:5543`):** محظورة صراحةً في هذه الجولة؛ جميع الاختبارات نُفذت تسلسليًا على حاويات `postgres:17-alpine` مؤقتة معزولة.
4. **بند `P08-TEST-01` (`WarrantyTests.cs:173`):** مؤجّل مسبقًا لـ Phase 08 ولم يُشغَّل أو يُعدَّل هنا.
5. **العروض المؤجلة وفق `P05-DEC-02` (`Category` / `StoreWide` / `MaxQuantity` / `Channel`) وبند `P05-COORD-01` (`TargetStockItemId`):** خارج نطاق Phase 05 عمدًا.

---

## 6. الحكم النهائي للتحقق المستقل (`Independent QA Verdict`)

- **الحكم المعتمد لـ Phase 05 (الأساسية + ملحق `P05-DEC-01..05`):** **`NOT VERIFIED` — تبقى الحالة `FIXED` (محجوزة لحين الإصلاح وإعادة التحقق — `NO-GO` للانتقال إلى Phase 06 حاليًا).**
- **سبب عدم الاعتماد (`Blockers`):**
  1. **`P05-QA-01` (`HIGH / BLOCKER`):** خلل حوكمي ومالي مباشر في `Offers.cs` يسمح بتمرير `approve-below-cost` بعد تغيّر المخزون/التكلفة/وحدات الشريك (`200` بدل `409` على قفز تعرض `100 → 1900`)، وبتمرير `publish` بعد ارتفاع تكلفة وحدة معتمدة (`1000 → 1400`)، وبتخطي `scopeHash` إذا أُغفل.
  2. **`P05-QA-02` (`HIGH / BLOCKER`):** خلل عزل مالي في `OrderStatusService.cs` يسمح لتأكيد طلب أونلاين ثانٍ (`New → Confirmed`) بسحب وحدة Restock غير معتمدة وبيعها بخسارة (`-200`) دون إعادة فحص `approved_unit_ids` أو حد تكلفة الوحدة.
- **عيوب إضافية موصى بإصلاحها في نفس دفعة الإصلاح قبل إعادة التحقق:**
  3. **`P05-QA-03` (`MEDIUM`):** تباين `/api/v1/builder/check` عن `/builder/quote` و`/store/cart/evaluate` على `qty > 1` بتكاليف مختلطة (`1800` مقابل `2400`).
  4. **`P05-QA-04` (`LOW-MEDIUM`):** اختفاء `QuantityReduced` ومجموع `RequestedQuantity` الأصلي عند اجتماع قص المخزون مع انقسام `WithBoard` في `CartEvaluationService.cs`.
- **شرط رفع Phase 05 إلى `VERIFIED` وفتح Phase 06 لاحقًا:**
  1. إصلاح `P05-QA-01` و`P05-QA-02` (وإصلاح `P05-QA-03` و`P05-QA-04` الموصى به) في `src/` (مع مزامنة `openapi.v1.json`/`schema.d.ts` وأي رسالة خطأ جديدة إن أُضيف كود خطأ جديد مثل `OFFER_COST_FLOOR_VIOLATED`).
  2. تحويل الاختبارات الـ `5` الفاشلة حاليًا في `Phase05IndependentCoreQaTests` و`Phase05IndependentFlowAndDownstreamQaTests` إلى **`12 / 12 PASS`** مع إعادة تشغيل نطاق الانحدار (`ApiContractTests`, `Phase05*`, `Sales`, `Offers`, `Builder`, `OrderStatus`).
  3. قرار المالك الصريح للسياسات المالية المفتوحة **`P05-FIN-01..03`** (وقرارات Phase 03 الفرعية المعلّقة، وقرار جدولة `P05-COORD-01` منفصلًا).

---

## 7. سجل الأوامر والبيئة والتنظيف (Audit Trail)
- **البناء النظيف:** `dotnet build HARDWARE_STORE.slnx --no-incremental --no-restore` (`0 Warning(s), 0 Error(s)`, `39.08s`)، وإعادة البناء بعد إضافة ملفي الاختبارات المستقلة: `dotnet build HARDWARE_STORE.slnx --no-restore` (`0 Warning(s), 0 Error(s)`, `15.44s`).
- **فحص `testhost`:** `dotnet test tests/HardwareStore.Api.Tests/HardwareStore.Api.Tests.csproj --no-build --filter "FullyQualifiedName~BusinessDayTests"` → `Win32Exception (5): Access is denied`.
- **مشغّل xUnit المستقل المؤقت:** `%TEMP%\qa-p05-xunit-runner\bin\Release\net10.0\QaRunner.dll` (`xunit.runner.utility 2.9.3`, تسلسلي `MaxParallelThreads=1`) — **أُزيل بالكامل بعد الانتهاء (`TempRunnerExists=False`, `TempSchemaExists=False`)**.
- **التحقق من العقد والعميل (`@mas/api-client`):**
  - `npx --prefix packages/api-client openapi-typescript packages/api-client/openapi.v1.json --output %TEMP%\qa-p05-schema.d.ts` + مقارنة `SHA-256` (`5A10EF7CAF7B659587C95E6FDD96D48EB0800F8A66AA6BD33C3DDFFE178FF491`) + حذف الملف المؤقت.
  - `npx --prefix packages/api-client tsc --noEmit -p packages/api-client/tsconfig.json` (`exit 0`).
  - `npm test -w @mas/api-client` (`5 / 5 PASS`, `180.57ms`).
- **فحص العزل والتنظيف النهائي:** Docker Desktop `29.9.2` · `PORT_5432_OPEN=False` · `docker ps` يعرض حاوية المتجر فقط `mohamedalistore-postgres-1` (`127.0.0.1:5543`, `Up 2 days (healthy)`) دون أي حاويات Testcontainers متبقية (`0` استعلامات/ترحيلات على قاعدة المتجر) · **`0` تعديلات في `src/` أو `apps/web/` أو `packages/` أو ملفات Codex أو الاختبارات القديمة**.
- **إجمالي الحالات الفريدة المنفَّذة مستقلًا في هذه الجولة:** **`570` حالة فريدة** عبر **`43` فئة xUnit** (`558 / 558` خط أساس + `7 / 12` اختبارات QA مستقلة إيجابية + `5 / 12` اختبارات إعادة إنتاج عيوب حقيقية `P05-QA-01`, `P05-QA-01b`, `P05-QA-02`, `P05-QA-03`, `P05-QA-04`) + **`5 / 5`** (`@mas/api-client`).
