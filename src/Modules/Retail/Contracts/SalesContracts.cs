namespace HardwareStore.Modules.Retail;

/// <summary>The customer of an order; <paramref name="WhatsAppNumber"/> is used only when the phone is not a WhatsApp number.</summary>
public sealed record OrderCustomer(string? Name, string? Phone, bool PhoneHasWhatsApp = false, string? Email = null, string? WhatsAppNumber = null);

/// <summary>Which of a stock item's prices an order line uses.</summary>
public static class OrderPriceOption
{
    public const string Alone = "Alone";
    public const string WithBoard = "WithBoard";
    public const string InBuild = "InBuild";
}

/// <summary>
/// One order line: a stock item (quantity, price option "Alone"/"WithBoard"/"InBuild") or a build, named by its id or by its
/// public code instead (<c>MA-…</c> item, <c>BLD-…</c> build; the website cart only knows codes). POS lines may set the sale price,
/// and a split build sale lists the parts it sells (each with its own sale price).
/// </summary>
public sealed record OrderLineRequest(Guid? StockItemId, Guid? AssemblyId, int Quantity = 1, string? PriceOption = null,
    decimal? SalePrice = null, IReadOnlyList<SplitPartRequest>? Parts = null, string? Code = null);
public sealed record SplitPartRequest(Guid UnitId, decimal? SalePrice = null);

/// <summary>Website checkout (guest or signed in). Optional <paramref name="ExpectedSubtotal"/> / <paramref name="ExpectedCouponDiscount"/> guard against silent price drift (409 PRICE_CHANGED), and <paramref name="IdempotencyKey"/> prevents duplicate orders on retries.</summary>
public sealed record CheckoutRequest(OrderCustomer? Customer, string? FulfillmentMethod, OrderAddress? Address, string? PaymentMethod,
    IReadOnlyList<OrderLineRequest>? Items, string? Notes = null, string? Usage = null, string? UsageNote = null,
    string? LeadSource = null, bool? TermsAccepted = null, string? CouponCode = null, decimal? ExpectedSubtotal = null,
    decimal? ExpectedCouponDiscount = null, string? IdempotencyKey = null);

/// <summary>Shipping fee and promised delivery time for a governorate (from the shipping settings, read in Host).</summary>
public sealed record ShippingRate(decimal Fee, string? DeliveryTime);

/// <summary>
/// Categories (with their descendants) of the builder's processor and motherboard slots, read from Catalog in Host.
/// Online in-build prices need one item from each (<see cref="OrderRules.EnsureBuildPrice"/>).
/// </summary>
public sealed record BuildPriceRule(IReadOnlySet<Guid> CpuCategoryIds, IReadOnlySet<Guid> BoardCategoryIds);

/// <summary>Frozen active offer details passed from Host (Storefront) into Retail checkout/POS/quote pricing (DEC-02, P05-DEC-01, P05-DEC-03).</summary>
public sealed record AppliedOfferSnapshot(
    Guid OfferId,
    string TitleAr,
    string TitleEn,
    decimal OfferPrice,
    DateTimeOffset? EndsAtUtc = null,
    bool AllowBelowCost = false,
    IReadOnlySet<Guid>? ApprovedUnitIds = null,
    IReadOnlyDictionary<Guid, decimal>? ApprovedUnitMaxCosts = null);

/// <summary>Live below-cost offer approval scope passed from Host (Storefront) into Retail order confirmation verification (P05-QA-02).</summary>
public sealed record OrderConfirmationOfferItemScope(
    Guid TargetId,
    string ItemKind,
    bool AllowBelowCost,
    decimal? ApprovedMinOfferPrice,
    IReadOnlyDictionary<Guid, decimal> ApprovedUnitMaxCosts);

public sealed record OrderConfirmationOfferScope(
    Guid OfferId,
    string Status,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset? EndsAtUtc,
    bool BelowCostApproved,
    DateTimeOffset? BelowCostScopeEndsAtUtc,
    IReadOnlyList<OrderConfirmationOfferItemScope> Items);

public delegate Task<IReadOnlyDictionary<Guid, OrderConfirmationOfferScope>> OfferBelowCostScopeLookup(
    IReadOnlyCollection<Guid> offerIds,
    CancellationToken cancellationToken);

/// <summary>
/// What the store settings decide for a checkout (read in Host): shipping, upfront rule, enabled methods, terms version.
/// <paramref name="ShippingFor"/> takes the order total after discounts (before shipping), so the free-shipping rule is decided from the prices
/// the server worked out, never from anything the browser sent; <paramref name="UpfrontFor"/> takes that total and the fee that was charged.
/// </summary>
public sealed record CheckoutPolicy(Guid? UserAccountId, string TermsPolicyVersion, Func<decimal, ShippingRate> ShippingFor,
    Func<decimal, decimal, decimal> UpfrontFor, IReadOnlyCollection<string> PaymentMethods, decimal MinimumOrder, BuildPriceRule? BuildPrice = null,
    Func<decimal, decimal>? DepositFor = null, PriceOptionRule? PriceOptions = null,
    Func<Guid, Guid?, decimal?>? OfferPriceForStockItem = null, Func<Guid, decimal?>? OfferPriceForAssembly = null,
    Func<Guid, Guid?, AppliedOfferSnapshot?>? OfferForStockItem = null, Func<Guid, AppliedOfferSnapshot?>? OfferForAssembly = null);

public sealed record CustomerCancelOrderRequest(string? Reason = null);

/// <summary>Reservation defaults from the store settings, applied when an order is confirmed.</summary>
public sealed record ReservationPolicy(int Hours, bool AutoRelease);

/// <summary>Internal per-unit justification when delivering a unit that genuinely has no serial number (never exposed to customers).</summary>
public sealed record MissingSerialExceptionInput(Guid UnitId, string? Reason);
public sealed record OrderStatusRequest(string? Status, string? Notes, long RowVersion,
    IReadOnlyList<MissingSerialExceptionInput>? MissingSerialReasons = null);
public sealed record CompleteOrderRequest(long RowVersion, string? Notes);
public sealed record PaymentStatusRequest(string? PaymentStatus, string? Notes, long RowVersion);
public sealed record WaivePaymentRequest(string? Reason, long RowVersion);
public sealed record WaiveDepositRequest(string? Reason, long RowVersion);
public sealed record OrderPaymentRequest(string? Method, decimal Amount, string? Note, long RowVersion, Guid? MoneyAccountId = null,
    string? IdempotencyKey = null);
/// <summary>Full remaining net-collected pre-delivery refund (P06-DEC-02); server computes PaidAmount - RefundedAmount and never trusts a client amount.</summary>
public sealed record PreDeliveryRefundRequest(Guid MoneyAccountId, string? Reason, long RowVersion, string? IdempotencyKey = null);
/// <summary>"The customer could not be reached": the order's row version only; the store's reaction (email, WhatsApp) follows from the order.</summary>
public sealed record OrderContactRequest(long RowVersion);
/// <summary>Editable delivery address details on an open order; Governorate is intentionally excluded so shipping fees never drift (P06-DEC-01).</summary>
public sealed record OrderAddressDetails(string? Area, string? Street, string? Building, string? Landmark);
/// <summary>Corrects phone, WhatsApp, optional email, and (for Delivery orders) address details before shipping or pickup delivery (P06-DEC-01).</summary>
public sealed record OrderCustomerContactUpdateRequest(string? Phone, bool PhoneHasWhatsApp, string? WhatsAppNumber,
    string? CustomerEmail, OrderAddressDetails? Address, long RowVersion, string? Note = null);
public sealed record OrderShippingRequest(string? CourierName, string? WaybillNumber, long RowVersion);
public sealed record OrderReservationRequest(int? Hours, bool AutoRelease, long RowVersion);
public sealed record OrderRatingRequest(int Score, string? Comment);
public sealed record BlacklistRequest(Guid? OrderId, string? Name, string? Phone, string? Email, OrderAddress? Address, string? Reason);
public sealed record ReturnCreateRequest(Guid OrderId, Guid OrderItemId, Guid UnitId, decimal RefundAmount, string? Reason, string? Category = null);
/// <summary>Manual return opened by code/serial & customer (from Admin or Cashier); links to the sold order/unit automatically when found.</summary>
public sealed record ManualReturnCreateRequest(string? ItemCodeOrSerial, Guid? UnitId, string? ItemName, string? CustomerName,
    string? CustomerPhone, decimal RefundAmount, string? Reason, string? Category = null);
public sealed record ReturnLookupCandidate(Guid UnitId, Guid OrderId, Guid OrderItemId, string OrderReference, string CustomerName,
    string PhoneNumber, string ItemName, string StockItemCode, string? SerialNumber, decimal MaxRefund, bool HasReturn);
/// <summary>RefundAccountId is the account the refund is paid from; without it the first active cash account pays.</summary>
public sealed record ReturnInspectRequest(string? Condition, string? Notes, long RowVersion, Guid? RefundAccountId = null);
public sealed record ReturnRejectRequest(string? Notes, long RowVersion);

public sealed record SupplierReturnCreateRequest(Guid SellerId, Guid? PurchaseId, Guid? UnitId, string? ItemCode, string? ItemName,
    string? SerialNumber, string? Category, string? Settlement, decimal RefundAmount, Guid? RefundAccountId, string? Reason, string? Notes);
public sealed record SupplierReturnView(Guid Id, Guid SellerId, string SellerName, Guid? PurchaseId, string? PurchaseCode, Guid? UnitId,
    string? ItemCode, string ItemName, string? SerialNumber, string Category, string Settlement, decimal? RefundAmount,
    Guid? RefundAccountId, string Reason, string? Notes, Guid CreatedByUserAccountId, DateTimeOffset CreatedAtUtc,
    IReadOnlyList<string>? RedactedFields = null);
public sealed record SupplierReturnUnitCandidate(Guid UnitId, string StockItemCode, string Name, string Condition,
    string? SerialNumber, decimal? AcquisitionCost, string Status, Guid? PurchaseId,
    IReadOnlyList<string>? RedactedFields = null);
public sealed record SupplierReturnQuery(Guid? SellerId = null, Guid? PurchaseId = null, string? Category = null, string? Settlement = null,
    DateOnly? From = null, DateOnly? To = null, int Page = 1, int PageSize = 25);
public sealed record SupplierReturnPageView(IReadOnlyList<SupplierReturnView> Items, int Page, int PageSize, int Total,
    HardwareStore.Common.Domain.SupplierReturnTotalsView Totals);

public sealed record OrderComponentView(Guid Id, Guid UnitId, decimal AllocationPercent, decimal RevenueAmount, decimal DiscountAmount, decimal DirectExpenseAmount, decimal CostAmount, decimal NetProfit);
public sealed record OrderItemView(Guid Id, Guid? AssemblyId, Guid? StockItemId, Guid? UnitId, string Name, string? Code, string? ThumbnailStorageKeySnapshot, int Quantity, decimal UnitPrice, decimal LineTotal, decimal DiscountAmount, decimal DirectExpenseAmount, string? DirectExpenseNote, decimal NetProfit, IReadOnlyList<OrderComponentView> Components,
    decimal? OriginalUnitPrice = null, decimal? OfferUnitPrice = null, decimal? OfferDiscountAmount = null, Guid? OfferId = null,
    string? OfferTitleAr = null, string? OfferTitleEn = null, DateTimeOffset? OfferAppliedAtUtc = null);
public sealed record OrderEventView(string EventType, string? Notes, Guid? ActorUserAccountId, DateTimeOffset CreatedAtUtc);
public sealed record OrderPaymentView(string Method, decimal Amount, string? Note, DateTimeOffset CreatedAtUtc);
public sealed record OrderPreDeliveryRefundView(Guid Id, decimal Amount, Guid MoneyAccountId, string Reason, Guid ActorUserAccountId, DateTimeOffset CreatedAtUtc);
public sealed record OrderView(Guid Id, string Reference, string TrackingToken, Guid? UserAccountId, string Channel, string CustomerName,
    string PhoneNumber, bool PhoneHasWhatsApp, string? CustomerEmail, OrderAddress? Address, string FulfillmentMethod, string? LeadSource,
    string? Usage, string? UsageNote, string Status, string PaymentStatus, string PaymentMethod, bool PaymentRequired,
    DateTimeOffset? PaymentWaivedAtUtc, Guid? PaymentWaivedByUserAccountId, string? PaymentWaiverReason, decimal Subtotal,
    decimal DeliveryFee, string? DeliveryTime, decimal Total, decimal UpfrontAmount, decimal UpfrontDue, decimal PaidAmount, decimal Remaining,
    decimal RefundedAmount,
    bool IsBlacklisted, DateTimeOffset? ReservedUntilUtc, bool ReservationAutoRelease, DateTimeOffset? ReservationExpiredAtUtc,
    string? CourierName, string? WaybillNumber, int? SatisfactionScore, string? SatisfactionComment, string? Notes,
    DateTimeOffset CreatedAtUtc, DateTimeOffset UpdatedAtUtc, long RowVersion, IReadOnlyList<OrderItemView> Items,
    IReadOnlyList<OrderPaymentView> Payments, IReadOnlyList<OrderEventView> Events, string? CouponCode = null, decimal CouponDiscount = 0m, string? WhatsAppNumber = null,
    decimal DepositAmount = 0m, bool HasTransferReceipt = false, string? TransferReceiptStatus = null, DateTimeOffset? TransferReceiptUploadedAtUtc = null,
    string? TransferReceiptReviewNote = null, DateTimeOffset? TransferReceiptReviewedAtUtc = null,
    IReadOnlyList<OrderPreDeliveryRefundView>? PreDeliveryRefunds = null);
/// <summary>
/// The customer's own order (checkout result, "my orders", "view as customer"): no cost, profit, staff, payment-waiver or blacklist
/// data. Status and timeline are the customer-facing ones ("Completed" shows as "Delivered").
/// </summary>
public sealed record CustomerOrderView(Guid Id, string Reference, string TrackingToken, string Status, string FulfillmentMethod,
    string CustomerName, string PhoneNumber, string? CustomerEmail, OrderAddress? Address, string PaymentMethod, string PaymentStatus,
    decimal Subtotal, decimal DeliveryFee, string? DeliveryTime, decimal Total, decimal UpfrontAmount, decimal UpfrontDue, decimal PaidAmount,
    decimal Remaining, decimal RefundedAmount, string? CourierName, string? WaybillNumber, int? SatisfactionScore, DateTimeOffset CreatedAtUtc,
    IReadOnlyList<CustomerOrderItemView> Items, IReadOnlyList<TrackingStep> Timeline, string? CouponCode = null, decimal CouponDiscount = 0m,
    bool HasTransferReceipt = false, string? TransferReceiptStatus = null, DateTimeOffset? TransferReceiptUploadedAtUtc = null, string? TransferReceiptReviewNote = null);
public sealed record CustomerOrderItemView(string Name, string? Code, string? ThumbnailStorageKey, int Quantity, decimal UnitPrice,
    decimal LineTotal, decimal DiscountAmount, decimal? OriginalUnitPrice = null, decimal? OfferUnitPrice = null, decimal? OfferDiscountAmount = null,
    Guid? OfferId = null, string? OfferTitleAr = null, string? OfferTitleEn = null, DateTimeOffset? OfferAppliedAtUtc = null);
/// <summary>A new website order: the full view (order emails), the customer's view (the API response), and whether an idempotent retry returned an existing order.</summary>
public sealed record PlacedOrder(OrderView Order, CustomerOrderView Customer, bool WasReplayed = false);
/// <summary>Aggregate serial readiness of an order's claimed units; safe for cashiers without serial, cost or settings permissions.</summary>
public sealed record OrderSerialSummaryView(int TotalUnits, int WithSerialCount, int MissingSerialCount,
    int DocumentedMissingCount, int UndocumentedMissingCount, bool HasMissingSerials,
    bool RequireSerialOrReasonOnDelivery = false);
/// <summary>
/// A unit of an order for staff: <c>OrderItemId</c> and <c>MaxRefund</c> (paid amount of this unit) are what opening a return needs;
/// <c>HasReturn</c> is true once one exists; <c>SerialState</c> separates <c>Present</c>, <c>Redacted</c> (hidden by permission), and <c>Missing</c>
/// so cashiers can detect missing serials without serial or cost permissions.
/// </summary>
public sealed record AdminOrderUnitView(Guid UnitId, Guid? ProductId, string Name, string StockItemCode, string Condition,
    string? InspectionCondition, string? SerialNumber, string Status, Guid OrderItemId, decimal MaxRefund, bool HasReturn,
    string SerialState = UnitSerialState.Missing, bool HasSerial = false, bool SerialEditable = false,
    string? MissingSerialReason = null, Guid? MissingSerialRecordedByUserAccountId = null, DateTimeOffset? MissingSerialRecordedAtUtc = null);
public sealed record AdminOrderDetailView(OrderView Order, IReadOnlyList<AdminOrderUnitView> Units,
    OrderSerialSummaryView? SerialSummary = null);
public sealed record ReturnView(Guid Id, Guid? OrderId, Guid? OrderItemId, Guid? UnitId, decimal RefundAmount, string Reason, string Status,
    string? InspectionCondition, string? InspectionNotes, Guid? InspectedByUserAccountId, DateTimeOffset? InspectedAtUtc,
    DateTimeOffset CreatedAtUtc, long RowVersion, bool CanReject, string? Category = null, bool IsManual = false, string? ItemCode = null,
    string? ItemName = null, string? CustomerName = null, string? CustomerPhone = null);
public sealed record BlacklistView(Guid Id, string? Name, string? PhoneNumber, string? Email, string? AddressText, string Reason, DateTimeOffset CreatedAtUtc);

/// <summary>
/// Public tracking page (/t/{token}): no login, no customer name, and the phone only masked (<paramref name="MaskedPhone"/>). When
/// <paramref name="DetailsHidden"/> (long after delivery, see <see cref="TrackingRules"/>) only the reference, status and timeline are filled.
/// </summary>
public sealed record TrackingView(string Reference, string Status, string FulfillmentMethod, IReadOnlyList<TrackingStep> Timeline,
    string? CourierName, string? WaybillNumber, string? Area, IReadOnlyList<TrackingItem> Items, decimal Total,
    decimal Remaining, decimal UpfrontDue, string? DeliveryTime, bool CanRate, int? SatisfactionScore, string? MaskedPhone, bool DetailsHidden,
    bool HasTransferReceipt = false, string? TransferReceiptStatus = null, DateTimeOffset? TransferReceiptUploadedAtUtc = null, string? TransferReceiptReviewNote = null);
public sealed record ReviewTransferReceiptRequest(bool Approved, string? Note, long RowVersion);
public sealed record TrackingStep(string Status, DateTimeOffset At);
public sealed record TrackingItem(string Name, string? Code, int Quantity);
